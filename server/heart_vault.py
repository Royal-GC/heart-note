import hashlib
import hmac
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener, ProxyHandler

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

LIMIT = 3 * 1024 * 1024
QUOTA = 100 * 1024 * 1024
SCHEMA = """
CREATE TABLE IF NOT EXISTS private_vault (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    at TEXT NOT NULL,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    checksum TEXT NOT NULL,
    object_key TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK (state IN ('pending', 'ready', 'removed')),
    UNIQUE (owner_id, id)
);
CREATE INDEX IF NOT EXISTS vault_owner_active ON private_vault(owner_id, state, seq DESC);
"""


class VaultError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


class AliyunObjects:
    def __init__(self, env):
        endpoint = env["HEART_OSS_ENDPOINT"].removeprefix("https://").rstrip("/")
        match = re.fullmatch(r"oss-([a-z0-9-]+?)(?:-internal)?\.aliyuncs\.com", endpoint)
        bucket = env["HEART_OSS_BUCKET"]
        if not match or not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket):
            raise ValueError("Invalid Heart Note OSS endpoint or bucket")
        self.bucket = bucket
        self.host = f"{bucket}.{endpoint}"
        self.region = env.get("HEART_OSS_REGION", match[1]).removeprefix("oss-")
        self.key_id = env["HEART_OSS_KEY_ID"]
        self.secret = env["HEART_OSS_KEY_SECRET"]
        self.network = build_opener(ProxyHandler({}), NoRedirect())

    def request(self, method, key, data=None):
        time = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        date = time[:8]
        scope = f"{date}/{self.region}/oss/aliyun_v4_request"
        payload = "UNSIGNED-PAYLOAD"
        headers = {"host": self.host, "x-oss-date": time, "x-oss-content-sha256": payload}
        if method == "PUT":
            headers["x-oss-object-acl"] = "private"
            headers["content-type"] = "application/octet-stream"
        canonical_headers = "".join(f"{name}:{headers[name]}\n" for name in sorted(headers))
        canonical = "\n".join([method, quote("/" + self.bucket + "/" + key, safe="/"), "",
                               canonical_headers, "host", payload])
        signed = "\n".join(["OSS4-HMAC-SHA256", time, scope, hashlib.sha256(canonical.encode()).hexdigest()])
        signing_key = ("aliyun_v4" + self.secret).encode()
        for segment in (date, self.region, "oss", "aliyun_v4_request"):
            signing_key = hmac.digest(signing_key, segment.encode(), "sha256")
        signature = hmac.digest(signing_key, signed.encode(), "sha256").hex()
        headers["Authorization"] = ("OSS4-HMAC-SHA256 Credential=" + self.key_id + "/" + scope +
                                    ",AdditionalHeaders=host,Signature=" + signature)
        request = Request("https://" + self.host + "/" + quote(key, safe="/"), data=data, headers=headers, method=method)
        try:
            with self.network.open(request, timeout=13) as response:
                return response.read(LIMIT + 64) if method == "GET" else None
        except HTTPError as error:
            if method == "DELETE" and error.code == 404:
                return None
            raise VaultError(503, "vault_storage_unavailable") from None
        except (TimeoutError, OSError):
            raise VaultError(503, "vault_storage_unavailable") from None

    def put(self, key, data):
        self.request("PUT", key, data)

    def get(self, key):
        return self.request("GET", key)

    def delete(self, key):
        self.request("DELETE", key)


def load_key(path):
    path = Path(path)
    try:
        with opener(path) as output:
            output.write(secrets.token_bytes(32))
            output.flush()
            os.fsync(output.fileno())
    except FileExistsError:
        pass
    value = path.read_bytes()
    if len(value) != 32:
        raise ValueError("Invalid vault key")
    return value


def opener(path):
    return os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb")


class PrivateVault:
    def __init__(self, connect, bucket, key, prefix="heart-note-vault"):
        if not re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9/_-]{0,97}", prefix):
            raise ValueError("Invalid vault prefix")
        self.connect = connect
        self.bucket = bucket
        self.aes = AESGCM(key)
        self.prefix = prefix.rstrip("/")
        self.lock = RLock()
        with closing(connect()) as db:
            db.executescript(SCHEMA)

    def photo(self, row, viewer):
        return {**{key: row[key] for key in ("id", "at", "mime", "bytes", "seq")},
                "url": "/heart-note/api/vault/photos/" + row["id"], "mine": row["owner_id"] == viewer}

    def list(self, owner, before):
        with self.lock, closing(self.connect()) as db:
            self.retry_removed(db, owner)
            rows = db.execute(
                """SELECT photo.* FROM private_vault AS photo JOIN members AS uploader ON uploader.id=photo.owner_id
                   WHERE uploader.room_id=(SELECT room_id FROM members WHERE id=?) AND photo.state='ready' AND photo.seq<?
                   ORDER BY photo.seq DESC LIMIT 41""", (owner, before)
            ).fetchall()
            return {"photos": [self.photo(row, owner) for row in rows[:40]], "hasOlder": len(rows) > 40,
                    "nextBefore": rows[39]["seq"] if len(rows) > 40 else None}

    def put(self, owner, id, mime, data):
        checksum = hashlib.sha256(data).hexdigest()
        with self.lock, closing(self.connect()) as db:
            row = db.execute("SELECT * FROM private_vault WHERE owner_id=? AND id=?", (owner, id)).fetchone()
            if row is not None:
                if row["state"] == "removed":
                    raise VaultError(409, "vault_photo_removed")
                if row["checksum"] != checksum or row["mime"] != mime:
                    raise VaultError(409, "vault_photo_conflict")
                if row["state"] == "ready":
                    return {"photo": self.photo(row, owner)}
                object_key = row["object_key"]
            else:
                duplicate = db.execute(
                    """SELECT 1 FROM private_vault AS photo JOIN members AS uploader ON uploader.id=photo.owner_id
                       WHERE uploader.room_id=(SELECT room_id FROM members WHERE id=?) AND photo.id=?""", (owner, id)
                ).fetchone()
                if duplicate:
                    raise VaultError(409, "vault_photo_conflict")
                used = db.execute(
                    "SELECT coalesce(SUM(bytes),0) FROM private_vault WHERE owner_id=? AND state IN ('ready','pending')", (owner,)
                ).fetchone()[0]
                if used + len(data) > QUOTA:
                    raise VaultError(413, "vault_quota_exceeded")
                object_key = self.prefix + "/" + secrets.token_hex(24)
                at = datetime.now(timezone.utc).isoformat(timespec="seconds")
                with db:
                    db.execute("""INSERT INTO private_vault(owner_id,id,at,mime,bytes,checksum,object_key,state)
                                  VALUES(?,?,?,?,?,?,?,'pending')""", (owner,id,at,mime,len(data),checksum,object_key))
            nonce = secrets.token_bytes(12)
            try:
                self.bucket.put(object_key, nonce + self.aes.encrypt(nonce, data, object_key.encode()))
            except VaultError:
                # A timed-out upload may have committed in OSS. Keep the same key on retry.
                raise
            with db:
                db.execute("UPDATE private_vault SET state='ready' WHERE owner_id=? AND id=?", (owner,id))
            stored = db.execute("SELECT * FROM private_vault WHERE owner_id=? AND id=?", (owner,id)).fetchone()
            return {"photo": self.photo(stored, owner)}

    def read(self, owner, id):
        with self.lock, closing(self.connect()) as db:
            row = db.execute(
                """SELECT photo.* FROM private_vault AS photo JOIN members AS uploader ON uploader.id=photo.owner_id
                   WHERE uploader.room_id=(SELECT room_id FROM members WHERE id=?) AND photo.id=? AND photo.state='ready'
                   ORDER BY photo.owner_id=? DESC, photo.seq DESC LIMIT 1""", (owner, id, owner)
            ).fetchone()
            if row is None:
                raise VaultError(404, "vault_photo_missing")
            key = row["object_key"]
            encrypted = self.bucket.get(key)
            try:
                data = self.aes.decrypt(encrypted[:12], encrypted[12:], key.encode())
            except Exception as error:
                raise VaultError(503, "vault_storage_unavailable") from error
            if len(data) != row["bytes"] or not hmac.compare_digest(hashlib.sha256(data).hexdigest(),row["checksum"]):
                raise VaultError(503, "vault_storage_unavailable")
            return row["mime"], data

    def clear_removed(self, db, row):
        self.bucket.delete(row["object_key"])
        with db:
            db.execute("UPDATE private_vault SET bytes=0,checksum='' WHERE seq=?", (row["seq"],))

    def retry_removed(self, db, owner):
        row = db.execute("SELECT seq,object_key FROM private_vault WHERE owner_id=? AND state='removed' AND bytes>0 LIMIT 1",
                         (owner,)).fetchone()
        if row is not None:
            try:
                self.clear_removed(db,row)
            except VaultError:
                pass

    def remove(self, owner, id):
        with self.lock, closing(self.connect()) as db:
            row = db.execute("SELECT * FROM private_vault WHERE owner_id=? AND id=?", (owner,id)).fetchone()
            if row is None:
                return {"removed": True}
            with db:
                db.execute("UPDATE private_vault SET state='removed' WHERE seq=?", (row["seq"],))
            if row["bytes"]:
                self.clear_removed(db,row)
            return {"removed": True}
