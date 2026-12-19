"""Ephemeral widget UI fixtures. No production API, account, or real data."""
import base64
import json
import hashlib
import os
import threading

import time
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

devices = {}
home_file = Path(__file__).with_name("scene.json")
home = json.loads(home_file.read_text(encoding="utf-8")) if home_file.exists() else None
home_lock = threading.Lock()
jpeg = Path(__file__).with_name("widget-pair.jpg").read_bytes()
point = {"lat": 30.247, "lon": 120.143, "at": "2026-12-13T07:25:18.063Z"}
offline = False

recall_check = os.environ.get("RECALL_CHECK") == "true"
removed = []
vault = {}
attempts = []
read_through = 0
records = [
    dict(seq=1, id="peer", mine=False, kind="note", text="收到啦", at="2026-12-02T07:21:00Z"),
    dict(seq=2, id="mine", mine=True, kind="note", text="好呀", at="2026-12-02T07:22:00Z"),
    dict(seq=3, id="long", mine=False, kind="note", text="等花开的时候，我们一起去看吧。记得带上小熊包。", at="2026-12-02T07:23:00Z"),
    dict(seq=4, id="quote", mine=True, kind="note", text="明天一起出发", at="2026-12-02T07:24:00Z",
         reply=dict(seq=3, kind="note", text="等花开的时候，我们一起去看吧。记得带上小熊包。")),
]
for record in records:
    record["seq"] += 30
records[-1]["reply"]["seq"] = records[-2]["seq"]
records[:0] = [dict(seq=n, id="old-%d" % n, mine=n % 2 == 0, kind="note",
                    text="聊天记录 %02d" % n, at="2026-12-02T06:%02d:00Z" % n) for n in range(1, 31)]

class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        global offline, jpeg, read_through
        path = urlsplit(self.path).path.split('/')[-1]
        today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
        if self.command == 'GET' and '?' in self.path and path in ('home', 'messages'):
            time.sleep(2)
        if path == 'home' and home is not None:
            # Use only the in-memory pair. A delayed live read must not replace
            # the most recent walk or stop with the initial living-room scene.
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"]))) if self.command == "POST" else {}
            with home_lock:
                if body.get("action") == "walk":
                    role = home["role"]
                    home["positions"][role] = body["place"]
                    home["actors"][role] = {key: body[key] for key in ("x", "y", "pose", "passage") if key in body}
                    home["revision"] += 1
                    print("Walk", home["revision"], body["place"], body["pose"], flush=True)
                data = {**home, "positions": dict(home["positions"]), "actors": dict(home["actors"])}
        else:
            data = {
                'room': {'paired': True},
                'messages': {'messages': [], 'state': {'version': 1, 'anniversary': '2024-05-20'}},
                'meals': {'meals': [], 'today': today},
                'widget': {'anniversary': '2024-05-20', 'today': today, 'myMeals': ['breakfast'],
                           'peerMeals': ['breakfast', 'lunch'], 'peerCooking': True, 'unreadNotes': 3}
            }.get(path, {})
        if recall_check:
            if path == 'state' and self.command == 'POST':
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                read_through = max(read_through, body.get("read", 0))
            state = {"version": 1 + len(removed), "anniversary": "2024-05-20", "ownRead": read_through,
                     "retractionVersion": len(removed), "peerRead": len(records)}
            if path == 'messages' and self.command == 'POST':
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                assert body["kind"] == "miss" or (body["quick"] and body["text"] in ("在干嘛", "工作中", "晚安啦"))
                records.append(dict(body, seq=len(records) + 1, mine=True, at="2026-12-02T07:25:00Z"))
                data = {"message": records[-1]}
            elif path == 'messages':
                data = {"messages": records if "?" not in self.path else [], "state": state}
            elif path == 'state':
                data = state
            elif path in ("retract", "test-peer"):
                seq = records[-4]["seq"] if path == "test-peer" else json.loads(self.rfile.read(int(self.headers["Content-Length"])))["seq"]
                if seq not in removed:
                    removed.append(seq)
                data = {"message": dict(records[seq - 1], kind="retracted", text="")}
            elif path == "retractions":
                data = {"retractions": list(removed), "version": len(removed)}
        status = 200
        if recall_check and path == "vault":
            if self.command == "GET":
                data = {"photos": list(reversed(list(vault.values()))), "hasOlder": False}
            else:
                payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                key = payload["id"]
                attempts.append(key)
                content = base64.b64decode(payload["data"], validate=True)
                assert payload["mime"] == "image/jpeg" and content.startswith(b"\xff\xd8")
                # The first photo fails. The second must succeed, then only
                # the failed item's original ID should come back on retry.
                if len(attempts) == 1:
                    status, data = 503, {"error": "temporary_unavailable"}
                elif (len(attempts) == 2 and attempts[0] != key) or (len(attempts) == 3 and attempts[0] == key):
                    vault[key] = {"id": key, "seq": len(vault) + 1, "mine": True, "mime": "image/jpeg",
                                  "url": "/heart-note/api/vault/photos/" + key, "at": "2026-12-02T07:25:00Z"}
                    data = {"photo": vault[key]}
                else:
                    status, data = 409, {"error": "unexpected_retry"}
                print("Test vault attempt", len(attempts), "photos", len(vault), flush=True)
        auth = self.headers.get("Authorization", "").removeprefix("Bearer ")
        if path in ("devices", "link", "unlink"):
            if auth != "A" * 43:
                status, data = 401, {}
            else:
                if path != "devices":
                    key = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["device"]
                    if path == "link":
                        devices[key] = {"device": key, "lastRead": 0, "cards": True}
                    else:
                        devices.pop(key, None)
                data = {"devices": list(devices.values())}
        if os.environ.get("PHOTO_LAYOUT") == "true" and self.path.startswith("/test-photo/"):
            if path in ("square", "portrait", "wide", "classic"):
                jpeg = (Path(os.environ["RUNNER_TEMP"]) / ("photo-" + path + ".jpg")).read_bytes()
                data = {"fixture": path}
        if path == "offline":
            offline = True
        if path == "location":
            data = {"peer": dict(point, accuracy=105)}
        if path == "feed" or "/widget/feed/cards" in self.path:
            key = hashlib.sha256(auth.encode()).hexdigest()
            if key not in devices or not auth.startswith("hw1_"):
                status, data = 401, {"error": "widget_unlinked"}
            elif offline:
                status, data = 503, {"error": "temporary_unavailable"}
            else:
                devices[key]["lastRead"] = int(time.time())
                data = {"anniversary": "2024-05-20", "today": today, "myMeals": ["breakfast"],
                        "peerMeals": ["breakfast", "lunch"], "peerCooking": True, "unreadNotes": 3}
        if path == "cards" and status == 200:
            digest = hashlib.sha256(jpeg).hexdigest()
            data = {"cards": True, "anniversary": "2024-05-20", "unreadNotes": 3, "peerCooking": True,
                    "peerHome": {"name": "萱萱", "place": "阳台", "floor": "二楼"},
                    "lastMissAt": "2026-12-13T09:27:22.000Z", "peerLocation": point, "coverKey": digest}
            if "known=" + digest not in self.path:
                data["coverJPEG"] = base64.b64encode(jpeg).decode()
        content = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    do_POST = do_GET

ThreadingHTTPServer(('127.0.0.1', 18317), Fixture).serve_forever()
