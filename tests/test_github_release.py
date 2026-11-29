import sys, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
import github_release as gr

class GithubReleaseTests(unittest.TestCase):
    def test_source_inventory(self):
        paths=gr.source_files()
        self.assertIn(Path('.github/workflows/build-release.yml'),paths)
        self.assertIn(Path('engines/chromium/integrations/tmp-scraper/snapshot.cjs'),paths)
        self.assertIn(Path('tools/github_release.py'),paths)
        self.assertTrue(gr.version().count('.')==2)
        self.assertFalse(any(p.suffix in ('.pem','.key') for p in paths))
    def test_all_four_installers_and_formats_required(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Path(tmp);v=gr.version()
            for target,label in gr.publisher.LABELS.items():
                p=d/('release-'+target)/('Privacy-Browser-'+v+'-'+label);p.parent.mkdir()
                with p.open('wb') as f:
                    f.write({'.pkg':b'xar!','.exe':b'MZ','.deb':b'!<arch>\n'}[p.suffix]);f.truncate(21*1024*1024)
            self.assertEqual(len(gr.installers(d,v)),4)
            path=gr.installers(d,v)[0];path.unlink()
            with self.assertRaises(ValueError):gr.installers(d,v)
