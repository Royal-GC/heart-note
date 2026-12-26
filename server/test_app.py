import base64
import http.client
import json
import sqlite3
import tempfile
import threading
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from app import API_ROOT, MESSAGE_LIMIT, MESSAGE_PAGE_MAX_BYTES, SCHEMA, Server, Store, encode_json, issue_recovery, token_hash


PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p1sAAAAASUVORK5CYII=")
GIF = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
MP4 = b"\0\0\0\x18ftypM4A \0\0\0\0M4A mp42\0\0\0\x0cmdat\x11\x22\x33\x44"
WEBM = b"\x1a\x45\xdf\xa3\x87\x42\x82\x84webm\x18\x53\x80\x67"
OGG = b"OggS\0\2" + bytes(20) + b"\x01\x13OpusHead\x01\x01\0\0\x80\xbb\0\0\0\0\0"


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.db_path = Path(self.directory.name, "heart-note.sqlite3")
        self.store = Store(self.db_path)
        self.server = Server(("127.0.0.1", 0), self.store)
        self.addCleanup(self.server.server_close)
        self.worker = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.05})
        self.worker.start()
        self.addCleanup(self.worker.join)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, *, body=None, token=None):
        headers = {}
        data = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=5)) as connection:
            connection.request(method, f"{API_ROOT}{path}", body=data, headers=headers)
            response = connection.getresponse()
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            if response.getheader("Content-Type").startswith(("image/", "audio/")):
                self.assertEqual(response.getheader("X-Content-Type-Options"), "nosniff")
                self.assertEqual(response.getheader("Cross-Origin-Resource-Policy"), "same-origin")
                return response.status, response.read()
            return response.status, json.load(response)

    def create_pair(self):
        status, created = self.request("POST", "/rooms", body={})
        self.assertEqual(status, 200)
        self.assertRegex(created["invite"], r"^[2-9A-Z]{10}$")
        first = created["invite"][:5].lower()
        last = created["invite"][5:].lower()
        status, joined = self.request("POST", "/join", body={"invite": f"{first}-{last}"})
        self.assertEqual(status, 200)
        return created["token"], joined["token"], created["invite"]

    def test_independent_widget_credentials_are_read_only_scoped_and_revocable(self):
        first, peer, _ = self.create_pair()
        outside = self.store.create_room()["token"]
        key = "hw1_" + "a" * 64
        device = {"device": token_hash(key)}
        link = lambda token: self.request("POST", "/widget/link", token=token, body=device)
        read = lambda: self.request("GET", "/widget/feed", token=key)
        self.assertEqual(read()[0], 401)
        self.assertEqual(link(outside)[0], 403)
        self.assertEqual(link(key)[0], 401)
        self.assertEqual(self.request("GET", "/widget/feed", token=first)[0], 401)
        self.assertEqual(self.request("GET", "/widget/feed?token=no")[0], 400)
        for invalid in [{}, {"device": 123}, {"device": key}, {**device, "member_id": 1}]:
            self.assertEqual(self.request("POST", "/widget/link", token=first, body=invalid)[0], 400)
        responses = list(ThreadPoolExecutor(max_workers=3).map(link, [first] * 3))
        self.assertTrue(all(r[0] == 200 and len(r[1]["devices"]) == 1 for r in responses))
        self.assertEqual(link(peer)[0], 409)
        self.assertEqual(self.request("GET", "/widget/devices", token=peer), (200, {"devices": []}))
        self.assertEqual(self.request("POST", "/widget/unlink", token=peer, body=device), (200, {"devices": []}))
        self.assertEqual(self.request("GET", "/widget/feed", token=device["device"])[0], 401)
        for path in ["/widget", "/room", "/home", "/location", "/messages", "/widget/devices", "/meals"]:
            self.assertEqual(self.request("GET", path, token=key)[0], 401)
        for path, body in [("/state", {"anniversary": "2022-05-20"}), ("/widget/unlink", device), ("/home", {"action":"water"})]:
            self.assertEqual(self.request("POST", path, token=key, body=body)[0], 401)
        self.assertEqual(self.request("POST", "/widget/feed", token=key, body={})[0], 405)
        self.assertEqual(self.request("POST", "/state", token=first, body={"anniversary": "2023-05-20"})[0], 200)
        self.assertEqual(read(), self.request("GET", "/widget", token=first))
        self.assertNotIn("private", str(read()))
        info = self.request("GET", "/widget/devices", token=first)[1]["devices"][0]
        self.assertEqual(set(info), {"device", "created", "lastRead"})
        self.assertGreaterEqual(info["lastRead"], info["created"])
        self.assertEqual(self.request("POST", "/widget/unlink", token=first, body=device), (200, {"devices": []}))
        self.assertEqual(read()[0], 401)
        self.assertEqual(self.request("GET", "/widget", token=first)[0], 200)

    def test_new_cards_require_confirmed_scope_and_obey_partner_sharing(self):
        first, peer, _ = self.create_pair()
        unrelated, _, _ = self.create_pair()
        key = "hw1_" + "e" * 64
        device = {"device": token_hash(key)}
        read = lambda: self.request("GET", "/widget/feed/cards", token=key)
        self.assertEqual(read()[0], 401)
        fix = {"lat": 30.231753, "lon": 120.161018, "accuracy": 17}
        self.assertEqual(self.request("POST", "/location", token=peer, body=fix)[0], 200)
        self.assertEqual(self.request("POST", "/widget/link", token=first, body=device)[0], 200)
        self.assertFalse(read()[1]["cards"])
        self.assertNotIn("peerLocation", read()[1])
        self.assertNotIn("peerHome", read()[1])
        self.assertNotIn("peerHome", self.request("GET", "/widget/feed", token=key)[1])
        self.assertNotIn("peerLocation", self.request("GET", "/widget/feed", token=key)[1])
        self.assertEqual(self.request("POST", "/widget/link", token=peer, body={**device, "cards": True})[0], 409)
        self.assertEqual(self.request("POST", "/widget/link", token=first, body={**device, "cards": 1})[0], 400)
        result = self.request("POST", "/widget/link", token=first, body={**device, "cards": True})[1]
        self.assertTrue(result["devices"][0]["cards"])
        self.assertEqual(self.request("GET", "/widget/cards", token=key)[0], 401)
        self.assertEqual(self.request("GET", "/widget/feed/cards", token=first)[0], 401)
        self.assertEqual(self.request("GET", "/widget/feed/cards?token=no", token=key)[0], 400)
        self.assertEqual(self.request("GET", "/location", token=key)[0], 401)
        data = read()[1]
        self.assertEqual(data, self.request("GET", "/widget/cards", token=first)[1])
        self.assertEqual(data["peerHome"], {"name": "萱萱", "place": "卧室", "floor": "二楼"})
        self.assertEqual(set(data["peerLocation"]), {"at", "lat", "lon"})
        self.assertEqual(data["peerLocation"]["lat"], 30.232)
        self.assertEqual(data["peerLocation"]["lon"], 120.161)
        self.assertIsNone(self.request("GET", "/widget/cards", token=unrelated)[1]["peerLocation"])
        self.assertIsNone(self.request("GET", "/widget/cards", token=peer)[1]["peerLocation"])
        self.assertNotIn("myMeals", data)
        self.request("POST", "/location", token=peer, body={"sharing": False})
        self.assertIsNone(read()[1]["peerLocation"])
        self.request("POST", "/widget/unlink", token=first, body=device)
        self.assertEqual(read()[0], 401)

    def test_home_card_only_shows_the_other_resident_in_the_shared_house(self):
        first, second, _ = self.create_pair()
        outsider, _, _ = self.create_pair()
        key = "hw1_" + "b" * 64
        self.request("POST", "/widget/link", token=first, body={"device": token_hash(key), "cards": True})

        def snapshot(who):
            return self.request("GET", "/widget/cards", token=who)[1]["peerHome"]

        original = snapshot(outsider)
        self.assertEqual(snapshot(second), {"name": "超超", "place": "客厅", "floor": "一楼"})
        self.assertEqual(self.request("POST", "/home?scene=3", token=second,
                                      body={"action": "resident", "platform": "ios"})[0], 200)
        for room, gate, place, floor in (
                ("terrace", None, "阳台", "二楼"),
                ("bedroom", "bedroom-terrace", "阳台门口", "二楼"),
                ("bedroom", "bedroom-living", "楼梯上", "一楼 ↔ 二楼"),
                ("living", None, "客厅", "一楼"),
                ("kitchen", None, "厨房", "一楼"),
                ("balcony", None, "后花园", "一楼")):
            action = {"action": "walk", "place": room, "pose": "idle", "x": 9, "y": 10}
            if gate:
                action["passage"] = {"gate": gate, "offset": 500}
            self.assertEqual(self.request("POST", "/home?scene=3", token=second, body=action)[0], 200)
            expected = {"name": "超超", "place": place, "floor": floor}
            self.assertEqual(snapshot(first), expected)
            self.assertEqual(self.request("GET", "/widget/feed/cards", token=key)[1]["peerHome"], expected)
            self.assertEqual(snapshot(second), {"name": "萱萱", "place": "客厅", "floor": "一楼"})
            self.assertEqual(snapshot(outsider), original)
        self.assertIsNone(self.request("GET", "/widget/cards", token=first)[1]["peerLocation"])

    def test_miss_card_distinguishes_automatic_expiry_and_manual_recall(self):
        mine, peer, _ = self.create_pair()
        def post(who, text=None):
            body = {"id": str(uuid.uuid4()), "kind": "miss"}
            if text is not None:
                body.update(kind="note", text=text)
            return self.request("POST", "/messages", token=who, body=body)[1]["message"]
        def when():
            return self.request("GET", "/widget/cards", token=mine)[1]["lastMissAt"]
        post(mine)
        post(peer, "我想你了")
        self.assertIsNone(when())
        first = post(peer)
        second = post(peer, "想你了")
        self.assertEqual(when(), second["at"])
        self.request("POST", "/messages/retract", token=peer, body={"seq": second["seq"]})
        self.assertEqual(when(), first["at"])
        self.store.expire_quick_messages(first["expiresAt"] + 1)
        self.assertEqual(when(), first["at"])
        latest = post(peer)
        self.assertEqual(when(), latest["at"])
        self.request("POST", "/messages/retract", token=peer, body={"seq": latest["seq"]})
        self.assertEqual(when(), first["at"])
        self.request("POST", "/messages/retract", token=peer, body={"seq": first["seq"]})
        self.assertIsNone(when())

    def test_widget_cover_accepts_imageio_segments_and_rejects_broken_frames(self):
        from app import valid_widget_cover
        photo = (Path(__file__).resolve().parents[1] / "ops/ios-ui/widget-pair.jpg").read_bytes()
        self.assertTrue(valid_widget_cover(photo))
        metadata = b"Photoshop 3.0\x008BIM" + b"\xff\xc0\x00\x02"
        app13 = b"\xff\xed" + (2 + len(metadata)).to_bytes(2, "big") + metadata
        padded = photo[:2] + b"\xff" + app13 + photo[2:]
        self.assertTrue(valid_widget_cover(padded))
        for m in range(0xe0, 0xf0):
            self.assertTrue(valid_widget_cover(photo[:2] + bytes((255, m, 0, 2)) + photo[2:]))
        frame = padded.index(b"\xff\xc0", 3 + len(app13))
        scan = padded.index(b"\xff\xda", frame)
        for invalid in (
            padded[:frame+5] + b"\x04\x01" + padded[frame+7:],
            padded[:frame+7] + b"\x00\x00" + padded[frame+9:],
            padded[:frame] + padded[scan:],
            padded[:scan] + padded[frame:],
            padded[:scan+4] + b"\x00" + padded[scan+5:],
            padded[:5] + b"\xff\xff" + padded[7:],
            padded[:5] + b"\x00\x01" + padded[7:],
            padded[:3] + b"\xff"*32 + b"\xff\xd9",
        ):
            self.assertFalse(valid_widget_cover(invalid))
        mine, peer, _ = self.create_pair()
        data = base64.b64encode(padded).decode()
        self.assertEqual(self.request("POST", "/widget/cover", token=mine, body={"jpeg": data}),
                         (200, {"hasCover": True}))
        self.assertTrue(self.request("GET", "/widget/cards", token=peer)[1]["coverJPEG"] == data)

    def test_rejected_cover_upload_keeps_http_error_when_body_arrives_late(self):
        # Simulate URLSession sending the request headers and photo separately.
        payload = b"x" * 60000
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=3)) as conn:
            conn.putrequest("POST", API_ROOT + "/widget/cover")
            conn.putheader("Content-Length", str(len(payload)))
            conn.endheaders()
            time.sleep(0.03)
            conn.send(payload)
            response = conn.getresponse()
            self.assertEqual(response.status, 401)
            self.assertEqual(json.load(response), {"error": "unauthorized"})

    def test_widget_cover_allows_mobile_json_escaping_at_the_limit(self):
        from app import WIDGET_COVER_LIMIT
        mine, peer, _ = self.create_pair()
        # A JPEG comment padded with FF bytes generates runs of '/' in base64.
        jpeg = bytes.fromhex("ffd8")
        frame = bytes.fromhex("ffc0 000b 08 0001 0001 01 01 11 00 ffda 0008 01 01 00 00 3f 00 01 ffd9")
        for n in (60000, 60000, WIDGET_COVER_LIMIT - len(frame) - 14 - 120000):
            jpeg += b"\xff\xfe" + (n+2).to_bytes(2, "big") + b"\xff" * n
        jpeg += frame
        self.assertEqual(len(jpeg), WIDGET_COVER_LIMIT)
        photo = base64.b64encode(jpeg).decode()
        wire = json.dumps({"jpeg": photo}).replace("/", "\\/").encode()
        self.assertGreater(len(wire), 390 * 1024)
        self.assertEqual(self.request("POST", "/widget/cover", token=mine, body=wire)[0], 200)
        self.assertTrue(self.request("GET", "/widget/cover", token=peer)[1]["jpeg"] == photo)
        too_big = base64.b64encode(jpeg[:-2] + b"a\xff\xd9").decode()
        self.assertEqual(self.request("POST", "/widget/cover", token=peer, body={"jpeg": too_big})[0], 400)
        self.assertTrue(self.request("GET", "/widget/cover", token=mine)[1]["jpeg"] == photo)

    def test_cover_is_shared_in_one_pair_conditional_and_removable(self):
        mine, peer, _ = self.create_pair()
        other, _, _ = self.create_pair()
        unpaired = self.store.create_room()["token"]
        key = "hw1_" + "c" * 64
        device = {"device": token_hash(key)}
        self.request("POST", "/widget/link", token=mine, body=device)
        def upload(user, image):
            return self.request("POST", "/widget/cover", token=user, body={"jpeg": image})
        def read(user, path="/widget/cards"):
            return self.request("GET", path, token=user)[1]
        # Small JPEG with explicit dimensions. Reject oversized images before decoding.
        header = bytes.fromhex("ffd8 ffc0 000b 08 0001 0001 01 01 11 00 ffda 0008 01 01 00 00 3f 00")
        def encode(b):
            return base64.b64encode(b).decode()
        photo = encode(header + b"abc" + bytes.fromhex("ffd9"))
        changed = encode(header + b"def" + bytes.fromhex("ffd9"))
        for invalid in ("", 5, "???", encode(PNG), encode(header), encode(header[:7]+bytes.fromhex("ffff")+header[9:]+bytes.fromhex("ffd9"))):
            self.assertEqual(upload(mine, invalid)[0], 400)
        self.assertEqual(upload(key, photo)[0], 401)
        self.assertEqual(upload(unpaired, photo)[0], 403)
        self.assertEqual(upload(mine, photo), (200, {"hasCover": True}))
        feed = "/widget/feed/cards"
        self.assertTrue(read(key, feed)["coverWaiting"])
        self.assertNotIn("coverJPEG", read(key, feed))
        self.assertNotIn("coverJPEG", read(other))
        self.assertNotIn("coverJPEG", read(peer, "/widget"))
        self.assertEqual(read(peer)["coverJPEG"], photo)
        self.assertEqual(read(peer, "/widget/cover"), {"jpeg": photo})
        self.assertEqual(read(other, "/widget/cover"), {"jpeg": None})
        self.assertEqual(self.request("GET", "/widget/cover", token=key)[0], 401)
        self.request("POST", "/widget/link", token=mine, body={**device, "cards": True})
        payload = read(key, feed)
        self.assertEqual(payload["coverJPEG"], photo)
        known = feed + "?known=" + payload["coverKey"]
        self.assertNotIn("coverJPEG", read(key, known))
        self.assertEqual(upload(peer, changed)[0], 200)
        self.assertEqual(read(key, known)["coverJPEG"], changed)
        self.assertEqual(upload(mine, None), (200, {"hasCover": False}))
        self.assertNotIn("coverKey", read(key, known))
        self.assertNotIn("coverJPEG", read(peer))

    def test_widget_expiry_session_rotation_and_limit(self):
        user, other, _ = self.create_pair()
        keys = ["hw1_" + str(i) * 64 for i in range(7)]
        def link(key):
            return self.request("POST", "/widget/link", token=user, body={"device": token_hash(key)})[0]
        for key in keys[:6]:
            self.assertEqual(link(key), 200)
        self.assertEqual(link(keys[6]), 409)
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE widget_devices SET created=1 WHERE device=?", (token_hash(keys[0]),))
        self.assertEqual(self.request("GET", "/widget/feed", token=keys[0])[0], 401)
        self.assertEqual(link(keys[6]), 200)
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE members SET token_hash=? WHERE token_hash=?", (token_hash("z"*43), token_hash(user)))
        self.assertEqual(self.request("GET", "/widget/feed", token=keys[6])[0], 401)
        self.assertEqual(self.request("GET", "/widget/devices", token="z"*43)[1], {"devices": []})

    def test_widget_snapshot_contains_only_current_paired_summary(self):
        first, second, _ = self.create_pair()
        outsider = self.request("POST", "/rooms", body={})[1]["token"]
        photo = {"mime": "image/png", "data": base64.b64encode(PNG).decode("ascii")}
        self.assertEqual(self.request("GET", "/widget")[0], 401)
        self.assertEqual(self.request("GET", "/widget", token=outsider), (403, {"error": "not_paired"}))
        self.assertEqual(self.request("POST", "/state", token=first, body={"anniversary": "2025-08-20"})[0], 200)
        for instant, token, slot in [
            (datetime(2026, 12, 4, 15, 59, tzinfo=timezone.utc), first, "dinner"),
            (datetime(2026, 12, 4, 16, 1, tzinfo=timezone.utc), first, "breakfast"),
            (datetime(2026, 12, 4, 16, 2, tzinfo=timezone.utc), second, "lunch"),
        ]:
            with patch("app.meal_now", return_value=instant):
                self.assertEqual(self.request("POST", "/meals", token=token,
                    body={**photo, "id": str(uuid.uuid4()), "meal": slot})[0], 200)
        self.request("POST", "/home", token=second, body={"action": "cook", "id": str(uuid.uuid4()),
            "dish": "双人饭团", "step": "prepare"})
        self.assertEqual(self.request("GET", "/home/notes", token=first)[0], 404)
        self.assertEqual(self.request("POST", "/home", token=second, body={
            "action": "note", "id": str(uuid.uuid4()), "text": "Shared note body"})[0], 400)
        for method in ("GET", "POST"):
            options = {"body": {"action": "light", "place": "living", "on": True}} if method == "POST" else {}
            scene = self.request(method, "/home?scene=4&wardrobe=separates", token=first, **options)
            self.assertEqual(scene[0], 200)
            self.assertTrue({"notes", "olderNotes", "readThrough"}.isdisjoint(scene[1]))
            self.assertEqual(self.request(method, "/home?scene=3", token=first, **options)[1]["notes"], [])
        feeds = ["hw1_" + ch * 64 for ch in "bc"]
        for token, key in zip((first, second), feeds):
            self.assertEqual(self.request("POST", "/widget/link", token=token, body={"device": token_hash(key)})[0], 200)
        with patch("app.meal_now", return_value=instant):
            expected = {"anniversary": "2025-08-20", "today": "2026-12-05", "myMeals": ["breakfast"],
                        "peerMeals": ["lunch"], "unreadNotes": 0, "peerCooking": True}
            self.assertEqual(self.request("GET", "/widget", token=first), (200, expected))
            self.assertEqual(self.request("GET", "/widget/feed", token=feeds[0]), (200, expected))
            self.assertEqual(self.request("GET", "/widget/feed", token=feeds[1]), (200, {
                **expected, "myMeals": ["lunch"], "peerMeals": ["breakfast"], "unreadNotes": 0, "peerCooking": False,
            }))
            self.assertEqual(self.request("GET", "/widget", token=first)[1]["unreadNotes"], 0)
            self.assertEqual(self.request("GET", "/widget/feed", token=feeds[0])[1]["unreadNotes"], 0)
            self.assertEqual(self.request("GET", "/widget", token=second)[1]["peerCooking"], False)
        with patch("app.meal_now", return_value=datetime(2026, 12, 5, 16, 0, tzinfo=timezone.utc)):
            self.assertEqual(self.request("GET", "/widget/feed", token=feeds[0]), (200, {
                **expected, "today": "2026-12-06", "myMeals": [], "peerMeals": [], "unreadNotes": 0,
            }))
        self.assertEqual(self.request("GET", "/home", token=first)[1]["online"], [])

    def test_private_turntable_checks_the_current_pair_before_every_download(self):
        import hashlib
        from heart_records import PairRecords, record_pair

        a, b, _ = self.create_pair()
        stranger, _, _ = self.create_pair()
        room = self.store.authenticate(a)["room_id"]
        root = self.db_path.parent / "records"
        root.mkdir()
        with closing(self.store.connect()) as db:
            binding = record_pair(db, room)
        (root / "pair.sha256").write_text(binding, "ascii")
        audio = b"ID3" + bytes(range(256))
        meta = dict(title="Example", artist="Test", ms=12000)
        (root / "tracks.json").write_text(json.dumps([dict(meta, sha256=hashlib.sha256(audio).hexdigest())]))
        (root / "0.mp3").write_bytes(audio)
        import base64
        pack = root / "slices"
        pack.mkdir()
        version = "a"*24
        config = dict(version=1, id=version, key=base64.b64encode(bytes(32)).decode(),
                      tracks=[dict(source=hashlib.sha256(audio).hexdigest(), ms=12000,
                                   chunks=[hashlib.sha256(audio).hexdigest()]*3)])
        (pack / "index.json").write_text(json.dumps(config))
        (pack / "0-0.mp3").write_bytes(audio)
        self.store.home.records = PairRecords(root)
        playback = "/home/records/playback"
        part = "/home/records/" + version + "/0/0"
        for endpoint in (playback, part):
            self.assertEqual(self.request("GET", endpoint)[0], 401)
            self.assertEqual(self.request("GET", endpoint, token=stranger)[0], 404)
            self.assertEqual(self.request("GET", endpoint + "?room=1", token=a)[0], 404)
            self.assertEqual(self.request("POST", endpoint, token=a, body={})[0], 405)
        for user in (a, b):
            self.assertEqual(self.request("GET", playback, token=user)[1]["durations"], [12000])
            self.assertEqual(self.request("GET", part, token=user), (200, audio))
        for bad in (part + "0", part[:-1] + "3", part.replace(version, "b"*24), part.replace("/0/0", "/1/0")):
            self.assertEqual(self.request("GET", bad, token=a)[0], 404)
        (pack / "0-1.mp3").write_bytes(b"damaged")
        self.assertEqual(self.request("GET", part[:-1] + "1", token=b)[0], 404)
        (pack / "index.json").write_text("{}")
        self.assertIsNone(PairRecords(root).playback)
        path, track = "/home?scene=3", "/home/records/0"
        self.assertEqual(self.request("GET", track)[0], 401)
        self.assertEqual(self.request("GET", path, token=stranger)[1]["records"], [])
        self.assertEqual(self.request("GET", track, token=stranger)[0], 404)
        for user in (a, b):
            self.assertEqual(self.request("GET", path, token=user)[1]["records"], [meta])
            self.assertEqual(self.request("GET", track, token=user), (200, audio))
            self.assertNotIn("records", self.request("GET", "/home?scene=2", token=user)[1])
        for bad in ("1", "00", "-1", "0?room=1", "0.mp3", "%2e%2e", "0/1"):
            self.assertEqual(self.request("GET", "/home/records/" + bad, token=a)[0], 404)
        self.assertEqual(self.request("POST", track, token=a, body={})[0], 405)
        # A corrupt file cannot be mistaken for the named track.
        (root / "0.mp3").write_bytes(audio + b"altered")
        self.assertEqual(self.request("GET", track, token=a)[0], 404)
        (root / "0.mp3").write_bytes(audio)
        arrange = dict(action="arrange", version=0, place="living",
                       pieces={"accent": ["gramophone", 220, 162, False, -28]})
        play = dict(action="device", place="living", slot="accent", item="gramophone", serial=0,
                    version=1, on=True, track=0, cursor=2500)
        for user in (a, stranger):
            self.assertEqual(self.request("POST", path, token=user, body=arrange)[0], 200)
        self.assertEqual(self.request("POST", path, token=stranger, body=play)[0], 400)
        for inval in (dict(track=True), dict(track=1), dict(cursor=-1), dict(cursor=12000), dict(cursor=False)):
            self.assertEqual(self.request("POST", path, token=a, body={**play, **inval})[0], 400)
        self.assertEqual(self.request("POST", path, token=a, body=play)[0], 200)
        self.assertEqual(self.request("POST", path, token=a, body=play), (409, {"error": "house_device_changed"}))
        snapshot = self.request("GET", path, token=b)[1]
        self.assertTrue(snapshot["devices"]["living"]["accent"]["on"])
        self.assertEqual(snapshot["devices"]["living"]["accent"]["cursor"], 2500)
        # Listening and remote transport continue across the kitchen door.
        self.assertEqual(self.request("POST", path, token=b, body=dict(action="move", place="living"))[0], 200)
        self.assertEqual(self.request("POST", path, token=b, body=dict(action="move", place="kitchen"))[0], 200)
        pause = {**play, "serial": 1, "on": False, "cursor": 3440}
        self.assertEqual(self.request("POST", path, token=b, body={**pause, "version": 0})[0], 409)
        code, state = self.request("POST", path, token=b, body=pause)
        self.assertEqual(code, 200)
        self.assertEqual(state["positions"]["2"], "kitchen")
        self.assertFalse(state["devices"]["living"]["accent"]["on"])
        self.assertEqual(state["devices"]["living"]["accent"]["cursor"], 3440)
        # A new member in a restored database must not inherit the pair binding.
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE members SET token_hash=? WHERE room_id=? AND role=2", ("0" * 64, room))
        self.assertEqual(self.request("GET", track, token=a)[0], 404)
        self.assertEqual(self.request("GET", path, token=a)[1]["records"], [])

        self.assertEqual(self.request("GET", part, token=a)[0], 404)
        self.assertEqual(self.request("GET", playback, token=a)[0], 404)

    def test_home_scene_opt_in_exposes_terrace_without_changing_legacy_view(self):
        first, second, _ = self.create_pair()
        walk = {"action": "walk", "place": "terrace", "x": 9, "y": 5, "pose": "idle"}
        self.assertEqual(self.request("POST", "/home", token=first, body=walk)[0], 400)
        self.assertEqual(self.request("POST", "/home?scene=2", token=first, body=walk),
                         (400, {"error": "house_passage_required"}))
        self.assertEqual(self.request("POST", "/home?scene=2", token=first,
                                      body={**walk, "place": "bedroom"})[0], 200)
        self.assertEqual(self.request("POST", "/home?scene=2", token=first, body=walk)[0], 200)
        invite = {"action": "invite", "place": "terrace", "id": str(uuid.uuid4())}
        self.assertEqual(self.request("POST", "/home?scene=2", token=first, body=invite)[0], 200)
        wave = {"action": "wave", "place": "bedroom", "id": str(uuid.uuid4())}
        self.assertEqual(self.request("POST", "/home", token=first, body=wave)[0], 200)
        old = self.request("GET", "/home", token=second)[1]
        self.assertEqual(old["positions"]["1"], "bedroom")
        self.assertNotIn("terrace", old["furniture"])
        self.assertNotIn("1", old["actors"])
        self.assertEqual(old["invite"]["place"], "bedroom")
        self.assertEqual(old["waves"]["1"]["place"], "bedroom")
        status, new = self.request("GET", "/home?live=1&after=0&online=&scene=2", token=second)
        self.assertEqual(status, 200)
        self.assertEqual(new["positions"]["1"], "terrace")
        self.assertIn("terrace", new["furniture"])
        self.assertEqual(new["actors"]["1"], {"x": 9, "y": 5, "pose": "idle"})
        self.assertEqual(new["invite"]["place"], "terrace")
        self.assertEqual(new["waves"]["1"]["place"], "terrace")

    def test_partner_location_does_not_require_reciprocity_or_keep_a_trail(self):
        first, second, _ = self.create_pair()
        outsider, _, _ = self.create_pair()
        fix = {"lat": 30.123, "lon": 120.235, "accuracy": 31.5}
        empty = {"peer": None}
        self.assertEqual(self.request("GET", "/location")[0], 401)
        self.assertEqual(self.request("GET", "/location", token=second), (200, empty))
        code, state = self.request("POST", "/location", token=first, body=fix)
        self.assertEqual(code, 200)
        self.assertEqual(state, empty)
        peer = self.request("GET", "/location", token=second)[1]["peer"]
        self.assertRegex(peer.pop("at"), r"Z$")
        self.assertEqual(peer, fix)
        self.assertEqual(self.request("GET", "/location", token=outsider), (200, empty))
        for invalid in ({**fix, "lat": 91}, {**fix, "lon": False}, {**fix, "accuracy": -1},
                        {**fix, "member_id": 2}, {"sharing": 0}):
            self.assertEqual(self.request("POST", "/location", token=first, body=invalid)[0], 400)
        self.assertEqual(self.request("POST", "/location", token=first, body={**fix, "lon": 90})[0], 200)
        with closing(self.store.connect()) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM member_locations").fetchone()[0], 1)
        self.assertEqual(self.request("POST", "/location", token=first, body={"sharing": False}), (200, empty))
        self.assertEqual(self.request("GET", "/location", token=second), (200, empty))

    def test_room_is_private_and_pair_is_limited_to_two_members(self):
        first, second, code = self.create_pair()
        outsider = self.request("POST", "/rooms", body={})[1]["token"]
        self.assertEqual(self.request("GET", "/healthz"), (200, {"ok": True}))
        self.assertEqual(self.request("GET", "/room"), (401, {"error": "unauthorized"}))
        for role, token in enumerate((first, second), start=1):
            self.assertEqual(
                self.request("GET", "/room", token=token),
                (200, {"invite": None, "paired": True, "role": role}),
            )
        self.assertEqual(
            self.request("POST", "/join", body={"invite": code}),
            (409, {"error": "room_full"}),
        )
        body = {"id": str(uuid.uuid4()), "kind": "miss"}
        self.assertEqual(self.request("POST", "/messages", body=body, token=first)[0], 200)
        status, empty = self.request("GET", "/messages", token=outsider)
        self.assertEqual(status, 200)
        self.assertEqual(empty["messages"], [])
        self.assertFalse(empty["hasOlder"])
        with closing(self.store.connect()) as db:
            stored = [row[0] for row in db.execute("SELECT token_hash FROM members")]
        self.assertTrue(all(len(value) == 64 for value in stored))
        self.assertFalse({first, second, outsider}.intersection(stored))

    def recovery_for(self, token):
        member = self.store.authenticate(token)
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            return issue_recovery(db, member["room_id"], member["id"], member["role"])[0]

    def test_recover_original_member_with_existing_join_screen(self):
        first, second, invite = self.create_pair()
        body = {"id": str(uuid.uuid4()), "kind": "note", "text": "test"}
        self.assertEqual(self.request("POST", "/messages", body=body, token=second)[0], 200)
        saved = self.request("GET", "/home?scene=4&wardrobe=separates", token=second)[1]
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE rooms SET expires_at=0")
            before = [tuple(r) for r in db.execute("SELECT id,room_id,role,token_hash FROM members ORDER BY id")]
        grant = self.recovery_for(second)
        self.assertEqual(self.request("POST", "/join", body={"invite": invite})[0], 410)
        typed = "-".join(grant[i:i+5] for i in range(0, len(grant), 5)).lower()
        with ThreadPoolExecutor(max_workers=2) as pool:
            tries = [pool.submit(self.request, "POST", "/join", body={"invite": typed}) for _ in range(2)]
            results = sorted(f.result() for f in tries)
        self.assertEqual([r[0] for r in results], [200, 404])
        recovered = results[0][1]["token"]
        for token, role in [(first, 1), (second, 2), (recovered, 2)]:
            self.assertEqual(self.request("GET", "/room", token=token),
                             (200, {"invite": None, "paired": True, "role": role}))
        self.assertTrue(self.request("GET", "/messages", token=recovered)[1]["messages"][0]["mine"])
        current = self.request("GET", "/home?scene=4&wardrobe=separates", token=recovered)[1]
        for field in ("role", "revision", "draftScope", "positions", "garments"):
            self.assertEqual(saved[field], current[field])
        with closing(self.store.connect()) as db:
            self.assertEqual(before, [tuple(r) for r in db.execute("SELECT id,room_id,role,token_hash FROM members ORDER BY id")])
            self.assertEqual(db.execute("SELECT count(*) FROM recovery_grants").fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT token_hash FROM recovered_sessions").fetchone()[0], token_hash(recovered))
        newer = self.recovery_for(second)
        self.assertEqual(self.request("GET", "/room", token=recovered)[0], 200)
        self.assertEqual(self.request("POST", "/join", body={"invite": newer})[0], 200)
        self.assertEqual(self.request("GET", "/room", token=recovered)[0], 401)
        self.assertEqual(self.request("GET", "/room", token=first)[0], 200)

    def test_no_recovery_from_invalid_stale_or_reissued_code(self):
        first, second, _ = self.create_pair()
        solo = self.store.create_room()["token"]
        with self.assertRaises(ValueError):
            self.recovery_for(solo)
        stale = self.recovery_for(second)
        expired = self.recovery_for(second)
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE recovery_grants SET expires_at=0")
        for code in (stale, expired, "B" * 26):
            self.assertEqual(self.request("POST", "/join", body={"invite": code, "member_id": 1})[0], 404)
        orphan = self.recovery_for(second)
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE members SET token_hash=? WHERE token_hash=?", (token_hash("new"), token_hash(second)))
        self.assertEqual(self.request("POST", "/join", body={"invite": orphan})[0], 404)
        self.assertEqual(self.request("GET", "/room", token=first)[0], 200)

    def test_expired_pending_invite_rotates(self):
        _, created = self.request("POST", "/rooms", body={})
        old_invite = created["invite"]
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE rooms SET expires_at = 0")
        self.assertEqual(
            self.request("POST", "/join", body={"invite": old_invite}),
            (410, {"error": "invite_expired"}),
        )
        status, refreshed = self.request("GET", "/room", token=created["token"])
        self.assertEqual(status, 200)
        self.assertFalse(refreshed["paired"])
        self.assertNotEqual(refreshed["invite"], old_invite)
        self.assertEqual(self.request("POST", "/join", body={"invite": refreshed["invite"]})[0], 200)

    def test_join_admits_only_one_of_two_concurrent_requests(self):
        _, created = self.request("POST", "/rooms", body={})
        body = {"invite": created["invite"]}
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending = [pool.submit(self.request, "POST", "/join", body=body) for _ in range(2)]
            statuses = sorted(request.result()[0] for request in pending)
        self.assertEqual(statuses, [200, 409])

    def test_message_retry_validation_and_persistence(self):
        first, second, _ = self.create_pair()
        body = {"id": str(uuid.uuid4()), "kind": "note", "text": " 想和你一起吃晚饭 🫶 "}
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending = [pool.submit(self.request, "POST", "/messages", body=body, token=first) for _ in range(2)]
            results = [request.result() for request in pending]
        self.assertEqual(results[0], results[1])
        status, published = results[0]
        self.assertEqual(status, 200)
        message = published["message"]
        self.assertTrue(message["mine"])
        self.assertEqual(message["text"], body["text"].strip())
        self.assertEqual(message["seq"], 1)
        self.assertRegex(message["at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
        altered = {**body, "text": "different"}
        self.assertEqual(
            self.request("POST", "/messages", body=altered, token=first),
            (409, {"error": "message_conflict"}),
        )
        for invalid in ({**body, "text": " "}, {**body, "text": "你" * 1001}, {**body, "kind": []}):
            self.assertEqual(
                self.request("POST", "/messages", body=invalid, token=first),
                (400, {"error": "invalid_message"}),
            )
        reopened = Store(self.db_path)
        persisted, _ = reopened.read_messages(reopened.authenticate(second), None)
        self.assertEqual(persisted, [{**message, "mine": False}])

    def test_quick_buttons_expire_without_expiring_typed_messages(self):
        sender, receiver, _ = self.create_pair()
        labels = ("在干嘛", "工作中", "晚安啦")
        sent = [self.request("POST", "/messages", token=sender, body={"kind": "miss", "id": str(uuid.uuid4())})[1]["message"]]
        for label in labels:
            payload = {"kind": "note", "id": str(uuid.uuid4()), "text": label, "quick": True}
            sent.append(self.request("POST", "/messages", token=sender, body=payload)[1]["message"])
        typed = self.request("POST", "/messages", token=sender, body={"kind": "note", "id": str(uuid.uuid4()), "text": labels[0]})[1]["message"]
        self.assertNotIn("expiresAt", typed)
        self.store.expire_quick_messages(max(item["expiresAt"] for item in sent) - 86400)
        self.assertEqual(self.request("GET", "/state", token=receiver)[1]["unread"], 5)
        self.store.expire_quick_messages(max(item["expiresAt"] for item in sent))
        _, page = self.request("GET", "/messages", token=receiver)
        self.assertEqual([(m["kind"], m["text"]) for m in page["messages"]], [("retracted", "")] * 4 + [("note", labels[0])])
        self.assertEqual(self.request("GET", "/state", token=receiver)[1]["unread"], 1)
        self.assertEqual(self.request("GET", "/retractions", token=receiver)[1]["retractions"], [item["seq"] for item in sent])

    def test_voice_is_unread_until_recipient_opens_audio(self):
        sender, receiver, _ = self.create_pair()
        payload = {"id": str(uuid.uuid4()), "mime": "audio/mp4", "data": base64.b64encode(MP4).decode(), "durationMs": 1250}
        _, sent = self.request("POST", "/voices", token=sender, body=payload)
        seq = sent["message"]["seq"]
        self.assertFalse(sent["message"]["voiceRead"])
        _, text = self.request("POST", "/messages", token=sender, body={"kind": "note", "id": str(uuid.uuid4()), "text": "后面的文字"})
        self.request("POST", "/state", token=receiver, body={"read": text["message"]["seq"]})
        self.assertEqual(self.request("GET", "/state", token=receiver)[1]["unread"], 1)
        self.assertEqual(self.request("POST", "/messages/voice-read", token=sender, body={"seq": seq})[0], 403)
        path = sent["message"]["voice"]["url"].removeprefix(API_ROOT)
        self.assertEqual(self.request("GET", path, token=sender), (200, MP4))
        self.assertEqual(self.request("HEAD", path, token=receiver), (200, b""))
        self.assertEqual(self.request("GET", "/state", token=receiver)[1]["unread"], 1)
        self.assertEqual(self.request("GET", path, token=receiver), (200, MP4))
        status, state = self.request("GET", "/state", token=receiver)
        self.assertEqual((status, state["unread"]), (200, 0))
        self.assertEqual(self.request("GET", "/retractions", token=sender)[1]["voiceReads"], [seq])
        self.assertTrue(self.request("GET", "/messages", token=sender)[1]["messages"][0]["voiceRead"])
        self.assertEqual(self.request("POST", "/messages/voice-read", token=receiver, body={"seq": seq})[1]["version"], state["version"])

    def test_wait_returns_messages_sent_after_the_poll_starts(self):
        first, second, _ = self.create_pair()
        poll_started = threading.Event()
        read_messages = self.store.read_messages

        def track_poll(*args):
            messages = read_messages(*args)
            poll_started.set()
            return messages

        body = {"id": str(uuid.uuid4()), "kind": "hug"}
        with patch.object(self.store, "read_messages", side_effect=track_poll), ThreadPoolExecutor() as pool:
            waiting = pool.submit(self.request, "GET", "/messages?after=0&wait=4", token=second)
            self.assertTrue(poll_started.wait(2))
            self.assertEqual(self.request("POST", "/state", token=first, body={"typing": True})[0], 200)
            self.assertFalse(waiting.done())
            status, result = self.request("POST", "/messages", body=body, token=first)
            self.assertEqual(status, 200)
            received_status, received = waiting.result(timeout=2)
            self.assertEqual(received_status, 200)
            self.assertEqual(received["messages"], [{**result["message"], "mine": False}])
            self.assertTrue(received["state"]["peerTyping"])
        self.assertEqual(self.request("GET", "/messages?after=1&wait=1", token=second)[1]["messages"], [])

    def test_recent_snapshot_and_incremental_pages_preserve_order(self):
        first, second, _ = self.create_pair()
        member = self.store.authenticate(first)
        for _ in range(MESSAGE_LIMIT + 3):
            self.store.post_message(member, {"id": str(uuid.uuid4()), "kind": "home"})
        _, snapshot = self.request("GET", "/messages?wait=ignored", token=second)
        self.assertEqual([event["seq"] for event in snapshot["messages"]], list(range(4, MESSAGE_LIMIT + 4)))
        self.assertTrue(snapshot["hasOlder"])
        _, older = self.request("GET", "/messages?before=4&wait=ignored", token=second)
        self.assertEqual([event["seq"] for event in older["messages"]], [1, 2, 3])
        self.assertFalse(older["hasOlder"])
        self.assertEqual(self.request("GET", "/messages?before=1", token=second)[1]["messages"], [])
        for path in ("/messages?before=0", "/messages?before=4&after=0"):
            self.assertEqual(self.request("GET", path, token=second), (400, {"error": "invalid_request"}))
        _, first_page = self.request("GET", "/messages?after=0", token=second)
        _, second_page = self.request("GET", f"/messages?after={MESSAGE_LIMIT}", token=second)
        sequence = [event["seq"] for event in first_page["messages"] + second_page["messages"]]
        self.assertEqual(sequence, list(range(1, MESSAGE_LIMIT + 4)))

    def test_message_pages_budget_full_unicode_notes_and_quotes(self):
        first, second, _ = self.create_pair()
        member = self.store.authenticate(first)
        text = "🫶" * 1000
        total = 80
        self.store.post_message(member, {"id": str(uuid.uuid4()), "kind": "note", "text": text})
        for _ in range(total - 1):
            self.store.post_message(member, {"id": str(uuid.uuid4()), "kind": "note", "text": text, "replyTo": 1})

        status, recent = self.request("GET", "/messages", token=second)
        self.assertEqual(status, 200)
        self.assertTrue(recent["hasOlder"])
        self.assertLess(len(recent["messages"]), total)
        self.assertLessEqual(len(encode_json(recent)), MESSAGE_PAGE_MAX_BYTES)
        newest = recent["messages"][-1]
        self.assertEqual((newest["seq"], newest["text"], newest["reply"]["text"]), (total, text, text))

        backwards = [message["seq"] for message in recent["messages"]]
        while recent["hasOlder"]:
            previous_cursor = backwards[0]
            status, recent = self.request("GET", f"/messages?before={previous_cursor}", token=second)
            self.assertEqual(status, 200)
            self.assertLessEqual(len(encode_json(recent)), MESSAGE_PAGE_MAX_BYTES)
            older = [message["seq"] for message in recent["messages"]]
            self.assertTrue(older)
            self.assertLess(older[-1], previous_cursor)
            backwards = older + backwards
        self.assertEqual(backwards, list(range(1, total + 1)))

        forwards = []
        while not forwards or forwards[-1] < total:
            after = forwards[-1] if forwards else 0
            status, incremental = self.request("GET", f"/messages?after={after}", token=second)
            self.assertEqual(status, 200)
            self.assertLessEqual(len(encode_json(incremental)), MESSAGE_PAGE_MAX_BYTES)
            newer = [message["seq"] for message in incremental["messages"]]
            self.assertTrue(newer)
            self.assertGreater(newer[0], after)
            forwards.extend(newer)
        self.assertEqual(forwards, backwards)

    def test_long_unicode_note_and_reply_are_scoped_to_room(self):
        first, second, _ = self.create_pair()
        outsider = self.request("POST", "/rooms", body={})[1]["token"]
        original = {"id": str(uuid.uuid4()), "kind": "note", "text": "🫶" * 1000}
        status, delivered = self.request("POST", "/messages", body=original, token=first)
        self.assertEqual(status, 200)
        self.assertEqual(delivered["message"]["text"], original["text"])
        reply = {"id": str(uuid.uuid4()), "kind": "note", "text": "我也想你", "replyTo": 1}
        for body, token in (({**reply, "replyTo": True}, second), ({**reply, "replyTo": 2}, second), (reply, outsider)):
            self.assertEqual(
                self.request("POST", "/messages", body=body, token=token), (400, {"error": "invalid_reply"})
            )
        status, received = self.request("POST", "/messages", body=reply, token=second)
        self.assertEqual(status, 200)
        self.assertEqual(received["message"]["reply"], {"seq": 1, "kind": "note", "text": original["text"], "mine": False})
        self.assertEqual(self.request("POST", "/messages", body=reply, token=second), (status, received))
        self.assertEqual(
            self.request("POST", "/messages", body={**reply, "replyTo": 2}, token=second),
            (409, {"error": "message_conflict"}),
        )
        self.assertEqual(
            self.request("GET", "/messages?before=3", token=first)[1]["messages"][1]["reply"],
            {**received["message"]["reply"], "mine": True},
        )

    def test_state_tracks_monotonic_read_and_persistent_anniversary(self):
        first, second, _ = self.create_pair()
        self.assertEqual(self.request("GET", "/state"), (401, {"error": "unauthorized"}))
        baseline = {"version": 0, "retractionVersion": 0, "peerRead": 0, "ownRead": 0, "unread": 0,
                    "peerTyping": False, "anniversary": None}
        self.assertEqual(self.request("GET", "/state", token=first), (200, baseline))
        self.request("POST", "/messages", token=first, body={"id": str(uuid.uuid4()), "kind": "miss"})
        for invalid in ({"read": 2}, {"read": True}, {"read": None}, {"typing": 1},
                        {"anniversary": "2023-02-29"}, {"anniversary": "2024-2-9"}, {"anniversary": "9999-01-01"}):
            self.assertEqual(self.request("POST", "/state", token=second, body=invalid), (400, {"error": "invalid_state"}))
        changed = self.request("POST", "/state", token=second, body={"read": 1, "anniversary": "2024-02-29"})[1]
        self.assertEqual(changed, {**baseline, "version": 2, "ownRead": 1, "anniversary": "2024-02-29"})
        self.assertEqual(self.request("POST", "/state", token=second, body={"read": 0}), (200, changed))
        observed = self.request("GET", "/messages?after=1&state=0&wait=3", token=first)[1]
        self.assertEqual(observed, {"messages": [], "state": {**changed, "peerRead": 1, "ownRead": 0}})
        reopened = Store(self.db_path)
        self.assertEqual(reopened.read_state(reopened.authenticate(first))[0], observed["state"])
        cleared = self.request("POST", "/state", token=first, body={"anniversary": None})[1]
        self.assertEqual(cleared, {**observed["state"], "version": 3, "anniversary": None})

    def test_unread_counts_incoming_messages_excluding_retractions_and_read_messages(self):
        first, second, _ = self.create_pair()
        quick_messages = [{"kind": "miss"}] + [
            {"kind": "note", "text": text} for text in ("在干嘛", "工作中", "晚安啦")
        ]
        for index, quick in enumerate(quick_messages, 1):
            body = {**quick, "id": str(uuid.uuid4())}
            sent = self.request("POST", "/messages", token=first, body=body)
            self.assertEqual(self.request("POST", "/messages", token=first, body=body), sent)
            state = self.request("GET", "/state", token=second)[1]
            self.assertEqual((state["version"], state["unread"]), (index, index))
        self.request("POST", "/messages", token=second, body={"id": str(uuid.uuid4()), "kind": "note", "text": "收到"})
        self.assertEqual(self.request("GET", "/messages?before=2", token=second)[1]["state"]["unread"], 4)
        self.assertEqual(self.request("GET", "/state", token=first)[1]["unread"], 1)
        self.request("POST", "/messages/retract", token=first, body={"seq": 3})
        self.assertEqual(self.request("GET", "/state", token=second)[1]["unread"], 3)
        self.assertEqual(self.request("POST", "/state", token=second, body={"read": 1})[1]["unread"], 2)
        self.assertEqual(self.request("POST", "/state", token=second, body={"read": 4})[1]["unread"], 0)

    def test_state_counts_mixed_unread_without_scanning_read_history(self):
        first, second, _ = self.create_pair()
        peer, member = self.store.authenticate(first), self.store.authenticate(second)
        room = member["room_id"]
        with closing(self.store.connect()) as db, db:
            db.executemany(
                "INSERT INTO messages(room_id, seq, sender_id, client_id, kind, text, at, voice_read_version) "
                "VALUES(?, ?, ?, ?, ?, '', '2026-11-01', ?)",
                ((room, seq, member["id"] if seq == 2003 else peer["id"], str(seq),
                  {1: "voice", 2: "voice", 2002: "retracted", 2004: "voice"}.get(seq, "note"),
                  int(seq == 2)) for seq in range(1, 2005)),
            )
            db.execute("UPDATE members SET read_seq = 2000 WHERE id = ?", (member["id"],))
            db.commit()
            # Bound VM work instead of wall time. Only one incoming note and two unplayed voices count.
            steps = []
            db.set_progress_handler(lambda: steps.append(1) or 0, 100)
            row = self.store.room_state_row(db, member)
            db.set_progress_handler(None, 0)
            self.assertEqual(row["unread"], 3)
            self.assertLess(len(steps), 20)
        self.assertEqual(Store(self.db_path).read_state(member)[0]["unread"], 3)

    def test_state_poll_wakes_for_typing_and_effective_expiry(self):
        first, second, _ = self.create_pair()
        poll_started = threading.Event()
        read_state = self.store.read_state

        def track_poll(*args):
            state = read_state(*args)
            poll_started.set()
            return state

        with patch("app.TYPING_TTL", 0.75), patch.object(self.store, "read_state", side_effect=track_poll):
            with ThreadPoolExecutor() as pool:
                pending = pool.submit(self.request, "GET", "/messages?after=0&state=0&wait=4", token=first)
                self.assertTrue(poll_started.wait(2))
                self.assertFalse(pending.done())
                self.assertFalse(self.request("POST", "/state", body={"typing": True}, token=second)[1]["peerTyping"])
                observed = pending.result(timeout=2)[1]
            self.assertEqual(observed["messages"], [])
            typed = observed["state"]
            self.assertTrue(typed["peerTyping"])
            self.assertEqual(typed["version"], 1)
            self.assertEqual(self.request("POST", "/state", body={"typing": True}, token=second)[1]["version"], 1)
            expired = self.request("GET", "/messages?after=0&state=1&wait=4", token=first)[1]["state"]
            self.assertEqual(expired, {**typed, "peerTyping": False, "version": 2})
        self.assertEqual(self.request("POST", "/state", body={"typing": True}, token=second)[1]["version"], 3)
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE members SET typing_until = ? WHERE role = 2", (time.time() - 1,))
        reopened = Store(self.db_path)
        self.assertEqual(reopened.read_state(reopened.authenticate(first))[0], {**expired, "version": 4})

    def test_legacy_database_preserves_tokens_and_messages_on_upgrade(self):
        legacy_db = self.db_path.with_name("legacy.sqlite3")
        legacy_first = "A" * 43
        legacy_second = "B" * 43
        sample_id = str(uuid.uuid4())
        with closing(sqlite3.connect(legacy_db)) as db, db:
            db.executescript(SCHEMA)
            db.execute("INSERT INTO rooms (id, invite, expires_at) VALUES (1, '23456789AB', 2000000000)")
            db.execute("INSERT INTO members (id, room_id, role, token_hash) VALUES (1, 1, 1, ?)", (token_hash(legacy_first),))
            db.execute("INSERT INTO members (id, room_id, role, token_hash) VALUES (2, 1, 2, ?)", (token_hash(legacy_second),))
            db.execute(
                "INSERT INTO messages (room_id, seq, sender_id, client_id, kind, text, at) VALUES (1, 1, 1, ?, 'miss', '', ?)",
                (sample_id, "2026-12-03T10:00:00.000Z"),
            )
        upgraded = Store(legacy_db)
        recipient = upgraded.authenticate(legacy_second)
        self.assertTrue(upgraded.room(recipient)["paired"])
        snapshot = upgraded.messages(recipient, None, 0)
        self.assertEqual(snapshot["messages"], [{
            "id": sample_id, "seq": 1, "kind": "miss", "text": "", "at": "2026-12-03T10:00:00.000Z", "mine": False,
        }])
        self.assertEqual(snapshot["state"], {
            "version": 0, "retractionVersion": 0, "peerRead": 0, "ownRead": 0, "unread": 1,
            "peerTyping": False, "anniversary": None,
        })
        reply = upgraded.post_message(recipient, {"id": str(uuid.uuid4()), "kind": "hug", "replyTo": 1})
        self.assertEqual(reply["message"]["reply"], {"seq": 1, "kind": "miss", "text": "", "mine": False})
        self.assertEqual(Store(legacy_db).authenticate(legacy_first)["id"], 1)

    def make_photo(self, data=PNG, mime="image/png", **other_fields):
        return {"id": str(uuid.uuid4()), "mime": mime, "data": base64.b64encode(data).decode(), **other_fields}

    def test_photo_upload_is_private_and_idempotent(self):
        first, second, _ = self.create_pair()
        outsider = self.request("POST", "/rooms", body={})[1]["token"]
        body = self.make_photo()
        self.assertEqual(self.request("POST", "/photos", body=body), (401, {"error": "unauthorized"}))
        status, result = self.request("POST", "/photos", body=body, token=first)
        self.assertEqual(status, 200)
        message = result["message"]
        path = f"/photos/{body['id']}"
        self.assertEqual(message["kind"], "photo")
        self.assertEqual(message["text"], "照片")
        self.assertEqual(message["photo"], {
            "id": body["id"], "mime": body["mime"], "bytes": len(PNG), "url": f"{API_ROOT}{path}",
        })
        self.assertEqual(self.request("POST", "/photos", body=body, token=first), (200, result))
        different_image = self.make_photo(GIF, "image/gif", id=body["id"])
        self.assertEqual(
            self.request("POST", "/photos", body=different_image, token=first), (409, {"error": "message_conflict"})
        )
        self.assertEqual(self.request("POST", "/photos", body=body, token=second), (409, {"error": "message_conflict"}))
        self.assertEqual(self.request("GET", path), (401, {"error": "unauthorized"}))
        self.assertEqual(self.request("GET", path, token=outsider), (404, {"error": "photo_not_found"}))
        self.assertEqual(self.request("GET", path, token=second), (200, PNG))
        self.assertEqual(self.request("GET", path + "/extra", token=second), (404, {"error": "photo_not_found"}))
        self.assertEqual(self.request("GET", "/messages", token=second)[1]["messages"], [{**message, "mine": False}])

    def test_photo_validation_and_room_quota_rollback(self):
        first, second, _ = self.create_pair()
        for body in (
            self.make_photo(PNG, "image/svg+xml"), self.make_photo(PNG, "image/gif"),
            self.make_photo(b"<svg></svg>"), self.make_photo(data=b""),
            {**self.make_photo(), "id": str(uuid.uuid1())},
            {**self.make_photo(), "data": "data:image/png;base64," + self.make_photo()["data"]},
        ):
            self.assertEqual(self.request("POST", "/photos", body=body, token=first), (400, {"error": "invalid_photo"}))
        with patch("app.PHOTO_LIMIT", len(PNG) - 5):
            self.assertEqual(
                self.request("POST", "/photos", body=self.make_photo(), token=first), (413, {"error": "photo_too_large"})
            )
        with patch("app.PHOTO_ROOM_QUOTA", len(PNG)):
            sent = self.request("POST", "/photos", body=self.make_photo(), token=first)[1]["message"]
            self.assertEqual(
                self.request("POST", "/photos", body=self.make_photo(), token=second), (413, {"error": "photo_quota_exceeded"})
            )
            self.assertEqual(self.request("POST", "/messages/retract", body={"seq": sent["seq"]}, token=first)[0], 200)
            status, sent_again = self.request("POST", "/photos", body=self.make_photo(), token=second)
            self.assertEqual(status, 200)
            self.assertEqual(sent_again["message"]["seq"], 2)

    def test_retract_removes_photo_bytes_and_updates_reply_and_cursor(self):
        first, second, _ = self.create_pair()
        photo = self.make_photo()
        sent = self.request("POST", "/photos", body=photo, token=first)[1]["message"]
        note = {"id": str(uuid.uuid4()), "kind": "note", "text": "原短笺", "replyTo": sent["seq"]}
        reply = self.request("POST", "/messages", body=note, token=second)[1]["message"]
        seq = sent["seq"]
        self.assertEqual(reply["reply"]["kind"], "photo")
        self.assertEqual(
            self.request("POST", "/messages/retract", body={"seq": seq}, token=second), (403, {"error": "not_message_author"})
        )
        tombstone = {"id": sent["id"], "seq": seq, "kind": "retracted", "text": "", "at": sent["at"], "mine": True}
        with ThreadPoolExecutor() as pool:
            pending = pool.submit(self.request, "GET", "/messages?after=2&state=2&wait=4", token=second)
            self.assertEqual(self.request("POST", "/messages/retract", body={"seq": seq}, token=first), (200, {"message": tombstone}))
            self.assertEqual(pending.result(timeout=2)[1]["state"]["retractionVersion"], 1)
        self.assertEqual(self.request("POST", "/messages/retract", body={"seq": seq}, token=first), (200, {"message": tombstone}))
        self.assertEqual(self.request("POST", "/photos", body=photo, token=first), (200, {"message": tombstone}))
        self.assertEqual(self.request("POST", "/photos", body=photo, token=second), (409, {"error": "message_conflict"}))
        self.assertEqual(self.request("GET", f"/photos/{sent['id']}", token=second), (404, {"error": "photo_not_found"}))
        updated = self.request("GET", "/messages", token=second)[1]
        self.assertEqual(updated["messages"][0], {**tombstone, "mine": False})
        self.assertEqual(updated["messages"][1]["reply"], {"seq": seq, "kind": "retracted", "text": "", "mine": False})
        self.assertEqual(updated["state"]["version"], 3)
        self.assertEqual(self.request("GET", "/retractions", token=first), (200, {"retractions": [seq], "version": 1}))
        with closing(self.store.connect()) as db:
            self.assertIsNone(db.execute("SELECT 1 FROM photos").fetchone())
        self.assertEqual(self.request("POST", "/messages/retract", body={"seq": 2}, token=second)[0], 200)
        self.assertEqual(self.request("GET", "/retractions?after=1", token=first), (200, {"retractions": [2], "version": 2}))
        self.assertEqual(self.request("GET", "/retractions?after=2", token=first), (200, {"retractions": [], "version": 2}))
        self.assertEqual(self.request("GET", "/messages", token=first)[1]["messages"][1]["text"], "")

    def make_voice(self, data=MP4, mime="audio/mp4", **other_fields):
        return {
            "id": str(uuid.uuid4()), "mime": mime, "data": base64.b64encode(data).decode(), "durationMs": 1450,
            **other_fields,
        }

    def test_voice_upload_preserves_private_media_and_reply(self):
        first, second, _ = self.create_pair()
        other_room = self.request("POST", "/rooms", body={})[1]["token"]
        photo = self.request("POST", "/photos", body=self.make_photo(), token=first)[1]["message"]
        self.assertEqual(photo["seq"], 1)
        voice = self.make_voice(replyTo=1)
        path = f"/voices/{voice['id']}"
        self.assertEqual(self.request("POST", "/voices", body=voice), (401, {"error": "unauthorized"}))
        status, delivered = self.request("POST", "/voices", body=voice, token=second)
        self.assertEqual(status, 200)
        message = delivered["message"]
        self.assertEqual((message["seq"], message["kind"], message["text"]), (2, "voice", "语音"))
        self.assertEqual(message["voice"], {
            "id": voice["id"], "mime": "audio/mp4", "bytes": len(MP4), "url": f"{API_ROOT}{path}", "durationMs": 1450,
        })
        self.assertEqual(message["reply"], {"seq": 1, "kind": "photo", "text": "照片", "mine": False})
        self.assertEqual(self.request("POST", "/voices", body=voice, token=second), (200, delivered))
        self.assertEqual(self.request("POST", "/voices", body={**voice, "durationMs": 200}, token=second),
                         (409, {"error": "message_conflict"}))
        self.assertEqual(self.request("GET", path), (401, {"error": "unauthorized"}))
        self.assertEqual(self.request("GET", path, token=other_room), (404, {"error": "voice_not_found"}))
        self.assertEqual(self.request("GET", path, token=first), (200, MP4))
        self.assertEqual(self.request("GET", f"/photos/{photo['id']}", token=second), (200, PNG))

    def test_validate_voice_containers_size_and_duration(self):
        first, _, _ = self.create_pair()
        for body in (
            self.make_voice(PNG, "audio/mp4"), self.make_voice(MP4, "audio/webm"),
            self.make_voice(MP4, "audio/ogg"), self.make_voice(MP4, "audio/wav"),
            self.make_voice(durationMs=199), self.make_voice(durationMs=60_001), self.make_voice(durationMs=True),
        ):
            self.assertEqual(self.request("POST", "/voices", body=body, token=first), (400, {"error": "invalid_voice"}))
        for data, mime in ((WEBM, "audio/webm"), (OGG, "audio/ogg")):
            upload = self.make_voice(data, mime, durationMs=60_000)
            self.assertEqual(self.request("POST", "/voices", body=upload, token=first)[0], 200)
            self.assertEqual(self.request("GET", f"/voices/{upload['id']}", token=first), (200, data))
        with patch("app.VOICE_LIMIT", len(MP4) - 1):
            self.assertEqual(self.request("POST", "/voices", body=self.make_voice(), token=first),
                             (413, {"error": "voice_too_large"}))

    def test_retracting_voice_reserves_url_and_frees_quota(self):
        first, second, _ = self.create_pair()
        voice = self.make_voice()
        with patch("app.VOICE_ROOM_QUOTA", len(MP4)):
            original = self.request("POST", "/voices", body=voice, token=first)[1]["message"]
            self.assertEqual(self.request("POST", "/voices", body=self.make_voice(), token=second),
                             (413, {"error": "voice_quota_exceeded"}))
            self.assertEqual(self.request("POST", "/messages/retract", body={"seq": original["seq"]}, token=first)[0], 200)
            with closing(self.store.connect()) as db:
                self.assertIsNone(db.execute("SELECT 1 FROM voices").fetchone())
            self.assertEqual(self.request("GET", f"/voices/{voice['id']}", token=second), (404, {"error": "voice_not_found"}))
            self.assertEqual(self.request("POST", "/voices", body=voice, token=second), (409, {"error": "message_conflict"}))
            status, published = self.request("POST", "/voices", body=self.make_voice(), token=second)
            self.assertEqual(status, 200)
            self.assertEqual(published["message"]["seq"], 2)

    def test_meal_checkins_use_shanghai_day_and_private_room_photos(self):
        first, second, _ = self.create_pair()
        other_room = self.request("POST", "/rooms", body={})[1]["token"]
        checkin = self.make_photo(meal="lunch", date="1999-01-01")
        self.assertEqual(self.request("POST", "/meals", body=checkin), (401, {"error": "unauthorized"}))
        self.assertEqual(self.request("GET", "/meals"), (401, {"error": "unauthorized"}))
        with patch("app.meal_now", return_value=datetime(2026, 12, 3, 16, 30, tzinfo=timezone.utc)):
            status, result = self.request("POST", "/meals", body=checkin, token=first)
            self.assertEqual(status, 200)
            path = f"/meals/photos/{checkin['id']}"
            self.assertEqual(result["meal"], {
                "id": checkin["id"], "date": "2026-12-04", "meal": "lunch", "at": "2026-12-03T16:30:00.000Z",
                "mine": True, "photo": {"id": checkin["id"], "mime": "image/png", "bytes": len(PNG), "url": API_ROOT + path},
            })
            status, second_meal = self.request("POST", "/meals", body=self.make_photo(meal="lunch"), token=second)
            self.assertEqual(status, 200)
            snapshot = self.request("GET", "/meals", token=second)[1]
            self.assertEqual((snapshot["today"], snapshot["hasOlder"], snapshot["nextBefore"]), ("2026-12-04", False, None))
            self.assertCountEqual(snapshot["meals"], [{**result["meal"], "mine": False}, second_meal["meal"]])
            self.assertEqual(self.request("GET", "/meals", token=other_room)[1]["meals"], [])
        self.assertEqual(self.request("GET", path, token=second), (200, PNG))
        self.assertEqual(self.request("GET", path), (401, {"error": "unauthorized"}))
        self.assertEqual(self.request("GET", path, token=other_room), (404, {"error": "meal_not_found"}))
        with patch("app.meal_now", return_value=datetime(2026, 12, 4, 16, 30, tzinfo=timezone.utc)):
            self.assertEqual(self.request("POST", "/meals", body=checkin, token=first), (200, result))
        self.assertEqual(self.request("GET", "/messages", token=first)[1]["messages"], [])

    def test_meal_history_is_read_only_after_shanghai_midnight(self):
        first, second, _ = self.create_pair()
        day = "2026-12-04"
        breakfast = self.make_photo(meal="breakfast", expectedDay=day)
        with patch("app.meal_now", return_value=datetime(2026, 12, 4, 15, 59, tzinfo=timezone.utc)):
            created = self.request("POST", "/meals", body=breakfast, token=first)
            self.assertEqual(created[0], 200)

        with patch("app.meal_now", return_value=datetime(2026, 12, 4, 16, tzinfo=timezone.utc)):
            self.assertEqual(self.request("POST", "/meals", body=breakfast, token=first), created)
            closed = (409, {"error": "meal_day_closed"})
            for slot in (self.make_photo(meal="lunch", expectedDay=day),
                         self.make_photo(meal="breakfast", expectedDay=day, replaceId=breakfast["id"])):
                self.assertEqual(self.request("POST", "/meals", body=slot, token=first), closed)
            self.assertEqual(self.request("POST", "/meals/remove", body={"id": breakfast["id"]}, token=first), closed)
            history = self.request("GET", "/meals?limit=1&before=2026-12-05", token=second)[1]
            self.assertEqual((history["firstDay"], history["today"]), (day, "2026-12-05"))
            self.assertEqual(history["meals"], [{**created[1]["meal"], "mine": False}])
            self.assertEqual(self.request("GET", "/meals/photos/" + breakfast["id"], token=second), (200, PNG))

    def test_old_full_album_accepts_new_meals_and_preserves_history(self):
        first, second, _ = self.create_pair()
        # Match the old near-full album using only its byte counter. The
        # upload itself goes through the HTTP handler with a real JPEG.
        with patch("app.meal_now", return_value=datetime(2026, 12, 24, 6, tzinfo=timezone.utc)):
            previous = self.make_photo(meal="breakfast")
            self.assertEqual(self.request("POST", "/meals", body=previous, token=first)[0], 200)
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE meal_entries SET bytes=? WHERE id=?", (50 * 1024 * 1024 - 1024, previous["id"]))
        jpeg = (Path(__file__).resolve().parents[1] / "ops/ios-ui/widget-pair.jpg").read_bytes()
        with patch("app.meal_now", return_value=datetime(2026, 12, 25, 6, tzinfo=timezone.utc)):
            for sender, reader in [(first, second), (second, first)]:
                body = self.make_photo(jpeg, "image/jpeg", meal="breakfast", expectedDay="2026-12-25")
                with patch("app.MEAL_ROOM_QUOTA", 50 * 1024 * 1024):
                    self.assertEqual(self.request("POST", "/meals", body=body, token=sender),
                                     (413, {"error": "meal_quota_exceeded"}))
                saved = self.request("POST", "/meals", body=body, token=sender)
                self.assertEqual(saved[0], 200)
                self.assertEqual(self.request("POST", "/meals", body=body, token=sender), saved)
                self.assertEqual(self.request("GET", "/meals/photos/" + body["id"], token=reader), (200, jpeg))
        self.assertEqual(self.request("GET", "/meals/photos/" + previous["id"], token=second), (200, PNG))
        self.assertEqual(len(self.request("GET", "/meals", token=second)[1]["meals"]), 3)

    def test_new_photo_writes_reserve_disk_without_losing_old_meals_or_retries(self):
        first, second, _ = self.create_pair()
        original = self.make_photo(meal="lunch")
        saved = self.request("POST", "/meals", body=original, token=first)
        self.assertEqual(saved[0], 200)
        with patch("app.shutil.disk_usage") as usage:
            usage.return_value.free = 1024
            denied = (507, {"error": "photo_storage_low"})
            self.assertEqual(self.request("POST", "/photos", body=self.make_photo(), token=second), denied)
            replacement = self.make_photo(meal="lunch", replaceId=original["id"])
            self.assertEqual(self.request("POST", "/meals", body=replacement, token=first), denied)
            self.assertEqual(self.request("POST", "/meals", body=original, token=first), saved)
            self.assertEqual(self.request("GET", "/meals/photos/" + original["id"], token=second), (200, PNG))
            self.assertEqual(self.request("GET", "/messages", token=first)[1]["messages"], [])

    def test_slash_escaped_photo_keeps_same_decoded_limit(self):
        from app import PHOTO_LIMIT
        first, second, _ = self.create_pair()
        jpeg = b"\xff\xd8" + b"\xff" * (PHOTO_LIMIT - 4) + b"\xff\xd9"
        def encoded(data):
            return json.dumps(self.make_photo(data, "image/jpeg", meal="dinner")).replace("/", "\\/").encode()
        wire = encoded(jpeg)
        self.assertGreater(len(wire), 5 * 1024 * 1024)
        status, result = self.request("POST", "/meals", body=wire, token=first)
        self.assertEqual(status, 200)
        self.assertEqual(result["meal"]["photo"]["bytes"], PHOTO_LIMIT)
        self.assertEqual(self.request("POST", "/meals", body=encoded(jpeg + b"x"), token=second),
                         (413, {"error": "photo_too_large"}))

    def test_android_motion_photo_keeps_primary_photo_and_drops_appended_video(self):
        primary = base64.b64decode(
            "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIx"
            "wcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy"
            "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xA"
            "AUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oA"
            "DAMBAAIRAxEAPwCfAEL1/9k=")
        # An APP segment can contain its own thumbnail end marker.
        primary = primary[:2] + b"\xff\xe1\x00\x08abc\xff\xd9x" + primary[2:]
        first, second, _ = self.create_pair()
        body = self.make_photo(primary + b"\x00\x00\x00\x18ftypmp42video", "image/jpeg", meal="lunch")
        code, result = self.request("POST", "/meals", token=second, body=body)
        self.assertEqual(code, 200)
        self.assertEqual(result["meal"]["photo"]["bytes"], len(primary))
        self.assertEqual(self.request("GET", "/meals/photos/" + body["id"], token=first), (200, primary))
        self.assertEqual(self.request("POST", "/meals", token=second, body=body), (200, result))
        from heart_vault import PrivateVault
        from test_heart_vault import Storage
        self.store.vault = PrivateVault(self.store.connect, Storage(), bytes(32))
        for endpoint in ("/photos", "/vault"):
            photo = self.make_photo(primary + b"\x00\x00\x00\x18ftypmp42video", "image/jpeg")
            result = self.request("POST", endpoint, token=first, body=photo)
            self.assertEqual(result[0], 200)
            self.assertEqual(self.request("POST", endpoint, token=first, body=photo), result)
            path = ("/vault" if endpoint == "/vault" else "") + "/photos/" + photo["id"]
            self.assertEqual(self.request("GET", path, token=second), (200, primary))

    def test_meal_replace_is_explicit_concurrent_safe_and_retryable(self):
        first, second, _ = self.create_pair()
        original = self.make_photo(meal="breakfast")
        too_large = self.make_photo(PNG[:-12] * 2 + PNG[-12:], meal="breakfast", replaceId=original["id"])
        with patch("app.MEAL_ROOM_QUOTA", len(PNG)), patch("app.meal_now", return_value=datetime(2026, 12, 4, tzinfo=timezone.utc)):
            self.assertEqual(self.request("POST", "/meals", body=original, token=first)[0], 200)
            self.assertEqual(self.request("POST", "/meals", body=self.make_photo(meal="breakfast"), token=first),
                             (409, {"error": "meal_slot_taken"}))
            self.assertEqual(self.request("POST", "/meals", body=too_large, token=first),
                             (413, {"error": "meal_quota_exceeded"}))
            old_path = f"/meals/photos/{original['id']}"
            self.assertEqual(self.request("GET", old_path, token=second), (200, PNG))
            replacements = [self.make_photo(GIF, "image/gif", meal="breakfast", replaceId=original["id"]) for _ in range(2)]
            with ThreadPoolExecutor(max_workers=2) as pool:
                pending = [pool.submit(self.request, "POST", "/meals", body=item, token=first) for item in replacements]
                results = [future.result() for future in pending]
            self.assertEqual(sorted(result[0] for result in results), [200, 409])
            winner = next(index for index, result in enumerate(results) if result[0] == 200)
            saved = replacements[winner]
            self.assertEqual(self.request("POST", "/meals", body=saved, token=first), results[winner])
            self.assertEqual(self.request("POST", "/meals", body=original, token=first), (409, {"error": "meal_not_current"}))
            self.assertEqual(self.request("GET", old_path, token=second), (404, {"error": "meal_not_found"}))
            self.assertEqual(self.request("POST", "/meals/remove", body={"id": saved["id"]}, token=second),
                             (403, {"error": "not_meal_author"}))
            for _ in range(2):
                self.assertEqual(self.request("POST", "/meals/remove", body={"id": saved["id"]}, token=first),
                                 (200, {"removed": True}))
            self.assertEqual(self.request("GET", "/meals", token=first)[1]["meals"], [])
            with closing(self.store.connect()) as db:
                self.assertEqual(db.execute("SELECT SUM(bytes), SUM(length(data)) FROM meal_entries").fetchone()[:], (0, 0))

    def test_meal_history_pages_never_split_a_shanghai_day(self):
        first, second, _ = self.create_pair()
        for day in (5, 7, 11):
            with patch("app.meal_now", return_value=datetime(2026, 11, day, 1, tzinfo=timezone.utc)):
                for token in (first, second):
                    for slot in ("breakfast", "lunch", "dinner"):
                        self.assertEqual(self.request("POST", "/meals", body=self.make_photo(meal=slot), token=token)[0], 200)
        first_page = self.request("GET", "/meals?limit=2", token=first)[1]
        self.assertEqual([item["date"] for item in first_page["meals"]], ["2026-11-11"] * 6 + ["2026-11-07"] * 6)
        self.assertTrue(first_page["hasOlder"])
        self.assertEqual(first_page["nextBefore"], "2026-11-07")
        next_page = self.request("GET", "/meals?limit=2&before=2026-11-07", token=first)[1]
        self.assertEqual([item["date"] for item in next_page["meals"]], ["2026-11-05"] * 6)
        self.assertFalse(next_page["hasOlder"])
        self.assertIsNone(next_page["nextBefore"])
        self.assertEqual(self.request("GET", "/meals?before=2026-11-31", token=first), (400, {"error": "invalid_request"}))


if __name__ == "__main__":
    unittest.main()
