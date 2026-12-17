import json
import tempfile
from uuid import uuid4
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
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

    def test_legacy_projection_cannot_overwrite_room_limited_rotated_items(self):
        home = self.store.home
        arrange = dict(action="arrange", version=0, place="terrace",
                       pieces={"seat": ["swing", 191, 184, True, -32]})
        for angle in (-33, 33, False, 12.5, "30", None):
            with self.assertRaisesRegex(HomeError, "house_geometry_angle"):
                home.change(self.first, dict(arrange, pieces={"seat": ["swing", 191, 184, True, angle]}), expanded=3)
        for bad in [dict(arrange, place="living"), dict(arrange, place="kitchen"),
                    dict(arrange, pieces={"table": ["workstation", 136, 147, False]})]:
            with self.assertRaisesRegex(HomeError, "house_geometry_room"):
                home.change(self.first, bad, expanded=3)
        view = home.change(self.first, arrange, expanded=3)
        self.assertEqual(view["decor"]["terrace"], arrange["pieces"])
        self.assertGreater(view["serverTime"], 0)
        old = home.get(self.second, expanded=True)
        self.assertEqual(old["decor"]["terrace"]["seat"], ["loveseat", 191, 184, True])
        self.assertFalse({"devices", "swings", "serverTime"} & old.keys())
        with self.assertRaisesRegex(HomeError, "house_layout_changed"):
            home.change(self.second, dict(arrange, version=1, pieces=old["decor"]["terrace"]), expanded=True)
        self.assertEqual(Store(self.path).home.get(self.second, expanded=3)["decor"]["terrace"], arrange["pieces"])

    def test_swing_start_belongs_to_occupied_furniture(self):
        home = self.store.home
        walk = dict(action="walk", place="terrace", pose="idle", x=9, y=11)
        seat = dict(walk, seat="seat", version=1, pose="sit")
        home.change(self.first, dict(walk, place="bedroom"), expanded=3)
        home.change(self.first, walk, expanded=3)
        home.change(self.second, walk, expanded=3)
        layout = dict(action="arrange", place="terrace", version=0,
                      pieces={"seat": ["swing", 191, 184, False, 16]})
        home.change(self.first, layout, expanded=3)
        start = home.change(self.first, seat, expanded=3)["swings"]["terrace"]["seat"]
        both = home.change(self.second, seat, expanded=3)
        self.assertEqual(both["swings"]["terrace"]["seat"], start)
        self.assertEqual([a["seat"] for a in both["actors"].values()], ["seat", "seat"])
        self.assertEqual(home.change(self.first, walk, expanded=3)["swings"], both["swings"])
        self.assertEqual(home.change(self.second, walk, expanded=3)["swings"], {})
        home.change(self.first, seat, expanded=3)
        home.change(self.second, seat, expanded=3)
        other = dict(layout, version=1, pieces={"seat": ["swing", 191, 184, False, -16]})
        changed = home.change(self.first, other, expanded=3)
        self.assertEqual(changed["swings"], {})
        self.assertTrue(all(actor["pose"] == "idle" for actor in changed["actors"].values()))

    def test_device_rejects_stale_and_cross_room_writes_and_tracks_replacement(self):
        home = self.store.home
        desk = ["workstation", 165, 105, False, 40]
        arrange = dict(action="arrange", place="living", version=0, pieces={"table": desk})
        home.change(self.first, arrange, expanded=3)
        power = dict(action="device", place="living", slot="table", version=1, item="workstation",
                     on=True, serial=0)
        with self.assertRaisesRegex(HomeError, "house_device_changed"):
            home.change(self.second, power, expanded=3)
        for bad in (dict(serial=False), dict(on=1), dict(item="hearth"), dict(slot="accent"), dict(version=True)):
            with self.assertRaises(HomeError):
                home.change(self.first, {**power, **bad}, expanded=3)
        with self.assertRaises(HomeError):
            home.change(self.first, power, expanded=True)
        home.change(self.second, dict(action="walk", place="living", x=4, y=6, pose="idle"), expanded=3)
        saved = home.change(self.first, power, expanded=3)["devices"]["living"]["table"]
        self.assertEqual(saved["serial"], 1)
        self.assertTrue(saved["on"])
        self.assertEqual(home.get(self.guest, expanded=3)["devices"], {})
        with self.assertRaisesRegex(HomeError, "house_device_changed"):
            home.change(self.second, power, expanded=3)
        rotated = dict(arrange, version=1, pieces={"table": [*desk[:-1], -40]})
        home.change(self.second, rotated, expanded=3)
        self.assertEqual(Store(self.path).home.get(self.first, expanded=3)["devices"]["living"]["table"], saved)
        replacement = dict(arrange, version=2, pieces={"table": ["coffee", 165, 105, False]})
        view = home.change(self.second, replacement, expanded=3)
        self.assertNotIn("table", view["devices"]["living"])
        with self.assertRaisesRegex(HomeError, "house_device_changed"):
            home.change(self.first, dict(power, serial=1, on=False), expanded=3)

    def test_layout_and_avatars_are_shared_but_room_contents_are_isolated(self):
        home = self.store.home
        self.assertEqual(home.get(self.first)["furniture"]["living"]["seat"][0], "loveseat")
        result = home.change(self.first, {"action": "furnish", "place": "living", "slot": "seat",
                                          "item": "armchair", "x": 1, "y": 2})
        self.assertEqual(result["revision"], 1)
        self.assertEqual(home.get(self.second)["furniture"]["living"]["seat"], ["armchair", 1, 2])
        self.assertEqual(home.get(self.guest)["furniture"]["living"]["seat"][0], "loveseat")
        with self.assertRaisesRegex(HomeError, "house_cell_occupied"):
            home.change(self.second, {"action": "furnish", "place": "living", "slot": "accent",
                                      "item": "lamp", "x": 1, "y": 2})
        home.change(self.second, {"action": "avatar", "avatar": 5})
        home.change(self.first, {"action": "move", "place": "kitchen"})
        restarted = Store(self.path).home.get(self.first)
        self.assertEqual(restarted["avatars"], {"1": 0, "2": 5})
        self.assertEqual(restarted["positions"]["1"], "kitchen")

    def test_existing_home_survives_and_native_identity_handles_reverse_join_order(self):
        home = self.store.home
        home.change(self.first, {"action": "light", "place": "bedroom", "on": True})
        fixed = home.change(self.second, {"action": "resident", "platform": "ios"})
        self.assertEqual(fixed["boyRole"], "2")
        self.assertEqual(fixed["avatars"], {"1": 1, "2": 0})
        self.assertTrue(fixed["lights"]["bedroom"])
        with self.assertRaises(HomeError):
            home.change(self.first, {"action": "avatar", "avatar": 2})
        home.change(self.first, {"action": "avatar", "avatar": 3})
        home.change(self.second, {"action": "avatar", "avatar": 4})
        moved = home.change(self.second, {"action": "walk", "place": "living", "x": 4, "y": 9, "pose": "sit"})
        self.assertEqual(moved["actors"]["2"]["pose"], "sit")
        self.assertEqual(Store(self.path).home.get(self.first)["avatars"], {"1": 3, "2": 4})

    def test_resident_platform_is_only_a_first_suggestion(self):
        home = self.store.home
        for member, platform in ((self.second, 'ios'), (self.first, 'ios'), (self.second, 'android')):
            self.assertEqual(home.change(member, dict(action='resident', platform=platform))['boyRole'], '2')
        # A pre-resident web save also establishes the existing identity.
        home.change(self.guest, dict(action='avatar', avatar=4))
        view = home.change(self.guest, dict(action='resident', platform='android'))
        self.assertEqual(view['avatars']['1'], 4)
        self.assertNotEqual(view['draftScope'], home.get(self.first)['draftScope'])

    def test_stop_between_rooms_survives_reopen_and_clears_when_walking(self):
        home = self.store.home
        step = {"gate": "bedroom-living", "offset": 410}
        pause = dict(action="walk", place="living", x=15, y=13, pose="idle", passage=step)
        saved = home.change(self.first, pause, expanded=True)
        self.assertEqual(saved["actors"]["1"]["passage"], step)
        self.assertEqual(Store(self.path).home.get(self.second, expanded=True)["actors"], saved["actors"])
        self.assertEqual(home.get(self.second)["actors"]["1"], {"x": 15, "y": 13, "pose": "idle"})
        home.change(self.first, dict(action="walk", place="bedroom", x=15, y=13, pose="idle"), expanded=True)
        self.assertNotIn("passage", home.get(self.second, expanded=True)["actors"]["1"])
        door = {"gate": "bedroom-terrace", "offset": 601}
        home.change(self.first, dict(pause, place="terrace", passage=door), expanded=True)
        self.assertEqual(home.get(self.second, expanded=True)["actors"]["1"]["passage"], door)
        self.assertNotIn("1", home.get(self.second)["actors"])

    def test_passage_stop_only_accepts_the_current_connection_and_idle_pose(self):
        home = self.store.home
        step = {"gate": "bedroom-living", "offset": 410}
        pause = dict(action="walk", place="living", x=15, y=13, pose="idle", passage=step)
        for bad in (None, [], {}, dict(step, extra=1), dict(step, gate=[]),
                    dict(step, gate="balcony-kitchen"), dict(step, gate="bedroom-balcony"),
                    *(dict(step, offset=v) for v in (-1, 1001, False, .5, "9"))):
            with self.subTest(bad=bad), self.assertRaises(HomeError):
                home.change(self.first, dict(pause, passage=bad), expanded=True)
        for bad in (dict(pause, pose="sit"), dict(pause, seat="seat"), dict(pause, place="kitchen"),
                    dict(pause, place="kitchen", passage=dict(step, gate="balcony-kitchen"))):
            with self.subTest(bad=bad), self.assertRaises(HomeError):
                home.change(self.first, bad, expanded=True)
        with self.assertRaises(HomeError):
            home.change(self.first, pause)
        self.assertEqual(home.get(self.first, expanded=True)["revision"], 0)

    def test_legacy_walk_at_projected_terrace_preserves_pose(self):
        home = self.store.home
        home.change(self.second, dict(action='walk', place='terrace', x=7, y=10, pose='idle'), expanded=True)
        view = home.change(self.second, dict(action='walk', place='bedroom', x=2, y=2, pose='idle'))
        self.assertEqual(view['positions']['2'], 'bedroom')
        actual = home.get(self.second, expanded=True)
        self.assertEqual(actual['positions']['2'], 'terrace')
        self.assertEqual(actual['actors']['2']['x'], 7)
        self.assertEqual(home.change(self.second, dict(action='move', place='kitchen'))['positions']['2'], 'kitchen')

    def test_notes_retry_reply_read_and_isolation(self):
        home = self.store.home
        note = {"action": "note", "id": str(uuid4()), "text": "Weekend"}
        seq = home.change(self.first, note)["notes"][0]["seq"]
        self.assertEqual(len(home.change(self.first, note)["notes"]), 1)
        reply = {"action": "note", "id": str(uuid4()), "text": "Yes!", "replyTo": seq}
        with self.assertRaises(HomeError):
            home.change(self.guest, reply)
        home.change(self.second, reply)
        home.change(self.second, {"action": "read", "seq": seq})
        after = Store(self.path).home.get(self.first)
        self.assertEqual(after["notes"][0]["quote"], "Weekend")
        self.assertEqual(after["readThrough"]["2"], seq)
        self.assertFalse(home.notes(self.guest, 99)["notes"])
        self.assertEqual(home.notes(self.first, seq+1)["notes"][0]["seq"], seq)

    def test_layout_versioning_and_kitchen_relay(self):
        home = self.store.home
        layout = home.get(self.first)["furniture"]["living"]
        edit = {"action": "layout", "place": "living", "layout": layout,
                "flips": {"seat": True}, "version": 0}
        home.change(self.first, edit)
        with self.assertRaisesRegex(HomeError, "house_layout_changed"):
            home.change(self.second, edit)
        self.assertTrue(home.get(self.second)["flips"]["living"]["seat"])
        prep = {"action": "cook", "dish": "双人饭团", "id": str(uuid4()), "step": "prepare"}
        home.change(self.first, prep)
        with self.assertRaises(HomeError):
            home.change(self.first, {**prep, "step": "serve"})
        home.change(self.second, {**prep, "step": "serve"})
        self.assertEqual(home.get(self.first)["supper"]["step"], "serve")
        for member in (self.first, self.first, self.second):
            home.change(member, {"action": "enjoy", "id": prep["id"]})
        self.assertEqual(home.get(self.first)["supper"]["diners"], ["1", "2"])
        flowers = {"action": "bouquet", "step": "leave", "id": str(uuid4())}
        home.change(self.first, flowers)
        with self.assertRaises(HomeError):
            home.change(self.first, {**flowers, "step": "keep"})
        home.change(self.second, {**flowers, "step": "keep"})
        history = Store(self.path).home.get(self.first)["journal"]
        self.assertEqual(history[-1]["by"], "2")
        self.assertEqual(history[-1]["text"], "收下了床头的花束")
        self.assertFalse(home.get(self.guest)["journal"])

    def test_free_placement_survives_legacy_changes_and_restart(self):
        home = self.store.home
        items = {"seat":["bed",140,146,True], "table":["desk",237,146,False],
                 "extra0":["bed",80,275,False]}
        action = {"action":"arrange","place":"living","version":0,"pieces":items}
        after = home.change(self.first, action)
        self.assertEqual(after["decor"]["living"], items)
        self.assertNotEqual(after["furniture"]["living"]["seat"][1:], after["furniture"]["living"]["table"][1:])
        with self.assertRaises(HomeError):
            home.change(self.second, action)
        layout = dict(after["furniture"]["living"])
        layout["seat"] = None
        home.change(self.second, {"action":"layout","place":"living","layout":layout,"version":1,"flips":{}})
        self.assertEqual(Store(self.path).home.get(self.first)["decor"]["living"],
                         {"table":items["table"],"extra0":items["extra0"]})
        with self.assertRaises(HomeError):
            home.change(self.first, {**action,"version":2,"pieces":{"extra16":["bed",100,100,False]}})
        self.assertEqual(home.get(self.first)["layoutVersions"]["living"], 2)

    def test_journal_hides_decor_edits_without_altering_stored_history(self):
        home = self.store.home
        visible = home.change(self.first, {"action": "water"})["journal"]
        room = self.first["room_id"]
        with closing(self.store.connect()) as db, db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (room,)).fetchone()
            model = json.loads(row["model"])
            original = visible + [
                {"by": "1", "text": text, "place": "living", "at": visible[0]["at"]}
                for text in ("重新布置了房间", "布置了房间")
            ]
            model["journal"] = original
            db.execute("UPDATE little_homes SET model=? WHERE room_id=?", (json.dumps(model), room))

        layout = home.get(self.first)["furniture"]["living"]
        updated = home.change(self.first, {"action": "layout", "place": "living", "version": 0,
                                           "layout": layout, "flips": {"seat": True}})
        self.assertEqual(updated["journal"], visible)
        pieces = {"seat": ["loveseat", 180, 120, True]}
        updated = home.change(self.second, {"action": "arrange", "place": "living", "version": 1,
                                            "pieces": pieces})
        self.assertEqual(updated["journal"], visible)
        restarted = Store(self.path).home
        self.assertEqual(restarted.get(self.first)["decor"]["living"], pieces)
        self.assertEqual(restarted.get(self.first)["journal"], visible)
        self.assertEqual(restarted.get(self.second)["journal"], visible)
        self.assertEqual(restarted.get(self.guest)["journal"], [])
        with closing(self.store.connect()) as db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (room,)).fetchone()
            self.assertEqual(json.loads(row["model"])["journal"], original)

    def test_named_seats_and_shared_gestures(self):
        home = self.store.home
        items = {"seat": ["loveseat", 95, 110, False], "extra0": ["armchair", 250, 140, True]}
        arrange = {"action": "arrange", "place": "living", "pieces": items, "version": 0}
        home.change(self.first, arrange)
        sit = {"action": "walk", "place": "living", "x": 5, "y": 6, "pose": "sit", "seat": "extra0", "version": 1}
        home.change(self.first, sit)
        with self.assertRaisesRegex(HomeError, "house_seat_taken"):
            home.change(self.second, sit)
        home.change(self.first, {**sit, "seat": "seat"})
        both = home.change(self.second, {**sit, "seat": "seat"})
        self.assertEqual([a["seat"] for a in both["actors"].values()], ["seat", "seat"])
        with self.assertRaisesRegex(HomeError, "house_seat_changed"):
            home.change(self.first, {**sit, "version": 0})
        wave = {"action": "wave", "place": "living", "id": str(uuid4())}
        waved = home.change(self.first, wave)
        self.assertEqual(home.change(self.first, wave)["revision"], waved["revision"])
        self.assertEqual(waved["actors"], both["actors"])
        self.assertEqual(home.get(self.second)["waves"]["1"]["id"], wave["id"])
        self.assertFalse(home.get(self.guest)["waves"])
        with self.assertRaises(HomeError):
            home.change(self.first, {**wave, "place": "kitchen"})
        home.change(self.first, {**arrange, "version": 1, "pieces": {"seat": items["seat"]}})
        restarted = Store(self.path).home.get(self.first)
        self.assertEqual(restarted["actors"], both["actors"])
        after = home.change(self.first, {**arrange, "version": 2, "pieces": {}})
        self.assertTrue(all(a["pose"] == "idle" and "seat" not in a for a in after["actors"].values()))

    def test_frame_is_scoped_to_ready_shared_vault_photos(self):
        from heart_vault import PrivateVault
        from test_heart_vault import Storage
        vault = PrivateVault(self.store.connect, Storage(), bytes(32))
        identifier, bedroom, balcony = (str(uuid4()) for _ in range(3))
        for owner, photo in ((self.first, identifier), (self.second, bedroom), (self.first, balcony)):
            vault.put(owner["id"], photo, "image/jpeg", b"picture")
        frame = {"action": "frame", "photo": identifier}
        home = self.store.home
        with self.assertRaises(HomeError):
            home.change(self.guest, frame)
        with self.assertRaises(HomeError):
            home.change(self.first, {**frame, "place": "kitchen"})
        home.change(self.second, frame)
        home.change(self.first, {**frame, "place": "bedroom", "photo": bedroom})
        home.change(self.second, {**frame, "place": "balcony", "photo": balcony})
        expected = {"living": identifier, "bedroom": bedroom, "balcony": balcony}
        restarted = Store(self.path).home.get(self.second)
        self.assertEqual(restarted["frame"], identifier)
        self.assertEqual(restarted["frames"], expected)
        self.assertEqual(home.get(self.first)["frames"], expected)
        self.assertEqual(home.get(self.guest)["frames"], dict.fromkeys(expected))
        self.assertEqual([event["text"] for event in restarted["journal"]],
                         ["换了客厅相框", "换了卧室相框", "换了花园相框"])
        legacy_clear = home.change(self.second, {**frame, "photo": None})
        self.assertIsNone(legacy_clear["frame"])
        self.assertEqual(legacy_clear["frames"], {**expected, "living": None})
        vault.remove(self.second["id"], bedroom)
        self.assertEqual(home.get(self.first)["frames"], {"living": None, "bedroom": None, "balcony": balcony})

    def test_live_presence_expires_and_legacy_reads_do_not_claim_presence(self):
        from unittest.mock import patch
        home = self.store.home
        self.assertEqual(home.get(self.first)["online"], [])
        with patch("heart_home.time.monotonic", return_value=100):
            self.assertEqual(home.get(self.first, live=True)["online"], ["1"])
        with patch("heart_home.time.monotonic", return_value=126):
            self.assertEqual(home.get(self.second, live=True)["online"], ["2"])

    def test_rug_defaults_are_read_only_and_do_not_disturb_occupied_furniture(self):
        home = self.store.home
        home.change(self.first, dict(action="water"))
        home.change(self.first, dict(action="arrange", place="living", version=0,
                                     pieces={"seat": ["loveseat", 95, 110, False]}))
        home.change(self.first, dict(action="walk", place="living", x=5, y=6, pose="sit", seat="seat", version=1))
        defaults = {"living": "daisy", "bedroom": "none", "kitchen": "none", "balcony": "none", "terrace": "none"}
        self.assertNotIn("rugs", home.get(self.second))
        before = home.get(self.second, expanded=True)
        self.assertEqual(before["rugs"], defaults)
        edit = dict(action="rug", place="living", style="daisy", previous="daisy")
        self.assertEqual(home.change(self.second, edit, expanded=True), before)
        with closing(self.store.connect()) as db:
            row = db.execute("SELECT model FROM little_homes WHERE room_id=?", (self.first["room_id"],)).fetchone()
            self.assertNotIn("rugs", json.loads(row["model"]))
        after = home.change(self.second, dict(edit, style="none"), expanded=True)
        self.assertEqual(after, {**before, "revision": before["revision"]+1, "rugs": dict(defaults, living="none")})
        self.assertEqual(home.get(self.first, expanded=True)["rugs"], after["rugs"])
        self.assertEqual(home.get(self.guest, expanded=True)["rugs"], defaults)
        home.change(self.first, dict(edit, place="terrace", previous="none", style="sage"), expanded=True)
        old = home.change(self.second, dict(action="light", place="bedroom", on=True))
        self.assertNotIn("rugs", old)
        self.assertEqual(Store(self.path).home.get(self.first, expanded=True)["rugs"],
                         dict(defaults, living="none", terrace="sage"))

    def test_concurrent_rug_edits_reject_stale_writes_but_allow_retries(self):
        home = self.store.home
        edits = [dict(action="rug", place="living", previous="daisy", style=style) for style in ("sage", "indigo")]
        with ThreadPoolExecutor(max_workers=2) as workers:
            results = [workers.submit(home.change, member, edit, expanded=True)
                       for member, edit in zip((self.first, self.second), edits)]
        view = home.get(self.second, expanded=True)
        self.assertEqual(view["revision"], 1)
        for result, edit in zip(results, edits):
            if edit["style"] == view["rugs"]["living"]:
                self.assertEqual(result.result()["rugs"], view["rugs"])
                self.assertEqual(home.change(self.second, edit, expanded=True), view)
            else:
                with self.assertRaisesRegex(HomeError, "house_rug_changed") as conflict:
                    result.result()
                self.assertEqual(conflict.exception.current, {"rugs": view["rugs"], "revision": 1})
        with self.assertRaises(HomeError):
            home.change(self.first, edits[0])
        for invalid in (dict(edits[0], place="loft"), dict(edits[0], style=[]),
                        dict(edits[0], previous="missing"), dict(action="rug", place="living", style="none")):
            with self.assertRaises(HomeError):
                home.change(self.first, invalid, expanded=True)
        self.assertEqual(home.get(self.second, expanded=True), view)

    def test_fixed_door_and_stair_finishes_are_shared_and_persistent(self):
        home = self.store.home
        styles = (
            {"action": "fixture", "fixture": "bedroom-living", "finish": "sage"},
            {"action": "fixture", "fixture": "kitchen-living", "finish": "cream"},
        )
        with ThreadPoolExecutor(max_workers=2) as workers:
            list(workers.map(lambda change: home.change(*change), zip((self.first, self.second), styles)))
        saved = Store(self.path).home.get(self.second)
        self.assertEqual(saved["fixtures"], {"bedroom-living": "sage", "kitchen-living": "cream"})
        self.assertFalse(saved["journal"])
        self.assertFalse(home.get(self.guest)["fixtures"])
        self.assertEqual(home.change(self.first, styles[0])["revision"], saved["revision"])
        invalid = (
            dict(styles[0], fixture="kitchen-bedroom"),
            dict(styles[0], finish="unknown"),
            dict(styles[0], fixture=[]),
        )
        for body in invalid:
            with self.assertRaises(HomeError):
                home.change(self.second, body)

    def test_new_terrace_preserves_existing_garden_layout_and_legacy_fixtures(self):
        home = self.store.home
        old_furniture = {"seat": ["daybed", 216, 146, False]}
        home.change(self.first, {"action": "arrange", "place": "balcony", "version": 0, "pieces": old_furniture})
        old_gate = {"action": "fixture", "fixture": "balcony-living", "finish": "cream"}
        home.change(self.second, old_gate)
        terrace_gate = {"action": "fixture", "fixture": "bedroom-terrace", "finish": "sage"}
        home.change(self.second, terrace_gate, expanded=True)
        with self.assertRaises(HomeError):
            home.change(self.first, old_gate, expanded=True)
        with self.assertRaises(HomeError):
            home.change(self.first, terrace_gate)
        self.assertEqual(home.get(self.first, expanded=True)["fixtures"], {"bedroom-terrace": "sage"})
        self.assertEqual(home.get(self.second)["fixtures"], {"balcony-living": "cream"})

        terrace_furniture = {"table": ["dining", 243, 157, False]}
        home.change(self.second, {"action": "arrange", "place": "terrace", "version": 0,
                                  "pieces": terrace_furniture}, expanded=True)
        restarted = Store(self.path).home
        self.assertEqual(restarted.get(self.first, expanded=True)["decor"],
                         {"balcony": old_furniture, "terrace": terrace_furniture})
        self.assertEqual(restarted.get(self.second)["decor"], {"balcony": old_furniture})
        self.assertEqual(restarted.get(self.first, expanded=True)["frames"],
                         {"living": None, "bedroom": None, "balcony": None})

    def test_outfits_are_atomic_independent_and_keep_the_legacy_avatar(self):
        home = self.store.home
        first = {"action": "outfit", "avatar": 2, "outfit": {"hat": 1, "clothes": 2, "shoes": 3, "accessory": None}}
        second = {"action": "outfit", "avatar": 5, "outfit": {"hat": None, "clothes": 0, "shoes": 2, "accessory": 3}}
        with ThreadPoolExecutor(max_workers=2) as workers:
            results = [workers.submit(home.change, member, change, expanded=True)
                       for member, change in ((self.first, first), (self.second, second))]
            for result in results:
                result.result()
        expected = {"1": first["outfit"], "2": second["outfit"]}
        saved = Store(self.path).home.get(self.second, expanded=True)
        self.assertEqual(saved["avatars"], {"1": 2, "2": 5})
        self.assertEqual(saved["outfits"], expected)
        self.assertEqual(home.get(self.guest, expanded=True)["outfits"], {})
        self.assertNotIn("outfits", home.get(self.second))
        self.assertEqual(home.change(self.first, first, expanded=True)["revision"], saved["revision"])
        for invalid in (dict(first, avatar=3),
                        dict(first, outfit={**first["outfit"], "hat": True}),
                        dict(first, outfit={**first["outfit"], "shoes": 4}),
                        dict(first, outfit={"hat": 1})):
            with self.assertRaises(HomeError):
                home.change(self.first, invalid, expanded=True)
        self.assertEqual(home.get(self.first, expanded=True)["revision"], saved["revision"])
        legacy = home.change(self.first, {"action": "avatar", "avatar": 4})
        self.assertEqual(legacy["avatars"], {"1": 4, "2": 5})
        self.assertEqual(home.get(self.second, expanded=True)["outfits"], expected)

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
