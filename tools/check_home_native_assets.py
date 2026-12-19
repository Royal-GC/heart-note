"""Compare the actual iOS and Android HomeScene asset selection and MIME rules."""
import re
from html.parser import HTMLParser
from pathlib import Path
from struct import unpack
import sys
import zipfile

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


inventory = (root / 'shared/home-assets.txt').read_text().splitlines()
ios_files = set(inventory)
assert len(inventory) == len(ios_files)
assert all(re.fullmatch(r"home(?:-[a-z0-9-]+)?[.](js|css|html|webp|glb)", name) for name in inventory)
assert 'bash ops/ios-ui/stage.sh' in ios and 'bash ops/ios-ui/device.sh' in ios
for config in ['ops/ios-ui/stage.sh', 'ops/ios-ui/device.sh', 'android/build.ps1',
               'ops/Deploy-HeartNote.ps1', 'ops/deploy-remote.sh']:
    assert 'shared/home-assets.txt' in (root / config).read_text(), config
assert 'wasm-unsafe-eval' in java and 'wasm-unsafe-eval' in (root/'ops/nginx-heart-note.conf').read_text()
assert not any(any(word in name for word in ['-people','-figures','-head-layers','-tailoring','-wearables',
                                               '-seated','-plate-','-stair-','-door-']) for name in inventory)
assert {x.name for x in web.glob('home-*.glb')} == {x for x in inventory if x.endswith('.glb')}
native = (root / 'ios/NativeGame.swift').read_text()
allowed = native.split('let modelAssets: Set<String> = [', 1)[1].split(']', 1)[0]
assert {'home-'+x+'.glb' for x in re.findall('"([a-z0-9-]+)"', allowed)} == {
    name for name in inventory if name.endswith('.glb')}
photos = native.split('let photoAssets: Set<String> = [', 1)[1].split(']', 1)[0]
assert 'NativeGame.photoAssets.contains(name)' in native
assert {'home-'+x+'.webp' for x in re.findall('"([a-z0-9-]+)"', photos)} == {
    'home-manor.webp', 'home-manor-sunset.webp', 'home-manor-night.webp',
    'home-garden-view.webp', 'home-living-view.webp', 'home-leaves.webp', 'home-portals.webp'} <= ios_files

for page in ['index.html', 'home.html']:
    parsed = Entry()
    parsed.feed((web / page).read_text())
    assert parsed.assets <= ios_files, (page, parsed.assets - ios_files)

checks = re.findall(r'name\.(equals|matches)\("([^"]+)"\)\) mime = "([^"]+)"', java)
assert checks, 'Locate the MIME rules in the Android WebView'
expected = {'.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.glb': 'model/gltf-binary'}
for name in sorted(ios_files):
    matches = [mime for mode, value, mime in checks
               if (name == value if mode == 'equals' else re.fullmatch(value, name))]
    assert matches == [expected[Path(name).suffix]], (name, matches)
    if name.endswith('.webp'):
        with (web / name).open('rb') as f:
            header = f.read(12)
        assert header[:4] == b'RIFF' and header[8:] == b'WEBP', name

    if name.endswith('.glb'):
        glb = (web / name).read_bytes()
        assert unpack('<4sII', glb[:12]) == (b'glTF', 2, len(glb)), name

for filename in sys.argv[1:]:
    prefix = 'assets/home/' if filename.lower().endswith('.apk') else 'Payload/HeartNote.app/HomeScene/'
    with zipfile.ZipFile(filename) as package:
        # ZipFile normalizes backslashes on Windows, Android does not.
        assert not any(chr(92) in entry.orig_filename for entry in package.infolist()), filename
        bundled = {n[len(prefix):] for n in package.namelist() if n.startswith(prefix) and not n.endswith('/')}
        assert bundled == ios_files, (filename, bundled ^ ios_files)
        assert not any(n.lower().endswith(('.mp3', '.m4a', '.flac')) for n in package.namelist())
        for name in inventory:
            assert package.read(prefix + name) == (web / name).read_bytes(), name
    print('Package matches the source byte for byte:', Path(filename).name)

print(f'{len(inventory)} matching bundled assets. Scene entry points, native file access, model headers and MIME verified.')
