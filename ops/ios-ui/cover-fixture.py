"""Exercise the checked-out API and an isolated SQLite pair, never a live account."""
import base64
from contextlib import closing
import hashlib
import os
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'server'))
from app import ApiError, Server, Store, token_hash

class CoverStore(Store):
    def widget_cover(self, member, body):
        image = body.get("jpeg")
        if image:
            raw = base64.b64decode(image)
            # Log only segment IDs and lengths for the simulator's test images.
            pos, markers = 2, []
            while pos + 4 < len(raw) and raw[pos] == 255:
                if raw[pos + 1] == 255:
                    pos += 1
                    continue
                code = raw[pos + 1]
                size = int.from_bytes(raw[pos + 2:pos + 4], "big")
                markers.append("%02x/%d" % (code, size))
                if code == 218 or size < 2:
                    break
                pos += 2 + size
            print("Picker JPEG", len(raw), "bytes", " ".join(markers), flush=True)
            # This runner uses a fresh simulator with only test pictures.
            dest = os.environ.get("RUNNER_TEMP")
            if dest:
                (Path(dest)/"verification"/("cover-"+hashlib.sha256(raw).hexdigest()[:8]+".jpg")).write_bytes(raw)
        try:
            result = super().widget_cover(member, body)
        except ApiError as exc:
            print("Upload rejected:", exc.status, exc.code, flush=True)
            raise
        peer = self.authenticate(peer_token)
        other = self.read_widget_cover(peer).get("jpeg")
        assert other == image
        assert self.widget_snapshot(peer, cards=True).get("coverJPEG") == image
        print("Verified partner read:", "photo" if image else "removed", flush=True)
        return result

with tempfile.TemporaryDirectory() as workspace:
    db = CoverStore(Path(workspace)/"pair.sqlite3")
    pair = db.create_room()
    peer_token = db.join_room(pair["invite"])["token"]
    with closing(db.connect()) as conn, conn:
        conn.execute("UPDATE members SET token_hash=? WHERE token_hash=?",
                     (token_hash("A"*43), token_hash(pair["token"])))
    with Server(("127.0.0.1", 18317), db) as server:
        print("Ready for a local simulator pair", flush=True)
        server.serve_forever()
