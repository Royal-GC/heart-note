"""Ephemeral widget UI fixtures. No production API, account, or real data."""
import json
import hashlib

import time
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

devices = {}
offline = False

class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        global offline
        path = urlsplit(self.path).path.split('/')[-1]
        today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
        if '?' in self.path and path in ('home', 'messages'):
            time.sleep(2)
        if path == 'home' and Path(__file__).with_name('scene.json').exists():
            data = json.loads(Path(__file__).with_name('scene.json').read_text())
        else:
            data = {
                'room': {'paired': True},
                'messages': {'messages': [], 'state': {'version': 1, 'anniversary': '2024-05-20'}},
                'meals': {'meals': [], 'today': today},
                'widget': {'anniversary': '2024-05-20', 'today': today, 'myMeals': ['breakfast'],
                           'peerMeals': ['breakfast', 'lunch'], 'peerCooking': True, 'unreadNotes': 3}
            }.get(path, {})
        status = 200
        auth = self.headers.get("Authorization", "").removeprefix("Bearer ")
        if path in ("devices", "link", "unlink"):
            if auth != "A" * 43:
                status, data = 401, {}
            else:
                if path != "devices":
                    key = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["device"]
                    if path == "link":
                        devices[key] = {"device": key, "lastRead": 0}
                    else:
                        devices.pop(key, None)
                data = {"devices": list(devices.values())}
        if path == "offline":
            offline = True
        if path == "feed":
            key = hashlib.sha256(auth.encode()).hexdigest()
            if key not in devices or not auth.startswith("hw1_"):
                status, data = 401, {"error": "widget_unlinked"}
            elif offline:
                status, data = 503, {"error": "temporary_unavailable"}
            else:
                devices[key]["lastRead"] = int(time.time())
                data = {"anniversary": "2024-05-20", "today": today, "myMeals": ["breakfast"],
                        "peerMeals": ["breakfast", "lunch"], "peerCooking": True, "unreadNotes": 3}
        content = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    do_POST = do_GET

ThreadingHTTPServer(('127.0.0.1', 18317), Fixture).serve_forever()
