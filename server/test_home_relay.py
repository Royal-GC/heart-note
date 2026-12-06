"""Kitchen and bedside interactions across old clients, restarts and retries."""
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from app import Store
from heart_home import HomeError


class RelayTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "pair.sqlite3"
        self.store = Store(self.path)
        first = self.store.create_room()
        self.a = self.store.authenticate(first["token"])
        self.b = self.store.authenticate(self.store.join_room(first["invite"])["token"])
        self.outsider = self.store.authenticate(self.store.create_room()["token"])
        self.home = self.store.home
        self.meal = {"action": "cook", "step": "prepare", "id": str(uuid4()), "dish": "青菜面"}
        self.flowers = {"action": "bouquet", "step": "leave", "id": str(uuid4())}

    def test_claim_legacy_serve_and_retry_after_archiving(self):
        self.home.change(self.a, self.meal, expanded=True)
        home = Store(self.path).home
        claimed = home.change(self.b, {**self.meal, "step": "claim"}, expanded=True)
        self.assertEqual(claimed["supper"]["phase"], "cooking")
        self.assertEqual(home.get(self.a)["supper"]["step"], "prepare")
        self.assertEqual(home.change(self.b, {**self.meal, "step": "claim"})["revision"], claimed["revision"])
        with self.assertRaises(HomeError) as blocked:
            home.change(self.a, {**self.meal, "step": "withdraw"})
        self.assertEqual(blocked.exception.current["supper"], claimed["supper"])
        serve = {**self.meal, "step": "serve"}
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda _: home.change(self.b, serve), range(2)))
        self.assertEqual(results[0]["revision"], results[1]["revision"])
        for diner in (self.b, self.a, self.a):
            home.change(diner, {"action": "enjoy", "id": self.meal["id"]})
        new_meal = {**self.meal, "id": str(uuid4()), "previousId": self.meal["id"]}
        archived = home.change(self.a, new_meal)["mealHistory"]
        self.assertEqual(archived[0]["diners"], ["2", "1"])
        self.assertEqual(archived[0]["phase"], "served")
        self.assertTrue(archived[0]["updatedAt"])
        self.assertEqual(home.get(self.outsider)["mealHistory"], [])
        for stale in (self.meal, serve, {"action": "enjoy", "id": self.meal["id"]}):
            with self.assertRaises(HomeError) as conflict:
                home.change(self.b, stale)
            self.assertEqual(conflict.exception.current["supper"]["id"], new_meal["id"])

    def test_withdraw_retry_cannot_revive_flowers_or_meals(self):
        for action, key in ((self.flowers, "bouquet"), (self.meal, "supper")):
            with self.subTest(key=key):
                self.home.change(self.a, action)
                withdraw = {**action, "step": "withdraw"}
                with self.assertRaises(HomeError):
                    self.home.change(self.b, withdraw)
                removed = self.home.change(self.a, withdraw)
                self.assertIsNone(removed[key])
                self.assertEqual(self.home.change(self.a, withdraw)["revision"], removed["revision"])
                with self.assertRaises(HomeError):
                    self.home.change(self.a, action)
                fresh = self.home.change(self.b, {**action, "id": str(uuid4())})
                self.assertEqual(self.home.change(self.a, withdraw)[key], fresh[key])

    def test_keep_vs_withdraw_and_competing_for_one_chair(self):
        def attempt(request):
            try:
                return self.home.change(*request)
            except HomeError:
                return None

        self.home.change(self.a, self.flowers)
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(attempt, [(self.a, {**self.flowers, "step": "withdraw"}),
                                              (self.b, {**self.flowers, "step": "keep"})]))
            self.assertEqual(sum(value is not None for value in results), 1)
            self.home.change(self.a, {"action": "furnish", "place": "living", "slot": "seat",
                                      "item": "armchair", "x": 1, "y": 1})
            chair = {"action": "walk", "place": "living", "x": 7, "y": 7,
                     "pose": "sit", "seat": "seat", "version": 1}
            results = list(pool.map(attempt, [(self.a, chair), (self.b, chair)]))
            self.assertEqual(sum(value is not None for value in results), 1)

    def test_shanghai_midnight_and_invite_acknowledgement(self):
        class Clock(datetime):
            now_utc = datetime(2026, 12, 5, 15, 59, 59, tzinfo=timezone.utc)

            @classmethod
            def now(cls, tz=None):
                return cls.now_utc.astimezone(tz)

        with patch("heart_home.datetime", Clock):
            self.assertEqual(self.home.change(self.a, {"action": "water"})["careTotal"], 1)
            self.assertEqual(self.home.change(self.a, {"action": "water"})["careTotal"], 1)
            Clock.now_utc = datetime(2026, 12, 5, 16, 0, 0, tzinfo=timezone.utc)
            self.assertEqual(self.home.change(self.a, {"action": "water"})["careTotal"], 2)
            invite = {"action": "invite", "place": "living", "id": str(uuid4())}
            self.home.change(self.a, invite)
            ack = {**invite, "accept": True}
            with self.assertRaisesRegex(HomeError, "house_invitation_changed"):
                self.home.change(self.b, ack)
            self.home.change(self.b, {"action": "move", "place": "living"})
            accepted = self.home.change(self.b, ack)
            self.assertTrue(accepted["invite"]["acceptedAt"])
            self.assertEqual(self.home.change(self.b, ack)["revision"], accepted["revision"])
            old_invite = dict(invite)
            invite["id"] = str(uuid4())
            self.home.change(self.a, invite)
            with self.assertRaisesRegex(HomeError, "house_invitation_changed"):
                self.home.change(self.a, old_invite)
            Clock.now_utc = datetime(2026, 12, 5, 16, 15, 0, tzinfo=timezone.utc)
            with self.assertRaisesRegex(HomeError, "house_invitation_changed"):
                self.home.change(self.b, {**invite, "accept": True})


if __name__ == "__main__":
    unittest.main()
