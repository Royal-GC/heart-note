import argparse
import base64
import binascii
import hashlib
import json
import os
import re
import secrets
import shutil
import sqlite3
import time
import uuid
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Condition, Thread
from typing import NamedTuple
from urllib.parse import parse_qs, urlsplit

from heart_home import HomeError, LittleHomes


API_ROOT = "/heart-note/api"
MESSAGE_LIMIT = 100
MESSAGE_PAGE_MAX_BYTES = 235 * 1024
MESSAGE_PAGE_ENVELOPE_BYTES = 256
BODY_LIMIT = 16 * 1024
PHOTO_LIMIT = 3 * 1024 * 1024
# JSON encoders may escape '/' as '\/'. Bound the wire representation
# separately from the decoded 3 MiB limit, as for the widget cover.
PHOTO_BODY_LIMIT = (8 * ((PHOTO_LIMIT + 2) // 3)) + 2048
# Separate room budgets. Six daily check-ins can exhaust 50 MiB in weeks,
# and archived meals are deliberately read-only. Keep space for the service
# and SQLite's WAL even if several pairs grow at the same time.
PHOTO_ROOM_QUOTA = 256 * 1024 * 1024
MEAL_ROOM_QUOTA = 2 * 1024 * 1024 * 1024
PHOTO_DISK_RESERVE = 1024 * 1024 * 1024
MEAL_DAY_LIMIT = 30
MEAL_SLOTS = {"breakfast", "lunch", "dinner"}
VOICE_LIMIT = 2 * 1024 * 1024
VOICE_BODY_LIMIT = (4 * ((VOICE_LIMIT + 2) // 3)) + 2048
VOICE_ROOM_QUOTA = 25 * 1024 * 1024
RETRACTION_PAGE_LIMIT = 200
SQLITE_MAX_INTEGER = (1 << 63) - 1
TYPING_TTL = 5.5
QUICK_LIFETIME = 24 * 60 * 60
QUICK_NOTES = {'在干嘛', '工作中', '晚安啦'}
SHANGHAI_TIME = timezone(timedelta(hours=8))
INVITE_LIFETIME = 48 * 60 * 60
INVITE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
INVITE_PATTERN = re.compile(r"[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{10}")
# Recovery grants are issued locally by the operator. They never share
# the ten-character invitation namespace, even for an expired/full room.
RECOVERY_PATTERN = re.compile(r"[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{26}")
RECOVERY_LIFETIME = 60 * 60
WIDGET_BEARER = re.compile(r"hw1_[a-f0-9]{64}")
WIDGET_ID = re.compile(r"[a-f0-9]{64}")
WIDGET_IDLE = 90 * 86400
WIDGET_COVER_LIMIT = 150 * 1024
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")
MESSAGE_KINDS = {"miss", "hug", "goodnight", "home", "note"}
PHOTO_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
VOICE_MIME_TYPES = {"audio/mp4", "audio/webm", "audio/ogg"}
ATTACHMENT_TABLES = {"photo": "photos", "voice": "voices"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY,
    invite TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY,
    room_id INTEGER NOT NULL REFERENCES rooms(id),
    role INTEGER NOT NULL CHECK(role IN (1, 2)),
    token_hash TEXT NOT NULL UNIQUE,
    UNIQUE(room_id, role)
);
CREATE TABLE IF NOT EXISTS recovery_grants (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    owner_hash TEXT NOT NULL,
    code_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recovered_sessions (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    owner_hash TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS widget_devices (
    device TEXT PRIMARY KEY,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    session_hash TEXT NOT NULL,
    created INTEGER NOT NULL,
    last_read INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS member_widgets ON widget_devices(member_id);
CREATE TABLE IF NOT EXISTS widget_covers (
    room_id INTEGER PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
    digest TEXT NOT NULL, jpeg BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS last_expired_miss (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS member_locations (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    lat REAL NOT NULL, lon REAL NOT NULL, accuracy REAL NOT NULL, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    room_id INTEGER NOT NULL REFERENCES rooms(id),
    seq INTEGER NOT NULL,
    sender_id INTEGER NOT NULL REFERENCES members(id),
    client_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    at TEXT NOT NULL,
    PRIMARY KEY(room_id, seq),
    UNIQUE(room_id, sender_id, client_id)
);
"""

CHAT_COLUMNS = {
    "widget_devices": {"cards": "INTEGER NOT NULL DEFAULT 0"},
    "rooms": {"state_version": "INTEGER NOT NULL DEFAULT 0", "anniversary": "TEXT",
              "retraction_version": "INTEGER NOT NULL DEFAULT 0"},
    "members": {"read_seq": "INTEGER NOT NULL DEFAULT 0", "typing_until": "REAL NOT NULL DEFAULT 0"},
    "messages": {"reply_to": "INTEGER", "retract_version": "INTEGER NOT NULL DEFAULT 0",
                 "quick_expires_at": "REAL", "voice_read_version": "INTEGER NOT NULL DEFAULT 0"},
}

PHOTO_SCHEMA = """
CREATE TABLE IF NOT EXISTS photos (
    room_id INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    id TEXT NOT NULL,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    data BLOB NOT NULL,
    PRIMARY KEY(room_id, seq),
    UNIQUE(room_id, id),
    FOREIGN KEY(room_id, seq) REFERENCES messages(room_id, seq) ON DELETE CASCADE
)
"""

VOICE_SCHEMA = """
CREATE TABLE IF NOT EXISTS voices (
    room_id INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    id TEXT NOT NULL,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    data BLOB NOT NULL,
    duration_ms INTEGER NOT NULL,
    PRIMARY KEY(room_id, seq),
    UNIQUE(room_id, id),
    FOREIGN KEY(room_id, seq) REFERENCES messages(room_id, seq) ON DELETE CASCADE
)
"""

MEAL_SCHEMA = """
CREATE TABLE IF NOT EXISTS meal_entries (
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    sender_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    meal_day TEXT NOT NULL,
    slot TEXT NOT NULL CHECK(slot IN ('breakfast', 'lunch', 'dinner')),
    logged_at TEXT NOT NULL,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    data BLOB NOT NULL,
    replaced_id TEXT,
    removed INTEGER NOT NULL DEFAULT 0 CHECK(removed IN (0, 1)),
    PRIMARY KEY(room_id, id)
)
"""

MESSAGE_QUERY = """
SELECT message.*, original.seq AS reply_seq, original.kind AS reply_kind,
       original.text AS reply_text, original.sender_id AS reply_sender_id,
       photo.id AS photo_id, photo.mime AS photo_mime, photo.bytes AS photo_bytes,
       voice.id AS voice_id, voice.mime AS voice_mime, voice.bytes AS voice_bytes, voice.duration_ms AS voice_duration
FROM messages AS message
LEFT JOIN messages AS original ON original.room_id = message.room_id AND original.seq = message.reply_to
LEFT JOIN photos AS photo ON photo.room_id = message.room_id AND photo.seq = message.seq AND photo.bytes > 0
LEFT JOIN voices AS voice ON voice.room_id = message.room_id AND voice.seq = message.seq AND voice.bytes > 0
"""


class ApiError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


class AttachmentPayload(NamedTuple):
    mime: str
    data: bytes


class Attachment(NamedTuple):
    mime: str
    data: bytes
    duration_ms: int | None = None


def token_hash(token):
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def issue_recovery(db, room_id, member_id, role):
    """Operator only. Caller verifies ownership and holds an immediate transaction."""
    if not db.in_transaction:
        raise ValueError("Recovery requires a transaction")
    row = db.execute(
        """SELECT token_hash FROM members WHERE id=? AND room_id=? AND role=?
           AND (SELECT COUNT(*) FROM members WHERE room_id=?)=2""",
        (member_id, room_id, role, room_id),
    ).fetchone()
    if row is None:
        raise ValueError("Expected an existing member of a paired mailbox")
    now = int(time.time())
    code = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(26))
    db.execute("DELETE FROM recovery_grants WHERE expires_at<=? OR member_id=?", (now, member_id))
    db.execute("INSERT INTO recovery_grants(member_id,owner_hash,code_hash,expires_at) VALUES (?,?,?,?)",
               (member_id, row[0], token_hash(code), now + RECOVERY_LIFETIME))
    return code, now + RECOVERY_LIFETIME


def encode_json(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def meal_now():
    return datetime.now(timezone.utc)


def shanghai_day(instant):
    return instant.astimezone(SHANGHAI_TIME).date().isoformat()


def serialize_meal(row, member_id):
    return {
        "id": row["id"],
        "date": row["meal_day"],
        "meal": row["slot"],
        "at": row["logged_at"],
        "mine": row["sender_id"] == member_id,
        "photo": {"id": row["id"], "mime": row["mime"], "bytes": row["bytes"],
                  "url": f"{API_ROOT}/meals/photos/{row['id']}"},
    }


def serialize_message(row, member_id):
    message = {
        "id": row["client_id"],
        "seq": row["seq"],
        "kind": row["kind"],
        "text": row["text"],
        "at": row["at"],
        "mine": row["sender_id"] == member_id,
    }
    if row["quick_expires_at"] is not None:
        message["expiresAt"] = row["quick_expires_at"]
    if row["reply_seq"] is not None:
        message["reply"] = {
            "seq": row["reply_seq"],
            "kind": row["reply_kind"],
            "text": row["reply_text"],
            "mine": row["reply_sender_id"] == member_id,
        }
    if row["photo_id"] is not None:
        message["photo"] = {"id": row["photo_id"], "mime": row["photo_mime"], "bytes": row["photo_bytes"],
                            "url": f"{API_ROOT}/photos/{row['photo_id']}"}
    if row["voice_id"] is not None:
        message["voiceRead"] = row["voice_read_version"] > 0
        message["voice"] = {"id": row["voice_id"], "mime": row["voice_mime"], "bytes": row["voice_bytes"],
                            "url": f"{API_ROOT}/voices/{row['voice_id']}", "durationMs": row["voice_duration"]}
    return message


def message_fields(body):
    value = body.get("id")
    kind = body.get("kind")
    text = body.get("text", "")
    if not isinstance(value, str) or len(value) != 36:
        raise ApiError(400, "invalid_message")
    try:
        client_id = str(uuid.UUID(value))
    except ValueError as exc:
        raise ApiError(400, "invalid_message") from exc
    if value.lower() != client_id or not isinstance(kind, str) or kind not in MESSAGE_KINDS:
        raise ApiError(400, "invalid_message")
    limit = 1000 if kind == "note" else 160
    if not isinstance(text, str) or len(text) > limit:
        raise ApiError(400, "invalid_message")
    try:
        text.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise ApiError(400, "invalid_message") from exc
    text = text.strip()
    if kind == "note" and not text:
        raise ApiError(400, "invalid_message")
    quick = body.get("quick", False)
    if type(quick) is not bool or (quick and kind != "miss" and (kind != "note" or text not in QUICK_NOTES)):
        raise ApiError(400, "invalid_message")
    return client_id, kind, text, reply_target(body), quick or kind == "miss"


def valid_sequence(value):
    return type(value) is int and 1 <= value <= SQLITE_MAX_INTEGER


def reply_target(body):
    reply_to = body.get("replyTo")
    if reply_to is not None and not valid_sequence(reply_to):
        raise ApiError(400, "invalid_reply")
    return reply_to


def attachment_id(value):
    if not isinstance(value, str) or len(value) != 36:
        return None
    try:
        parsed = uuid.UUID(value)
    except ValueError:
        return None
    if parsed.version != 4 or str(parsed) != value.lower():
        return None
    return str(parsed)


def matches_photo_type(mime, data):
    if mime == "image/jpeg":
        return len(data) >= 12 and data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9")
    if mime == "image/png":
        return (len(data) >= 45 and data.startswith(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
                and data.endswith(b"\0\0\0\0IEND\xaeB`\x82"))
    if mime == "image/webp":
        return (len(data) >= 20 and data.startswith(b"RIFF") and data[8:12] == b"WEBP"
                and data[12:16] in {b"VP8 ", b"VP8L", b"VP8X"}
                and int.from_bytes(data[4:8], "little") == len(data) - 8)
    return len(data) >= 14 and data[:6] in {b"GIF87a", b"GIF89a"} and data.endswith(b";")


def attachment_fields(body, kind, allowed_types, size_limit):
    client_id = attachment_id(body.get("id"))
    mime = body.get("mime")
    encoded = body.get("data")
    if client_id is None or not isinstance(mime, str) or mime not in allowed_types or not isinstance(encoded, str):
        raise ApiError(400, f"invalid_{kind}")
    if len(encoded) > 4 * ((size_limit + 2) // 3):
        raise ApiError(413, f"{kind}_too_large")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ApiError(400, f"invalid_{kind}") from exc
    if len(data) > size_limit:
        raise ApiError(413, f"{kind}_too_large")
    return client_id, mime, data


def photo_upload(body):
    client_id, mime, data = attachment_fields(body, "photo", PHOTO_MIME_TYPES, PHOTO_LIMIT)
    if mime == "image/jpeg":
        data = jpeg_still(data)
    if not matches_photo_type(mime, data):
        raise ApiError(400, "invalid_photo")
    return client_id, mime, data


def photo_fields(body):
    client_id, mime, data = photo_upload(body)
    return client_id, Attachment(mime, data), reply_target(body)


def valid_widget_cover(data):
    """Check the JPEG frame bounds without relying on an encoder's metadata layout."""
    if not matches_photo_type("image/jpeg", data):
        return False
    cursor, components = 2, 0
    while cursor < len(data):
        if data[cursor] != 0xff:
            return False
        # JPEG permits padding bytes before a marker. Read each segment by
        # length, so marker-shaped bytes in EXIF or a thumbnail are ignored.
        while cursor < len(data) and data[cursor] == 0xff:
            cursor += 1
        if cursor + 3 > len(data):
            return False
        marker = data[cursor]
        cursor += 1
        length = int.from_bytes(data[cursor:cursor + 2], "big")
        end = cursor + length
        if length < 2 or end > len(data):
            return False
        if marker in (0xc0, 0xc1, 0xc2):
            if components or length < 11 or data[cursor + 2] != 8:
                return False
            height = int.from_bytes(data[cursor + 3:cursor + 5], "big")
            width = int.from_bytes(data[cursor + 5:cursor + 7], "big")
            components = data[cursor + 7]
            if not (1 <= width <= 1024 and 1 <= height <= 1024):
                return False
            if components not in (1, 3, 4) or length != 8 + 3 * components:
                return False
        elif marker == 0xda:
            if not components or length < 8 or end + 2 >= len(data):
                return False
            count = data[cursor + 2]
            return 1 <= count <= components and length == 6 + 2 * count
        # Photos and ImageIO can add APP13 as well as JFIF, EXIF and ICC.
        # All APP0..APP15 segments are length-prefixed and carry no frame size.
        elif not (0xe0 <= marker <= 0xef or marker in (0xc4, 0xdb, 0xdd, 0xfe)):
            return False
        cursor = end
    return False


def jpeg_still(data):
    """Extract the primary JPEG from an Android motion photo with an appended video."""
    if not data.startswith(b"\xff\xd8\xff") or data.endswith(b"\xff\xd9"):
        return data
    offset = 2
    scanned = False
    while offset + 1 < len(data) and data[offset] == 0xff:
        marker = data[offset + 1]
        offset += 2
        if marker == 0xff:  # Marker fill byte
            offset -= 1
            continue
        if marker == 0xd9:
            return data[:offset] if scanned else data
        if marker in (0x00, 0xd8) or offset + 2 > len(data):
            break
        length = int.from_bytes(data[offset:offset + 2], "big")
        if length < 2 or offset + length > len(data):
            break
        offset += length  # Skip the entire segment, including any embedded EXIF thumbnail.
        if marker == 0xda:
            scanned = True
            # Entropy-coded scans escape FF as FF00 and may contain restart markers.
            end = JPEG_SCAN_BOUNDARY.search(data, offset)
            if end is None:
                break
            offset = end.start()
    return data


JPEG_SCAN_BOUNDARY = re.compile(rb"\xff[^\x00\xd0-\xd7\xff]")


def meal_fields(body):
    slot = body.get("meal")
    replaced_id = body.get("replaceId")
    if not isinstance(slot, str) or slot not in MEAL_SLOTS:
        raise ApiError(400, "invalid_meal")
    if replaced_id is not None:
        replaced_id = attachment_id(replaced_id)
        if replaced_id is None:
            raise ApiError(400, "invalid_meal")
    client_id, mime, data = photo_upload(body)
    if replaced_id == client_id:
        raise ApiError(400, "invalid_meal")
    return client_id, slot, mime, data, replaced_id


def matches_voice_type(mime, data):
    if mime == "audio/mp4":
        if len(data) < 24 or data[4:8] != b"ftyp":
            return False
        brand_end = int.from_bytes(data[:4], "big")
        return 16 <= brand_end <= len(data) - 8 and brand_end % 4 == 0
    if mime == "audio/webm":
        return data.startswith(b"\x1a\x45\xdf\xa3") and b"\x42\x82\x84webm" in data[:128]
    if len(data) < 29 or not data.startswith(b"OggS\0"):
        return False
    header_end = 27 + data[26]
    return data[header_end:].startswith((b"OpusHead", b"\x01vorbis"))


def voice_fields(body):
    duration = body.get("durationMs")
    if type(duration) is not int or not 200 <= duration <= 60_000:
        raise ApiError(400, "invalid_voice")
    client_id, mime, data = attachment_fields(body, "voice", VOICE_MIME_TYPES, VOICE_LIMIT)
    if not matches_voice_type(mime, data):
        raise ApiError(400, "invalid_voice")
    return client_id, Attachment(mime, data, duration), reply_target(body)


def state_fields(body):
    read = body.get("read")
    typing = body.get("typing")
    anniversary = body.get("anniversary")
    if "read" in body and (type(read) is not int or not 0 <= read <= SQLITE_MAX_INTEGER):
        raise ApiError(400, "invalid_state")
    if "typing" in body and type(typing) is not bool:
        raise ApiError(400, "invalid_state")
    if anniversary is not None:
        if not isinstance(anniversary, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", anniversary):
            raise ApiError(400, "invalid_state")
        try:
            value = date.fromisoformat(anniversary)
        except ValueError as exc:
            raise ApiError(400, "invalid_state") from exc
        if value > datetime.now(SHANGHAI_TIME).date():
            raise ApiError(400, "invalid_state")
    return read, typing, anniversary


class Store:
    def __init__(self, path):
        self.path = path
        self.updated = Condition()
        self.push = None
        self.vault = None
        self.apns = None
        with closing(self.connect()) as db, db:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript(SCHEMA)
            db.execute("BEGIN IMMEDIATE")
            for table, definitions in CHAT_COLUMNS.items():
                existing = {column["name"] for column in db.execute(f"PRAGMA table_info({table})")}
                for column, definition in definitions.items():
                    if column not in existing:
                        db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
            db.execute(PHOTO_SCHEMA)
            db.execute(VOICE_SCHEMA)
            db.execute(MEAL_SCHEMA)
            db.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS current_meal_slot "
                "ON meal_entries(room_id, sender_id, meal_day, slot) WHERE removed = 0"
            )
            db.execute(
                "CREATE INDEX IF NOT EXISTS active_meal_days "
                "ON meal_entries(room_id, meal_day DESC) WHERE removed = 0"
            )
            # Sum quota usage from small indexes instead of visiting photo blobs.
            db.execute("CREATE INDEX IF NOT EXISTS meal_usage ON meal_entries(room_id, bytes) WHERE removed = 0")
            db.execute("CREATE INDEX IF NOT EXISTS photo_usage ON photos(room_id, bytes)")
            db.execute("CREATE INDEX IF NOT EXISTS recent_miss ON messages (sender_id, seq DESC) "
                       "WHERE kind='miss' OR (kind='note' AND text='想你了')")
            db.execute("CREATE INDEX IF NOT EXISTS room_retractions ON messages (room_id, retract_version) WHERE retract_version > 0")
            db.execute("CREATE INDEX IF NOT EXISTS room_voice_reads ON messages (room_id, voice_read_version) WHERE voice_read_version > 0")
            db.execute("CREATE INDEX IF NOT EXISTS quick_expiration ON messages (quick_expires_at) WHERE quick_expires_at IS NOT NULL")
            # Unplayed voice notes remain unread even after the chat's read cursor passes them.
            db.execute(
                "CREATE INDEX IF NOT EXISTS unread_voices_by_sender ON messages(room_id, sender_id) "
                "WHERE kind = 'voice' AND voice_read_version = 0"
            )
            db.execute(
                "CREATE INDEX IF NOT EXISTS chat_by_sender_seq ON messages(room_id, sender_id, seq) "
                "WHERE kind NOT IN ('voice', 'retracted')"
            )
        self.home = LittleHomes(self.connect, Path(path).parent / "records")

    def connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("PRAGMA secure_delete = ON")
        return db

    def locations(self, member):
        with closing(self.connect()) as db:
            row = db.execute(
                """SELECT l.lat, l.lon, l.accuracy, l.at
                   FROM members AS m JOIN member_locations AS l ON l.member_id = m.id
                   WHERE m.room_id = ? AND m.id <> ?""", (member["room_id"], member["id"])
            ).fetchone()
        return {"peer": dict(row) if row is not None else None}

    def update_location(self, member, body):
        with closing(self.connect()) as db, db:
            if set(body) == {"sharing"} and body["sharing"] is False:
                db.execute("DELETE FROM member_locations WHERE member_id = ?", (member["id"],))
            else:
                limits = {"lat": (-90, 90), "lon": (-180, 180), "accuracy": (0, 100000)}
                if body.keys() != limits.keys() or any(
                    type(body[name]) not in (int, float) or not low <= body[name] <= high
                    for name, (low, high) in limits.items()
                ):
                    raise ApiError(400, "invalid_location")
                if not self.has_partner(db, member["room_id"]):
                    raise ApiError(409, "not_paired")
                at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
                db.execute(
                    """INSERT INTO member_locations(member_id, lat, lon, accuracy, at)
                       VALUES (?, ?, ?, ?, ?) ON CONFLICT(member_id) DO UPDATE SET
                       lat=excluded.lat, lon=excluded.lon, accuracy=excluded.accuracy, at=excluded.at""",
                    (member["id"], body["lat"], body["lon"], body["accuracy"], at)
                )
        return self.locations(member)

    def new_invite(self, db):
        while True:
            invite = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(10))
            if db.execute("SELECT 1 FROM rooms WHERE invite = ?", (invite,)).fetchone() is None:
                return invite

    def add_member(self, db, room_id, role):
        token = secrets.token_urlsafe(32)
        db.execute(
            "INSERT INTO members (room_id, role, token_hash) VALUES (?, ?, ?)",
            (room_id, role, token_hash(token)),
        )
        return token

    def create_room(self):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            invite = self.new_invite(db)
            room_id = db.execute(
                "INSERT INTO rooms (invite, expires_at) VALUES (?, ?)",
                (invite, int(time.time()) + INVITE_LIFETIME),
            ).lastrowid
            token = self.add_member(db, room_id, 1)
        return {"token": token, "invite": invite}

    def join_room(self, code):
        if not isinstance(code, str) or len(code) > 32 or not code.isascii():
            raise ApiError(400, "invalid_invite")
        invite = re.sub(r"[\s-]", "", code).upper()
        if RECOVERY_PATTERN.fullmatch(invite):
            return self._redeem_recovery(invite)
        if not INVITE_PATTERN.fullmatch(invite):
            raise ApiError(400, "invalid_invite")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            room = db.execute(
                "SELECT id, expires_at FROM rooms WHERE invite = ?", (invite,)
            ).fetchone()
            if room is None:
                raise ApiError(404, "invalid_invite")
            if room["expires_at"] <= int(time.time()):
                raise ApiError(410, "invite_expired")
            if self.has_partner(db, room["id"]):
                raise ApiError(409, "room_full")
            token = self.add_member(db, room["id"], 2)
        return {"token": token}

    def _redeem_recovery(self, code):
        # Keep the canonical member hash intact. Widgets, drafts and private
        # records use it as an identity anchor. Never allocate a third member.
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            now = int(time.time())
            grant = db.execute(
                """SELECT g.member_id, g.owner_hash FROM recovery_grants g
                   JOIN members m ON m.id=g.member_id AND m.token_hash=g.owner_hash
                   WHERE g.code_hash=? AND g.expires_at>?
                   AND EXISTS (SELECT 1 FROM members p WHERE p.room_id=m.room_id AND p.id<>m.id)""",
                (token_hash(code), now),
            ).fetchone()
            if grant is None:
                raise ApiError(404, "invalid_invite")
            token = secrets.token_urlsafe(32)
            db.execute("DELETE FROM recovery_grants WHERE member_id=?", (grant["member_id"],))
            db.execute(
                """INSERT INTO recovered_sessions(member_id,owner_hash,token_hash,created) VALUES (?,?,?,?)
                   ON CONFLICT(member_id) DO UPDATE SET owner_hash=excluded.owner_hash,
                   token_hash=excluded.token_hash, created=excluded.created""",
                (grant["member_id"], grant["owner_hash"], token_hash(token), now),
            )
        return {"token": token}

    def authenticate(self, token):
        if not TOKEN_PATTERN.fullmatch(token):
            raise ApiError(401, "unauthorized")
        with closing(self.connect()) as db:
            digest = token_hash(token)
            member = db.execute(
                """SELECT id, room_id, role FROM members WHERE token_hash=?
                   UNION ALL
                   SELECT m.id, m.room_id, m.role FROM recovered_sessions s
                   JOIN members m ON m.id=s.member_id AND m.token_hash=s.owner_hash
                   WHERE s.token_hash=? LIMIT 1""", (digest, digest)
            ).fetchone()
        if member is None:
            raise ApiError(401, "unauthorized")
        return member

    def has_partner(self, db, room_id):
        return db.execute(
            "SELECT 1 FROM members WHERE room_id = ? AND role = 2", (room_id,)
        ).fetchone() is not None

    def room(self, member):
        room_id = member["room_id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if self.has_partner(db, room_id):
                return {"invite": None, "paired": True, "role": member["role"]}
            room = db.execute(
                "SELECT invite, expires_at FROM rooms WHERE id = ?", (room_id,)
            ).fetchone()
            invite = room["invite"]
            now = int(time.time())
            if room["expires_at"] <= now:
                invite = self.new_invite(db)
                db.execute(
                    "UPDATE rooms SET invite = ?, expires_at = ? WHERE id = ?",
                    (invite, now + INVITE_LIFETIME, room_id),
                )
        return {"invite": invite, "paired": False, "role": member["role"]}

    def post_message(self, member, body):
        client_id, kind, text, reply_to, quick = message_fields(body)
        return self.publish_message(member, client_id, kind, text, reply_to, quick=quick)

    def post_photo(self, member, body):
        client_id, attachment, reply_to = photo_fields(body)
        return self.publish_message(member, client_id, "photo", "照片", reply_to, attachment)

    def post_voice(self, member, body):
        client_id, attachment, reply_to = voice_fields(body)
        return self.publish_message(member, client_id, "voice", "语音", reply_to, attachment)

    def publish_message(self, member, client_id, kind, text, reply_to, attachment=None, *, quick=False):
        room_id = member["room_id"]
        member_id = member["id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            previous = db.execute(
                MESSAGE_QUERY + " WHERE message.room_id = ? AND message.sender_id = ? AND message.client_id = ?",
                (room_id, member_id, client_id),
            ).fetchone()
            if previous is not None:
                if previous["kind"] == "retracted":
                    return {"message": serialize_message(previous, member_id)}
                if (previous["kind"], previous["text"], previous["reply_to"]) != (kind, text, reply_to):
                    raise ApiError(409, "message_conflict")
                if (previous["quick_expires_at"] is not None) != quick:
                    raise ApiError(409, "message_conflict")
                if attachment is not None and not self.same_attachment(db, previous, kind, attachment):
                    raise ApiError(409, "message_conflict")
                return {"message": serialize_message(previous, member_id)}
            if reply_to is not None and db.execute(
                "SELECT 1 FROM messages WHERE room_id = ? AND seq = ?", (room_id, reply_to)
            ).fetchone() is None:
                raise ApiError(400, "invalid_reply")
            seq = db.execute(
                "SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE room_id = ?", (room_id,)
            ).fetchone()[0]
            at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            db.execute(
                "INSERT INTO messages (room_id, seq, sender_id, client_id, kind, text, at, reply_to, quick_expires_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (room_id, seq, member_id, client_id, kind, text, at, reply_to, time.time() + QUICK_LIFETIME if quick else None),
            )
            if attachment is not None:
                self.save_attachment(db, room_id, seq, client_id, kind, attachment)
            self.bump_state_version(db, room_id)
            published = db.execute(
                MESSAGE_QUERY + " WHERE message.room_id = ? AND message.seq = ?", (room_id, seq)
            ).fetchone()
        self.notify_update()
        if self.push is not None:
            self.push.notify(room_id, member_id, seq)
        if self.apns is not None:
            self.apns.notify(room_id, member_id)
        return {"message": serialize_message(published, member_id)}

    def same_attachment(self, db, previous, kind, attachment):
        if previous[f"{kind}_mime"] != attachment.mime:
            return False
        if kind == "voice" and previous["voice_duration"] != attachment.duration_ms:
            return False
        table = ATTACHMENT_TABLES[kind]
        stored = db.execute(
            f"SELECT data FROM {table} WHERE room_id = ? AND seq = ?", (previous["room_id"], previous["seq"])
        ).fetchone()
        return stored is not None and stored[0] == attachment.data

    def check_photo_space(self, size):
        if shutil.disk_usage(Path(self.path).parent).free < PHOTO_DISK_RESERVE + 2 * size:
            raise ApiError(507, "photo_storage_low")

    def save_attachment(self, db, room_id, seq, client_id, kind, attachment):
        table = ATTACHMENT_TABLES[kind]
        if db.execute(f"SELECT 1 FROM {table} WHERE room_id = ? AND id = ?", (room_id, client_id)).fetchone() or db.execute(
            "SELECT 1 FROM messages WHERE room_id = ? AND client_id = ? AND kind = 'retracted'", (room_id, client_id),
        ).fetchone():
            raise ApiError(409, "message_conflict")
        used = db.execute(f"SELECT COALESCE(SUM(bytes), 0) FROM {table} WHERE room_id = ?", (room_id,)).fetchone()[0]
        quota = VOICE_ROOM_QUOTA if kind == "voice" else PHOTO_ROOM_QUOTA
        if used + len(attachment.data) > quota:
            raise ApiError(413, f"{kind}_quota_exceeded")
        if kind == "photo":
            self.check_photo_space(len(attachment.data))
        values = (room_id, seq, client_id, attachment.mime, len(attachment.data), attachment.data)
        if kind == "voice":
            db.execute(
                "INSERT INTO voices (room_id, seq, id, mime, bytes, data, duration_ms) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (*values, attachment.duration_ms),
            )
        else:
            db.execute("INSERT INTO photos (room_id, seq, id, mime, bytes, data) VALUES (?, ?, ?, ?, ?, ?)", values)

    def read_attachment(self, member, value, kind, *, voice_opened=False):
        client_id = attachment_id(value)
        if client_id is None:
            raise ApiError(404, f"{kind}_not_found")
        table = ATTACHMENT_TABLES[kind]
        with closing(self.connect()) as db:
            attachment = db.execute(
                f"SELECT a.mime, a.data, a.seq, m.sender_id, m.voice_read_version FROM {table} AS a "
                "JOIN messages AS m ON m.room_id = a.room_id AND m.seq = a.seq "
                "WHERE a.room_id = ? AND a.id = ? AND a.bytes > 0", (member["room_id"], client_id)
            ).fetchone()
        if attachment is None:
            raise ApiError(404, f"{kind}_not_found")
        if voice_opened and attachment["sender_id"] != member["id"] and not attachment["voice_read_version"]:
            self.mark_voice_read(member, {"seq": attachment["seq"]})
        return AttachmentPayload(attachment["mime"], attachment["data"])

    def list_meals(self, member, before, limit):
        room_id = member["room_id"]
        today = shanghai_day(meal_now())
        with closing(self.connect()) as db, db:
            db.execute("BEGIN")
            first_day = db.execute(
                "SELECT MIN(meal_day) FROM meal_entries WHERE room_id = ? AND removed = 0", (room_id,)
            ).fetchone()[0]
            conditions = "room_id = ? AND removed = 0"
            params = (room_id,)
            if before is not None:
                conditions += " AND meal_day < ?"
                params += (before,)
            days = db.execute(
                f"SELECT DISTINCT meal_day FROM meal_entries WHERE {conditions} ORDER BY meal_day DESC LIMIT ?",
                (*params, limit + 1),
            ).fetchall()
            if not days:
                return {"meals": [], "today": today, "firstDay": first_day, "hasOlder": False, "nextBefore": None}
            dates = [row["meal_day"] for row in days[:limit]]
            placeholders = ",".join("?" for _ in dates)
            meals = db.execute(
                "SELECT id, sender_id, meal_day, slot, logged_at, mime, bytes FROM meal_entries "
                f"WHERE room_id = ? AND removed = 0 AND meal_day IN ({placeholders}) "
                "ORDER BY meal_day DESC, CASE slot WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 ELSE 3 END, logged_at, id",
                (room_id, *dates),
            ).fetchall()
        has_older = len(days) > limit
        return {
            "meals": [serialize_meal(row, member["id"]) for row in meals],
            "today": today,
            "firstDay": first_day,
            "hasOlder": has_older,
            "nextBefore": dates[-1] if has_older else None,
        }

    def widgets(self, member, action="list", body=None):
        """A tap passes only the public digest. The app never sees the extension secret."""
        now = int(time.time())
        owner = member["id"]
        # Existing widget keys stay limited to the original meal/home summary.
        # A signed-in member must confirm the new scope for this exact device.
        grant = action == "link" and isinstance(body, dict) and body.get("cards") is True
        allowed = {"device", "cards"} if grant else {"device"}
        if action != "list" and (not isinstance(body, dict) or set(body) != allowed or
                                 not isinstance(body["device"], str) or not WIDGET_ID.fullmatch(body["device"])):
            raise ApiError(400, "invalid_widget")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN" if action == "list" else "BEGIN IMMEDIATE")
            if not self.has_partner(db, member["room_id"]):
                raise ApiError(403, "not_paired")
            if action == "link":
                device = body["device"]
                db.execute("""DELETE FROM widget_devices WHERE MAX(created,last_read) <= ?
                              OR NOT EXISTS (SELECT 1 FROM members WHERE id=member_id AND token_hash=session_hash)""",
                           (now - WIDGET_IDLE,))
                row = db.execute("SELECT member_id FROM widget_devices WHERE device=?", (device,)).fetchone()
                if row is not None and row[0] != owner:
                    raise ApiError(409, "widget_in_use")
                if row is None:
                    if db.execute("SELECT COUNT(*) FROM widget_devices WHERE member_id=?", (owner,)).fetchone()[0] >= 6:
                        raise ApiError(409, "widget_limit")
                    db.execute("""INSERT INTO widget_devices(device, member_id, session_hash, created)
                                  SELECT ?,id,token_hash,? FROM members WHERE id=?""", (device, now, owner))
                if grant:
                    db.execute("UPDATE widget_devices SET cards=1 WHERE device=? AND member_id=?", (device, owner))
            elif action == "unlink":
                db.execute("DELETE FROM widget_devices WHERE device=? AND member_id=?", (body["device"], owner))
            devices = db.execute("""
                SELECT d.device,d.created,d.last_read AS lastRead,d.cards FROM widget_devices d
                JOIN members m ON d.member_id=m.id AND d.session_hash=m.token_hash
                WHERE d.member_id=? AND MAX(d.created,d.last_read)>? ORDER BY d.created DESC,d.device
            """, (owner, now - WIDGET_IDLE))
            result = []
            for row in devices:
                item = dict(row)
                if item.pop("cards"):
                    item["cards"] = True
                result.append(item)
            return {"devices": result}

    def widget_feed(self, token, *, cards=False, known=None):
        # This authentication path is deliberately separate from full member sessions.
        if not WIDGET_BEARER.fullmatch(token):
            raise ApiError(401, "widget_unlinked")
        device, now = token_hash(token), int(time.time())
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            member = db.execute("""
                SELECT m.id,m.room_id,m.role,d.cards FROM widget_devices d
                JOIN members m ON m.id=d.member_id AND m.token_hash=d.session_hash
                WHERE d.device=? AND MAX(d.created,d.last_read)>?
            """, (device, now - WIDGET_IDLE)).fetchone()
            if member is None:
                raise ApiError(401, "widget_unlinked")
            summary = (self._widget_cards(db, member, known, bool(member["cards"])) if cards
                       else self._widget_summary(db, member))
            db.execute("UPDATE widget_devices SET last_read=? WHERE device=? AND last_read<>?", (now, device, now))
            return summary

    def widget_snapshot(self, member, *, cards=False, known=None):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN")
            if cards:
                return self._widget_cards(db, member, known, True)
            return self._widget_summary(db, member)

    def _widget_cards(self, db, member, known, granted):
        room, owner = member["room_id"], member["id"]
        peer = db.execute("SELECT id FROM members WHERE room_id=? AND id<>?", (room, owner)).fetchone()
        if peer is None:
            raise ApiError(403, "not_paired")
        result = {
            "anniversary": db.execute("SELECT anniversary FROM rooms WHERE id=?", (room,)).fetchone()[0],
            "cards": granted, **self.home.widget_status(db, room, str(member["role"]), cards=granted),
        }
        if not granted:
            # Let an existing anniversary card ask for permission only when
            # a shared photo exists, without returning an image or digest.
            result["coverWaiting"] = db.execute("SELECT 1 FROM widget_covers WHERE room_id=?", (room,)).fetchone() is not None
            return result
        # A normal note with exactly this label has the same heart treatment in chat.
        # Read live messages so a manual recall immediately removes the event.
        miss = db.execute("""
            SELECT seq,at FROM messages WHERE sender_id=? AND room_id=? AND
              (kind='miss' OR (kind='note' AND text='想你了'))
            ORDER BY seq DESC LIMIT 1""", (peer["id"], room)).fetchone()
        previous = db.execute("SELECT seq,at FROM last_expired_miss WHERE member_id=?", (peer["id"],)).fetchone()
        if previous and (not miss or previous["seq"] > miss["seq"]):
            miss = previous
        result["lastMissAt"] = miss["at"] if miss else None
        location = db.execute("SELECT lat,lon,at FROM member_locations WHERE member_id=?", (peer["id"],)).fetchone()
        result["peerLocation"] = ({"lat": round(location["lat"], 3), "lon": round(location["lon"], 3),
                                   "at": location["at"]} if location else None)
        cover = db.execute("SELECT digest FROM widget_covers WHERE room_id=?", (room,)).fetchone()
        if cover:
            result["coverKey"] = cover["digest"]
            if known != cover["digest"]:
                data = db.execute("SELECT jpeg FROM widget_covers WHERE room_id=?", (room,)).fetchone()[0]
                result["coverJPEG"] = base64.b64encode(data).decode("ascii")
        return result

    def read_widget_cover(self, member):
        # Settings only needs the photo, never a location or chat metadata.
        with closing(self.connect()) as db:
            if not self.has_partner(db, member["room_id"]):
                raise ApiError(403, "not_paired")
            image = db.execute("SELECT jpeg FROM widget_covers WHERE room_id=?", (member["room_id"],)).fetchone()
            return {"jpeg": base64.b64encode(image[0]).decode("ascii") if image else None}

    def widget_cover(self, member, body):
        if not isinstance(body, dict) or set(body) != {"jpeg"}:
            raise ApiError(400, "invalid_cover")
        data = None
        if body["jpeg"] is not None:
            if not isinstance(body["jpeg"], str):
                raise ApiError(400, "invalid_cover")
            try:
                data = base64.b64decode(body["jpeg"], validate=True)
            except (ValueError, binascii.Error) as exc:
                raise ApiError(400, "invalid_cover") from exc
            if len(data) > WIDGET_COVER_LIMIT or not valid_widget_cover(data):
                raise ApiError(400, "invalid_cover")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if not self.has_partner(db, member["room_id"]):
                raise ApiError(403, "not_paired")
            if data is None:
                db.execute("DELETE FROM widget_covers WHERE room_id=?", (member["room_id"],))
            else:
                db.execute("""INSERT INTO widget_covers(room_id,digest,jpeg) VALUES (?,?,?)
                              ON CONFLICT(room_id) DO UPDATE SET digest=excluded.digest,jpeg=excluded.jpeg""",
                           (member["room_id"], hashlib.sha256(data).hexdigest(), data))
            return {"hasCover": data is not None}

    def _widget_summary(self, db, member):
        room, sender = member["room_id"], member["id"]
        today = shanghai_day(meal_now())
        if not self.has_partner(db, room):
            raise ApiError(403, "not_paired")
        anniversary = db.execute("SELECT anniversary FROM rooms WHERE id=?", (room,)).fetchone()[0]
        meals = db.execute(
            "SELECT sender_id, slot FROM meal_entries WHERE room_id=? AND meal_day=? AND removed=0",
            (room, today),
        ).fetchall()
        return {
            "anniversary": anniversary, "today": today,
            "myMeals": [row["slot"] for row in meals if row["sender_id"] == sender],
            "peerMeals": [row["slot"] for row in meals if row["sender_id"] != sender],
            **self.home.widget_status(db, room, str(member["role"])),
        }

    def post_meal(self, member, body):
        client_id, slot, mime, data, replaced_id = meal_fields(body)
        expected_day = body.get("expectedDay")
        room_id = member["room_id"]
        member_id = member["id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            existing = db.execute("SELECT * FROM meal_entries WHERE room_id = ? AND id = ?", (room_id, client_id)).fetchone()
            if existing is not None:
                if existing["sender_id"] != member_id or existing["slot"] != slot or existing["replaced_id"] != replaced_id:
                    raise ApiError(409, "meal_conflict")
                if existing["removed"]:
                    raise ApiError(409, "meal_not_current")
                if existing["mime"] != mime or existing["data"] != data:
                    raise ApiError(409, "meal_conflict")
                if expected_day is not None and existing["meal_day"] != expected_day:
                    raise ApiError(409, "meal_day_closed")
                return {"meal": serialize_meal(existing, member_id)}

            instant = meal_now()
            day = shanghai_day(instant)
            if expected_day is not None and expected_day != day:
                raise ApiError(409, "meal_day_closed")
            current = db.execute(
                "SELECT id, bytes FROM meal_entries "
                "WHERE room_id = ? AND sender_id = ? AND meal_day = ? AND slot = ? AND removed = 0",
                (room_id, member_id, day, slot),
            ).fetchone()
            if (current["id"] if current is not None else None) != replaced_id:
                raise ApiError(409, "meal_slot_taken")
            used = db.execute(
                "SELECT COALESCE(SUM(bytes), 0) FROM meal_entries WHERE room_id = ? AND removed = 0", (room_id,)
            ).fetchone()[0]
            occupied = current["bytes"] if current is not None else 0
            if used - occupied + len(data) > MEAL_ROOM_QUOTA:
                raise ApiError(413, "meal_quota_exceeded")
            self.check_photo_space(len(data))
            if current is not None:
                self.discard_meal(db, room_id, current["id"])
            at = instant.isoformat(timespec="milliseconds").replace("+00:00", "Z")
            db.execute(
                "INSERT INTO meal_entries (room_id, id, sender_id, meal_day, slot, logged_at, mime, bytes, data, replaced_id) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (room_id, client_id, member_id, day, slot, at, mime, len(data), data, replaced_id),
            )
            meal = db.execute(
                "SELECT id, sender_id, meal_day, slot, logged_at, mime, bytes FROM meal_entries WHERE room_id = ? AND id = ?",
                (room_id, client_id),
            ).fetchone()
        return {"meal": serialize_meal(meal, member_id)}

    def discard_meal(self, db, room_id, client_id):
        db.execute(
            "UPDATE meal_entries SET removed = 1, mime = '', bytes = 0, data = X'' WHERE room_id = ? AND id = ?",
            (room_id, client_id),
        )

    def remove_meal(self, member, body):
        client_id = attachment_id(body.get("id"))
        if client_id is None:
            raise ApiError(400, "invalid_meal")
        room_id = member["room_id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            meal = db.execute(
                "SELECT sender_id, meal_day, removed FROM meal_entries WHERE room_id = ? AND id = ?", (room_id, client_id)
            ).fetchone()
            if meal is None:
                raise ApiError(404, "meal_not_found")
            if meal["sender_id"] != member["id"]:
                raise ApiError(403, "not_meal_author")
            if not meal["removed"]:
                if meal["meal_day"] != shanghai_day(meal_now()):
                    raise ApiError(409, "meal_day_closed")
                self.discard_meal(db, room_id, client_id)
        return {"removed": True}

    def read_meal_photo(self, member, value):
        client_id = attachment_id(value)
        if client_id is None:
            raise ApiError(404, "meal_not_found")
        with closing(self.connect()) as db:
            meal = db.execute(
                "SELECT mime, data FROM meal_entries WHERE room_id = ? AND id = ? AND removed = 0",
                (member["room_id"], client_id),
            ).fetchone()
        if meal is None:
            raise ApiError(404, "meal_not_found")
        return AttachmentPayload(meal["mime"], meal["data"])

    def retract_message(self, member, body):
        seq = body.get("seq")
        if not valid_sequence(seq):
            raise ApiError(400, "invalid_message")
        room_id = member["room_id"]
        member_id = member["id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            query = MESSAGE_QUERY + " WHERE message.room_id = ? AND message.seq = ?"
            current = db.execute(query, (room_id, seq)).fetchone()
            if current is None:
                raise ApiError(404, "message_not_found")
            if current["sender_id"] != member_id:
                raise ApiError(403, "not_message_author")
            if current["kind"] == "retracted":
                db.execute("DELETE FROM last_expired_miss WHERE member_id=? AND seq=?", (member_id, seq))
                return {"message": serialize_message(current, member_id)}
            self.remove_message_content(db, room_id, seq, current["kind"])
            retracted = db.execute(query, (room_id, seq)).fetchone()
        self.notify_update()
        return {"message": serialize_message(retracted, member_id)}

    def next_message_change(self, db, room_id):
        db.execute(
            "UPDATE rooms SET retraction_version = retraction_version + 1, state_version = state_version + 1 WHERE id = ?",
            (room_id,),
        )
        return db.execute("SELECT retraction_version FROM rooms WHERE id = ?", (room_id,)).fetchone()[0]

    def remove_message_content(self, db, room_id, seq, kind):
        version = self.next_message_change(db, room_id)
        db.execute(
            "UPDATE messages SET kind = 'retracted', text = '', reply_to = NULL, quick_expires_at = NULL, "
            "voice_read_version = 0, retract_version = ? WHERE room_id = ? AND seq = ?",
            (version, room_id, seq),
        )
        if kind in ATTACHMENT_TABLES:
            db.execute(f"DELETE FROM {ATTACHMENT_TABLES[kind]} WHERE room_id = ? AND seq = ?", (room_id, seq))

    def expire_quick_messages(self, now):
        with closing(self.connect()) as db, db:
            deadline = db.execute("SELECT MIN(quick_expires_at) FROM messages WHERE quick_expires_at IS NOT NULL").fetchone()[0]
            if deadline is None or deadline > now:
                return deadline
            db.execute("BEGIN IMMEDIATE")
            due = db.execute(
                "SELECT room_id, seq, kind FROM messages WHERE quick_expires_at <= ? ORDER BY quick_expires_at, seq", (now,),
            ).fetchall()
            for room_id, seq, kind in due:
                if kind == "miss":
                    # Keep only the last timestamp and sequence after automatic
                    # expiry, never the body. Manual recalls do not enter this table.
                    db.execute("""INSERT INTO last_expired_miss(member_id,seq,at)
                                  SELECT sender_id,seq,at FROM messages WHERE room_id=? AND seq=?
                                  ON CONFLICT(member_id) DO UPDATE SET seq=excluded.seq,at=excluded.at
                                  WHERE excluded.seq>last_expired_miss.seq""", (room_id, seq))
                self.remove_message_content(db, room_id, seq, kind)
            deadline = db.execute("SELECT MIN(quick_expires_at) FROM messages WHERE quick_expires_at IS NOT NULL").fetchone()[0]
        if due:
            self.notify_update()
        return deadline

    def expire_quick_loop(self):
        while True:
            with self.updated:
                try:
                    deadline = self.expire_quick_messages(time.time())
                    delay = max(0, deadline - time.time()) if deadline is not None else 60
                except sqlite3.Error:
                    delay = 5
                self.updated.wait(min(delay, 60))

    def mark_voice_read(self, member, body):
        seq = body.get("seq")
        if not valid_sequence(seq):
            raise ApiError(400, "invalid_message")
        room_id = member["room_id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            message = db.execute(
                "SELECT kind, sender_id, voice_read_version FROM messages WHERE room_id = ? AND seq = ?", (room_id, seq),
            ).fetchone()
            if message is None or message["kind"] != "voice":
                raise ApiError(404, "voice_not_found")
            if message["sender_id"] == member["id"]:
                raise ApiError(403, "invalid_state")
            changed = message["voice_read_version"] == 0
            if changed:
                version = self.next_message_change(db, room_id)
                db.execute("UPDATE messages SET voice_read_version = ? WHERE room_id = ? AND seq = ?", (version, room_id, seq))
            state = self.serialize_state(self.room_state_row(db, member), time.time())
        if changed:
            self.notify_update()
        return state

    def retractions(self, member, after):
        room_id = member["room_id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN")
            rows = db.execute(
                """SELECT seq, retract_version AS version, 0 AS voice FROM messages WHERE room_id = ? AND retract_version > 0 AND retract_version > ?
                   UNION ALL
                   SELECT seq, voice_read_version AS version, 1 AS voice FROM messages WHERE room_id = ? AND voice_read_version > 0 AND voice_read_version > ?
                   ORDER BY version LIMIT ?""",
                (room_id, after, room_id, after, RETRACTION_PAGE_LIMIT),
            ).fetchall()
            version = rows[-1]["version"] if rows else db.execute(
                "SELECT retraction_version FROM rooms WHERE id = ?", (room_id,)
            ).fetchone()[0]
        result = {"retractions": [row["seq"] for row in rows if not row["voice"]], "version": version}
        voice_reads = [row["seq"] for row in rows if row["voice"]]
        if voice_reads:
            result["voiceReads"] = voice_reads
        return result

    def read_messages(self, member, after, before=None):
        room_id = member["room_id"]
        with closing(self.connect()) as db:
            if after is None:
                where = "WHERE message.room_id = ?"
                params = (room_id,)
                if before is not None:
                    where += " AND message.seq < ?"
                    params += (before,)
                rows = db.execute(
                    MESSAGE_QUERY + where + " ORDER BY message.seq DESC LIMIT ?",
                    (*params, MESSAGE_LIMIT + 1),
                ).fetchall()
            else:
                rows = db.execute(
                    MESSAGE_QUERY + " WHERE message.room_id = ? AND message.seq > ? ORDER BY message.seq LIMIT ?",
                    (room_id, after, MESSAGE_LIMIT),
                ).fetchall()
        messages = []
        # Reserve response bytes for brackets, room state and older-page metadata.
        used_bytes = MESSAGE_PAGE_ENVELOPE_BYTES
        for row in rows[:MESSAGE_LIMIT]:
            message = serialize_message(row, member["id"])
            used_bytes += len(encode_json(message)) + 1  # Includes the list separator.
            if used_bytes > MESSAGE_PAGE_MAX_BYTES:
                break
            messages.append(message)
        has_older = after is None and len(messages) < len(rows)
        if after is None:
            messages.reverse()
        return messages, has_older

    def notify_update(self):
        with self.updated:
            self.updated.notify_all()

    def room_state_row(self, db, member):
        row = db.execute(
            """
            SELECT room.state_version, room.retraction_version, room.anniversary, self.read_seq AS own_read, COALESCE(peer.read_seq, 0) AS peer_read,
                   COALESCE(peer.typing_until, 0) AS peer_typing_until,
                   (SELECT COUNT(*) FROM messages
                    WHERE room_id = room.id AND sender_id = peer.id
                      AND kind = 'voice' AND voice_read_version = 0)
                   + (SELECT COUNT(*) FROM messages
                      WHERE room_id = room.id AND sender_id = peer.id
                        AND kind NOT IN ('voice', 'retracted') AND seq > self.read_seq) AS unread,
                   (SELECT MIN(typing_until) FROM members
                    WHERE room_id = room.id AND typing_until > 0) AS next_expiry
            FROM rooms AS room
            JOIN members AS self ON self.room_id=room.id AND self.id=?
            LEFT JOIN members AS peer ON peer.room_id = room.id AND peer.id <> self.id
            WHERE room.id = ?
            """,
            (member["id"], member["room_id"]),
        ).fetchone()
        if row is None:
            raise ApiError(401, "unauthorized")
        return row

    def serialize_state(self, row, now):
        return {
            "version": row["state_version"],
            "retractionVersion": row["retraction_version"],
            "peerRead": row["peer_read"], "ownRead": row["own_read"],
            "unread": row["unread"],
            "peerTyping": row["peer_typing_until"] > now,
            "anniversary": row["anniversary"],
        }

    def expire_typing(self, db, room_id, now):
        changed = db.execute(
            "UPDATE members SET typing_until = 0 WHERE room_id = ? AND typing_until > 0 AND typing_until <= ?",
            (room_id, now),
        )
        return changed.rowcount > 0

    def bump_state_version(self, db, room_id):
        db.execute("UPDATE rooms SET state_version = state_version + 1 WHERE id = ?", (room_id,))

    def read_state(self, member):
        room_id = member["room_id"]
        changed = False
        with closing(self.connect()) as db, db:
            row = self.room_state_row(db, member)
            now = time.time()
            if row["next_expiry"] is not None and row["next_expiry"] <= now:
                db.execute("BEGIN IMMEDIATE")
                now = time.time()
                changed = self.expire_typing(db, room_id, now)
                if changed:
                    self.bump_state_version(db, room_id)
                row = self.room_state_row(db, member)
        if changed:
            self.notify_update()
        return self.serialize_state(row, now), row["next_expiry"]

    def post_state(self, member, body):
        read, typing, anniversary = state_fields(body)
        room_id = member["room_id"]
        member_id = member["id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            now = time.time()
            changed = self.expire_typing(db, room_id, now)
            if read is not None:
                latest = db.execute(
                    "SELECT COALESCE(MAX(seq), 0) FROM messages WHERE room_id = ?", (room_id,)
                ).fetchone()[0]
                if read > latest:
                    raise ApiError(400, "invalid_state")
                updated = db.execute(
                    "UPDATE members SET read_seq = ? WHERE id = ? AND read_seq < ?", (read, member_id, read)
                )
                changed = changed or updated.rowcount > 0
            if typing is not None:
                old_expiry = db.execute("SELECT typing_until FROM members WHERE id = ?", (member_id,)).fetchone()[0]
                expires_at = now + TYPING_TTL if typing else 0
                if expires_at != old_expiry:
                    db.execute("UPDATE members SET typing_until = ? WHERE id = ?", (expires_at, member_id))
                changed = changed or typing != (old_expiry > now)
            if "anniversary" in body:
                updated = db.execute(
                    "UPDATE rooms SET anniversary = ? WHERE id = ? AND anniversary IS NOT ?",
                    (anniversary, room_id, anniversary),
                )
                changed = changed or updated.rowcount > 0
            if changed:
                self.bump_state_version(db, room_id)
            row = self.room_state_row(db, member)
        if changed:
            self.notify_update()
        return self.serialize_state(row, now)

    def messages(self, member, after, wait, before=None, known_version=None):
        if after is None or not wait:
            messages, has_older = self.read_messages(member, after, before)
            state, _ = self.read_state(member)
            result = {"messages": messages, "state": state}
            if after is None:
                result["hasOlder"] = has_older
            return result
        deadline = time.monotonic() + wait
        with self.updated:
            while True:
                messages, _ = self.read_messages(member, after)
                remaining = deadline - time.monotonic()
                if messages or remaining <= 0 or known_version is not None:
                    state, expires_at = self.read_state(member)
                    if messages or remaining <= 0 or state["version"] != known_version:
                        return {"messages": messages, "state": state}
                    if expires_at is not None:
                        remaining = min(remaining, max(0, expires_at - time.time()))
                self.updated.wait(remaining)


class Server(ThreadingHTTPServer):
    def __init__(self, address, store):
        self.store = store
        super().__init__(address, Handler)

    def get_request(self):
        request, address = super().get_request()
        request.settimeout(8)
        return request, address

    def handle_error(self, request, address):
        # Unhandled connection errors must not emit client metadata or request data.
        pass


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        self.serve_api()

    def do_POST(self):
        self.serve_api()

    def do_HEAD(self):
        self.serve_api()

    def send_error(self, code, message=None, explain=None):
        error = "method_not_allowed" if code == 501 else "invalid_request"
        self.send_json(405 if code == 501 else code, {"error": error})

    def serve_api(self):
        self.body_started = False
        try:
            result = self.dispatch()
            if isinstance(result, AttachmentPayload):
                self.send_bytes(200, result.mime, result.data, private_resource=True)
            else:
                self.send_json(200, result)
        except ApiError as exc:
            self.discard_rejected_post()
            self.send_json(exc.status, {"error": exc.code})
        except HomeError as exc:
            code = str(exc) or "invalid_home_action"
            result = {"error": code}
            if exc.current is not None:
                result["current"] = exc.current
            conflicts = {"house_cell_occupied", "house_layout_changed", "house_rug_changed", "house_kitchen_busy",
                         "house_flowers_wait", "house_seat_taken", "house_seat_changed", "house_device_changed"}
            self.send_json(409 if code in conflicts else 400, result)
        except ValueError:
            self.send_json(400, {"error": "invalid_request"})
        except sqlite3.Error:
            self.send_json(500, {"error": "internal_error"})

    def dispatch(self):
        route = urlsplit(self.path)
        path = route.path
        if path in {"/healthz", f"{API_ROOT}/healthz"} and self.command in {"GET", "HEAD"}:
            return {"ok": True}
        if not path.startswith(f"{API_ROOT}/"):
            raise ApiError(404, "not_found")
        path = path[len(API_ROOT):]
        store = self.server.store
        if path in ("/widget/cards", "/widget/feed/cards"):
            if self.command != "GET":
                raise ApiError(405, "method_not_allowed")
            if route.query and not re.fullmatch(r"known=[a-f0-9]{64}", route.query):
                raise ApiError(400, "invalid_request")
            known = route.query[6:] or None
            if path == "/widget/feed/cards":
                return store.widget_feed(self.bearer(), cards=True, known=known)
            return store.widget_snapshot(self.member(), cards=True, known=known)
        if path == "/widget/cover":
            if route.query:
                raise ApiError(400, "invalid_request")
            if self.command == "GET":
                return store.read_widget_cover(self.member())
            if self.command != "POST":
                raise ApiError(405, "method_not_allowed")
            # Mobile JSON encoders can escape every slash in a base64 payload.
            # The decoded JPEG is independently bounded by WIDGET_COVER_LIMIT.
            return store.widget_cover(self.member(), self.read_json(8 * WIDGET_COVER_LIMIT // 3 + 256))
        if path in ("/widget/feed", "/widget/devices", "/widget/link", "/widget/unlink"):
            if route.query:
                raise ApiError(400, "invalid_request")
            if path == "/widget/feed" and self.command == "GET":
                return store.widget_feed(self.bearer())
            if path == "/widget/devices" and self.command == "GET":
                return store.widgets(self.member())
            if path in ("/widget/link", "/widget/unlink") and self.command == "POST":
                return store.widgets(self.member(), path.rsplit("/", 1)[1], self.read_json())
            raise ApiError(405, "method_not_allowed")
        if path == "/widget":
            if self.command == "GET":
                return store.widget_snapshot(self.member())
            raise ApiError(405, "method_not_allowed")
        if path == "/location":
            member = self.member()
            if self.command == "GET":
                return store.locations(member)
            if self.command == "POST":
                return store.update_location(member, self.read_json())
            raise ApiError(405, "method_not_allowed")
        if path.startswith("/home/records/"):
            member = self.member()
            if self.command != "GET":
                raise ApiError(405, "method_not_allowed")
            if route.query:
                raise ApiError(404, "not_found")
            if path == "/home/records/playback":
                info = store.home.records.stream_info(store.connect, member)
                if not info:
                    raise ApiError(404, "not_found")
                return info
            piece = re.fullmatch(r"/home/records/([a-f0-9]{24})/(0|[1-9][0-9]?)/(0|[1-9][0-9]{0,2})", path)
            if piece:
                audio = store.home.records.chunk(store.connect, member, piece[1], int(piece[2]), int(piece[3]))
                if not audio:
                    raise ApiError(404, "not_found")
                return AttachmentPayload("audio/mpeg", audio)
            track = re.fullmatch(r"/home/records/(0|[1-9][0-9]?)", path)
            if not track:
                raise ApiError(404, "not_found")
            audio = store.home.records.audio(store.connect, member, int(track[1]))
            if not audio:
                raise ApiError(404, "not_found")
            return AttachmentPayload("audio/mpeg", audio)
        if path == "/home":
            query = parse_qs(route.query, keep_blank_values=True, max_num_fields=5)
            modern = query.get("scene") == ["4"]
            expanded = 3 if modern or query.get("scene") == ["3"] else query.get("scene") == ["2"]
            separates = expanded == 3 and query.get("wardrobe") == ["separates"]
            if self.command == "GET":
                result = store.home.get(self.member(), query.get("live") == ["1"],
                                        self.query_integer(query, "after", -1, SQLITE_MAX_INTEGER),
                                        query.get("online", [""])[0], expanded=expanded, separates=separates)
            elif self.command == "POST":
                result = store.home.change(self.member(), self.read_json(), expanded=expanded, separates=separates)
            else:
                raise ApiError(405, "method_not_allowed")
            # Installed versions through 3.2 unconditionally call .filter on this field.
            # No historical content is loaded, served, or written by either client.
            return result if modern else {**result, "notes": [], "olderNotes": False, "readThrough": {}}
        if path.startswith("/push/"):
            return self.dispatch_push(path, store.push)
        if path == "/vault" or path.startswith("/vault/"):
            return self.dispatch_vault(path, route.query, store.vault)
        if path == "/native-notifications":
            return self.dispatch_native_notifications(store.apns)
        if self.command == "POST":
            if path == "/rooms":
                self.read_json()
                return store.create_room()
            if path == "/join":
                return store.join_room(self.read_json().get("invite"))
            if path == "/messages":
                return store.post_message(self.member(), self.read_json())
            if path == "/messages/retract":
                return store.retract_message(self.member(), self.read_json())
            if path == "/messages/voice-read":
                return store.mark_voice_read(self.member(), self.read_json())
            if path == "/photos":
                return store.post_photo(self.member(), self.read_json(PHOTO_BODY_LIMIT, "photo_too_large"))
            if path == "/voices":
                return store.post_voice(self.member(), self.read_json(VOICE_BODY_LIMIT, "voice_too_large"))
            if path == "/meals":
                return store.post_meal(self.member(), self.read_json(PHOTO_BODY_LIMIT, "photo_too_large"))
            if path == "/meals/remove":
                return store.remove_meal(self.member(), self.read_json())
            if path == "/state":
                return store.post_state(self.member(), self.read_json())
        if path.startswith("/meals/photos/"):
            if self.command in {"GET", "HEAD"}:
                return store.read_meal_photo(self.member(), path.removeprefix("/meals/photos/"))
            raise ApiError(405, "method_not_allowed")
        if path.startswith(("/photos/", "/voices/")):
            if self.command in {"GET", "HEAD"}:
                _, media, media_id = path.split("/", 2)
                return store.read_attachment(self.member(), media_id, media.removesuffix("s"),
                                             voice_opened=media == "voices" and self.command == "GET")
            raise ApiError(405, "method_not_allowed")
        if self.command == "GET":
            if path == "/room":
                return store.room(self.member())
            if path == "/state":
                return store.read_state(self.member())[0]
            if path == "/meals":
                member = self.member()
                query = parse_qs(route.query, keep_blank_values=True, max_num_fields=8)
                before = self.meal_before(query)
                limit = max(1, self.query_integer(query, "limit", MEAL_DAY_LIMIT, MEAL_DAY_LIMIT, clamp=True))
                return store.list_meals(member, before, limit)
            if path == "/retractions":
                member = self.member()
                query = parse_qs(route.query, keep_blank_values=True, max_num_fields=8)
                after = self.query_integer(query, "after", 0, SQLITE_MAX_INTEGER)
                return store.retractions(member, after)
            if path == "/messages":
                member = self.member()
                query = parse_qs(route.query, keep_blank_values=True, max_num_fields=8)
                after = self.query_integer(query, "after", None, SQLITE_MAX_INTEGER)
                before = self.query_integer(query, "before", None, SQLITE_MAX_INTEGER)
                if before is not None and (before < 1 or after is not None):
                    raise ApiError(400, "invalid_request")
                wait = self.query_integer(query, "wait", 0, 25, clamp=True) if after is not None else 0
                known_version = self.query_integer(query, "state", None, SQLITE_MAX_INTEGER)
                return store.messages(member, after, wait, before, known_version)
        if path in {"/rooms", "/join", "/room", "/messages", "/messages/retract", "/messages/voice-read", "/photos", "/voices", "/meals",
                    "/meals/remove", "/retractions", "/state", "/healthz"}:
            raise ApiError(405, "method_not_allowed")
        raise ApiError(404, "not_found")

    def dispatch_vault(self, path, query_string, vault):
        member = self.member()
        if vault is None:
            raise ApiError(503, "vault_storage_unavailable")
        from heart_vault import VaultError

        owner = member["id"]
        try:
            if path == "/vault":
                if self.command == "GET":
                    query = parse_qs(query_string, keep_blank_values=True, max_num_fields=4)
                    return vault.list(owner, self.query_integer(query, "before", SQLITE_MAX_INTEGER, SQLITE_MAX_INTEGER))
                if self.command == "POST":
                    body = self.read_json(PHOTO_BODY_LIMIT, "photo_too_large")
                    photo_id, mime, data = photo_upload(body)
                    return vault.put(owner, photo_id, mime, data)
            if path == "/vault/remove" and self.command == "POST":
                photo_id = attachment_id(self.read_json().get("id"))
                if photo_id is None:
                    raise ApiError(400, "invalid_request")
                return vault.remove(owner, photo_id)
            if path.startswith("/vault/photos/") and self.command in {"GET", "HEAD"}:
                photo_id = attachment_id(path.removeprefix("/vault/photos/"))
                if photo_id is None:
                    raise ApiError(404, "vault_photo_missing")
                mime, data = vault.read(owner, photo_id)
                return AttachmentPayload(mime, data)
        except VaultError as error:
            raise ApiError(error.status, error.code) from error
        raise ApiError(405, "method_not_allowed")

    def dispatch_native_notifications(self, provider):
        member = self.member()
        if provider is None:
            raise ApiError(503, "apns_provider_unconfigured")
        if self.command != "POST":
            raise ApiError(405, "method_not_allowed")
        data = self.read_json()
        if not provider.register(member["id"], data):
            raise ApiError(400, "invalid_device_token")
        return {"enabled": True}

    def meal_before(self, query):
        values = query.get("before")
        if values is None:
            return None
        if len(values) != 1 or re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", values[0]) is None:
            raise ApiError(400, "invalid_request")
        return date.fromisoformat(values[0]).isoformat()

    def dispatch_push(self, path, push):
        if push is None:
            raise ApiError(503, "push_unavailable")
        from heart_push import PushError

        try:
            if self.command == "POST" and path == "/push/check-companion":
                return push.check_companion(self.read_json())
            if self.command == "GET" and path == "/push/status":
                return push.status(self.member())
            if self.command == "POST" and path == "/push/test":
                self.read_json()
                return push.test(self.member())
            if self.command == "GET" and path == "/push/key":
                return {"publicKey": push.public_key}
            if self.command == "POST":
                if path == "/push/subscribe":
                    return push.subscribe(self.member(), self.read_json())
                if path == "/push/link":
                    member = self.member()
                    self.read_json()
                    return push.create_link(member)
                if path == "/push/claim":
                    return push.claim(self.read_json())
                if path == "/push/remove":
                    member = self.member()
                    return push.remove(self.read_json(), member)
                if path == "/push/remove-companion":
                    return push.remove(self.read_json())
        except PushError as error:
            raise ApiError(error.status, error.code) from error
        raise ApiError(404, "not_found")

    def query_integer(self, query, key, default, maximum, clamp=False):
        values = query.get(key)
        if values is None:
            return default
        if len(values) != 1 or re.fullmatch(r"[0-9]{1,19}", values[0]) is None:
            raise ApiError(400, "invalid_request")
        value = int(values[0])
        if clamp:
            return min(maximum, value)
        if value > maximum:
            raise ApiError(400, "invalid_request")
        return value

    def bearer(self):
        parts = self.headers.get("Authorization", "").split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            raise ApiError(401, "unauthorized")
        return parts[1]

    def member(self):
        return self.server.store.authenticate(self.bearer())

    def discard_rejected_post(self):
        # Auth and method checks may finish before the body arrives. Closing
        # with unread bytes can lose the 401/405 response on Windows. Only
        # drain small, bounded requests and never parse rejected payloads.
        if self.command != "POST" or self.body_started:
            return
        value = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,10}", value) or not 0 < int(value) <= 401 * 1024:
            return
        original = self.connection.gettimeout()
        try:
            self.connection.settimeout(0.25)
            self.rfile.read(int(value))
        except OSError:
            pass
        finally:
            self.connection.settimeout(original)

    def read_json(self, limit=BODY_LIMIT, oversized_error="body_too_large"):
        content_length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,10}", content_length):
            raise ApiError(400, "invalid_request")
        size = int(content_length)
        if size > limit:
            raise ApiError(413, oversized_error)
        self.body_started = True
        try:
            data = json.loads(self.rfile.read(size).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError, RecursionError, TimeoutError) as exc:
            raise ApiError(400, "invalid_request") from exc
        if not isinstance(data, dict):
            raise ApiError(400, "invalid_request")
        return data

    def send_json(self, status, data):
        self.send_bytes(status, "application/json; charset=utf-8", encode_json(data))

    def send_bytes(self, status, mime, payload, private_resource=False):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if private_resource:
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        if getattr(self, "command", None) != "HEAD":
            self.wfile.write(payload)


def main():
    parser = argparse.ArgumentParser(description="Private Heart Note message relay")
    parser.add_argument("--host", default=os.getenv("HEART_NOTE_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=os.getenv("HEART_NOTE_PORT", "8317"))
    parser.add_argument("--db", type=Path, default=os.getenv("HEART_NOTE_DB", "heart-note.sqlite3"))
    parser.add_argument("--push-key", type=Path)
    args = parser.parse_args()
    if args.host != "127.0.0.1":
        parser.error("the server must be bound to 127.0.0.1")
    os.umask(0o077)
    args.db.parent.mkdir(parents=True, exist_ok=True)
    store = Store(args.db)
    if args.push_key is not None:
        from heart_push import PushManager

        store.push = PushManager(store, args.push_key)
    if os.environ.get("HEART_OSS_ENDPOINT"):
        from heart_vault import AliyunObjects, PrivateVault, load_key

        store.vault = PrivateVault(store.connect, AliyunObjects(os.environ),
                                   load_key(os.environ.get("HEART_VAULT_KEY", args.db.with_name("vault.key"))),
                                   os.environ.get("HEART_OSS_PREFIX", "heart-note-vault"))
    if os.environ.get("HEART_APNS_P8"):
        from heart_apns import ApplePush

        store.apns = ApplePush(store.connect, os.environ)
    store.expire_quick_messages(time.time())
    Thread(target=store.expire_quick_loop, name="quick-message-expiry", daemon=True).start()
    with Server((args.host, args.port), store) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
