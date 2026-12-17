"""Private, operator-provisioned audio. No client can supply a file name or room ID."""

import hashlib
import hmac
import json
import re
from contextlib import closing


def record_pair(db, room):
    ids = [row[0] for row in db.execute(
        "SELECT token_hash FROM members WHERE room_id=? ORDER BY role", (room,))]
    if len(ids) != 2:
        return None
    return hashlib.sha256(("heart-records-v1/" + "/".join(ids)).encode()).hexdigest()


class PairRecords:
    """A library belongs to one exact pair, including after restoring a different database."""

    def __init__(self, folder):
        self.folder = folder
        self.pair = None
        self.tracks = []
        self.digests = []
        if not folder:
            return
        # Treat incomplete media installations as unavailable. They must not
        # make the message relay or the rest of the home unavailable.
        try:
            pair = (folder / "pair.sha256").read_text("ascii").strip()
            tracks = json.loads((folder / "tracks.json").read_text("utf-8"))
            if not re.fullmatch(r"[0-9a-f]{64}", pair) or not isinstance(tracks, list) or not 1 <= len(tracks) <= 24:
                return
            for i, item in enumerate(tracks):
                if (not isinstance(item, dict) or type(item.get("ms")) is not int or not 1000 <= item["ms"] <= 1800000
                        or any(type(item.get(k)) is not str or not 1 <= len(item[k]) <= 80 for k in ("title", "artist"))
                        or not isinstance(item.get("sha256"), str) or not re.fullmatch(r"[0-9a-f]{64}", item["sha256"])):
                    return
                path = folder / f"{i}.mp3"
                if path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= 16 * 1024 * 1024:
                    return
            self.tracks = [{k: item[k] for k in ("title", "artist", "ms")} for item in tracks]
            self.digests = [item["sha256"] for item in tracks]
            self.pair = pair
        except (OSError, ValueError):
            return

    def catalog(self, db, room):
        if not self.pair:
            return []
        bound = record_pair(db, room)
        return self.tracks if bound and hmac.compare_digest(bound, self.pair) else []

    def audio(self, connect, member, index):
        # The caller has already authenticated this member. Check their room
        # again for every file, even after a client received a catalog.
        with closing(connect()) as db:
            if not 0 <= index < len(self.catalog(db, member["room_id"])):
                return None
        try:
            path = self.folder / f"{index}.mp3"
            if path.is_symlink():
                return None
            data = path.read_bytes()
        except OSError:
            return None
        if not hmac.compare_digest(hashlib.sha256(data).hexdigest(), self.digests[index]):
            return None
        return data
