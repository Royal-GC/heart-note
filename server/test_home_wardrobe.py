"""Cross-version round trips use a new SQLite pair for every test."""
import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from app import Store
from heart_home import CHAO_ITEMS, HomeError, WARDROBE, project_garments


class WardrobeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "house.db"
        self.store = Store(self.path)
        pair = self.store.create_room()
        self.a = self.store.authenticate(pair["token"])
        self.b = self.store.authenticate(self.store.join_room(pair["invite"])["token"])
        self.style = {slot: "default" for slot in WARDROBE}
        self.style.update(top="cable-cardigan", bottom="denim-shorts", dress="daisy-dress",
                          shoes=None, accessory="acorn-bag")

    def save(self, style):
        return self.store.home.change(self.a, {
            "action": "outfit", "avatar": 2, "outfit": project_garments(style),
            "garments": style, "features": {"face": 1, "hair": 5},
        }, expanded=True)

    def test_all_sixteen_legacy_indices_map_without_eager_migration(self):
        for i in range(4):
            outfit = dict.fromkeys(("hat", "clothes", "shoes", "accessory"), i)
            view = self.store.home.change(self.a, {"action": "outfit", "avatar": 2,
                                                 "outfit": outfit}, expanded=True)
            self.assertEqual(project_garments(view["garments"]["1"]), outfit)
            self.assertEqual(view["outfits"]["1"], outfit)
            self.assertEqual(view["garments"]["2"], dict.fromkeys(WARDROBE, "default"))

    def test_rollback_legacy_changes_only_the_edited_piece(self):
        before = self.save(self.style)
        self.assertEqual(self.save(self.style)["revision"], before["revision"])
        legacy = self.store.home.get(self.b)
        for key in ("features", "outfits", "garments"):
            self.assertNotIn(key, legacy)
        # Apply the write shape of the unmodified v2.8.7 executable to a saved model.
        with closing(self.store.connect()) as db, db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (self.a["room_id"],)).fetchone()
            record = json.loads(row["model"])
            record["outfits"]["1"]["hat"] = 2
            db.execute("UPDATE little_homes SET model=? WHERE room_id=?", (json.dumps(record), self.a["room_id"]))
        upgraded = Store(self.path).home.get(self.b, expanded=True)
        self.assertEqual(upgraded["garments"]["1"], {**self.style, "hat": "berry-bonnet"})
        self.assertEqual(upgraded["features"]["1"], {"face": 1, "hair": 5})
        outfit = {**upgraded["outfits"]["1"], "clothes": 0}
        written = self.store.home.change(self.a, {"action": "outfit", "avatar": 2, "outfit": outfit}, expanded=True)
        self.assertEqual(written["garments"]["1"], {**upgraded["garments"]["1"],
                                                    "top": "mist-jacket", "dress": "default"})
        self.assertEqual(written["garments"]["2"], dict.fromkeys(WARDROBE, "default"))

    def test_explicit_body_choice_preserves_old_avatar_and_other_member(self):
        old = project_garments(self.style)
        first = {"action": "outfit", "avatar": 2, "outfit": old}
        chosen = self.store.home.change(self.a, {**first, "bodyAvatar": 5}, expanded=True)
        self.assertEqual(chosen["bodyAvatars"], {"1": 5, "2": 1})
        self.assertEqual(self.store.home.get(self.b)["avatars"], {"1": 2, "2": 1})
        from_old = self.store.home.change(self.a, {**first, "outfit": {**old, "hat": 1}}, expanded=True)
        self.assertEqual(from_old["bodyAvatars"]["1"], 5)
        self.store.home.change(self.a, {"action": "avatar", "avatar": 4})
        self.assertEqual(self.store.home.get(self.b, expanded=True)["bodyAvatars"]["1"], 4)

    def test_reject_invalid_or_ambiguous_writes_atomically(self):
        view = self.save(self.style)
        for change in ({"garments": {**self.style, "hat": "bad-id"}},
                       {"garments": {"top": None}}, {"features": {"face": 3, "hair": True}},
                       {"outfit": {**project_garments(self.style), "clothes": 1}}):
            with self.assertRaises(HomeError):
                self.store.home.change(self.a, {"action": "outfit", "avatar": 2,
                    "outfit": project_garments(self.style), "garments": self.style, **change}, expanded=True)
        self.assertEqual(self.store.home.get(self.b, expanded=True)["revision"], view["revision"])

    def test_lookbook_is_private_idempotent_and_independent_of_equipped_outfit(self):
        before = self.store.home.get(self.a, expanded=True)
        look = {"avatar": 0, "features": {"hair": 2, "face": None},
                "garments": dict(self.style, hat="honey-wool", accessory="mocha-bag", top="pine-varsity",
                                 bottom="cocoa-cords", shoes="varsity-canvas", dress="default")}
        def toggle(save):
            return self.store.home.change(self.a, {"action": "lookbook", "closet": 0, "look": look, "save": save}, expanded=True)
        saved = toggle(True)
        self.assertEqual(saved["lookbook"], [look])
        self.assertEqual(toggle(True)["revision"], saved["revision"])
        self.assertEqual(self.store.home.get(self.b, expanded=True)["lookbook"], [])
        self.assertNotIn("lookbook", self.store.home.get(self.a))
        self.assertEqual(saved["garments"], before["garments"])
        self.assertEqual(Store(self.path).home.get(self.a, expanded=True)["lookbook"], [look])
        self.write_closet(0, look["garments"])
        worn = self.store.home.get(self.b, expanded=True)
        self.assertEqual(worn["garments"]["1"], look["garments"])
        self.assertEqual(set(worn["outfits"]["1"].values()), {None})
        removed = toggle(False)
        self.assertEqual(removed["lookbook"], [])
        self.assertEqual(removed["garments"], worn["garments"])
        self.assertEqual(toggle(False)["revision"], removed["revision"])

    def test_lookbook_validates_before_writing_and_never_evicts(self):
        look = {"avatar": 0, "features": {"hair": 2, "face": None}, "garments": dict(self.style, dress=None)}
        def add(value):
            return self.store.home.change(self.a, {"action": "lookbook", "closet": 0, "look": value, "save": True}, expanded=True)
        for bad in [None, {"garments": {}}, dict(look, avatar=True), dict(look, role="2"),
                    dict(look, features={"face": 6, "hair": 1}), dict(look, garments=dict(self.style, top="bad"))]:
            with self.assertRaises(HomeError):
                add(bad)
        for i in range(8):
            view = add(dict(look, features={"hair": 2 * (i % 3), "face": 2 * (i // 3)}))
        with self.assertRaisesRegex(HomeError, "house_lookbook_full"):
            add(look)
        self.assertEqual(self.store.home.get(self.a, expanded=True)["revision"], view["revision"])

    def write_closet(self, side, style, member=None):
        return self.store.home.change(member or (self.a if side == 0 else self.b), {
            "action": "outfit", "avatar": side, "bodyAvatar": side, "closet": side,
            "garments": style, "features": {"hair": None, "face": None}, "outfit": project_garments(style)
        }, expanded=3)

    def test_studio_favorites_stay_private_and_an_older_client_cannot_erase_them(self):
        home = self.store.home
        style = dict.fromkeys(WARDROBE, "default")
        style["dress"] = "motom"
        look = dict(avatar=0, features={"hair": 8, "face": None}, garments=style)
        payload = dict(action="outfit", bodyAvatar=0, closet=0, outfit=project_garments(style), **look)
        for hair in (10, 11, 7, -1, True):
            with self.assertRaises(HomeError):
                home.change(self.a, dict(payload, features=dict(hair=hair, face=None)), expanded=3)
        home.change(self.a, payload, expanded=3)
        home.change(self.a, dict(action="lookbook", closet=0, look=look, save=True), expanded=3)
        self.assertEqual(home.get(self.a, expanded=3)["lookbook"], [look])
        self.assertEqual(home.get(self.b, expanded=3)["lookbook"], [])
        old = home.get(self.a, expanded=True)
        self.assertEqual(old["lookbook"], [])
        self.assertEqual(old["garments"]["1"]["dress"], "default")
        self.assertIsNone(old["features"]["1"]["hair"])
        with self.assertRaises(HomeError):
            home.change(self.a, dict(payload, garments=old["garments"]["1"], features=old["features"]["1"]),
                        expanded=True)
        self.assertEqual(home.get(self.b, expanded=3)["garments"]["1"]["dress"], "motom")

    def test_every_new_slot_round_trips_after_a_legacy_write(self):
        self.save(self.style)
        for slot, items in WARDROBE.items():
            for item in items:
                side = int(item not in CHAO_ITEMS)
                role = str(side + 1)
                style = dict.fromkeys(WARDROBE, "default")
                style[slot] = item
                view = self.write_closet(side, style)
                self.assertEqual(view["garments"][role], style)
                self.assertEqual(project_garments(style), view["outfits"][role])
                self.assertTrue(all(i is None or i < 4 for i in view["outfits"][role].values()))

    def test_resident_identity_controls_both_closets_and_favorites(self):
        initial = self.store.home.change(self.b, {"action": "resident", "platform": "ios"}, expanded=True)
        self.assertEqual(initial["boyRole"], "2")
        chao = dict.fromkeys(WARDROBE, "default")
        chao.update(top="honey-hoodie", bottom="cocoa-cords", accessory="mocha-bag")
        xuan = dict(chao, top="peach-hoodie", bottom="check-skirt", accessory="plush-bag")
        self.write_closet(0, chao, self.b)
        view = self.write_closet(1, xuan, self.a)
        self.assertEqual(view["garments"], {"1": xuan, "2": chao})
        for member, side, wrong in ((self.a, 1, chao), (self.b, 0, xuan)):
            with self.assertRaises(HomeError):
                self.write_closet(side, wrong, member)
            with self.assertRaises(HomeError):
                self.write_closet(1 - side, wrong, member)
            for tagged in (True, False):
                data = {"action": "lookbook", "save": True, "look": {"avatar": side, "garments": wrong,
                        "features": {"hair": None, "face": None}}}
                if tagged:
                    data["closet"] = side
                with self.assertRaises(HomeError):
                    self.store.home.change(member, data, expanded=True)
            self.assertEqual(self.store.home.get(member, expanded=True)["lookbook"], [])
        self.assertEqual(self.store.home.get(self.a, expanded=True)["revision"], view["revision"])
