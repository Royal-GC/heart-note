import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

from app import Store
from heart_vault import PrivateVault, VaultError, load_key


class Storage:
    def __init__(self):
        self.data = {}
    def put(self, key, data):
        self.data[key] = data
    def get(self, key):
        return self.data[key]
    def delete(self, key):
        self.data.pop(key, None)


class VaultTests(unittest.TestCase):
    def test_upload_encrypts_isolates_and_cannot_resurrect_deleted_photo(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            store = Store(root / "db")
            room = store.create_room()
            owner = store.authenticate(room["token"])["id"]
            peer = store.authenticate(store.join_room(room["invite"])["token"])["id"]
            disk = Storage()
            vault = PrivateVault(store.connect, disk, load_key(root / "key"))
            photo = str(uuid4())
            data = b"private image"
            first = vault.put(owner, photo, "image/jpeg", data)
            self.assertEqual(first, vault.put(owner, photo, "image/jpeg", data))
            self.assertNotIn(data, next(iter(disk.data.values())))
            self.assertEqual(vault.list(peer, 9999)["photos"], [])
            with self.assertRaises(VaultError):
                vault.read(peer, photo)
            self.assertEqual(vault.read(owner, photo), ("image/jpeg", data))
            self.assertEqual(vault.remove(peer, photo), {"removed": True})
            self.assertEqual(vault.read(owner, photo), ("image/jpeg", data))
            self.assertEqual(vault.remove(owner, photo), {"removed": True})
            self.assertFalse(disk.data)
            with self.assertRaises(VaultError):
                vault.put(owner, photo, "image/jpeg", data)


if __name__ == "__main__":
    unittest.main()
