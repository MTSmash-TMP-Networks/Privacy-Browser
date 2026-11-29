"""Regression checks for the timestamp API on Windows and symlink-capable hosts."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'packaging'))
import release


class ReleaseDatesTests(unittest.TestCase):
    def test_without_nofollow_support(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            child=root/'payload.txt'
            child.write_text('fixture',encoding='ascii')
            original=os.utime
            def windows_style(path,times,**kw):
                if kw.get('follow_symlinks') is False:
                    raise NotImplementedError('follow_symlinks unavailable')
                return original(path,times,**kw)
            with patch.object(os,'supports_follow_symlinks',set()),patch.object(os,'utime',windows_style):
                release.dates(root)
            self.assertEqual(int(child.stat().st_mtime),release.EPOCH)
            self.assertEqual(int(root.stat().st_mtime),release.EPOCH)

    def test_unsupported_link_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp)
            root=base/'payload'
            root.mkdir()
            outside=base/'outside.txt'
            outside.write_text('keep',encoding='ascii')
            os.utime(outside,(1234567890,1234567890))
            try:
                (root/'link').symlink_to(outside)
            except (OSError,NotImplementedError):
                self.skipTest('Symlink creation not available on this host')
            with patch.object(os,'supports_follow_symlinks',set()):
                with self.assertRaisesRegex(ValueError,'Unexpected link'):
                    release.dates(root)
            self.assertEqual(int(outside.stat().st_mtime),1234567890)

    def test_supported_link_is_not_followed(self):
        if os.utime not in os.supports_follow_symlinks:
            self.skipTest('No no-follow timestamp support')
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp)
            root=base/'payload'
            root.mkdir()
            outside=base/'outside.txt'
            outside.write_text('keep',encoding='ascii')
            os.utime(outside,(1234567890,1234567890))
            (root/'link').symlink_to(outside)
            release.dates(root)
            self.assertEqual(int(outside.stat().st_mtime),1234567890)
            self.assertEqual(int((root/'link').lstat().st_mtime),release.EPOCH)
