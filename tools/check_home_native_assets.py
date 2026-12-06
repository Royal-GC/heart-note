"""Compare the actual iOS and Android HomeScene asset selection and MIME rules."""
import re
from html.parser import HTMLParser
from pathlib import Path
from shlex import split

root = Path(__file__).resolve().parents[1]
web = root / 'server/web'
ios = (root / '.github/workflows/ios.yml').read_text()
android = (root / 'android/build.ps1').read_text()
java = (root / 'android/app/src/main/java/fun/royalgc/heartnote/HomePage.java').read_text()


class Entry(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets = set()

    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        value = props.get('src') if tag == 'script' else props.get('href') if tag == 'link' else None
        if value and value.startswith('home'):
            self.assets.add(value)


copy = re.search(r'^\s*cp (server/web/[^\n]+) "\$bundle/HomeScene/"\s*$', ios, re.M)
assert copy, 'Locate the active iOS HomeScene copy rule'
ios_files = {p.name for pattern in split(copy[1]) for p in root.glob(pattern) if p.is_file()}
select = re.search(r"\$_\.Name -match '([^']+)'", android[android.index('$houseFiles ='):])
assert select, 'Locate the active Android package filter'
android_files = {p.name for p in web.iterdir() if p.is_file() and re.fullmatch(select[1], p.name, re.I)}
assert ios_files == android_files, ios_files ^ android_files

for page in ['index.html', 'home.html']:
    parsed = Entry()
    parsed.feed((web / page).read_text())
    assert parsed.assets <= ios_files, (page, parsed.assets - ios_files)

checks = re.findall(r'name\.(equals|matches)\("([^"]+)"\)\) mime = "([^"]+)"', java)
assert checks, 'Locate the MIME rules in the Android WebView'
expected = {'.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp'}
for name in sorted(ios_files):
    matches = [mime for mode, value, mime in checks
               if (name == value if mode == 'equals' else re.fullmatch(value, name))]
    assert matches == [expected[Path(name).suffix]], (name, matches)
    if name.endswith('.webp'):
        with (web / name).open('rb') as f:
            header = f.read(12)
        assert header[:4] == b'RIFF' and header[8:] == b'WEBP', name

atlas_source = (web / 'home-fixture-atlas.js').read_text()
# The generated JS object has one quoted key per line and permits a trailing comma.
fixtures = re.findall(r'^\s*"((?:door|stair)-[a-z-]+)"\s*:', atlas_source, re.M)
assert sum(k.startswith('door-') for k in fixtures) == 6 and sum(k.startswith('stair-') for k in fixtures) == 4
for fixture in fixtures:
    for finish in ['', '-cream', '-sage']:
        assert 'home-' + fixture + finish + '.webp' in ios_files, (fixture, finish)

print(f'{len(ios_files)} matching bundled files. Both web entries, 30 door/stair material atlases and Android MIME types verified.')
