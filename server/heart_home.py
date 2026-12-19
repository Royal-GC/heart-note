from home_geometry import CATALOG, PIECES, placements, first_regression
from heart_records import PairRecords

import hashlib
import json
import re
import time
from threading import Condition
from contextlib import closing
from datetime import datetime, timedelta, timezone

ROOMS = ("bedroom", "kitchen", "living", "balcony", "terrace")
FIXTURES = frozenset(("balcony-kitchen", "bedroom-living", "bedroom-terrace", "kitchen-living"))
LEGACY_FIXTURES = (FIXTURES - {"bedroom-terrace"}) | {"balcony-bedroom", "balcony-living"}
FIXTURE_FINISHES = ("oak", "cream", "sage")
RUG_STYLES = ("none", *CATALOG["rugs"])
DEFAULT_RUGS = dict.fromkeys(ROOMS, "none")
GARMENTS = ("hat", "clothes", "shoes", "accessory")
# IDs are part of the save format. Indices in these tuples are v2.8.7 protocol values.
LEGACY_GARMENTS = {
    "hat": ("straw", "moss-beret", "berry-bonnet", "star-cap"),
    "top": ("mist-jacket", "sage-vest", "cable-cardigan", "rose-cape"),
    "shoes": ("cream-slippers", "caramel-boots", "sage-wellies", "berry-maryjanes"),
    "accessory": ("wheat-scarf", "acorn-bag", "cherry-pin", "lavender"),
}
STUDIO_WEAR = ("academym", "academyf", "weekendm", "weekendf",
               "motom", "motof", "harborm", "harborf", "coffeem", "coffeef")

WARDROBE = {
    "hat": LEGACY_GARMENTS["hat"] + ("honey-wool", "snow-knit", "cherry-beret", "lilac-beret", "vanilla-wool", "tea-beret"),
    "top": LEGACY_GARMENTS["top"] + ("navy-sailor", "pine-varsity", "honey-hoodie", "cherry-knit", "lilac-cable", "apricot-knit",
                                   "night-varsity", "peach-hoodie", "sage-varsity", "berry-varsity", "lagoon-sailor"),
    "bottom": ("linen-trousers", "plum-pleats", "denim-shorts", "check-skirt", "sea-pleats", "cocoa-cords", "ice-jeans", "petal-pants"),
    "dress": ("daisy-dress", "indigo-overalls", "tartan-dress", "sky-dress", "berry-dress") + STUDIO_WEAR,
    "shoes": LEGACY_GARMENTS["shoes"] + ("varsity-canvas", "cocoa-shoes", "blush-steps", "everyday-sneaker"),
    "accessory": LEGACY_GARMENTS["accessory"] + ("plush-bag", "mocha-bag"),
}
DRESS_PIECES = {slot: {f"{dress}-{slot}": dress for dress in WARDROBE["dress"]}
                for slot in ("top", "bottom")}
# Historical IDs stay available to decode saved outfits and the old index
# protocol. The approved wardrobe can no longer equip these pieces.
RETIRED_PIECES = frozenset((
    "academym-top", "weekendm-top", "motom-top", "harborm-top", "coffeem-top",
    "academym-bottom", "weekendm-bottom", "motom-bottom", "harborm-bottom", "coffeem-bottom",
    "lagoon-sailor", "academyf-top", "weekendf-top", "motof-top",
    "tartan-dress-bottom", "weekendf-bottom", "motof-bottom", "harborf-bottom", "coffeef-bottom",
))
RETIRED_DRESSES = frozenset(dress for group in DRESS_PIECES.values()
                           for piece, dress in group.items() if piece in RETIRED_PIECES)
LEGACY_WARDROBE = {slot: tuple(item for item in items if item not in RETIRED_PIECES | RETIRED_DRESSES)
                   for slot, items in WARDROBE.items()}
# Separate assets have no legacy dress counterpart. Keep their IDs out of
# the old six-slot protocol and preserve them when older clients echo defaults.
NEW_PIECES = {
    "top": tuple(f"{code}-top" for code in ("c05", "c08", "c09", "c10", "x02", "x04", "x05", "x06")),
    "bottom": tuple(f"{code}-bottom" for code in (
        "ck02", "ck03", "ck05", "ck08", "ck09", "xk01", "xk02", "xk04", "xk05",
        "xk06", "xk07", "xk08", "xk09", "xk10",
    )),
}
SEPARATE_WARDROBE = {
    slot: tuple(item for item in (*items, *DRESS_PIECES.get(slot, ()), *NEW_PIECES.get(slot, ())) if item not in RETIRED_PIECES)
    for slot, items in WARDROBE.items() if slot != "dress"
}

# Keep the original wardrobe IDs for old clients. Both halves of a split
# garment belong to the same resident as the original dress.
CHAO_ITEMS = frozenset((
    "straw", "moss-beret", "star-cap", "honey-wool", "snow-knit",
    "mist-jacket", "cable-cardigan", "navy-sailor", "pine-varsity", "honey-hoodie", "apricot-knit", "night-varsity",
    "linen-trousers", "denim-shorts", "cocoa-cords", "ice-jeans", "indigo-overalls",
    "cream-slippers", "sage-wellies", "varsity-canvas", "everyday-sneaker", "acorn-bag", "mocha-bag",
)) | frozenset(STUDIO_WEAR[::2])
CHAO_ITEMS |= frozenset(piece for group in DRESS_PIECES.values()
                        for piece, dress in group.items() if dress in CHAO_ITEMS)
CHAO_ITEMS |= frozenset(piece for group in NEW_PIECES.values() for piece in group if piece.startswith("c"))
PRE_SPLIT_ITEMS = frozenset(item for group in LEGACY_GARMENTS.values() for item in group) | {
    "linen-trousers", "plum-pleats", "denim-shorts", "daisy-dress", "indigo-overalls", None, "default",
}


def validate_garments(garments, catalog):
    if not isinstance(garments, dict) or set(garments) != set(catalog) or any(
            item not in (*catalog[slot], "default", None) for slot, item in garments.items()):
        raise HomeError()


def validate_features(features):
    if not isinstance(features, dict) or set(features) != {"hair", "face"} or any(
            value is not None and (type(value) is not int or not 0 <= value < (10 if name == "hair" else 6))
            for name, value in features.items()):
        raise HomeError()


def validate_closet(side, role, view, look, wearing):
    """Allow retaining a pre-upgrade piece, without offering it for new outfits."""
    if type(side) is not int or side != int(role != view["boyRole"]):
        raise HomeError()
    avatar = look["avatar"]
    if avatar % 2 != side and avatar != view["bodyAvatars"][role]:
        raise HomeError()
    for key, feature in look["features"].items():
        if feature is not None and feature % 2 != side and feature != view["features"].get(role, {}).get(key):
            raise HomeError()
    for slot, item in look["garments"].items():
        if item in (None, "default") or item == wearing[slot]:
            continue
        if (item in CHAO_ITEMS) != (side == 0):
            raise HomeError()


def project_garments(garments):
    """Coarse display for a client which only understands the four original indices."""
    return {("clothes" if slot == "top" else slot): items.index(garments[slot]) if garments[slot] in items else None
            for slot, items in LEGACY_GARMENTS.items()}


def apply_legacy_outfit(garments, legacy):
    # A rolled-back server can update outfits without knowledge of garments.
    # Apply only the changes in the original four-field index projection.
    result = dict(garments)
    projected = project_garments(result)
    for slot, items in LEGACY_GARMENTS.items():
        key = "clothes" if slot == "top" else slot
        value = legacy.get(key)
        if value == projected[key]:
            continue
        result[slot] = items[value] if type(value) is int and 0 <= value < len(items) else "default"
        if slot == "top":
            result["dress"] = "default"
    return result


def remove_retired_pieces(garments):
    result = dict(garments)
    dress = result["dress"]
    if dress in RETIRED_DRESSES:
        # A removed half of a legacy full garment must not discard its
        # retained partner, or reveal an unrelated piece underneath.
        result.update(dress="default", top=f"{dress}-top", bottom=f"{dress}-bottom")
    for slot, item in result.items():
        if item in RETIRED_PIECES:
            result[slot] = "default"
    return result


def read_garments(model, role):
    garments = {slot: "default" for slot in WARDROBE}
    garments.update(model.get("garments", {}).get(role, {}))
    garments = apply_legacy_outfit(garments, model.get("outfits", {}).get(role, {}))
    return remove_retired_pieces(garments)


def separate_garments(garments):
    """Expose a worn dress as its two visible pieces without rewriting the save."""
    result = {slot: garments[slot] for slot in SEPARATE_WARDROBE}
    dress = garments["dress"]
    if dress in WARDROBE["dress"]:
        result.update(top=f"{dress}-top", bottom=f"{dress}-bottom")
    return result


def legacy_wardrobe(garments):
    """Project only model IDs understood by the previous six-slot wardrobe."""
    result = dict(garments)
    dress = DRESS_PIECES["top"].get(result["top"])
    if dress and DRESS_PIECES["bottom"].get(result["bottom"]) == dress:
        result["dress"] = dress
    for slot, pieces in DRESS_PIECES.items():
        if result[slot] in pieces or result[slot] in NEW_PIECES[slot]:
            result[slot] = "default"
    return result


def merge_legacy_wardrobe(incoming, stored, shown):
    """Preserve a split piece when an old client echoes its display fallback."""
    if incoming["dress"] != shown["dress"] and incoming["dress"] in WARDROBE["dress"]:
        return incoming
    result = dict(incoming)
    if result["dress"] == shown["dress"]:
        result["dress"] = stored["dress"]
    for slot, pieces in DRESS_PIECES.items():
        if (stored[slot] in pieces or stored[slot] in NEW_PIECES[slot]) and result[slot] == shown[slot]:
            result[slot] = stored[slot]
    return result


FRAME_ROOMS = {"living": "客厅", "bedroom": "卧室", "balcony": "花园"}
FURNITURE = {
    slot: tuple(name for name, profile in PIECES.items() if profile["slot"] == slot)
    for slot in ("seat", "table", "accent")
}
DEFAULT_FURNITURE = {
    "bedroom": {"seat": ["bed", 1, 1], "table": ["desk", 2, 0], "accent": ["lamp", 0, 0]},
    "kitchen": {"table": ["dining", 1, 1], "accent": None},
    "living": {"seat": ["loveseat", 0, 1], "table": ["coffee", 2, 1], "accent": ["bookcase", 0, 0]},
    "balcony": {"seat": ["armchair", 0, 1], "table": ["coffee", 2, 0], "accent": ["flowershelf", 1, 0]},
    "terrace": {"seat": ["armchair", 1, 1]},
}


def available_rug(style, room):
    return style in RUG_STYLES and (style == "none" or room in CATALOG["rugs"][style]["rooms"])


def remove_retired_furniture(model):
    """Normalise both generations before exposing saved homes or validating a change."""
    def allowed(item, room):
        return item[0] in PIECES and room in PIECES[item[0]]["rooms"]
    for room, entries in model.get("decor", {}).items():
        for key, item in list(entries.items()):
            if not allowed(item, room):
                del entries[key]
    for room, entries in model.get("furniture", {}).items():
        for key, item in entries.items():
            if item and not allowed(item, room):
                entries[key] = None
                model.get("flips", {}).get(room, {}).pop(key, None)
    for room, style in list(model.get("rugs", {}).items()):
        if not available_rug(style, room):
            del model["rugs"][room]
    for room, devices in model.get("devices", {}).items():
        for key, state in list(devices.items()):
            if room not in PIECES.get(state.get("item"), {}).get("rooms", ()):
                del devices[key]
    for role, actor in model.get("actors", {}).items():
        room = model.get("positions", {}).get(role)
        if actor.get("seat") and room in ROOMS:
            item = placements(model, room, DEFAULT_FURNITURE).get(actor["seat"])
            if not item or not PIECES[item[0]]["seats"]:
                actor.pop("seat", None)
                actor["pose"] = "idle"


POSES = ("idle", "sit", "sleep", "wave")
NOTE_LIMIT = 24
ID_PATTERN = re.compile(r"[a-f0-9-]{36}")
DEFAULT_POSITIONS = {"1": "living", "2": "bedroom"}
ROOM_LABELS = {"living": "客厅", "bedroom": "卧室", "kitchen": "厨房", "balcony": "后花园", "terrace": "阳台"}
PASSAGE_LABELS = {"bedroom-living": "楼梯上", "bedroom-terrace": "阳台门口",
                  "balcony-kitchen": "花园门口", "kitchen-living": "厨房门口"}


def resident_roles(model):
    chosen = model.get("avatars", {})
    hint = next((key if avatar % 2 == 0 else ("2" if key == "1" else "1")
                 for key in ("1", "2") if type(avatar := chosen.get(key)) is int), None)
    return model.get("boyRole", hint or "1"), "boyRole" in model or hint is not None


def partner_home(model, role):
    other = "2" if role == "1" else "1"
    place = model.get("positions", DEFAULT_POSITIONS).get(other)
    if place not in ROOM_LABELS:
        return None
    gate = model.get("actors", {}).get(other, {}).get("passage", {}).get("gate")
    level = "二楼" if place in ("bedroom", "terrace") else "一楼"
    return {"name": "超超" if other == resident_roles(model)[0] else "萱萱",
            "place": PASSAGE_LABELS.get(gate, ROOM_LABELS[place]),
            "floor": "一楼 ↔ 二楼" if gate == "bedroom-living" else level}


def valid_id(value):
    return isinstance(value, str) and ID_PATTERN.fullmatch(value) is not None

SHANGHAI = timezone(timedelta(hours=8))
SCHEMA = """
CREATE TABLE IF NOT EXISTS little_homes (
    room_id INTEGER PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL DEFAULT 0,
    model TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS home_relay_history (
    seq INTEGER PRIMARY KEY,
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, task_id TEXT NOT NULL, record TEXT NOT NULL,
    UNIQUE(room_id, kind, task_id)
);
CREATE INDEX IF NOT EXISTS home_relay_recent ON home_relay_history(room_id,kind,seq DESC);
CREATE TABLE IF NOT EXISTS home_notes (
    seq INTEGER PRIMARY KEY, room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    author TEXT NOT NULL, client_id TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL,
    reply_to INTEGER REFERENCES home_notes(seq), UNIQUE(room_id, author, client_id)
);
CREATE INDEX IF NOT EXISTS home_notes_room_seq ON home_notes(room_id,seq);
"""


class HomeError(Exception):
    def __init__(self, code="", current=None):
        super().__init__(code)
        self.current = current


def utc_stamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class LittleHomes:
    def __init__(self, connect, records=None):
        self.connect = connect
        self.records = PairRecords(records)
        self.changed = Condition()
        self.seen = {}
        with closing(connect()) as db:
            db.executescript(SCHEMA)

    def _role(self, db, member, room):
        row = db.execute("SELECT role FROM members WHERE id=? AND room_id=?", (member, room)).fetchone()
        if row is None:
            raise HomeError()
        return str(row["role"])

    def _photos(self, db, room, photo):
        if not valid_id(photo):
            return False
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='private_vault'").fetchone():
            return False
        return db.execute("""SELECT 1 FROM private_vault p JOIN members m ON m.id=p.owner_id
                             WHERE p.id=? AND m.room_id=? AND p.state='ready'""", (photo, room)).fetchone() is not None

    def _notes(self, db, room, before):
        rows = db.execute("""SELECT n.seq,n.author,n.text,n.at,n.reply_to AS replyTo,p.text AS quote
                             FROM home_notes n LEFT JOIN home_notes p ON p.seq=n.reply_to
                             WHERE n.room_id=? AND n.seq<? ORDER BY n.seq DESC LIMIT ?""",
                          (room, before, NOTE_LIMIT+1)).fetchall()
        return {"notes": [dict(r) for r in rows[:NOTE_LIMIT]], "olderNotes": len(rows) > NOTE_LIMIT}

    def notes(self, member, before):
        room = member["room_id"]
        with closing(self.connect()) as db:
            self._role(db, member["id"], room)
            return self._notes(db, room, before)

    def widget_status(self, db, room, role, *, cards=False):
        row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (room,)).fetchone()
        model = json.loads(row["model"]) if row is not None else {}
        read_through = model.get("readThrough", {}).get(role, 0)
        unread = db.execute(
            "SELECT count(*) FROM home_notes WHERE room_id=? AND author<>? AND seq>?",
            (room, role, read_through),
        ).fetchone()[0]
        supper = model.get("supper") or {}
        return {
            "unreadNotes": unread,
            "peerCooking": supper.get("step") == "prepare" and supper.get("by") != role,
            **({"peerHome": partner_home(model, role)} if cards else {}),
        }

    def _view(self, db, room, role):
        row = db.execute("SELECT model,revision FROM little_homes WHERE room_id=?", (room,)).fetchone()
        model = (json.loads(row["model"]) if row is not None else
                 {"lights": {}, "positions": DEFAULT_POSITIONS.copy(), "care": {}, "careTotal": 0})
        remove_retired_furniture(model)
        today = datetime.now(SHANGHAI).date().isoformat()
        furniture = {place: {**DEFAULT_FURNITURE[place], **model.get("furniture", {}).get(place, {})} for place in ROOMS}
        chosen = model.get("avatars", {})
        # Older homes can have a selected avatar before either phone reported a platform.
        boy, identity_known = resident_roles(model)
        resident = db.execute("SELECT token_hash FROM members WHERE room_id=? AND role=?", (room, role)).fetchone()
        draft_scope = hashlib.sha256(("home-drafts/" + resident["token_hash"]).encode()).hexdigest()[:32]
        allowed = {key: ([0, 2, 4] if key == boy else [1, 3, 5]) for key in ("1", "2")}
        avatars = {key: chosen.get(key) if chosen.get(key) in options else options[0] for key, options in allowed.items()}
        # An explicit modern body choice can differ from the old client's paired trio.
        # If a downgraded server changes the legacy avatar, respect that changed selection.
        bodies = dict(avatars)
        for key, pair in model.get("bodyChoices", {}).items():
            if key in avatars and pair.get("legacy") == avatars[key]:
                bodies[key] = pair["body"]
        frames = {place: self._frame(model, place) for place in FRAME_ROOMS}
        available_photos = {photo for photo in set(frames.values()) if self._photos(db, room, photo)}
        frames = {place: photo if photo in available_photos else None for place, photo in frames.items()}
        supper = model.get("supper")
        if supper:
            # A v2.8.7 server may serve a new-format meal while retaining phase="cooking".
            # Derive the display phase from the legacy step; do not advance a revision on read.
            supper = dict(supper)
            supper["phase"] = ("served" if supper["step"] == "serve" else
                               "cooking" if supper.get("phase") == "cooking" else "prepared")
        meals = db.execute("""SELECT record FROM home_relay_history
                              WHERE room_id=? AND kind='supper' ORDER BY seq DESC LIMIT 24""", (room,))
        garments = {member_role: read_garments(model, member_role) for member_role in avatars}
        outfits = {member_role: project_garments(garments[member_role])
                   for member_role in model.get("outfits", {}) if member_role in garments}
        return model, {
            "revision": row["revision"] if row is not None else 0, "role": role,
            "today": today, "wateredToday": model["care"].get(role) == today,
            "paired": db.execute("SELECT COUNT(*) FROM members WHERE room_id=?", (room,)).fetchone()[0] == 2,
            "lights": model["lights"], "furniture": furniture, "positions": model["positions"],
            "bodyAvatars": bodies, "features": model.get("features", {}),
            "garments": garments,
            "avatars": avatars, "outfits": outfits, "boyRole": boy, "identityKnown": identity_known, "draftScope": draft_scope,
            "careTotal": model["careTotal"], "invite": model.get("invite"), "waves": model.get("waves", {}),
            "decor": model.get("decor", {}),
            "devices": model.get("devices", {}), "swings": model.get("swings", {}),
            "kitten": model.get("kitten"), "petWalk": model.get("petWalk"),
            "records": self.records.catalog(db, room),
            "actors": model.get("actors", {}), "flips": model.get("flips", {}),
            "layoutVersions": model.get("layoutVersions", {}), "supper": supper,
            "frame": frames["living"], "frames": frames,
            "fixtures": model.get("fixtures", {}), "stairType": model.get("stairType", "solid"),
            "rugs": {**DEFAULT_RUGS, **model.get("rugs", {})},
            "bouquet": model.get("bouquet"),
            "relayVersion": 1, "mealHistory": [json.loads(meal[0]) for meal in meals],
            "locationAt": model.get("locationAt", {}),
            "readThrough": model.get("readThrough", {}), **self._notes(db, room, 2**63-1),
        }

    @staticmethod
    def _frame(model, place):
        # Keep the original living-room value readable and writable by older releases.
        return model.get("frame") if place == "living" else model.get("frames", {}).get(place)

    def _live(self, room):
        now = time.monotonic()
        return sorted(role for role in ("1", "2") if self.seen.get((room, role), 0) > now)

    @staticmethod
    def _scene_view(view, expanded, separates=False):
        adapt = separate_garments if separates else legacy_wardrobe
        view["garments"] = {role: adapt(garments) for role, garments in view["garments"].items()}
        if expanded == 3:
            view["serverTime"] = round(time.time()*1000)
        if expanded != 3:
            # A pre-3.0 client draws every piece by local atlas index. Supply
            # valid four-field substitutes, but keep the authoritative rows.
            def legacy(piece, limit):
                if not piece:
                    return piece
                name = piece[0]
                return [PIECES[name].get("legacy", name), *piece[1:limit]]
            view["decor"] = {r: {k: legacy(v, 4) for k, v in items.items()}
                             for r, items in view["decor"].items()}
            view["furniture"] = {r: {k: legacy(v, 3) for k, v in items.items()}
                                 for r, items in view["furniture"].items()}
            view["features"] = {k: ({**v, "hair": None} if (v.get("hair") or 0) >= 6 else v)
                                for k, v in view["features"].items()}
            view["garments"] = {k: ({**v, "dress": "default", "top": "default", "bottom": "default"}
                                     if v["dress"] in STUDIO_WEAR else v)
                                for k, v in view["garments"].items()}
            view.pop("devices", None)
            view.pop("records", None)
            view.pop("swings", None)
            view.pop("kitten", None)
            view.pop("petWalk", None)
        fixtures = FIXTURES if expanded else LEGACY_FIXTURES
        view["fixtures"] = {key: finish for key, finish in view["fixtures"].items() if key in fixtures}
        if expanded:
            return view

        # Older clients index their four known rooms directly while drawing and walking.
        terrace_residents = {role for role, place in view["positions"].items() if place == "terrace"}
        view["positions"] = {role: "bedroom" if role in terrace_residents else place
                             for role, place in view["positions"].items()}
        view["actors"] = {role: {k: v for k, v in actor.items() if k != "passage"}
                          for role, actor in view["actors"].items() if role not in terrace_residents}
        for field in ("lights", "furniture", "decor", "flips", "layoutVersions"):
            view[field] = {place: value for place, value in view[field].items() if place != "terrace"}
        if (view["invite"] or {}).get("place") == "terrace":
            view["invite"] = {**view["invite"], "place": "bedroom"}
        view["waves"] = {role: {**wave, "place": "bedroom"} if wave.get("place") == "terrace" else wave
                         for role, wave in view["waves"].items()}
        view.pop("outfits")
        view.pop("garments")
        view.pop("features")
        view.pop("bodyAvatars")
        view.pop("rugs")
        return view

    def get(self, member, live=False, after=None, online=None, expanded=False, separates=False):
        room = member["room_id"]
        # Hold the condition across the snapshot check and wait to avoid missing a commit.
        with self.changed:
            with closing(self.connect()) as db:
                role = self._role(db, member["id"], room)
                view = self._view(db, room, role)[1]
            if live:
                was_online = role in self._live(room)
                self.seen[room, role] = time.monotonic() + 25
                if not was_online:
                    self.seen = {k: expiry for k, expiry in self.seen.items() if expiry > time.monotonic()}
                    self.changed.notify_all()
                if after == view["revision"] and online == "".join(self._live(room)):
                    self.changed.wait(9)
                    with closing(self.connect()) as db:
                        view = self._view(db, room, role)[1]
            return {**self._scene_view(view, expanded, separates), "online": self._live(room)}

    @staticmethod
    def _relay(db, room, role, model, body, day):
        """Apply a single meal/flower transition inside the caller's write transaction."""
        kind = body["action"]
        key = "bouquet" if kind == "bouquet" else "supper"
        start = "leave" if kind == "bouquet" else "prepare"
        current = model.get(key) or {}
        task_id, step = body.get("id"), body.get("step")
        dish = body.get("dish")
        if (not valid_id(task_id) or
                (kind == "cook" and dish not in ("番茄炒蛋", "青菜面", "双人饭团"))):
            raise HomeError()
        busy = "house_flowers_wait" if key == "bouquet" else "house_kitchen_busy"
        stamp = utc_stamp()

        def archive(record):
            db.execute("""INSERT INTO home_relay_history(room_id,kind,task_id,record)
                          VALUES(?,?,?,?) ON CONFLICT(room_id,kind,task_id) DO NOTHING""",
                       (room, key, record["id"], json.dumps(record, ensure_ascii=False)))

        if step == start and kind != "enjoy":
            if current.get("id") == task_id:
                if current["by"] != role or (kind == "cook" and current["dish"] != dish):
                    raise HomeError(busy)
                return
            previous = db.execute("SELECT 1 FROM home_relay_history WHERE room_id=? AND kind=? AND task_id=?",
                                  (room, key, task_id)).fetchone()
            if previous or current.get("step") == start:
                raise HomeError(busy)
            if "previousId" in body and body["previousId"] != current.get("id"):
                raise HomeError(busy)
            if current:
                archive({**current, "phase": "served"} if kind == "cook" and current["step"] == "serve" else current)
            record = {"id": task_id, "by": role, "step": start, "updatedAt": stamp}
            if key == "supper":
                record.update(dish=dish, phase="prepared")
            else:
                record["day"] = day
            model[key] = record
            return

        if current.get("id") != task_id:
            if step == "withdraw":
                prior = db.execute("SELECT record FROM home_relay_history WHERE room_id=? AND kind=? AND task_id=?",
                                   (room, key, task_id)).fetchone()
                past = json.loads(prior[0]) if prior else {}
                if past.get("by") == role and past.get("phase") == "withdrawn":
                    return
            raise HomeError(busy)
        if kind == "cook" and current["dish"] != dish:
            raise HomeError(busy)
        if step == "withdraw" and kind != "enjoy":
            if current["by"] != role or current["step"] != start or current.get("phase") == "cooking":
                raise HomeError(busy)
            archive({**current, "phase": "withdrawn", "updatedAt": stamp})
            model.pop(key)
        elif kind == "enjoy" and current["step"] == "serve":
            diners = current.setdefault("diners", [])
            if role not in diners:
                diners.append(role)
                current["updatedAt"] = stamp
        elif role == current["by"]:
            raise HomeError(busy)
        elif kind == "bouquet" and step == "keep":
            if current["step"] != "keep":
                current.update(step="keep", updatedAt=stamp)
        elif kind == "cook" and step == "claim" and current["step"] == "prepare":
            if current.get("phase") != "cooking":
                # Older clients see prepare throughout cooking and can still serve.
                current.update(phase="cooking", cook=role, updatedAt=stamp)
        elif kind == "cook" and step == "serve":
            if current["step"] != "serve":
                current.update(step="serve", phase="served", cook=role, updatedAt=stamp)
        else:
            raise HomeError(busy)

    def _layout(self, body):
        layout, flips = body.get("layout"), body.get("flips")
        if not isinstance(layout, dict) or set(layout) != set(FURNITURE) or not isinstance(flips, dict):
            raise HomeError()
        if set(flips) - set(FURNITURE) or any(type(v) is not bool for v in flips.values()):
            raise HomeError()
        occupied = set()
        for slot, entry in layout.items():
            if entry is None:
                continue
            if (not isinstance(entry, list) or len(entry) != 3 or entry[0] not in FURNITURE[slot]
                    or any(type(v) is not int or not 0 <= v <= 2 for v in entry[1:])):
                raise HomeError()
            cell = tuple(entry[1:])
            if cell in occupied:
                raise HomeError("house_cell_occupied")
            occupied.add(cell)
        return layout, flips

    @staticmethod
    def _seats(state, place):
        return {key: tuple(piece) for key, piece in placements(state, place, DEFAULT_FURNITURE).items()
                if PIECES[piece[0]]["seats"]}

    @staticmethod
    def _bake(current, body, role, state):
        # One tray per oven. The resident who started the dough can finish
        # it, or their partner can continue from exactly the same stage.
        step = body.get("bake")
        stage = current.get("stage", "empty")
        recipe = current.get("recipe")
        if step == "start" and stage in ("empty", "served"):
            recipe = body.get("recipe")
            if recipe not in ("roll", "tart", "loaf"):
                raise HomeError()
            state.update(stage="dough", recipe=recipe, baker=role)
            return
        if not recipe:
            raise HomeError("house_device_changed")
        state.update(recipe=recipe, baker=current["baker"])
        if step == "knead" and stage == "dough":
            state.update(stage="shape")
        elif step == "oven" and stage == "shape":
            topping = body.get("topping")
            if topping not in ("almond", "berry", "honey"):
                raise HomeError()
            state.update(stage="baking", topping=topping, on=True)
        elif step == "finish" and stage == "baking":
            elapsed = state["at"] - current["at"]
            if elapsed < 4000:
                raise HomeError("house_device_changed")
            state.update(stage="served", topping=current["topping"], tasters=[], cook=role,
                         crust="light" if elapsed < 6300 else "golden" if elapsed < 9900 else "deep")
        elif step == "taste" and stage == "served" and role not in current["tasters"]:
            state.update(stage="served", topping=current["topping"], cook=current["cook"],
                         crust=current["crust"], tasters=[*current["tasters"], role])
        else:
            raise HomeError("house_device_changed")

    @staticmethod
    def _footsteps(model, role):
        # Piggyback on a saved walk. No timers, additional writes, or positions
        # from either viewer's local rendering loop are sent to the server.
        now = round(time.time()*1000)
        visit = model.get("petWalk") or {}
        if visit.get("until", 0) > now:
            if visit["by"] != role:
                return
            until = visit["until"]
        else:
            if visit.get("until", 0) + 20000 > now or (now // 12000) % 3 != 1:
                return
            until = now + 14000
        model["petWalk"] = {"by": role, "at": now, "until": until}

    @staticmethod
    def _pet(model, snapshot, body, place, role):
        pet = model.get("kitten") or {}
        kind, slot = body.get("trick"), body.get("slot")
        if kind not in ("come", "pat", "wave", "play", "stretch", "nap"):
            raise HomeError()
        if (model["positions"][role] != place or type(body.get("serial")) is not int
                or body["serial"] != pet.get("serial", 0) or type(body.get("version")) is not int
                or body["version"] != snapshot["layoutVersions"].get(place, 0)):
            raise HomeError("house_device_changed")
        if slot is not None:
            entries = placements(snapshot, place, DEFAULT_FURNITURE)
            if not isinstance(slot, str) or entries.get(slot, [None])[0] != "catbed":
                raise HomeError("house_device_changed")
        # Remember the caller's position, so walking away after calling the
        # cat doesn't drag it around the house or restart the animation.
        actor = snapshot["actors"].get(role, {})
        target = [actor.get("x", 11 if role == "1" else 13), actor.get("y", 13 if role == "1" else 12)]
        if kind == "nap":
            target = None
        elif (kind != "come" and pet.get("place") == place and pet.get("target")
              and round(time.time()*1000) - pet.get("at", 0) < 24000):
            target = pet.get("target")
        model.pop("petWalk", None)
        model["kitten"] = {"place": place, "slot": slot, "target": target, "trick": kind,
                           "serial": body["serial"] + 1, "by": role, "at": round(time.time()*1000)}

    @staticmethod
    def _apply_rug(model, snapshot, place, change):
        if (not isinstance(change, dict) or not available_rug(change.get("style"), place)
                or not available_rug(change.get("previous"), place)):
            raise HomeError()
        current = snapshot["rugs"][place]
        if change["style"] == current:
            return
        if change["previous"] != current:
            raise HomeError("house_rug_changed", {"rugs": snapshot["rugs"], "revision": snapshot["revision"]})
        model.setdefault("rugs", {})[place] = change["style"]

    def _arrange(self, model, snapshot, body, place, expanded):
        if type(body.get("version")) is not int or body["version"] != snapshot["layoutVersions"].get(place, 0):
            raise HomeError("house_layout_changed")
        if "rug" in body:
            if expanded != 3:
                raise HomeError()
            # One save commits both changes, or neither if a check fails.
            self._apply_rug(model, snapshot, place, body["rug"])
        items = body.get("pieces")
        if not isinstance(items, dict) or len(items) > 19:
            raise HomeError()
        legacy = {slot: None for slot in FURNITURE}
        flips, occupied = {}, set()
        all_ids = {item for group in FURNITURE.values() for item in group}
        for key in sorted(items):
            item = items[key]
            if key not in FURNITURE and not re.fullmatch(r"extra(?:[0-9]|1[0-5])", key):
                raise HomeError()
            if (not isinstance(item, list) or len(item) not in ((4, 5) if expanded == 3 else (4,)) or not isinstance(item[0], str)
                    or item[0] not in FURNITURE.get(key, all_ids) or type(item[3]) is not bool
                    or any(type(p) is not int or not 22 <= p <= 378 for p in item[1:3])):
                raise HomeError()
            if len(item) == 5 and (type(item[4]) is not int or
                                    abs(item[4]) > PIECES[item[0]].get("rotateLimit", CATALOG["rotateLimit"])):
                raise HomeError("house_geometry_angle")
            if key in legacy:
                x,y = item[1:3]
                cells = ((col,row) for col in range(3) for row in range(3) if (col,row) not in occupied)
                cell = min(cells, key=lambda p: (78+113*p[0]-x)**2 + (82+102*p[1]-y)**2)
                legacy[key] = [item[0], *cell]
                flips[key] = item[3]
                occupied.add(cell)
        model.setdefault("decor", {})[place] = items
        model.setdefault("furniture", {})[place] = legacy
        model.setdefault("flips", {})[place] = flips
        model.setdefault("layoutVersions", {})[place] = body["version"] + 1

    def change(self, member, body, expanded=False, separates=False):
        kind = body.get("action")
        place = body.get("place")
        if kind not in ("move", "light", "furnish", "avatar", "outfit", "water", "invite", "wave", "walk", "layout", "arrange", "note", "read", "frame", "cook", "resident", "bouquet", "enjoy", "fixture", "rug", "device", "pet"):
            raise HomeError()
        if kind in ("device", "pet") and (expanded != 3 or place not in ROOMS):
            raise HomeError()
        if kind == "rug" and (not expanded or place not in ROOMS or body.get("style") not in RUG_STYLES
                              or body.get("previous") not in RUG_STYLES):
            raise HomeError()
        if kind == "fixture":
            fixture, finish = body.get("fixture"), body.get("finish")
            fixtures = FIXTURES if expanded else LEGACY_FIXTURES
            if not isinstance(fixture, str) or fixture not in fixtures:
                raise HomeError()
            if "type" in body and (not expanded or fixture != "bedroom-living" or body["type"] not in ("solid", "open")):
                raise HomeError()
            if ("finish" in body and finish not in FIXTURE_FINISHES) or ("finish" not in body and "type" not in body):
                raise HomeError()
        if kind in ("move", "light", "furnish", "invite", "wave", "walk", "layout", "arrange") and place not in ROOMS:
            raise HomeError()
        if not expanded and (place == "terrace" or kind == "outfit"):
            raise HomeError()
        if kind == "frame":
            place = body.get("place", "living")
            if not isinstance(place, str) or place not in FRAME_ROOMS:
                raise HomeError()
        if kind == "light" and type(body.get("on")) is not bool:
            raise HomeError()
        if kind == "furnish":
            slot = body.get("slot")
            if not isinstance(slot, str) or slot not in FURNITURE or body.get("item") not in FURNITURE[slot] + (None,):
                raise HomeError()
            if any(type(body.get(axis)) is not int or not 0 <= body[axis] <= 2 for axis in ("x", "y")):
                raise HomeError()
        if kind == "walk" and (body.get("pose") not in POSES or
                any(type(body.get(axis)) is not int or not 0 <= body[axis] < 16 for axis in ("x", "y"))):
            raise HomeError()
        if kind == "walk" and "passage" in body:
            # A paused resident keeps a valid room and landing for older builds.
            # Offset is measured along a shared path, independent of screen pixels.
            passage = body["passage"]
            if (not expanded or body["pose"] != "idle" or "seat" in body
                    or not isinstance(passage, dict) or set(passage) != {"gate", "offset"}
                    or not isinstance(passage["gate"], str) or passage["gate"] not in FIXTURES
                    or place not in passage["gate"].split("-")
                    or type(passage["offset"]) is not int or not 0 <= passage["offset"] <= 1000):
                raise HomeError()
        if kind == "note" and (not valid_id(body.get("id")) or not isinstance(body.get("text"), str)
                               or not 1 <= len(body["text"].strip()) <= 240):
            raise HomeError()
        if kind in ("avatar", "outfit") and (type(body.get("avatar")) is not int or not 0 <= body["avatar"] < 6):
            raise HomeError()
        if kind == "outfit":
            if separates and not {"closet", "bodyAvatar", "features", "garments"} <= body.keys():
                raise HomeError()
            outfit = body.get("outfit")
            if (not isinstance(outfit, dict) or set(outfit) != set(GARMENTS) or
                    any(item is not None and (type(item) is not int or not 0 <= item < 4) for item in outfit.values())):
                raise HomeError()
            if "bodyAvatar" in body and (type(body["bodyAvatar"]) is not int or not 0 <= body["bodyAvatar"] < 6):
                raise HomeError()
            if "features" in body:
                validate_features(body["features"])
            if "garments" in body:
                garments = body["garments"]
                validate_garments(garments, SEPARATE_WARDROBE if separates else LEGACY_WARDROBE)
                if project_garments(garments) != outfit:
                    raise HomeError()
        if kind == "invite" and (not isinstance(body.get("id"), str) or not re.fullmatch("[a-f0-9-]{36}", body["id"])):
            raise HomeError()
        room = member["room_id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            role = self._role(db, member["id"], room)
            model, snapshot = self._view(db, room, role)
            before = json.dumps(model, sort_keys=True)
            if kind == "outfit":
                stored_garments = snapshot["garments"][role]
                wearing = (separate_garments(stored_garments) if separates
                          else legacy_wardrobe(stored_garments))
                if "closet" in body:
                    if not {"bodyAvatar", "features", "garments"} <= body.keys():
                        raise HomeError()
                    look = {"avatar": body["bodyAvatar"], "features": body["features"], "garments": body["garments"]}
                    validate_closet(body["closet"], role, snapshot, look, wearing)
                    if expanded != 3 and (look["garments"].get("dress") in STUDIO_WEAR
                                          or (look["features"].get("hair") or 0) >= 6):
                        raise HomeError()
                    # Freeze the identity used to display this wardrobe.
                    model.setdefault("boyRole", snapshot["boyRole"])
                else:
                    # Old builds can retain a newer piece already on the resident.
                    if any(item not in PRE_SPLIT_ITEMS and item != wearing[slot]
                           for slot, item in body.get("garments", {}).items()):
                        raise HomeError()
                    hair = body.get("features", {}).get("hair")
                    if hair is not None and hair >= 6 and hair != snapshot["features"].get(role, {}).get("hair"):
                        raise HomeError()
                if expanded != 3 and (wearing.get("dress") in STUDIO_WEAR
                                      or (snapshot["features"].get(role, {}).get("hair") or 0) >= 6):
                    raise HomeError()
            old_seats = self._seats(snapshot, place) if kind in ("layout", "furnish", "arrange") else {}
            old_layout = placements(snapshot, place, DEFAULT_FURNITURE) if kind in ("layout","furnish","arrange") else None
            # The new flower stand in an untouched garden is a default, not
            # a custom layout an old client could accidentally overwrite.
            untouched_garden = (place == "balcony" and place not in model.get("decor", {})
                                and "accent" not in model.get("furniture", {}).get(place, {}))
            if expanded != 3 and old_layout is not None and any(
                    ("legacy" in PIECES[row[0]] or len(row) > 4)
                    and not (untouched_garden and key == "accent" and row[0] == "flowershelf")
                    for key, row in old_layout.items()):
                raise HomeError("house_layout_changed")
            mutated = False
            if kind in ("move", "walk"):
                previous = model["positions"][role]
                old_actor = model.get("actors", {}).get(role)
                if kind == "walk" and not expanded and previous == "terrace" and place == "bedroom":
                    # The four-room client walked around the projected bedroom.
                    # Keep the actual terrace coordinates and any occupied seat.
                    return {**self._scene_view(snapshot, False), "online": self._live(room)}
                if expanded and previous != place and "-".join(sorted((previous, place))) not in FIXTURES:
                    raise HomeError("house_passage_required")
                if kind == "walk" and "passage" in body and previous not in body["passage"]["gate"].split("-"):
                    raise HomeError("house_passage_required")
                if previous != place or role not in model.get("locationAt", {}):
                    model.setdefault("locationAt", {})[role] = utc_stamp()
                model["positions"][role] = place
                actors = model.setdefault("actors", {})
                if kind == "walk":
                    actors[role] = {key: body[key] for key in ("x", "y", "pose")}
                    if "passage" in body:
                        actors[role]["passage"] = body["passage"]
                    if "seat" in body:
                        key = body["seat"]
                        seat = self._seats(snapshot, place).get(key) if isinstance(key, str) else None
                        if (not seat or body.get("version") != snapshot["layoutVersions"].get(place, 0)
                                or body["pose"] != PIECES[seat[0]].get("seatPose", PIECES[seat[0]]["action"])):
                            raise HomeError("house_seat_changed")
                        other = "2" if role == "1" else "1"
                        if (len(PIECES[seat[0]]["seats"]) == 1 and model["positions"].get(other) == place
                                and actors.get(other, {}).get("seat") == key):
                            raise HomeError("house_seat_taken")
                        actors[role]["seat"] = key
                else:
                    actors.pop(role, None)
                if previous != place or actors.get(role) != old_actor:
                    self._footsteps(model, role)
            elif kind == "arrange":
                self._arrange(model, snapshot, body, place, expanded)
            elif kind == "pet":
                self._pet(model, snapshot, body, place, role)
            elif kind == "device":
                # Validate against the actual piece and its layout revision.
                # A delayed tap must never turn on a replacement in that slot.
                slot, item = body.get("slot"), body.get("item")
                entries = placements(snapshot, place, DEFAULT_FURNITURE)
                if ((item != "gramophone" and model["positions"][role] != place) or not isinstance(slot, str)
                        or type(body.get("version")) is not int or body["version"] != snapshot["layoutVersions"].get(place, 0)
                        or slot not in entries or entries[slot][0] != item):
                    raise HomeError("house_device_changed")
                devices = model.setdefault("devices", {}).setdefault(place, {})
                current = devices.get(slot, {})
                if type(body.get("serial")) is not int or body["serial"] != current.get("serial", 0):
                    raise HomeError("house_device_changed")
                if item != "range" and (type(body.get("on")) is not bool
                        or item not in ("workstation", "hearth", "gramophone", "armchair")):
                    raise HomeError()
                state = {"on": False if item == "range" else body["on"], "item": item,
                         "serial": body["serial"] + 1, "by": role, "at": round(time.time()*1000)}
                if item == "range":
                    self._bake(current, body, role, state)
                elif item == "workstation":
                    # 3.0 allowed power changes without a chair. New desktop
                    # commands must still belong to the current seated player.
                    if (("app" in body or "theme" in body)
                            and snapshot["actors"].get(role, {}).get("seat") != slot):
                        raise HomeError("house_device_changed")
                    theme = body.get("theme", current.get("theme", "lake"))
                    app = body.get("app", "desktop")
                    if theme not in ("lake", "night", "orchard") or app not in ("desktop", "pairs", "stars", "stack", "bounce"):
                        raise HomeError()
                    state.update(theme=theme, app=app if state["on"] else "desktop")
                elif item == "gramophone":
                    track, cursor = body.get("track"), body.get("cursor")
                    tracks = snapshot["records"]
                    if (type(track) is not int or not 0 <= track < len(tracks)
                            or type(cursor) is not int or not 0 <= cursor < tracks[track]["ms"]):
                        raise HomeError()
                    state.update(track=track, cursor=cursor)
                devices[slot] = state
            elif kind == "rug":
                self._apply_rug(model, snapshot, place, body)
            elif kind == "fixture":
                if "type" in body:
                    model["stairType"] = body["type"]
                if "finish" in body and finish != model.get("fixtures", {}).get(fixture, "oak"):
                    model.setdefault("fixtures", {})[fixture] = finish
            elif kind == "layout":
                layout, flips = self._layout(body)
                version = snapshot["layoutVersions"].get(place, 0)
                if type(body.get("version")) is not int or body["version"] != version:
                    raise HomeError("house_layout_changed")
                model.setdefault("furniture", {})[place] = layout
                model.setdefault("flips", {})[place] = flips
                model.setdefault("layoutVersions", {})[place] = version + 1
            elif kind == "note":
                parent = body.get("replyTo")
                if parent is not None and (type(parent) is not int or not 0 < parent < 2**63 or not db.execute(
                        "SELECT 1 FROM home_notes WHERE seq=? AND room_id=?", (parent, room)).fetchone()):
                    raise HomeError()
                inserted = db.execute("""INSERT INTO home_notes(room_id,author,client_id,text,at,reply_to)
                                       VALUES(?,?,?,?,?,?) ON CONFLICT(room_id,author,client_id) DO NOTHING""",
                                      (room, role, body["id"], body["text"].strip(),
                                       datetime.now(timezone.utc).isoformat(timespec="seconds"), parent))
                mutated = inserted.rowcount > 0
            elif kind == "read":
                seq = body.get("seq")
                if type(seq) is not int or not 0 < seq < 2**63 or not db.execute(
                        "SELECT 1 FROM home_notes WHERE seq=? AND room_id=?", (seq, room)).fetchone():
                    raise HomeError()
                seen = model.setdefault("readThrough", {})
                seen[role] = max(seen.get(role, 0), seq)
            elif kind == "frame":
                photo = body.get("photo")
                if photo is not None and not self._photos(db, room, photo):
                    raise HomeError("house_photo_missing")
                if self._frame(model, place) != photo:
                    if place == "living":
                        model["frame"] = photo
                    else:
                        model.setdefault("frames", {})[place] = photo
            elif kind in ("cook", "enjoy", "bouquet"):
                try:
                    self._relay(db, room, role, model, body, snapshot["today"])
                except HomeError as exc:
                    # The client can reconcile its draft with the task that won the race.
                    exc.current = {key: snapshot[key] for key in ("supper", "bouquet", "revision")}
                    raise
            elif kind == "light":
                model["lights"][place] = body["on"]
            elif kind == "furnish":
                if "version" in body and (type(body["version"]) is not int or
                                          body["version"] != snapshot["layoutVersions"].get(place, 0)):
                    raise HomeError("house_layout_changed")
                if body.get("item") and any(
                    key != slot and piece and piece[1:] == [body["x"], body["y"]]
                    for key, piece in snapshot["furniture"][place].items()
                ):
                    raise HomeError("house_cell_occupied")
                versions = model.setdefault("layoutVersions", {})
                versions[place] = versions.get(place, 0) + 1
                chosen = model.setdefault("furniture", {}).setdefault(place, {})
                chosen[slot] = [body["item"], body["x"], body["y"]] if body.get("item") else None
            elif kind == "resident":
                if body.get("platform") not in ("ios", "android"):
                    raise HomeError()
                suggestion = role if body["platform"] == "ios" else ("2" if role == "1" else "1")
                model.setdefault("boyRole", snapshot["boyRole"] if snapshot["identityKnown"] else suggestion)
            elif kind in ("avatar", "outfit"):
                if (kind == "outfit" or "boyRole" in model) and (body["avatar"] % 2 == 0) != (role == snapshot["boyRole"]):
                    raise HomeError()
                if kind == "outfit" and "bodyAvatar" in body:
                    model.setdefault("bodyChoices", {})[role] = {"body": body["bodyAvatar"], "legacy": body["avatar"]}
                elif body["avatar"] != snapshot["avatars"][role]:
                    model.get("bodyChoices", {}).pop(role, None)
                model.setdefault("avatars", {})[role] = body["avatar"]
                if kind == "outfit":
                    if "features" in body:
                        model.setdefault("features", {})[role] = body["features"]
                    if separates:
                        garments = {**body["garments"], "dress": "default"}
                        # The first separates client normalizes unknown IDs to
                        # default, even when saving just a hat or a hairstyle.
                        if body.get("collection") != 2:
                            for slot, pieces in NEW_PIECES.items():
                                if garments[slot] == "default" and wearing[slot] in pieces:
                                    garments[slot] = wearing[slot]
                    elif "garments" in body:
                        garments = merge_legacy_wardrobe(body["garments"], stored_garments, wearing)
                    else:
                        garments = apply_legacy_outfit(stored_garments, outfit)
                    garments = remove_retired_pieces(garments)
                    model.setdefault("garments", {})[role] = garments
                    model.setdefault("outfits", {})[role] = project_garments(garments)
            elif kind == "water":
                if not snapshot["wateredToday"]:
                    model["care"][role] = snapshot["today"]
                    model["careTotal"] += 1
            elif kind == "wave":
                if not expanded and place == "bedroom" and model["positions"][role] == "terrace":
                    place = "terrace"
                if model["positions"][role] != place or not valid_id(body.get("id")):
                    raise HomeError()
                waves = model.setdefault("waves", {})
                if waves.get(role, {}).get("id") != body["id"]:
                    waves[role] = {"id": body["id"], "place": place,
                                   "at": datetime.now(timezone.utc).isoformat(timespec="milliseconds")}
            elif kind == "invite":
                current = model.get("invite")
                if body.get("accept") is True:
                    if (not current or current["by"] == role or current["id"] != body["id"]
                            or place != current["place"] or model["positions"][role] != place
                            or datetime.now(timezone.utc) - datetime.fromisoformat(current["at"]) >= timedelta(minutes=15)):
                        raise HomeError("house_invitation_changed")
                    current.setdefault("acceptedAt", utc_stamp())
                elif not current or current["id"] != body["id"]:
                    if db.execute("SELECT 1 FROM home_relay_history WHERE room_id=? AND kind='invite' AND task_id=?",
                                  (room, body["id"])).fetchone():
                        raise HomeError("house_invitation_changed")
                    if current:
                        db.execute("""INSERT OR IGNORE INTO home_relay_history(room_id,kind,task_id,record)
                                      VALUES(?,'invite',?,?)""", (room, current["id"], "{}"))
                    model["invite"] = {
                        "id": body["id"], "by": role, "place": place,
                        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    }
            if kind in ("layout", "furnish") and place in model.get("decor", {}):
                # A previous client edited grid slots. Keep precise placements it didn't touch.
                decor = model["decor"][place]
                for key, item in model["furniture"][place].items():
                    flipped = model.get("flips", {}).get(place, {}).get(key, False)
                    if item != snapshot["furniture"][place].get(key):
                        if item:
                            decor[key] = [item[0],78+113*item[1],82+102*item[2],flipped]
                        else:
                            decor.pop(key, None)
                    elif key in decor:
                        decor[key][3] = flipped
            if kind in ("layout", "furnish", "arrange"):
                current_layout = placements(model, place, DEFAULT_FURNITURE)
                for slot, item in current_layout.items():
                    spec = PIECES[item[0]]
                    if place not in spec["rooms"]:
                        raise HomeError("house_geometry_room")
                    if (expanded != 3 and "legacy" in spec
                            and not (untouched_garden and slot == "accent" and item == old_layout.get(slot))):
                        raise HomeError()
                active = model.get("devices", {}).get(place, {})
                for slot in list(active):
                    if current_layout.get(slot, [None])[0] != active[slot]["item"]:
                        del active[slot]
                pet = model.get("kitten")
                if (pet and pet["place"] == place and pet.get("slot") is not None
                        and current_layout.get(pet["slot"], [None])[0] != "catbed"):
                    pet.update(slot=None, trick="stretch", serial=pet["serial"] + 1,
                               at=round(time.time()*1000))
                violation = first_regression(place, old_layout, current_layout)
                if violation:
                    raise HomeError("house_geometry_" + violation)
                new_seats = self._seats(model, place)
                for resident, actor in model.get("actors", {}).items():
                    if model["positions"].get(resident) != place or actor["pose"] not in ("sit", "sleep"):
                        continue
                    key = actor.get("seat")
                    changed = old_seats.get(key) != new_seats.get(key) if key else old_seats != new_seats
                    if changed:
                        actor.pop("seat", None)
                        actor["pose"] = "idle"
            # Keep a separate start time for every occupied swing so a second
            # person sitting down does not restart the pendulum for the first.
            if kind in ("move", "walk", "arrange", "furnish", "layout"):
                active_swings = {}
                for member_role, actor in model.get("actors", {}).items():
                    if actor.get("pose") != "sit" or "seat" not in actor:
                        continue
                    room_id = model["positions"].get(member_role)
                    seat = actor["seat"]
                    if room_id and self._seats(model, room_id).get(seat, (None,))[0] in ("swing", "armchair"):
                        start = model.get("swings", {}).get(room_id, {}).get(seat)
                        active_swings.setdefault(room_id, {})[seat] = start or round(time.time()*1000)
                if active_swings:
                    model["swings"] = active_swings
                else:
                    model.pop("swings", None)
            updated = json.dumps(model, sort_keys=True)
            if mutated or before != updated:
                db.execute(
                    """INSERT INTO little_homes(room_id, revision, model) VALUES(?, 1, ?)
                       ON CONFLICT(room_id) DO UPDATE SET revision=revision+1, model=excluded.model""",
                    (room, updated)
                )
            view = self._view(db, room, role)[1]
        with self.changed:
            if mutated or before != updated:
                self.changed.notify_all()
            return {**self._scene_view(view, expanded, separates), "online": self._live(room)}
