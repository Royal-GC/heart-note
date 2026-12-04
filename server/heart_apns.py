import base64
import json
import os
import re
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import BoundedSemaphore, Lock

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature


def encode(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


class ApplePush:
    def __init__(self, connect, env):
        self.connect = connect
        self.team = env["HEART_APNS_TEAM"]
        self.kid = env["HEART_APNS_KID"]
        self.topic = env.get("HEART_APNS_TOPIC", "fun.royalgc.heartnote")
        self.key = serialization.load_pem_private_key(Path(env["HEART_APNS_P8"]).read_bytes(), None)
        if not all(re.fullmatch(r"[A-Z0-9]{10}", item) for item in (self.team, self.kid)):
            raise ValueError("Invalid APNs provider identifiers")
        if not re.fullmatch(r"[A-Za-z0-9.-]{8,160}", self.topic):
            raise ValueError("Invalid APNs bundle ID")
        self.pool = ThreadPoolExecutor(max_workers=2)
        self.limit = BoundedSemaphore(20)
        self.lock = Lock()
        self.cached_jwt = ""
        self.issued = 0
        with closing(connect()) as db:
            db.execute("""CREATE TABLE IF NOT EXISTS native_push_devices(
                           owner_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
                           token TEXT PRIMARY KEY, sandbox INTEGER NOT NULL, updated INTEGER NOT NULL)""")

    def register(self, member, data):
        token = data.get("token")
        sandbox = data.get("sandbox")
        topic = data.get("topic")
        if not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{32,256}", token) or type(sandbox) is not bool or topic != self.topic:
            return False
        with closing(self.connect()) as db, db:
            db.execute("""INSERT INTO native_push_devices VALUES(?,?,?,?) ON CONFLICT(token) DO UPDATE SET
                          owner_id=excluded.owner_id,sandbox=excluded.sandbox,updated=excluded.updated""",
                       (member,token,sandbox,int(time.time())))
            db.execute("""DELETE FROM native_push_devices WHERE owner_id=? AND token NOT IN
                          (SELECT token FROM native_push_devices WHERE owner_id=? ORDER BY updated DESC,rowid DESC LIMIT 4)""",
                       (member,member))
        return True

    def jwt(self):
        with self.lock:
            now = int(time.time())
            if self.cached_jwt and now-self.issued<45*60:
                return self.cached_jwt
            header = encode(json.dumps({"alg":"ES256","kid":self.kid},separators=(",",":")).encode())
            claims = encode(json.dumps({"iss":self.team,"iat":now},separators=(",",":")).encode())
            value = (header+"."+claims).encode()
            r,s = decode_dss_signature(self.key.sign(value,ec.ECDSA(hashes.SHA256())))
            self.cached_jwt = value.decode()+"."+encode(r.to_bytes(32,"big")+s.to_bytes(32,"big"))
            self.issued = now
            return self.cached_jwt

    def notify(self, room, sender):
        if self.limit.acquire(blocking=False):
            self.pool.submit(self.deliver,room,sender)

    def deliver(self, room, sender):
        try:
            with closing(self.connect()) as db:
                records = db.execute("""SELECT device.token,device.sandbox FROM native_push_devices device
                    JOIN members member ON member.id=device.owner_id WHERE member.room_id=? AND member.id<>?""",
                    (room,sender)).fetchall()
            payload = json.dumps({"aps":{"alert":{"title":"心上铃","body":"你收到一条新消息"},"sound":"default"}})
            for record in records:
                host = "api.sandbox.push.apple.com" if record["sandbox"] else "api.push.apple.com"
                config = ("header = \"authorization: bearer "+self.jwt()+"\"\n"+
                          "header = \"apns-topic: "+self.topic+"\"\n"+
                          "url = \"https://"+host+"/3/device/"+record["token"]+"\"\n"+
                          "data = "+json.dumps(payload)+"\n")
                try:
                    result = subprocess.run(["/usr/bin/curl","--http2","--noproxy","*","--silent","--connect-timeout","5",
                        "--max-time","9","--output",os.devnull,"--write-out","%{http_code}","--header","apns-push-type: alert",
                        "--header","apns-priority: 10","--header","content-type: application/json","--config","-"],
                        input=config,text=True,capture_output=True,timeout=11,check=False)
                    if result.returncode == 0 and result.stdout == "410":
                        with closing(self.connect()) as db, db:
                            db.execute("DELETE FROM native_push_devices WHERE token=?", (record["token"],))
                except (OSError,subprocess.TimeoutExpired):
                    continue
        finally:
            self.limit.release()
