"""Cross-version round trips use a new SQLite pair for every test."""
import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from app import Store
from heart_home import (CHAO_ITEMS, COLLECTION_3, LEGACY_WARDROBE, HomeError, RETIRED_DRESSES, RETIRED_PIECES,
                        SEPARATE_WARDROBE, WARDROBE, project_garments)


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

    def seed_historical_style(self, role, style):
        # Simulate a saved outfit from before the catalog retirement.
        with closing(self.store.connect()) as db, db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (self.a["room_id"],)).fetchone()
            model = json.loads(row["model"])
            model.setdefault("garments", {})[role] = style
            model.setdefault("outfits", {})[role] = project_garments(style)
            db.execute("UPDATE little_homes SET model=? WHERE room_id=?", (json.dumps(model), self.a["room_id"]))

    def test_every_old_dress_migrates_lazily_as_two_visible_pieces(self):
        revision = self.save(self.style)["revision"]
        for dress in WARDROBE["dress"]:
            side = int(dress not in CHAO_ITEMS)
            role = str(side + 1)
            old_style = dict.fromkeys(WARDROBE, "default")
            old_style.update(dress=dress, hat="straw" if side == 0 else "tea-beret")
            self.seed_historical_style(role, old_style)
            modern = self.store.home.get(self.a, expanded=3, separates=True)
            expected = dict(hat=old_style["hat"], top=dress + "-top", bottom=dress + "-bottom",
                            shoes="default", accessory="default")
            expected = {slot: "default" if item in RETIRED_PIECES else item for slot, item in expected.items()}
            self.assertEqual(modern["garments"][role], expected, dress)
            legacy = self.store.home.get(self.b, expanded=3)
            self.assertEqual(legacy["revision"], modern["revision"])
            self.assertEqual(legacy["revision"], revision)
            old_expected = old_style if dress not in RETIRED_DRESSES else dict(old_style, dress="default")
            self.assertEqual(legacy["garments"][role], old_expected, dress)
            with closing(self.store.connect()) as db:
                row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (self.a["room_id"],)).fetchone()
                self.assertEqual(json.loads(row["model"])["garments"][role], old_style)

    def test_independent_models_use_only_their_own_slot_and_owner(self):
        for side, top, bottom in [(0, "c09-top", "ck03-bottom"), (1, "x06-top", "xk10-bottom")]:
            role = str(side + 1)
            style = dict.fromkeys(SEPARATE_WARDROBE, "default")
            style.update(top=top, bottom=bottom)
            self.write_closet(side, style, separates=True)
            for invalid in (dict(style, top=bottom), dict(style, bottom=top)):
                with self.assertRaises(HomeError):
                    self.write_closet(side, invalid, separates=True)
            with self.assertRaises(HomeError):
                self.write_closet(1-side, style, separates=True)
            old = self.store.home.get(self.b, expanded=3)["garments"][role]
            self.assertEqual(old, dict.fromkeys(WARDROBE, "default"))
            hat = "tea-beret" if side else "straw"
            self.write_closet(side, dict(old, hat=hat))
            view = self.store.home.get(self.b, expanded=3, separates=True)
            self.assertEqual(view["garments"][role], dict(style, hat=hat))

            fallback = dict(style, top="default", bottom="default")
            view = self.write_closet(side, fallback, separates=True, collection=None)
            self.assertEqual(view["garments"][role], style)
            view = self.write_closet(side, fallback, separates=True, collection=2)
            self.assertEqual(view["garments"][role], fallback)

    def test_mixed_pieces_survive_legacy_writes_and_stay_in_their_closet(self):
        style = dict.fromkeys(SEPARATE_WARDROBE, "default")
        style.update(top="harborf-top", bottom="academyf-bottom")
        modern = self.write_closet(1, style, separates=True)
        self.assertEqual(modern["garments"]["2"], style)
        with self.assertRaises(HomeError):
            self.write_closet(0, style, separates=True)
        with self.assertRaises(HomeError):
            self.write_closet(1, dict(style, bottom="academyf"), separates=True)

        old = self.store.home.get(self.b, expanded=3)["garments"]["2"]
        self.assertEqual(old, dict.fromkeys(WARDROBE, "default"))
        self.write_closet(1, dict(old, hat="tea-beret"))
        old = self.store.home.get(self.b, expanded=True)["garments"]["2"]
        self.write_closet(1, dict(old, shoes="caramel-boots"), expanded=True)
        current = self.store.home.get(self.a, expanded=3, separates=True)["garments"]["2"]
        self.assertEqual(current, dict(style, hat="tea-beret", shoes="caramel-boots"))
        old = self.store.home.get(self.b, expanded=3)["garments"]["2"]
        self.write_closet(1, dict(old, top="sage-vest"))
        self.assertEqual(self.store.home.get(self.a, expanded=3, separates=True)["garments"]["2"],
                         dict(current, top="sage-vest"))

    def test_same_source_pair_projects_back_to_an_old_dress(self):
        style = dict.fromkeys(SEPARATE_WARDROBE, "default")
        style.update(top="daisy-dress-top", bottom="daisy-dress-bottom")
        self.write_closet(1, style, separates=True)
        old = self.store.home.get(self.b, expanded=3)["garments"]["2"]
        self.assertEqual(old, dict.fromkeys(WARDROBE, "default") | {"dress": "daisy-dress"})
        self.write_closet(1, dict(old, hat="tea-beret"))
        self.assertEqual(self.store.home.get(self.a, expanded=3, separates=True)["garments"]["2"],
                         dict(style, hat="tea-beret"))
        self.write_closet(1, dict(old, dress="default", top="sage-vest"))
        self.assertEqual(self.store.home.get(self.a, expanded=3, separates=True)["garments"]["2"],
                         dict(style, top="sage-vest"))

    def test_retired_ids_reject_new_writes_and_preserve_retained_slots(self):
        home = self.store.home
        revision = self.save(self.style)["revision"]
        self.assertEqual(sum(map(len, SEPARATE_WARDROBE.values())), 88)
        for piece in RETIRED_PIECES:
            slot = "bottom" if piece.endswith("-bottom") else "top"
            side = int(piece not in CHAO_ITEMS)
            style = dict.fromkeys(SEPARATE_WARDROBE, "default")
            style[slot] = piece
            with self.assertRaises(HomeError, msg=piece):
                self.write_closet(side, style, separates=True)
        for dress in RETIRED_DRESSES:
            side = int(dress not in CHAO_ITEMS)
            old = dict.fromkeys(WARDROBE, "default")
            old["dress"] = dress
            with self.assertRaises(HomeError, msg=dress):
                self.write_closet(side, old)
        old = dict.fromkeys(WARDROBE, "default")
        old["top"] = "lagoon-sailor"
        with self.assertRaises(HomeError):
            self.write_closet(1, old)
        self.assertEqual(home.get(self.a, expanded=3)["revision"], revision)

        style = dict(old, dress="default", bottom="academyf-bottom", shoes="caramel-boots")
        self.seed_historical_style("2", style)
        modern = home.get(self.b, expanded=3, separates=True)
        self.assertEqual(modern["garments"]["2"],
                         dict(hat="default", top="default", bottom="academyf-bottom",
                              shoes="caramel-boots", accessory="default"))
        legacy = home.get(self.b, expanded=3)
        self.write_closet(1, dict(legacy["garments"]["2"], hat="tea-beret"))
        self.assertEqual(home.get(self.a, expanded=3, separates=True)["garments"]["2"],
                         dict(modern["garments"]["2"], hat="tea-beret"))

    def test_legacy_index_write_does_not_resurrect_retired_dress_or_erase_retained_half(self):
        self.save(self.style)
        old = dict.fromkeys(WARDROBE, "default")
        old.update(dress="academyf", top="sage-vest", bottom="check-skirt", shoes="caramel-boots")
        self.seed_historical_style("2", old)
        home = self.store.home
        state = home.get(self.b, expanded=3)
        self.assertEqual(state["garments"]["2"],
                         dict(old, dress="default", top="default", bottom="default"))
        self.assertEqual(state["outfits"]["2"]["clothes"], None)
        home.change(self.b, {"action": "outfit", "avatar": 1,
                             "outfit": dict(state["outfits"]["2"], hat=2)}, expanded=True)
        current = home.get(self.a, expanded=3, separates=True)
        self.assertEqual(current["garments"]["2"],
                         dict(hat="berry-bonnet", top="default", bottom="academyf-bottom",
                              shoes="caramel-boots", accessory="default"))

    def write_closet(self, side, style, member=None, expanded=3, separates=False, collection=3):
        return self.store.home.change(member or (self.a if side == 0 else self.b), {
            "action": "outfit", "avatar": side, "bodyAvatar": side, "closet": side, "collection": collection,
            "garments": style, "features": {"hair": None, "face": None}, "outfit": project_garments(style)
        }, expanded=expanded, separates=separates)

    def test_an_older_client_cannot_erase_retained_studio_pieces_or_hair(self):
        home = self.store.home
        style = dict.fromkeys(SEPARATE_WARDROBE, "default")
        style.update(top="harborf-top", bottom="academyf-bottom")
        look = dict(avatar=1, features={"hair": 9, "face": None}, garments=style)
        payload = dict(action="outfit", bodyAvatar=1, closet=1, outfit=project_garments(style), **look)
        for hair in (10, 11, 6, -1, True):
            with self.assertRaises(HomeError):
                home.change(self.b, dict(payload, features=dict(hair=hair, face=None)), expanded=3, separates=True)
        home.change(self.b, payload, expanded=3, separates=True)
        old = home.get(self.b, expanded=True)
        self.assertEqual(old["garments"]["2"]["dress"], "default")
        self.assertIsNone(old["features"]["2"]["hair"])
        with self.assertRaises(HomeError):
            home.change(self.b, dict(payload, garments=old["garments"]["2"], features=old["features"]["2"]),
                        expanded=True)
        self.assertEqual(home.get(self.a, expanded=3, separates=True)["garments"]["2"], style)

    def test_collection_3_survives_old_hat_save_and_can_be_taken_off(self):
        for slot, pieces in COLLECTION_3.items():
            for piece in pieces:
                side = int(piece not in CHAO_ITEMS)
                role, other = ("2", "1") if side else ("1", "2")
                style = dict.fromkeys(SEPARATE_WARDROBE, "default")
                style[slot] = piece
                before = self.write_closet(side, style, separates=True, collection=3)
                with self.assertRaises(HomeError):
                    self.write_closet(1-side, style, separates=True, collection=3)
                legacy = self.store.home.get(self.a, expanded=3)["garments"][role]
                self.assertEqual(legacy[slot], "default")
                self.write_closet(side, legacy)
                fallback = dict(style, hat="berry-bonnet" if side else "straw")
                fallback[slot] = "default"
                for version in (None, 2):
                    view = self.write_closet(side, fallback, separates=True, collection=version)
                    self.assertEqual(view["garments"][role], dict(style, hat=fallback["hat"]))
                    self.assertEqual(view["garments"][other], before["garments"][other])
                current = self.write_closet(side, fallback, separates=True, collection=3)
                self.assertEqual(current["garments"][role], fallback)

    def test_every_new_slot_round_trips_after_a_legacy_write(self):
        self.save(self.style)
        for catalog, separates in ((LEGACY_WARDROBE, False), (SEPARATE_WARDROBE, True)):
            for slot, items in catalog.items():
                for item in items:
                    side = int(item not in CHAO_ITEMS)
                    role = str(side + 1)
                    style = dict.fromkeys(catalog, "default")
                    style[slot] = item
                    view = self.write_closet(side, style, separates=separates)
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
