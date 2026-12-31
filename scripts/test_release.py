"""Regression checks against the built release, without editing the ZIP."""
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from release import PREFIX, ROOT, POLICY, verify


class ReleaseTests(unittest.TestCase):
    def test_missing_notices_block_release(self):
        archive = ROOT / "dist/DeClaude-Windows-x64.zip"
        original = ZipFile.read
        for path in POLICY["notices"]:
            def missing(self, name, *args, **kwargs):
                if name == PREFIX + path:
                    raise KeyError(name)
                return original(self, name, *args, **kwargs)

            with self.subTest(path=path), patch.object(ZipFile, "read", missing), \
                    patch.object(ZipFile, "testzip", return_value=None):
                with self.assertRaises(KeyError) as caught:
                    verify(archive)
                self.assertEqual(caught.exception.args[0], PREFIX + path)


if __name__ == "__main__":
    unittest.main()
