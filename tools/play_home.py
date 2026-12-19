"""Run a disposable two-player home with local web assets and SQLite."""
import argparse
import mimetypes
import secrets
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--local-album', action='store_true', help='enable an in-memory test photo album')
parser.add_argument('--port', type=int, default=8318)
parser.add_argument('--source', type=Path, default=Path(__file__).resolve().parents[1])
args = parser.parse_args()
server_dir = args.source.resolve() / 'server'
sys.path.insert(0, str(server_dir))
from app import Handler, Server, Store


class PlayHandler(Handler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith('/heart-note/api/') or path == '/healthz':
            return super().do_GET()
        name = path.removeprefix('/heart-note/')
        if name in ('', '/'):
            name = 'index.html'
        if '/' in name or name.startswith('.') or not (server_dir / 'web' / name).is_file():
            return self.send_error(404)
        content = (server_dir / 'web' / name).read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(name)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(content)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(content)


# A phone cold launch requests the scripts, meshes and three backgrounds
# concurrently. On Windows the default five pending sockets can reject assets.
class PlayServer(Server):
    request_queue_size = 64


with tempfile.TemporaryDirectory(prefix='heart-note-play-') as folder:
    store = Store(Path(folder) / 'play.sqlite3')
    if args.local_album:
        from heart_vault import PrivateVault
        from test_heart_vault import Storage
        store.vault = PrivateVault(store.connect, Storage(), secrets.token_bytes(32))
    with PlayServer(('127.0.0.1', args.port), store) as server:
        server.RequestHandlerClass = PlayHandler
        print(f'http://127.0.0.1:{server.server_port}/heart-note/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
