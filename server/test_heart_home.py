import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app import Store
from heart_home import HomeError


class LittleHomeTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "heart.sqlite3"
        self.store = Store(self.path)
        created = self.store.create_room()
        self.first_token = created["token"]
        second_token = self.store.join_room(created["invite"])["token"]
        guest_token = self.store.create_room()["token"]
        self.first = self.store.authenticate(self.first_token)
        self.second = self.store.authenticate(second_token)
        self.guest = self.store.authenticate(guest_token)

    def test_layout_and_avatars_are_shared_but_room_contents_are_isolated(self):
        home = self.store.home
        self.assertEqual(home.get(self.first)["furniture"]["living"]["seat"][0], "loveseat")
        result = home.change(self.first, {"action": "furnish", "place": "living", "slot": "seat",
                                          "item": "armchair", "x": 2, "y": 2})
        self.assertEqual(result["revision"], 1)
        self.assertEqual(home.get(self.second)["furniture"]["living"]["seat"], ["armchair", 2, 2])
        self.assertEqual(home.get(self.guest)["furniture"]["living"]["seat"][0], "loveseat")
        with self.assertRaisesRegex(HomeError, "house_cell_occupied"):
            home.change(self.second, {"action": "furnish", "place": "living", "slot": "accent",
                                      "item": "lamp", "x": 2, "y": 2})
        home.change(self.second, {"action": "avatar", "avatar": 5})
        home.change(self.first, {"action": "move", "place": "kitchen"})
        restarted = Store(self.path).home.get(self.first)
        self.assertEqual(restarted["avatars"], {"1": 0, "2": 5})
        self.assertEqual(restarted["positions"]["1"], "kitchen")

    def test_water_is_once_per_member_per_day_and_atomic(self):
        home = self.store.home
        with ThreadPoolExecutor(max_workers=4) as workers:
            list(workers.map(lambda member: home.change(member, {"action": "water"}),
                             [self.first, self.second, self.first, self.second]))
        self.assertEqual(home.get(self.first)["careTotal"], 2)
        self.assertTrue(home.get(self.first)["wateredToday"])
        self.assertTrue(home.get(self.second)["wateredToday"])


if __name__ == "__main__":
    unittest.main()
