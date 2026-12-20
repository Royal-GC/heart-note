"""Exercise the actual v2.8.7 server and the working tree against a temporary pair."""
import base64
import hashlib
import importlib
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import closing
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
BASE = "d830901b6fbd4ae485c4efae691517f032583dd3"


def load_server(source, database):
    # The original app imports heart_home by its absolute module name.
    for name in ("app", "heart_home", "heart_vault"):
        sys.modules.pop(name, None)
    sys.path.insert(0, str(source))
    try:
        return importlib.import_module("app").Store(database)
    finally:
        sys.path.pop(0)


def check(temp):
    original = temp / "old-server"
    original.mkdir()
    for file in ("app.py", "heart_home.py"):
        (original / file).write_bytes(subprocess.check_output(
            ["git", "show", BASE + ":server/" + file], cwd=ROOT))
    database = temp / "pair.sqlite3"
    store = load_server(original, database)
    a = store.create_room()
    b = store.join_room(a["invite"])
    first, second = [store.authenticate(user["token"]) for user in (a, b)]
    home = store.home
    old_outfit = {"hat": 1, "clothes": 2, "shoes": 3, "accessory": None}
    home.change(first, {"action": "outfit", "avatar": 2, "outfit": old_outfit}, expanded=True)
    pieces = {"seat": ["armchair", 216, 190, True], "extra0": ["coffee", 283, 294, False]}
    for place in ("living", "kitchen", "balcony", "bedroom", "terrace"):
        # Keep the 3.1 room-specific furniture rules when constructing a v2 save.
        allowed = {"bedroom": {"table": ["desk", 218, 160, False]},
                   "kitchen": {"table": ["dining", 198, 180, False]}}.get(place, pieces)
        home.change(first, {"action": "arrange", "place": place, "version": 0, "pieces": allowed}, expanded=True)
    meal = {"action": "cook", "dish": "青菜面", "id": str(uuid4()), "step": "prepare"}
    home.change(first, meal)
    note = {"action": "note", "text": "临时配对的升级记录", "id": str(uuid4())}
    home.change(first, note)
    photo_id = str(uuid4())
    # Use the released vault implementation to create a ready album entry and test object.
    old_vault = temp / "old-vault"
    old_vault.mkdir()
    (old_vault / "heart_vault.py").write_bytes(subprocess.check_output(
        ["git", "show", BASE + ":server/heart_vault.py"], cwd=ROOT))
    sys.path.insert(0, str(old_vault))
    try:
        vault_module = importlib.import_module("heart_vault")
    finally:
        sys.path.pop(0)
    class Objects(dict):
        def put(self, key, data):
            self[key] = data

    bucket = Objects()
    key = vault_module.load_key(temp / "ephemeral.key")
    vault = vault_module.PrivateVault(store.connect, bucket, key)
    # A synthetic one-pixel PNG replaces a personal photograph in the fixture.
    photo = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPIiOkBAAKAAVERyUGTAAAAAElFTkSuQmCC")
    vault.put(first["id"], photo_id, "image/png", photo)
    home.change(first, {"action": "frame", "place": "bedroom", "photo": photo_id}, expanded=True)
    home.change(first, {"action": "fixture", "fixture": "bedroom-living", "finish": "cream"}, expanded=True)
    home.change(second, {"action": "fixture", "fixture": "kitchen-living", "finish": "sage"}, expanded=True)
    before = home.get(second, expanded=True)
    upgraded = load_server(ROOT / "server", database)
    new = upgraded.home
    assert upgraded.authenticate(a["token"])["id"] == first["id"]
    assert upgraded.authenticate(b["token"])["id"] == second["id"]
    after = new.get(second, expanded=True)
    for field in ("avatars", "outfits", "furniture", "layoutVersions", "decor", "frames", "fixtures"):
        assert before[field] == after[field], field
    assert not {"notes", "olderNotes", "readThrough"}.intersection(after)
    with closing(upgraded.connect()) as db:
        assert db.execute("SELECT text FROM home_notes").fetchone()[0] == note["text"]
    assert after["stairType"] == "solid"
    assert after["supper"]["id"] == meal["id"]
    assert after["garments"]["1"]["top"] == "cable-cardigan"
    garments = {**after["garments"]["1"], "bottom": "plum-pleats"}
    features = {"hair": 4, "face": 3}
    new.change(first, {"action": "outfit", "avatar": 2, "outfit": old_outfit, "garments": garments,
                       "bodyAvatar": 3, "features": features}, expanded=True)
    new.change(second, {**meal, "step": "claim"}, expanded=True)
    changed = new.change(first, {"action": "fixture", "fixture": "bedroom-living", "type": "open"}, expanded=True)
    assert changed["stairType"] == "open" and changed["fixtures"]["bedroom-living"] == "cream"
    for place in ("bedroom", "terrace"):
        new.change(first, {"action": "move", "place": place}, expanded=True)
    projected = new.get(first)
    assert projected["positions"]["1"] == "bedroom" and "terrace" not in projected["decor"]
    new.change(first, {"action": "walk", "place": "bedroom", "x": 2, "y": 3, "pose": "idle"})
    new.change(first, {"action": "wave", "place": "bedroom", "id": str(uuid4())})
    assert new.get(first, expanded=True)["positions"]["1"] == "terrace"
    print("Initial upgrade: same pair, old note retained privately, five layouts including extras, outfit, frame and pending kitchen relay.")

    # Take an online SQLite snapshot (including committed WAL), restore to another path, and open it.
    with closing(upgraded.connect()) as src, closing(sqlite3.connect(temp / "backup.db")) as backup:
        src.backup(backup)
        with closing(sqlite3.connect(temp / "restored.db")) as restore:
            backup.backup(restore)
            assert restore.execute("PRAGMA integrity_check").fetchone() == ("ok",)
            assert restore.execute("PRAGMA foreign_key_check").fetchall() == []
    restored = load_server(ROOT / "server", temp / "restored.db")
    assert restored.home.get(restored.authenticate(a["token"]), expanded=True) == new.get(first, expanded=True)
    print("SQLite online backup and restoration: integrity_check, foreign_key_check, identity and full state match.")

    old = load_server(original, database)
    assert old.home.get(second, expanded=True)["positions"]["1"] == "terrace"
    assert old.home.get(second, expanded=True)["supper"]["step"] == "prepare"
    old.home.change(second, {**meal, "step": "serve"})
    changed_outfit = {**old_outfit, "hat": 0}
    old.home.change(first, {"action": "outfit", "avatar": 2, "outfit": changed_outfit}, expanded=True)
    old.home.change(first, {"action": "fixture", "fixture": "bedroom-living", "finish": "sage"}, expanded=True)
    again = load_server(ROOT / "server", database)
    final = again.home.get(first, expanded=True)
    assert final["garments"]["1"] == {**garments, "hat": "straw"}
    assert final["avatars"]["1"] == 2 and final["bodyAvatars"]["1"] == 3
    assert final["features"]["1"] == features
    assert final["fixtures"]["bedroom-living"] == "sage" and final["stairType"] == "open"
    assert final["fixtures"]["kitchen-living"] == before["fixtures"]["kitchen-living"]
    assert final["supper"]["step"] == "serve" and final["supper"]["phase"] == "served"
    assert final["frames"]["bedroom"] == photo_id and final["decor"] == before["decor"]
    assert again.authenticate(b["token"])["id"] == second["id"]
    sys.path.insert(0, str(ROOT / "server"))
    try:
        current_vault = importlib.import_module("heart_vault").PrivateVault(again.connect, bucket, key)
    finally:
        sys.path.pop(0)
    mime, restored_photo = current_vault.read(second["id"], photo_id)
    assert mime == "image/png" and hashlib.sha256(restored_photo).digest() == hashlib.sha256(photo).digest()
    print("Rollback and re-upgrade: v2.8.7 served the claimed dish and changed hat and finish; new bottom, independent body/face/hair, open stair structure, layouts and room photo survive.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="heart-home-upgrade-") as directory:
        check(Path(directory))
