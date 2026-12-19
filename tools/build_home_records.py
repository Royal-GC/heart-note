"""Prepare an operator-only listening copy. Original MP3 files remain untouched.

Run outside the checkout with a private destination. Only the sealed introductions
are distributable. No metadata, original audio, or unsealing key goes in the app.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def digest(data):
    return hashlib.sha256(data).hexdigest()


def b64(data):
    return base64.b64encode(data).decode("ascii")


def transcode(binary, source):
    # 48 kHz MPEG-1 layer III at 112 kbit/s. All frames are exactly 336
    # bytes / 24 ms. No bit reservoir, no ID3 cover art or duration header.
    p = subprocess.run([binary, "-hide_banner", "-loglevel", "error", "-nostdin",
                        "-i", "pipe:0", "-map", "0:a:0", "-map_metadata", "-1", "-vn",
                        "-ar", "48000", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "112k",
                        "-reservoir", "0", "-write_xing", "0", "-id3v2_version", "0",
                        "-f", "mp3", "pipe:1"], input=source, stdout=subprocess.PIPE, check=True)
    data = p.stdout
    if not data or len(data) % 336 or any(data[i:i+3] != b"\xff\xfb\x84" for i in range(0, len(data), 336)):
        raise ValueError("Unexpected MP3 stream format")
    return data


def build(source, destination, pack, binary, *, find=None):
    # Folder creation is exclusive. A failed run must not replace a live pack.
    if destination.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Keep the private pack outside the project")
    meta = json.loads((source / "tracks.json").read_text("utf-8"))
    if not 1 <= len(meta) <= 24:
        raise ValueError("Unexpected track count")
    destination.mkdir(mode=0o700, parents=True, exist_ok=False)
    key = AESGCM.generate_key(bit_length=256)
    vault = AESGCM(key)
    generation = secrets.token_hex(12)
    config = {"version": 1, "id": generation, "key": b64(key), "tracks": []}
    public = {"id": generation, "starts": []}
    for number, song in enumerate(meta):
        raw = find(number, song) if find else (source / f"{number}.mp3").read_bytes()
        if digest(raw) != song["sha256"]:
            raise ValueError(f"Source mismatch for {number}")
        data = transcode(binary, raw)
        real_ms = len(data)//336 * 24
        if abs(real_ms-song["ms"]) > 700:
            raise ValueError(f"Unexpected duration {number}: {real_ms} / {song['ms']}")
        # A second of decoder preroll is unnecessary. Three preceding frames
        # fully cover the synthesis overlap. One look-ahead frame at the tail.
        chunks = []
        count = (len(data)//336 + 239)//240
        for i in range(count):
            start, end = max(0, i*240-3), (i+1)*240+1
            chunk = data[start*336:end*336]
            path = destination / f"{number}-{i}.mp3"
            path.write_bytes(chunk)
            os.chmod(path, 0o600)
            chunks.append(digest(chunk))
            if not i:
                iv = secrets.token_bytes(12)
                aad = f"heart-intro-v1/{generation}/{number}".encode("ascii")
                public["starts"].append(b64(iv + vault.encrypt(iv, chunk, aad)))
        config["tracks"].append({"source": song["sha256"], "chunks": chunks, "ms": real_ms})
        print(number, "input bytes", len(raw), "stream bytes", len(data), "ms", real_ms, "parts", count)
    index = destination / "index.json"
    index.write_text(json.dumps(config, separators=(",", ":")), encoding="ascii")
    os.chmod(index, 0o600)
    pack.write_text("window.HeartRecordIntros=" + json.dumps(public, separators=(",", ":")) + ";\n",
                    encoding="ascii", newline="\n")
    print("sealed bytes", pack.stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("public", type=Path)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    build(args.source, args.destination, args.public, args.ffmpeg)
