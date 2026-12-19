import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from app import Store
from heart_home import HomeError


class LayoutSafetyTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name) / 'pair.sqlite3')
        pair = self.store.create_room()
        self.a = self.store.authenticate(pair['token'])
        self.b = self.store.authenticate(self.store.join_room(pair['invite'])['token'])
        self.home = self.store.home

    def arrange(self, who, pieces, revision):
        return self.home.change(who, dict(action='arrange', place='living', pieces=pieces, version=revision), expanded=True)

    def test_each_room_starts_with_clear_corridors_and_reciprocal_doors(self):
        from home_geometry import CATALOG, placements, problems
        from heart_home import DEFAULT_FURNITURE
        links = CATALOG["doors"]
        self.assertEqual(set(links), set(DEFAULT_FURNITURE))
        self.assertEqual(sum(map(len, links.values())), 8)
        for room, neighbors in links.items():
            with self.subTest(room=room):
                self.assertEqual(problems(room, placements({}, room, DEFAULT_FURNITURE)), {})
                for neighbor, (x, y) in neighbors.items():
                    self.assertIn(room, links[neighbor])
                    self.assertTrue(min(x, 400-x) <= 30)
                    self.assertTrue(0 <= y <= 400)
                    if {room, neighbor} == {"living", "bedroom"}:
                        self.assertGreater(x, 350)
                    else:
                        self.assertNotEqual(x < 200, links[neighbor][room][0] < 200)

    def test_legacy_blocked_start_does_not_disable_door_checks(self):
        from home_geometry import problems
        occupied = {"seat": ["armchair", 285, 335, False]}
        issues = problems("living", occupied)
        self.assertIn(("route", "entry"), issues)
        self.assertNotIn(("route", "kitchen"), issues)
        self.assertNotIn(("route", "bedroom"), issues)
        self.assertIn(("door", "table", "bedroom"),
                      problems("living", dict(occupied, table=["desk", 356, 305, False])))

    def test_merged_independent_changes_cannot_wall_off_both_doors(self):
        wall = {f'extra{i}': ['coffee', x, 238, False] for i, x in enumerate((40,120,200,280,360))}
        left, right = list(wall), list(wall)
        left.remove('extra1')
        right.remove('extra2')
        self.arrange(self.a, {k: wall[k] for k in left if k in right}, 0)
        self.arrange(self.b, {k: wall[k] for k in right}, 1)
        with self.assertRaisesRegex(HomeError, 'house_layout_changed'):
            self.arrange(self.a, {k: wall[k] for k in left}, 1)
        with self.assertRaisesRegex(HomeError, 'house_geometry_route'):
            self.arrange(self.a, wall, 2)
        self.assertEqual(self.home.get(self.b)['layoutVersions']['living'], 2)

    def test_legacy_grid_write_validates_against_original_precise_geometry(self):
        items = {'extra0': ['lamp', 191,184,False], 'seat': ['armchair', 76,244,True]}
        state = self.arrange(self.a, items, 0)
        old = dict(action='furnish', place='living', slot='seat', item='armchair', x=1, y=1)
        with self.assertRaisesRegex(HomeError, 'house_geometry_overlap'):
            self.home.change(self.b, old)
        with self.assertRaisesRegex(HomeError, 'house_layout_changed'):
            self.home.change(self.b, dict(old, version=0))
        self.assertEqual(self.home.get(self.a)['decor']['living'], items)
        layout = dict(state['furniture']['living'], seat=None)
        cleared = self.home.change(self.b, dict(action='layout',place='living',layout=layout,flips={},version=1))
        self.assertEqual(cleared['decor']['living'], {'extra0':items['extra0']})

    def test_preexisting_overlaps_can_be_kept_reduced_or_removed(self):
        colliding = {'seat':['loveseat',181,151,True],'table':['coffee',189,155,False]}
        self.home.change(self.a,dict(action='water'))
        with closing(self.store.connect()) as db, db:
            room=self.a['room_id']
            old=json.loads(db.execute('SELECT model FROM little_homes WHERE room_id=?',(room,)).fetchone()[0])
            old['decor']={'living':colliding}
            db.execute('UPDATE little_homes SET model=? WHERE room_id=?',(json.dumps(old),room))
        self.arrange(self.a, colliding, 0)
        worse=dict(colliding, table=['coffee',182,151,False])
        with self.assertRaisesRegex(HomeError, 'house_geometry_overlap'):
            self.arrange(self.b,worse,1)
        better=dict(colliding, table=['coffee',256,156,False])
        self.arrange(self.b,better,1)
        self.assertEqual(self.arrange(self.b,{'seat':colliding['seat']},2)['layoutVersions']['living'],3)
