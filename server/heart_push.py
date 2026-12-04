import base64
import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import struct
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from threading import BoundedSemaphore
from urllib.parse import urlsplit

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


SCHEMA = """
CREATE TABLE IF NOT EXISTS push_devices (
    endpoint TEXT PRIMARY KEY,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    p256dh BLOB NOT NULL,
    auth BLOB NOT NULL,
    removal_hash TEXT,
    updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_devices_member ON push_devices(member_id);
CREATE TABLE IF NOT EXISTS push_test_times (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE, at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS push_links (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL UNIQUE,
    expires INTEGER NOT NULL
);
"""
PROVIDERS = {"fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"}
CODE_PATTERN = re.compile(r"[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}")
B64_PATTERN = re.compile(r"[A-Za-z0-9_-]+={0,2}")


class PushError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


def encode(data):
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def decode(value, size):
    if not isinstance(value, str) or len(value) > (size * 4 + 2) // 3 + 2 or not B64_PATTERN.fullmatch(value):
        raise ValueError("invalid key")
    data = base64.urlsafe_b64decode(value.rstrip("=") + "=" * (-len(value.rstrip("=")) % 4))
    if len(data) != size:
        raise ValueError("invalid key size")
    return data


def digest(value):
    return hashlib.sha256(value.encode("ascii")).hexdigest()


def request_origin(endpoint):
    if not isinstance(endpoint, str) or len(endpoint) > 2048 or not endpoint.isascii():
        raise ValueError("invalid push endpoint")
    if any(ord(char) <= 32 or ord(char) >= 127 or char == "\\" for char in endpoint):
        raise ValueError("invalid push endpoint")
    url = urlsplit(endpoint)
    hostname = url.hostname or ""
    supported = hostname in PROVIDERS or hostname.endswith(".push.apple.com")
    if (not supported or url.scheme != "https" or url.netloc != hostname or not url.path.startswith("/")
            or url.fragment or len(url.path) < 2):
        raise ValueError("unsupported push endpoint")
    return "https://" + hostname


def subscription(body):
    try:
        endpoint = body["endpoint"]
        request_origin(endpoint)
        public = decode(body["keys"]["p256dh"], 65)
        auth = decode(body["keys"]["auth"], 16)
        if public[0] != 4:
            raise ValueError("invalid EC point")
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), public)
    except (ValueError, LookupError, TypeError) as exc:
        raise PushError(400, "invalid_push_subscription") from exc
    return endpoint, public, auth


def point(key):
    return key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def mac(key, data):
    return hmac.digest(key, data, "sha256")


def encrypt(payload, public, auth):
    recipient = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), public)
    sender = ec.generate_private_key(ec.SECP256R1())
    sender_public = point(sender.public_key())
    shared = sender.exchange(ec.ECDH(), recipient)
    key = mac(mac(auth, shared), b"WebPush: info\x00" + public + sender_public + b"\x01")
    salt = secrets.token_bytes(16)
    prk = mac(salt, key)
    aes = mac(prk, b"Content-Encoding: aes128gcm\x00\x01")[:16]
    nonce = mac(prk, b"Content-Encoding: nonce\x00\x01")[:12]
    return salt + struct.pack(">IB", 4096, len(sender_public)) + sender_public + AESGCM(aes).encrypt(nonce, payload + b"\x02", None)


class PushManager:
    def __init__(self, store, key_file):
        self.store = store
        self.network = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        self.workers = ThreadPoolExecutor(max_workers=3, thread_name_prefix="heart-push")
        self.slots = BoundedSemaphore(24)
        if not key_file.exists():
            key = ec.generate_private_key(ec.SECP256R1())
            with key_file.open("xb") as output:
                output.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
        self.private_key = serialization.load_pem_private_key(key_file.read_bytes(), password=None)
        self.public_key = encode(point(self.private_key.public_key()))
        with closing(self.store.connect()) as db:
            db.executescript(SCHEMA)

    def authorization(self, audience):
        header = encode(b'{"typ":"JWT","alg":"ES256"}')
        claims = {"aud": audience, "exp": int(time.time()) + 12 * 60 * 60, "sub": "https://royalgc.fun/heart-note/"}
        body = encode(json.dumps(claims, separators=(",", ":")).encode("utf-8"))
        value = (header + "." + body).encode("ascii")
        r, s = decode_dss_signature(self.private_key.sign(value, ec.ECDSA(hashes.SHA256())))
        return "vapid t=" + value.decode("ascii") + "." + encode(r.to_bytes(32, "big") + s.to_bytes(32, "big")) + ", k=" + self.public_key

    def register(self, db, member_id, values, removal=None):
        endpoint, public, auth = values
        previous = db.execute("SELECT member_id FROM push_devices WHERE endpoint=?", (endpoint,)).fetchone()
        if previous is not None and previous["member_id"] != member_id:
            raise PushError(409, "push_subscription_in_use")
        db.execute(
            """INSERT INTO push_devices(endpoint,member_id,p256dh,auth,removal_hash,updated)
               VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET
               p256dh=excluded.p256dh,auth=excluded.auth,removal_hash=excluded.removal_hash,updated=excluded.updated""",
            (endpoint, member_id, public, auth, removal, int(time.time())),
        )
        db.execute(
            """DELETE FROM push_devices WHERE member_id=? AND endpoint NOT IN
               (SELECT endpoint FROM push_devices WHERE member_id=? ORDER BY updated DESC, rowid DESC LIMIT 4)""",
            (member_id, member_id),
        )

    def subscribe(self, member, body):
        values = subscription(body.get("subscription"))
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            self.register(db, member["id"], values)
        return {"enabled": True}

    def create_link(self, member):
        code = "".join(secrets.choice("23456789ABCDEFGHJKLMNPQRSTUVWXYZ") for _ in range(12))
        expires = int(time.time()) + 600
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM push_links WHERE expires<=?", (int(time.time()),))
            db.execute(
                """INSERT INTO push_links VALUES(?,?,?) ON CONFLICT(member_id) DO UPDATE SET
                   code_hash=excluded.code_hash,expires=excluded.expires""",
                (member["id"], digest(code), expires),
            )
        return {"code": code, "expires": expires}

    def claim(self, body):
        code = body.get("code")
        code = re.sub(r"[\s-]", "", code).upper() if isinstance(code, str) and len(code) <= 24 and code.isascii() else ""
        if not CODE_PATTERN.fullmatch(code):
            raise PushError(400, "invalid_push_code")
        values = subscription(body.get("subscription"))
        key = secrets.token_urlsafe(32)
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            link = db.execute("SELECT member_id FROM push_links WHERE code_hash=? AND expires>?", (digest(code), int(time.time()))).fetchone()
            if link is None:
                raise PushError(404, "invalid_push_code")
            self.register(db, link["member_id"], values, digest(key))
            db.execute("DELETE FROM push_links WHERE member_id=?", (link["member_id"],))
        return {"enabled": True, "removalKey": key}

    def remove(self, body, member=None):
        endpoint = body.get("endpoint")
        try:
            request_origin(endpoint)
        except ValueError as error:
            raise PushError(400, "invalid_push_subscription") from error
        with closing(self.store.connect()) as db, db:
            if member is not None:
                db.execute("DELETE FROM push_devices WHERE endpoint=? AND member_id=?", (endpoint, member["id"]))
            else:
                key = body.get("removalKey")
                if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", key):
                    raise PushError(401, "unauthorized")
                db.execute("DELETE FROM push_devices WHERE endpoint=? AND removal_hash=?", (endpoint, digest(key)))
        return {"enabled": False}

    def check_companion(self, body):
        endpoint, key = body.get("endpoint"), body.get("removalKey")
        if not isinstance(endpoint, str) or not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", key):
            return {"enabled": False}
        with closing(self.store.connect()) as db:
            linked = db.execute("SELECT 1 FROM push_devices WHERE endpoint=? AND removal_hash=?", (endpoint,digest(key))).fetchone()
        return {"enabled": linked is not None}

    def status(self, member):
        with closing(self.store.connect()) as db:
            enabled = db.execute("SELECT 1 FROM push_devices WHERE member_id=? AND removal_hash IS NOT NULL LIMIT 1",
                                 (member["id"],)).fetchone()
        return {"companion": enabled is not None}

    def test(self, member):
        now = int(time.time())
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            recipient = db.execute("""SELECT endpoint,p256dh,auth,1 AS companion FROM push_devices
                                      WHERE member_id=? AND removal_hash IS NOT NULL ORDER BY updated DESC LIMIT 1""",
                                   (member["id"],)).fetchone()
            if recipient is None:
                return {"accepted": False}
            recent = db.execute("SELECT at FROM push_test_times WHERE member_id=?", (member["id"],)).fetchone()
            if recent and now - recent[0] < 30:
                raise PushError(429, "test_too_soon")
            db.execute("INSERT OR REPLACE INTO push_test_times(member_id,at) VALUES(?,?)", (member["id"], now))
        return {"accepted": bool(self.deliver(recipient, test=True))}

    def notify(self, room_id, sender_id, seq):
        if self.slots.acquire(blocking=False):
            self.workers.submit(self.deliver_room, room_id, sender_id)

    def deliver_room(self, room_id, sender_id):
        try:
            with closing(self.store.connect()) as db:
                recipients = db.execute(
                    """SELECT endpoint,p256dh,auth,removal_hash IS NOT NULL AS companion FROM push_devices AS device
                       JOIN members AS member ON member.id=device.member_id
                       WHERE member.room_id=? AND member.id<>?""",
                    (room_id, sender_id),
                ).fetchall()
            for recipient in recipients:
                self.deliver(recipient)
        finally:
            self.slots.release()

    def deliver(self, recipient, test=False):
        endpoint = recipient["endpoint"]
        try:
            origin = request_origin(endpoint)
            fields = {"companion": bool(recipient["companion"])}
            if test:
                fields["test"] = True
            payload = json.dumps(fields).encode("utf-8")
            body = encrypt(payload, recipient["p256dh"], recipient["auth"])
            request = urllib.request.Request(endpoint, data=body, headers={
                "Authorization": self.authorization(origin),
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                "TTL": "7200",
                "Urgency": "high",
                "Topic": "heart-note",
            }, method="POST")
            for attempt in range(2):
                try:
                    with self.network.open(request, timeout=7):
                        return True
                except urllib.error.HTTPError as error:
                    if error.code in (404, 410):
                        with closing(self.store.connect()) as db, db:
                            db.execute("DELETE FROM push_devices WHERE endpoint=? AND p256dh=? AND auth=?", (endpoint, recipient["p256dh"], recipient["auth"]))
                        return
                    if error.code != 429 and error.code < 500:
                        return
                except (OSError, ValueError):
                    pass
                if not attempt:
                    time.sleep(1)
        except (OSError, ValueError, sqlite3.Error):
            return
