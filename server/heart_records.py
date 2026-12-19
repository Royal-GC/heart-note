"""Private, operator-provisioned audio. No client can supply a file name or room ID."""

import base64
import binascii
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
        self.playback = None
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
            self.playback = self._playback_index()
        except (OSError, ValueError):
            return

    def _playback_index(self):
        # Optional, independently versioned. An older library or a stale
        # preview in an installed app must never select a different record.
        try:
            parts = self.folder / "slices"
            index = parts / "index.json"
            if parts.is_symlink() or index.is_symlink() or not index.is_file() or index.stat().st_size > 800_000:
                return None
            config = json.loads(index.read_text("ascii"))
            if (not isinstance(config, dict) or config.get("version") != 1
                    or not re.fullmatch(r"[0-9a-f]{24}", config["id"])
                    or len(base64.b64decode(config["key"], validate=True)) != 32
                    or not isinstance(config["tracks"], list) or len(config["tracks"]) != len(self.tracks)):
                return None
            for i, track in enumerate(config["tracks"]):
                if (track["source"] != self.digests[i] or type(track["ms"]) is not int
                        or abs(track["ms"] - self.tracks[i]["ms"]) > 700
                        or not isinstance(track["chunks"], list)
                        or len(track["chunks"]) != (track["ms"]+5759)//5760
                        or not all(re.fullmatch(r"[0-9a-f]{64}", v) for v in track["chunks"])):
                    return None
            return config
        except (OSError, ValueError, TypeError, KeyError, binascii.Error):
            return None

    def _allowed(self, connect, member):
        with closing(connect()) as db:
            return bool(self.catalog(db, member["room_id"]))

    def stream_info(self, connect, member):
        if not self.playback or not self._allowed(connect, member):
            return None
        pack = self.playback
        return {"id": pack["id"], "key": pack["key"], "version": 1,
                "durations": [track["ms"] for track in pack["tracks"]]}

    def chunk(self, connect, member, generation, number, index):
        if (not self.playback or self.playback["id"] != generation
                or not 0 <= number < len(self.tracks) or not self._allowed(connect, member)):
            return None
        chunks = self.playback["tracks"][number]["chunks"]
        if not 0 <= index < len(chunks):
            return None
        path = self.folder / "slices" / f"{number}-{index}.mp3"
        try:
            if path.parent.is_symlink() or path.is_symlink() or not path.is_file():
                return None
            with path.open("rb") as f:
                data = f.read(81985)
        except OSError:
            return None
        if not 0 < len(data) <= 81984 or not hmac.compare_digest(hashlib.sha256(data).hexdigest(), chunks[index]):
            return None
        return data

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
