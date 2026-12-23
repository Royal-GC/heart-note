"""The new room interactions use a disposable paired home and a different household."""
from contextlib import closing
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from app import Store
from heart_home import HomeError


class PlayTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / 'test.sqlite'
        self.store = Store(self.path)
        created = self.store.create_room()
        self.a = self.store.authenticate(created['token'])
        self.b = self.store.authenticate(self.store.join_room(created['invite'])['token'])
        self.other = self.store.authenticate(self.store.create_room()['token'])
        self.home = self.store.home

    def act(self, who, action, place='living', **fields):
        return self.home.change(who, dict(action=action, place=place, **fields), expanded=3, separates=True)

    def join_living(self):
        self.act(self.b, 'walk', x=1, y=10, pose='idle')

    def test_room_rules_and_retired_rugs_apply_to_all_generations(self):
        with closing(self.store.connect()) as db, db:
            data = {'lights': {}, 'care': {}, 'careTotal': 0, 'positions': {'1': 'living', '2': 'bedroom'},
                    'rugs': {'living': 'daisy', 'bedroom': 'sage', 'kitchen': 'indigo', 'terrace': 'moon'},
                    'decor': {'kitchen': {'seat': ['armchair', 96, 166, False]}, 'living': {'seat': ['bed', 90, 90, False]}},
                    'actors': {'1': {'pose': 'sleep', 'seat': 'seat', 'x': 7, 'y': 10}}}
            db.execute('INSERT INTO little_homes(room_id,revision,model) VALUES(?,1,?)', (self.a['room_id'], json.dumps(data)))
        view = self.home.get(self.b, expanded=3)
        self.assertEqual(set(view['rugs'].values()), {'none'})
        self.assertEqual(view['actors']['1']['pose'], 'idle')
        self.assertFalse(view['decor']['kitchen'])
        self.assertFalse(view['decor']['living'])
        for room, style in [('living', 'daisy'), ('living', 'toast'), ('kitchen', 'moon'),
                            ('terrace', 'lily'), ('balcony', 'moon'), ('bedroom', 'lily')]:
            with self.assertRaises(HomeError):
                self.act(self.a, 'rug', room, previous='none', style=style)
        for version in (3, True, False):
            for room, piece in [('living', 'bed'), ('kitchen', 'armchair'), ('bedroom', 'loveseat')]:
                with self.assertRaisesRegex(HomeError, 'house_geometry_room'):
                    self.home.change(self.a, {'action': 'arrange', 'place': room, 'version': 0,
                                              'pieces': {'seat': [piece, 166, 164, False]}}, expanded=version)
        self.assertEqual(self.act(self.a, 'rug', 'kitchen', previous='none', style='toast')['rugs']['kitchen'], 'toast')

    def test_arrange_rug_and_furniture_commit_together(self):
        def read():
            return self.home.get(self.b, expanded=3)
        previous = read()['rugs']['living']
        first, second = [r for r in ('lily', 'moon', 'none') if r != previous][:2]
        pieces = {'seat': ['armchair', 95, 225, False]}
        self.act(self.a, 'arrange', version=0, pieces=pieces, rug={'style': first, 'previous': previous})
        self.assertEqual((read()['decor']['living'], read()['rugs']['living']), (pieces, first))
        self.act(self.b, 'rug', previous=first, style=second)
        with self.assertRaisesRegex(HomeError, 'house_rug_changed'):
            self.act(self.a, 'arrange', version=1, pieces={}, rug={'style': previous, 'previous': first})
        self.assertEqual(read()['decor']['living'], pieces)
        for invalid in (None, {}, {'style': 'not-a-rug', 'previous': second}):
            with self.assertRaises(HomeError):
                self.act(self.a, 'arrange', version=1, pieces={}, rug=invalid)
        with self.assertRaises(HomeError):
            self.act(self.a, 'arrange', version=1, pieces={'seat': ['armchair', 23, 23, False]},
                     rug={'style': first, 'previous': second})
        self.assertEqual((read()['rugs']['living'], read()['layoutVersions']['living']), (second, 1))
        self.act(self.a, 'arrange', version=1, pieces={}, rug={'style': second, 'previous': first})
        self.assertEqual(read()['decor']['living'], {})

    def test_old_furniture_disappears_from_both_layout_formats(self):
        self.act(self.a, 'light', on=True)
        room = self.a["room_id"]
        with closing(self.store.connect()) as db, db:
            data = json.loads(db.execute("SELECT model FROM little_homes WHERE room_id=?", (room,)).fetchone()[0])
            data.update(decor={'living': {'extra0': ['plant', 90, 90, False], 'accent': ['flowers', 137, 211, False],
                                         'table': ['coffee', 280, 112, True]}},
                        furniture={'bedroom': {'accent': ['flowers', 1, 1]}, 'balcony': {'accent': ['plant', 1, 0]}},
                        flips={'bedroom': {'accent': True}})
            db.execute('UPDATE little_homes SET model=? WHERE room_id=?', (json.dumps(data), room))
        for version in (False, True, 3):
            result = self.home.get(self.b, expanded=version)
            self.assertEqual(result['decor']['living'], {'table': ['coffee', 280, 112, True]})
            self.assertIsNone(result['furniture']['bedroom']['accent'])
            self.assertIsNone(result['furniture']['balcony']['accent'])
            self.assertNotIn('accent', result['flips']['bedroom'])
        for retired in ('plant', 'flowers'):
            with self.assertRaises(HomeError):
                self.act(self.a, 'arrange', version=0, pieces={'accent': [retired, 70, 80, False]})
        self.act(self.a, 'water')
        self.assertTrue(self.home.get(self.a)['wateredToday'])

    def test_short_follow_is_shared_and_does_not_steal_manual_commands(self):
        with patch("heart_home.time.time", return_value=1800000013):
            view = self.act(self.a, "walk", x=3, y=6, pose="idle")
            tail = view["petWalk"]
            self.assertEqual(tail["by"], "1")
            self.assertEqual(tail["until"]-tail["at"], 14000)
            self.assertEqual(self.home.get(self.b, expanded=3)["petWalk"], tail)
            self.assertIsNone(self.home.get(self.other, expanded=3)["petWalk"])
            self.assertNotIn("petWalk", self.home.get(self.a))
            self.assertEqual(self.act(self.b, "walk", x=2, y=4, pose="idle")["petWalk"], tail)
        with patch("heart_home.time.time", return_value=1800000016):
            visit = self.act(self.a, "walk", "kitchen", x=4, y=6, pose="idle")["petWalk"]
            self.assertEqual(visit["until"], tail["until"])
            self.assertGreater(visit["at"], tail["at"])
            view = self.act(self.b, "pet", trick="come", version=0, serial=0)
            self.assertIsNone(view["petWalk"])

    def test_kitten_one_shared_pet_no_stale_commands(self):
        self.join_living()
        self.act(self.a, 'arrange', version=0, pieces={'accent': ['catbed', 137, 193, False]})
        pet = dict(version=1, slot='accent', serial=0, trick='come')
        for bad in [dict(serial=True), dict(slot='extra0'), dict(version=0), dict(trick='bad')]:
            with self.assertRaises(HomeError):
                self.act(self.a, 'pet', **{**pet, **bad})
        view = self.act(self.a, 'pet', **pet)
        self.assertEqual(view['kitten'], self.home.get(self.b, expanded=3)['kitten'])
        self.assertIsNone(self.home.get(self.other, expanded=3)['kitten'])
        self.assertNotIn('kitten', self.home.get(self.b))
        with self.assertRaises(HomeError):
            self.act(self.b, 'pet', **pet)
        self.assertEqual(view['kitten']['target'], [11, 13])
        for i, trick in enumerate(('pat', 'wave', 'play', 'stretch', 'nap'), 1):
            pet.update(trick=trick, serial=i)
            current = self.act(self.b, 'pet', **pet)['kitten']
            self.assertEqual(current['serial'], i+1)
            self.assertEqual(current['target'], None if trick == 'nap' else [11, 13])
        stale = self.act(self.a, 'arrange', version=1, pieces={})['kitten']
        self.assertIsNone(stale['slot'])
        self.assertNotEqual(stale['trick'], 'nap')
        with self.assertRaises(HomeError):
            self.act(self.b, 'pet', **pet)
        with self.assertRaises(HomeError):
            self.act(self.a, 'pet', 'bedroom', serial=7, version=0, trick='come')

    def test_rocker_and_computer_are_independent_single_seats(self):
        self.join_living()
        desk = ['workstation', 260, 130, False]
        pieces = {'seat': ['armchair', 94, 228, False], 'table': desk}
        self.act(self.a, 'arrange', version=0, pieces=pieces)
        sit = dict(x=5, y=8, version=1, seat='seat', pose='sit')
        started = self.act(self.a, 'walk', **sit)['swings']['living']['seat']
        sit.update(seat='table')
        view = self.act(self.b, 'walk', **sit)
        self.assertEqual(view['swings']['living']['seat'], started)
        with self.assertRaisesRegex(HomeError, 'house_seat_taken'):
            self.act(self.a, 'walk', **sit)
        view = self.act(self.a, 'device', slot='seat', item='armchair', on=False, serial=0, version=1)
        self.assertFalse(view['devices']['living']['seat']['on'])
        self.assertEqual(self.home.get(self.b, expanded=3)['actors']['1']['seat'], 'seat')
        desk_cmd = dict(slot='table', item='workstation', theme='orchard', app='pairs', on=True, serial=0, version=1)
        with self.assertRaisesRegex(HomeError, 'house_device_changed'):
            self.act(self.a, 'device', **desk_cmd)
        for bad in [dict(app='other'), dict(theme=1)]:
            with self.assertRaises(HomeError):
                self.act(self.b, 'device', **{**desk_cmd, **bad})
        self.act(self.b, 'device', **desk_cmd)
        for serial, app in enumerate(["stack", "bounce", "lake"], start=1):
            desk_cmd.update(app=app, serial=serial)
            self.act(self.b, 'device', **desk_cmd)
            visible = self.home.get(self.a, expanded=3)["devices"]["living"]["table"]
            self.assertEqual(visible["app"], app)
        desk_cmd.update(on=False, serial=4)
        del desk_cmd['theme']
        view = self.act(self.b, 'device', **desk_cmd)
        self.assertEqual(view['devices']['living']['table']['app'], 'desktop')
        self.assertEqual(view['devices']['living']['table']['theme'], 'orchard')
        view = self.act(self.a, 'arrange', version=1, pieces={'seat': pieces['seat']})
        self.assertEqual(view['actors']['2']['pose'], 'idle')
        self.assertEqual(view['actors']['1']['seat'], 'seat')

    def test_bake_together_then_alone_without_overwriting_dinner(self):
        self.join_living()
        self.act(self.a, 'arrange', 'kitchen', version=0, pieces={'table': ['range', 188, 159, False]})
        for resident in (self.a, self.b):
            self.act(resident, 'walk', 'kitchen', pose='idle', x=6, y=10)
        cmd = dict(slot='table', item='range', version=1, serial=0)

        def bake(who, step, **fields):
            view = self.act(who, 'device', 'kitchen', **{**cmd, **fields}, bake=step)
            self.assertIsNone(view['supper'])
            result = view['devices']['kitchen']['table']
            cmd['serial'] = result['serial']
            return result

        for step in ('finish', 'oven', 'knead', 'taste'):
            with self.assertRaises(HomeError):
                bake(self.a, step)
        for index, (recipe, topping, elapsed, done) in enumerate([
                ('tart', 'berry', 7, 'golden'), ('loaf', 'honey', 13, 'deep'), ('roll', 'almond', 5, 'light')]):
            other = self.b if index == 0 else self.a
            start = bake(self.a, 'start', recipe=recipe)
            self.assertEqual(start['stage'], 'dough')
            for step, field in [('start', dict(recipe='roll')), ('knead', dict(serial=cmd['serial']-1))]:
                with self.assertRaises(HomeError):
                    bake(self.b, step, **field)
            self.assertEqual(bake(other, 'knead')['stage'], 'shape')
            with self.assertRaises(HomeError):
                bake(self.a, 'oven', topping='bad')
            fresh = bake(self.a, 'oven', topping=topping)
            self.assertTrue(fresh['on'])
            with self.assertRaises(HomeError):
                bake(other, 'finish')
            with patch('heart_home.time.time', return_value=fresh['at']/1000+elapsed):
                served = bake(other, 'finish')
            self.assertEqual(served['cook'], str(other['role']))
            self.assertEqual(served['crust'], done)
            self.assertFalse(served['on'])
            bake(self.a, 'taste')
            with self.assertRaises(HomeError):
                bake(self.a, 'taste')
            bake(self.b, 'taste')
            view = Store(self.path).home.get(self.b, expanded=3)
            self.assertEqual(view['devices']['kitchen']['table']['tasters'], ['1', '2'])
