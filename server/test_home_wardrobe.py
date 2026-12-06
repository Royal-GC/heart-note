"""Cross-version round trips use a new SQLite pair for every test."""
import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from app import Store
from heart_home import HomeError, WARDROBE, project_garments


class WardrobeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "house.db"
        self.store = Store(self.path)
        pair = self.store.create_room()
        self.a = self.store.authenticate(pair["token"])
        self.b = self.store.authenticate(self.store.join_room(pair["invite"])["token"])
        self.style = {slot: "default" for slot in WARDROBE}
        self.style.update(top="cable-cardigan", bottom="denim-shorts", dress="daisy-dress",
                          shoes=None, accessory="acorn-bag")

    def save(self, style):
        return self.store.home.change(self.a, {
            "action": "outfit", "avatar": 2, "outfit": project_garments(style),
            "garments": style, "features": {"face": 1, "hair": 5},
        }, expanded=True)

    def test_all_sixteen_legacy_indices_map_without_eager_migration(self):
        for i in range(4):
            outfit = dict.fromkeys(("hat", "clothes", "shoes", "accessory"), i)
            view = self.store.home.change(self.a, {"action": "outfit", "avatar": 2,
                                                 "outfit": outfit}, expanded=True)
            self.assertEqual(project_garments(view["garments"]["1"]), outfit)
            self.assertEqual(view["outfits"]["1"], outfit)
            self.assertEqual(view["garments"]["2"], dict.fromkeys(WARDROBE, "default"))

    def test_rollback_legacy_changes_only_the_edited_piece(self):
        before = self.save(self.style)
        self.assertEqual(self.save(self.style)["revision"], before["revision"])
        legacy = self.store.home.get(self.b)
        for key in ("features", "outfits", "garments"):
            self.assertNotIn(key, legacy)
        # Apply the write shape of the unmodified v2.8.7 executable to a saved model.
        with closing(self.store.connect()) as db, db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (self.a["room_id"],)).fetchone()
            record = json.loads(row["model"])
            record["outfits"]["1"]["hat"] = 2
            db.execute("UPDATE little_homes SET model=? WHERE room_id=?", (json.dumps(record), self.a["room_id"]))
        upgraded = Store(self.path).home.get(self.b, expanded=True)
        self.assertEqual(upgraded["garments"]["1"], {**self.style, "hat": "berry-bonnet"})
        self.assertEqual(upgraded["features"]["1"], {"face": 1, "hair": 5})
        outfit = {**upgraded["outfits"]["1"], "clothes": 0}
        written = self.store.home.change(self.a, {"action": "outfit", "avatar": 2, "outfit": outfit}, expanded=True)
        self.assertEqual(written["garments"]["1"], {**upgraded["garments"]["1"],
                                                    "top": "mist-jacket", "dress": "default"})
        self.assertEqual(written["garments"]["2"], dict.fromkeys(WARDROBE, "default"))

    def test_explicit_body_choice_preserves_old_avatar_and_other_member(self):
        old = project_garments(self.style)
        first = {"action": "outfit", "avatar": 2, "outfit": old}
        chosen = self.store.home.change(self.a, {**first, "bodyAvatar": 5}, expanded=True)
        self.assertEqual(chosen["bodyAvatars"], {"1": 5, "2": 1})
        self.assertEqual(self.store.home.get(self.b)["avatars"], {"1": 2, "2": 1})
        from_old = self.store.home.change(self.a, {**first, "outfit": {**old, "hat": 1}}, expanded=True)
        self.assertEqual(from_old["bodyAvatars"]["1"], 5)
        self.store.home.change(self.a, {"action": "avatar", "avatar": 4})
        self.assertEqual(self.store.home.get(self.b, expanded=True)["bodyAvatars"]["1"], 4)

    def test_reject_invalid_or_ambiguous_writes_atomically(self):
        view = self.save(self.style)
        for change in ({"garments": {**self.style, "hat": "bad-id"}},
                       {"garments": {"top": None}}, {"features": {"face": 3, "hair": True}},
                       {"outfit": {**project_garments(self.style), "clothes": 1}}):
            with self.assertRaises(HomeError):
                self.store.home.change(self.a, {"action": "outfit", "avatar": 2,
                    "outfit": project_garments(self.style), "garments": self.style, **change}, expanded=True)
        self.assertEqual(self.store.home.get(self.b, expanded=True)["revision"], view["revision"])
