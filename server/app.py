import argparse
import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
import uuid
from contextlib import closing
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Condition
from urllib.parse import parse_qs, urlsplit


API_ROOT = "/heart-note/api"
MESSAGE_LIMIT = 100
BODY_LIMIT = 4096
INVITE_LIFETIME = 48 * 60 * 60
INVITE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
INVITE_PATTERN = re.compile(r"[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{10}")
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")
MESSAGE_KINDS = {"miss", "hug", "goodnight", "home", "note"}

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


class ApiError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


def token_hash(token):
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def serialize_message(row, member_id):
    return {
        "id": row["client_id"],
        "seq": row["seq"],
        "kind": row["kind"],
        "text": row["text"],
        "at": row["at"],
        "mine": row["sender_id"] == member_id,
    }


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
    if not isinstance(text, str) or len(text) > 160:
        raise ApiError(400, "invalid_message")
    try:
        text.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise ApiError(400, "invalid_message") from exc
    text = text.strip()
    if kind == "note" and not text:
        raise ApiError(400, "invalid_message")
    return client_id, kind, text


class Store:
    def __init__(self, path):
        self.path = path
        self.updated = Condition()
        with closing(self.connect()) as db:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript(SCHEMA)

    def connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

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

    def authenticate(self, token):
        if not TOKEN_PATTERN.fullmatch(token):
            raise ApiError(401, "unauthorized")
        with closing(self.connect()) as db:
            member = db.execute(
                "SELECT id, room_id FROM members WHERE token_hash = ?", (token_hash(token),)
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
                return {"invite": None, "paired": True}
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
        return {"invite": invite, "paired": False}

    def post_message(self, member, body):
        client_id, kind, text = message_fields(body)
        room_id = member["room_id"]
        member_id = member["id"]
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            previous = db.execute(
                "SELECT * FROM messages WHERE room_id = ? AND sender_id = ? AND client_id = ?",
                (room_id, member_id, client_id),
            ).fetchone()
            if previous is not None:
                if previous["kind"] != kind or previous["text"] != text:
                    raise ApiError(409, "message_conflict")
                return {"message": serialize_message(previous, member_id)}
            seq = db.execute(
                "SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE room_id = ?", (room_id,)
            ).fetchone()[0]
            at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            db.execute(
                "INSERT INTO messages (room_id, seq, sender_id, client_id, kind, text, at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (room_id, seq, member_id, client_id, kind, text, at),
            )
        with self.updated:
            self.updated.notify_all()
        return {"message": {"id": client_id, "seq": seq, "kind": kind, "text": text, "at": at, "mine": True}}

    def read_messages(self, member, after):
        room_id = member["room_id"]
        with closing(self.connect()) as db:
            if after is None:
                rows = db.execute(
                    "SELECT * FROM messages WHERE room_id = ? ORDER BY seq DESC LIMIT ?",
                    (room_id, MESSAGE_LIMIT),
                ).fetchall()
                rows.reverse()
            else:
                rows = db.execute(
                    "SELECT * FROM messages WHERE room_id = ? AND seq > ? ORDER BY seq LIMIT ?",
                    (room_id, after, MESSAGE_LIMIT),
                ).fetchall()
        return [serialize_message(row, member["id"]) for row in rows]

    def messages(self, member, after, wait):
        if after is None or not wait:
            return {"messages": self.read_messages(member, after)}
        deadline = time.monotonic() + wait
        with self.updated:
            while True:
                messages = self.read_messages(member, after)
                remaining = deadline - time.monotonic()
                if messages or remaining <= 0:
                    return {"messages": messages}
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
        try:
            result = self.dispatch()
            self.send_json(200, result)
        except ApiError as exc:
            self.send_json(exc.status, {"error": exc.code})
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
        if self.command == "POST":
            if path == "/rooms":
                self.read_json()
                return store.create_room()
            if path == "/join":
                return store.join_room(self.read_json().get("invite"))
            if path == "/messages":
                return store.post_message(self.member(), self.read_json())
        if self.command == "GET":
            if path == "/room":
                return store.room(self.member())
            if path == "/messages":
                member = self.member()
                query = parse_qs(route.query, keep_blank_values=True, max_num_fields=8)
                after = self.query_integer(query, "after", None, (1 << 63) - 1)
                wait = self.query_integer(query, "wait", 0, 25, clamp=True) if after is not None else 0
                return store.messages(member, after, wait)
        if path in {"/rooms", "/join", "/room", "/messages", "/healthz"}:
            raise ApiError(405, "method_not_allowed")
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

    def member(self):
        parts = self.headers.get("Authorization", "").split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            raise ApiError(401, "unauthorized")
        return self.server.store.authenticate(parts[1])

    def read_json(self):
        content_length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,10}", content_length):
            raise ApiError(400, "invalid_request")
        size = int(content_length)
        if size > BODY_LIMIT:
            raise ApiError(413, "body_too_large")
        try:
            data = json.loads(self.rfile.read(size).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError, RecursionError, TimeoutError) as exc:
            raise ApiError(400, "invalid_request") from exc
        if not isinstance(data, dict):
            raise ApiError(400, "invalid_request")
        return data

    def send_json(self, status, data):
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if getattr(self, "command", None) != "HEAD":
            self.wfile.write(payload)


def main():
    parser = argparse.ArgumentParser(description="Private Heart Note message relay")
    parser.add_argument("--host", default=os.getenv("HEART_NOTE_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=os.getenv("HEART_NOTE_PORT", "8317"))
    parser.add_argument("--db", type=Path, default=os.getenv("HEART_NOTE_DB", "heart-note.sqlite3"))
    args = parser.parse_args()
    if args.host != "127.0.0.1":
        parser.error("the server must be bound to 127.0.0.1")
    os.umask(0o077)
    args.db.parent.mkdir(parents=True, exist_ok=True)
    with Server((args.host, args.port), Store(args.db)) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
