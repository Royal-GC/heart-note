import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from threading import Event

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app import Store
from heart_push import PushError, PushManager, encode, point, request_origin


def decrypt(payload, key, auth):
    salt = payload[:16]
    key_id_size = payload[20]
    server_public = payload[21:21 + key_id_size]
    server_key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), server_public)
    shared = key.exchange(ec.ECDH(), server_key)
    material = HKDF(algorithm=hashes.SHA256(), length=32, salt=auth,
                    info=b"WebPush: info\x00" + point(key.public_key()) + server_public).derive(shared)
    cipher = HKDF(algorithm=hashes.SHA256(), length=16, salt=salt, info=b"Content-Encoding: aes128gcm\x00").derive(material)
    nonce = HKDF(algorithm=hashes.SHA256(), length=12, salt=salt, info=b"Content-Encoding: nonce\x00").derive(material)
    return AESGCM(cipher).decrypt(nonce, payload[21 + key_id_size:], None)


class PushTests(unittest.TestCase):
    def test_link_is_single_use_generic_payload_targets_only_partner(self):
        with tempfile.TemporaryDirectory() as dir_name:
            root = Path(dir_name)
            store = Store(root / 'data.sqlite3')
            push = PushManager(store, root / 'push.pem')
            store.push = push
            room = store.create_room()
            sender = store.authenticate(room["token"])
            partner = store.authenticate(store.join_room(room["invite"])["token"])
            receiver_key = ec.generate_private_key(ec.SECP256R1())
            auth = hashlib.sha256(b"synthetic receiver").digest()[:16]
            subscription = {"endpoint": "https://web.push.apple.com/synthetic",
                            "keys": {"p256dh": encode(point(receiver_key.public_key())), "auth": encode(auth)}}

            link = push.create_link(partner)
            claim_request = {"code": link["code"], "subscription": subscription}
            claimed = push.claim(claim_request)
            self.assertTrue(claimed["enabled"])
            with self.assertRaises(PushError):
                push.claim(claim_request)

            called = Event()
            captured = []
            class Recorder:
                def open(self, request, timeout):
                    captured.append(request)
                    called.set()
                    return self
                def __enter__(self):
                    return self
                def __exit__(self, *args):
                    pass
            push.network = Recorder()
            with push.workers:
                body = {"kind": "note", "id": "886ba174-db7c-4584-b4d2-343f183451bc", "text": "private text"}
                store.post_message(sender, body)
                store.post_message(sender, body)
                self.assertTrue(called.wait(2))
            self.assertEqual(len(captured), 1)
            request = captured[0]
            result = decrypt(request.data, receiver_key, auth)
            self.assertEqual(result[-1], 2)
            self.assertEqual(json.loads(result[:-1]), {"companion": True})
            self.assertTrue(request.get_header("Authorization").startswith("vapid t="))
            self.assertEqual(push.status(sender), {"companion": False})
            self.assertEqual(push.status(partner), {"companion": True})
            self.assertEqual(push.test(sender), {"accepted": False})
            self.assertTrue(push.check_companion({"endpoint": subscription["endpoint"], "removalKey": claimed["removalKey"]})["enabled"])
            self.assertFalse(push.check_companion({"endpoint": subscription["endpoint"], "removalKey": "wrong"})["enabled"])
            self.assertTrue(push.test(partner)["accepted"])
            self.assertEqual(json.loads(decrypt(captured[-1].data, receiver_key, auth)[:-1]), {"companion": True, "test": True})
            with self.assertRaises(PushError):
                push.test(partner)
            with self.assertRaises(PushError):
                push.remove({"endpoint": subscription["endpoint"], "removalKey": "invalid"})
            self.assertFalse(push.remove({"endpoint": subscription["endpoint"], "removalKey": claimed["removalKey"]})["enabled"])

    def test_rejects_unapproved_push_destinations(self):
        for endpoint in ("https://127.0.0.1/service", "https://web.push.apple.com@localhost/api",
                         "https://web.push.apple.com:8443/api", "https://push.apple.com.example/api"):
            with self.subTest(endpoint=endpoint), self.assertRaises(ValueError):
                request_origin(endpoint)


if __name__ == '__main__':
    unittest.main()
