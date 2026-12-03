import http.client
import json
import tempfile
import threading
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from app import API_ROOT, MESSAGE_LIMIT, Server, Store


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
            data = json.dumps(body).encode()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=5)) as connection:
            connection.request(method, f"{API_ROOT}{path}", body=data, headers=headers)
            response = connection.getresponse()
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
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

    def test_room_is_private_and_pair_is_limited_to_two_members(self):
        first, second, code = self.create_pair()
        outsider = self.request("POST", "/rooms", body={})[1]["token"]
        self.assertEqual(self.request("GET", "/healthz"), (200, {"ok": True}))
        self.assertEqual(self.request("GET", "/room"), (401, {"error": "unauthorized"}))
        for token in (first, second):
            self.assertEqual(
                self.request("GET", "/room", token=token),
                (200, {"invite": None, "paired": True}),
            )
        self.assertEqual(
            self.request("POST", "/join", body={"invite": code}),
            (409, {"error": "room_full"}),
        )
        body = {"id": str(uuid.uuid4()), "kind": "miss"}
        self.assertEqual(self.request("POST", "/messages", body=body, token=first)[0], 200)
        self.assertEqual(self.request("GET", "/messages", token=outsider), (200, {"messages": []}))
        with closing(self.store.connect()) as db:
            stored = [row[0] for row in db.execute("SELECT token_hash FROM members")]
        self.assertTrue(all(len(value) == 64 for value in stored))
        self.assertFalse({first, second, outsider}.intersection(stored))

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
        for invalid in ({**body, "text": " "}, {**body, "text": "你" * 161}, {**body, "kind": []}):
            self.assertEqual(
                self.request("POST", "/messages", body=invalid, token=first),
                (400, {"error": "invalid_message"}),
            )
        reopened = Store(self.db_path)
        self.assertEqual(reopened.read_messages(reopened.authenticate(second), None), [{**message, "mine": False}])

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
            status, result = self.request("POST", "/messages", body=body, token=first)
            self.assertEqual(status, 200)
            self.assertEqual(waiting.result(timeout=2), (200, {"messages": [{**result["message"], "mine": False}]}))
        self.assertEqual(self.request("GET", "/messages?after=1&wait=1", token=second), (200, {"messages": []}))

    def test_recent_snapshot_and_incremental_pages_preserve_order(self):
        first, second, _ = self.create_pair()
        member = self.store.authenticate(first)
        for _ in range(MESSAGE_LIMIT + 3):
            self.store.post_message(member, {"id": str(uuid.uuid4()), "kind": "home"})
        _, snapshot = self.request("GET", "/messages?wait=ignored", token=second)
        self.assertEqual([event["seq"] for event in snapshot["messages"]], list(range(4, MESSAGE_LIMIT + 4)))
        _, first_page = self.request("GET", "/messages?after=0", token=second)
        _, second_page = self.request("GET", f"/messages?after={MESSAGE_LIMIT}", token=second)
        sequence = [event["seq"] for event in first_page["messages"] + second_page["messages"]]
        self.assertEqual(sequence, list(range(1, MESSAGE_LIMIT + 4)))


if __name__ == "__main__":
    unittest.main()
