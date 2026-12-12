"""Layout constraints in hundredths of the existing 0–4 floor coordinates."""
import json
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_suffix('.json').read_text())
PIECES = CATALOG['pieces']


def placements(state, place, defaults):
    if place in state.get('decor', {}):
        # Legacy grid writes update existing entries in place. Keep the comparison snapshot independent.
        return {key: list(piece) for key, piece in state['decor'][place].items()}
    layout = {**defaults[place], **state.get('furniture', {}).get(place, {})}
    return {key: [item[0], 78 + 113 * item[1], 82 + 102 * item[2],
                  state.get('flips', {}).get(place, {}).get(key, False)]
            for key, item in layout.items() if item}


def problems(place, items):
    """Return a severity per obstruction so old homes can be repaired incrementally."""
    obstacles = []
    issues = {}
    for key, (kind, x, y, _) in sorted(items.items()):
        rx, ry = PIECES[kind]['foot']
        overflow = max(0, rx-x, ry-y, x+rx-400, y+ry-400)
        if overflow:
            issues['edge', key] = overflow
        for other, ox, oy, sx, sy in obstacles:
            overlap = max(0, rx+sx-abs(x-ox)) * max(0, ry+sy-abs(y-oy))
            if overlap:
                issues['overlap', other, key] = overlap
        for dest, (dx, dy) in CATALOG['doors'][place].items():
            overlap = max(0, rx+34-abs(x-dx)) * max(0, ry+34-abs(y-dy))
            if overlap:
                issues['door', key, dest] = overlap
        obstacles.append((key, x, y, rx, ry))

    def clear(x, y):
        return all(abs(x-ox) >= rx or abs(y-oy) >= ry for _, ox, oy, rx, ry in obstacles)

    open_cells = {(i,j) for i in range(16) for j in range(16) if clear(i*25+12.5, j*25+12.5)}
    # A saved layout may already have an occupied landing. Keep validating
    # the rest of its routes without moving a single stored piece.
    home = (11, 13)
    if home not in open_cells:
        issues['route', 'entry'] = 1
        home = min(open_cells, default=None,
                   key=lambda p: ((p[0]-11)**2 + (p[1]-13)**2, *p))
    seen = {home} if home is not None else set()
    queue = list(seen)
    while queue:
        i,j = queue.pop()
        for cell in ((i+1,j),(i-1,j),(i,j+1),(i,j-1)):
            if cell in open_cells and cell not in seen and clear((i+cell[0]+1)*12.5,(j+cell[1]+1)*12.5):
                seen.add(cell)
                queue.append(cell)
    targets = [('spawn', (337.5,312.5), 18)]
    targets += [(name, xy, 62) for name, xy in CATALOG['doors'][place].items()]
    targets += [(f'fixed-{n}', xy, 78) for n, xy in enumerate(CATALOG['fixed'][place])]
    for key, (kind, x, y, flip) in items.items():
        dx,dy = PIECES[kind]['approach']
        targets.append((key, (x-dx if flip else x+dx, y+dy), 40))
    for name, (x,y), reach in targets:
        if not any((i*25+12.5-x)**2+(j*25+12.5-y)**2 <= reach**2 for i,j in seen):
            issues['route', name] = 1
    return issues


def first_regression(place, before, after):
    if before == after:
        return None
    original = problems(place, before)
    return next((key[0] for key, severity in problems(place, after).items()
                 if severity > original.get(key, 0)), None)
