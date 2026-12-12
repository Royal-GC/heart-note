"""Ephemeral widget UI fixtures. No production API, account, or real data."""
import json
import time
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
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
        content = json.dumps(data).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    do_POST = do_GET

ThreadingHTTPServer(('127.0.0.1', 18317), Fixture).serve_forever()
