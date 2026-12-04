import json
import re
from contextlib import closing
from datetime import datetime, timedelta, timezone

ROOMS = ("bedroom", "kitchen", "living", "balcony")
FURNITURE = {
    "seat": ("loveseat", "armchair", "bed", "daybed"),
    "table": ("coffee", "dining", "desk", "range"),
    "accent": ("lamp", "plant", "flowers", "bookcase"),
}
DEFAULT_FURNITURE = {
    "bedroom": {"seat": ["bed", 0, 1], "table": ["desk", 1, 0], "accent": ["lamp", 0, 2]},
    "kitchen": {"table": ["range", 1, 0], "accent": ["flowers", 0, 2]},
    "living": {"seat": ["loveseat", 0, 1], "table": ["coffee", 2, 1], "accent": ["bookcase", 0, 0]},
    "balcony": {"seat": ["armchair", 0, 1], "table": ["dining", 1, 0], "accent": ["plant", 0, 0]},
}
SHANGHAI = timezone(timedelta(hours=8))
SCHEMA = """
CREATE TABLE IF NOT EXISTS little_homes (
    room_id INTEGER PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL DEFAULT 0,
    model TEXT NOT NULL
);
"""


class HomeError(Exception):
    pass


class LittleHomes:
    def __init__(self, connect):
        self.connect = connect
        with closing(connect()) as db:
            db.executescript(SCHEMA)

    def _role(self, db, member, room):
        row = db.execute("SELECT role FROM members WHERE id=? AND room_id=?", (member, room)).fetchone()
        if row is None:
            raise HomeError()
        return str(row["role"])

    def _view(self, db, room, role):
        row = db.execute("SELECT model,revision FROM little_homes WHERE room_id=?", (room,)).fetchone()
        model = (json.loads(row["model"]) if row is not None else
                 {"lights": {}, "positions": {"1": "living", "2": "bedroom"}, "care": {}, "careTotal": 0})
        today = datetime.now(SHANGHAI).date().isoformat()
        furniture = {place: {**DEFAULT_FURNITURE[place], **model.get("furniture", {}).get(place, {})} for place in ROOMS}
        return model, {
            "revision": row["revision"] if row is not None else 0, "role": role,
            "today": today, "wateredToday": model["care"].get(role) == today,
            "paired": db.execute("SELECT COUNT(*) FROM members WHERE room_id=?", (room,)).fetchone()[0] == 2,
            "lights": model["lights"], "furniture": furniture, "positions": model["positions"],
            "avatars": {"1": 0, "2": 1, **model.get("avatars", {})},
            "careTotal": model["careTotal"], "invite": model.get("invite"),
        }

    def get(self, member):
        room = member["room_id"]
        with closing(self.connect()) as db:
            return self._view(db, room, self._role(db, member["id"], room))[1]

    def change(self, member, body):
        kind = body.get("action")
        place = body.get("place")
        if kind not in ("move", "light", "furnish", "avatar", "water", "invite"):
            raise HomeError()
        if kind in ("move", "light", "furnish", "invite") and place not in ROOMS:
            raise HomeError()
        if kind == "light" and type(body.get("on")) is not bool:
            raise HomeError()
        if kind == "furnish":
            slot = body.get("slot")
            if not isinstance(slot, str) or slot not in FURNITURE or body.get("item") not in FURNITURE[slot] + (None,):
                raise HomeError()
            if any(type(body.get(axis)) is not int or not 0 <= body[axis] <= 2 for axis in ("x", "y")):
                raise HomeError()
        if kind == "avatar" and (type(body.get("avatar")) is not int or not 0 <= body["avatar"] < 6):
            raise HomeError()
        if kind == "invite" and (not isinstance(body.get("id"), str) or not re.fullmatch("[a-f0-9-]{36}", body["id"])):
            raise HomeError()
        room = member["room_id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            role = self._role(db, member["id"], room)
            model, snapshot = self._view(db, room, role)
            before = json.dumps(model, sort_keys=True)
            if kind == "move":
                model["positions"][role] = place
            elif kind == "light":
                model["lights"][place] = body["on"]
            elif kind == "furnish":
                if body.get("item") and any(
                    key != slot and piece and piece[1:] == [body["x"], body["y"]]
                    for key, piece in snapshot["furniture"][place].items()
                ):
                    raise HomeError("house_cell_occupied")
                chosen = model.setdefault("furniture", {}).setdefault(place, {})
                chosen[slot] = [body["item"], body["x"], body["y"]] if body.get("item") else None
            elif kind == "avatar":
                model.setdefault("avatars", {})[role] = body["avatar"]
            elif kind == "water":
                if not snapshot["wateredToday"]:
                    model["care"][role] = snapshot["today"]
                    model["careTotal"] += 1
            elif kind == "invite":
                current = model.get("invite")
                if not current or current["id"] != body["id"]:
                    model["invite"] = {
                        "id": body["id"], "by": role, "place": place,
                        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    }
            updated = json.dumps(model, sort_keys=True)
            if before != updated:
                db.execute(
                    """INSERT INTO little_homes(room_id, revision, model) VALUES(?, 1, ?)
                       ON CONFLICT(room_id) DO UPDATE SET revision=revision+1, model=excluded.model""",
                    (room, updated)
                )
            return self._view(db, room, role)[1]
