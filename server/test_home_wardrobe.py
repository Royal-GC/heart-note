"""Cross-version round trips use a new SQLite pair for every test."""
import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from app import Store
from heart_home import CHAO_ITEMS, HomeError, SEPARATE_WARDROBE, WARDROBE, project_garments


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

    def test_removed_favorites_stay_in_storage_and_leave_the_api(self):
        view = self.save(self.style)
        look = {"avatar": 0, "features": {"hair": 2, "face": None}, "garments": self.style}
        with closing(self.store.connect()) as db, db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (self.a["room_id"],)).fetchone()
            model = json.loads(row["model"])
            model["lookbooks"] = {"1": [look]}
            db.execute("UPDATE little_homes SET model=? WHERE room_id=?", (json.dumps(model), self.a["room_id"]))

        for expanded, separates in ((False, False), (True, False), (3, False), (3, True)):
            for member in (self.a, self.b):
                state = self.store.home.get(member, expanded=expanded, separates=separates)
                self.assertNotIn("lookbook", state)
                self.assertEqual(state["revision"], view["revision"])
            for save in (False, True):
                with self.assertRaises(HomeError):
                    self.store.home.change(self.a, {"action": "lookbook", "closet": 0, "look": look, "save": save},
                                           expanded=expanded, separates=separates)

        new_style = self.store.home.get(self.a, expanded=3, separates=True)["garments"]["1"]
        self.write_closet(0, new_style, separates=True)
        with closing(self.store.connect()) as db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (self.a["room_id"],)).fetchone()
            self.assertEqual(json.loads(row["model"])["lookbooks"], {"1": [look]})

    def test_every_old_dress_migrates_lazily_as_two_visible_pieces(self):
        for dress in WARDROBE["dress"]:
            side = int(dress not in CHAO_ITEMS)
            role = str(side + 1)
            old_style = dict.fromkeys(WARDROBE, "default")
            old_style.update(dress=dress, hat="straw" if side == 0 else "tea-beret")
            self.write_closet(side, old_style)
            modern = self.store.home.get(self.a, expanded=3, separates=True)
            self.assertEqual(modern["garments"][role],
                             dict(hat=old_style["hat"], top=dress + "-top", bottom=dress + "-bottom",
                                  shoes="default", accessory="default"))
            legacy = self.store.home.get(self.b, expanded=3)
            self.assertEqual(legacy["revision"], modern["revision"])
            self.assertEqual(legacy["garments"][role], old_style)

    def test_mixed_pieces_survive_legacy_writes_and_stay_in_their_closet(self):
        style = dict.fromkeys(SEPARATE_WARDROBE, "default")
        style.update(top="academym-top", bottom="motom-bottom")
        modern = self.write_closet(0, style, separates=True)
        self.assertEqual(modern["garments"]["1"], style)
        with self.assertRaises(HomeError):
            self.write_closet(1, style, separates=True)
        with self.assertRaises(HomeError):
            self.write_closet(0, dict(style, bottom="academym"), separates=True)

        old = self.store.home.get(self.a, expanded=3)["garments"]["1"]
        self.assertEqual(old, dict.fromkeys(WARDROBE, "default"))
        self.write_closet(0, dict(old, hat="straw"))
        old = self.store.home.get(self.a, expanded=True)["garments"]["1"]
        self.write_closet(0, dict(old, shoes="cream-slippers"), expanded=True)
        current = self.store.home.get(self.b, expanded=3, separates=True)["garments"]["1"]
        self.assertEqual(current, dict(style, hat="straw", shoes="cream-slippers"))
        old = self.store.home.get(self.a, expanded=3)["garments"]["1"]
        self.write_closet(0, dict(old, top="pine-varsity"))
        self.assertEqual(self.store.home.get(self.b, expanded=3, separates=True)["garments"]["1"],
                         dict(current, top="pine-varsity"))

    def test_same_source_pair_projects_back_to_an_old_dress(self):
        style = dict.fromkeys(SEPARATE_WARDROBE, "default")
        style.update(top="motom-top", bottom="motom-bottom")
        self.write_closet(0, style, separates=True)
        old = self.store.home.get(self.a, expanded=3)["garments"]["1"]
        self.assertEqual(old, dict.fromkeys(WARDROBE, "default") | {"dress": "motom"})
        self.write_closet(0, dict(old, hat="straw"))
        self.assertEqual(self.store.home.get(self.b, expanded=3, separates=True)["garments"]["1"],
                         dict(style, hat="straw"))
        self.write_closet(0, dict(old, dress="default", top="pine-varsity"))
        self.assertEqual(self.store.home.get(self.b, expanded=3, separates=True)["garments"]["1"],
                         dict(style, top="pine-varsity"))

    def write_closet(self, side, style, member=None, expanded=3, separates=False):
        return self.store.home.change(member or (self.a if side == 0 else self.b), {
            "action": "outfit", "avatar": side, "bodyAvatar": side, "closet": side,
            "garments": style, "features": {"hair": None, "face": None}, "outfit": project_garments(style)
        }, expanded=expanded, separates=separates)

    def test_an_older_client_cannot_erase_a_studio_outfit_or_hair(self):
        home = self.store.home
        style = dict.fromkeys(WARDROBE, "default")
        style["dress"] = "motom"
        look = dict(avatar=0, features={"hair": 8, "face": None}, garments=style)
        payload = dict(action="outfit", bodyAvatar=0, closet=0, outfit=project_garments(style), **look)
        for hair in (10, 11, 7, -1, True):
            with self.assertRaises(HomeError):
                home.change(self.a, dict(payload, features=dict(hair=hair, face=None)), expanded=3)
        home.change(self.a, payload, expanded=3)
        old = home.get(self.a, expanded=True)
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

    def test_resident_identity_controls_both_closets(self):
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
        self.assertEqual(self.store.home.get(self.a, expanded=True)["revision"], view["revision"])
