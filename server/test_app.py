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
from pathlib import Path
from unittest.mock import patch

from app import API_ROOT, MESSAGE_LIMIT, MESSAGE_PAGE_MAX_BYTES, SCHEMA, Server, Store, encode_json, token_hash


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
        status, empty = self.request("GET", "/messages", token=outsider)
        self.assertEqual(status, 200)
        self.assertEqual(empty["messages"], [])
        self.assertFalse(empty["hasOlder"])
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
        for invalid in ({**body, "text": " "}, {**body, "text": "你" * 1001}, {**body, "kind": []}):
            self.assertEqual(
                self.request("POST", "/messages", body=invalid, token=first),
                (400, {"error": "invalid_message"}),
            )
        reopened = Store(self.db_path)
        persisted, _ = reopened.read_messages(reopened.authenticate(second), None)
        self.assertEqual(persisted, [{**message, "mine": False}])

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
        baseline = {"version": 0, "peerRead": 0, "peerTyping": False, "anniversary": None}
        self.assertEqual(self.request("GET", "/state", token=first), (200, baseline))
        self.request("POST", "/messages", token=first, body={"id": str(uuid.uuid4()), "kind": "miss"})
        for invalid in ({"read": 2}, {"read": True}, {"read": None}, {"typing": 1},
                        {"anniversary": "2023-02-29"}, {"anniversary": "2024-2-9"}, {"anniversary": "9999-01-01"}):
            self.assertEqual(self.request("POST", "/state", token=second, body=invalid), (400, {"error": "invalid_state"}))
        changed = self.request("POST", "/state", token=second, body={"read": 1, "anniversary": "2024-02-29"})[1]
        self.assertEqual(changed, {**baseline, "version": 1, "anniversary": "2024-02-29"})
        self.assertEqual(self.request("POST", "/state", token=second, body={"read": 0}), (200, changed))
        observed = self.request("GET", "/messages?after=1&state=0&wait=3", token=first)[1]
        self.assertEqual(observed, {"messages": [], "state": {**changed, "peerRead": 1}})
        reopened = Store(self.db_path)
        self.assertEqual(reopened.read_state(reopened.authenticate(first))[0], observed["state"])
        cleared = self.request("POST", "/state", token=first, body={"anniversary": None})[1]
        self.assertEqual(cleared, {**observed["state"], "version": 2, "anniversary": None})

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
        self.assertEqual(snapshot["state"], {"version": 0, "peerRead": 0, "peerTyping": False, "anniversary": None})
        reply = upgraded.post_message(recipient, {"id": str(uuid.uuid4()), "kind": "hug", "replyTo": 1})
        self.assertEqual(reply["message"]["reply"], {"seq": 1, "kind": "miss", "text": "", "mine": False})
        self.assertEqual(Store(legacy_db).authenticate(legacy_first)["id"], 1)


if __name__ == "__main__":
    unittest.main()
