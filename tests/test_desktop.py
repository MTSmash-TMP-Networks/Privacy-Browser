from pathlib import Path
import hashlib, json, stat, sys, tempfile, unittest, zipfile
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'tools'),str(ROOT/'desktop')]
from electron_runtime import unpack,install
from review_addon import review
from stage_gecko import stage
from start import normalize_url,supported
from functional_site import verify_redirect_requests

class Desktop(unittest.TestCase):
    def test_url_contract(self):
        self.assertEqual(normalize_url('example.org'),'https://example.org')
        for text in ('https://u:p@example.org','javascript:alert(1)','file:///tmp/a','https://a.example/\n','https://a.example:99999'):
            with self.subTest(text=text), self.assertRaises(ValueError):normalize_url(text)

    def test_permission_floor(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);(p/'firefox').touch()
            for version,ok in [('160.0.1',True),('153.7.0esr',True),('153.6.0esr',False),('130.0.0',False)]:
                (p/'application.ini').write_text('[App]\nVersion='+version+'\n')
                if ok:self.assertEqual(supported(p)[1],version)
                else:
                    with self.assertRaises(ValueError):supported(p)

    def test_rejected_runtime_does_not_install(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);archive=p/'a.zip';archive.write_bytes(b'different')
            with self.assertRaises(ValueError):install(p/'engine',archive,'0'*64)
            self.assertFalse((p/'engine').exists())

    def test_runtime_rejects_external_member(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);(p/'engine').mkdir()
            with zipfile.ZipFile(p/'a.zip','w') as z:z.writestr('../outside','content')
            with self.assertRaises(ValueError):unpack(p/'a.zip',p/'engine')
            self.assertFalse((p/'outside').exists())

    def test_addon_import_is_static_and_digest_bound(self):
        manifest={'manifest_version':3,'name':'allowlisted-data','version':'1','permissions':['declarativeNetRequest'],
                  'declarative_net_request':{'rule_resources':[{'id':'basic','enabled':True,'path':'basic.json'}]}}
        with tempfile.TemporaryDirectory() as d:
            archive=Path(d)/'rules.zip'
            def build(extra=None,action='block'):
                with zipfile.ZipFile(archive,'w') as z:
                    z.writestr('manifest.json',json.dumps(manifest));z.writestr('basic.json',json.dumps([{'id':1,'action':{'type':action},'condition':{'requestDomains':['metrics.example.org']}}]))
                    if extra:z.writestr(extra,'test')
                return hashlib.sha256(archive.read_bytes()).hexdigest()
            self.assertEqual(review(archive,build()),['metrics.example.org'])
            with self.assertRaises(ValueError):review(archive,'0'*64)
            with self.assertRaises(ValueError):review(archive,build('background.js'))
            with self.assertRaises(ValueError):review(archive,build(action='allow'))

    def test_staged_bootstrap_contains_native_defaults_and_local_filter(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);source=p/'source';source.mkdir();(source/'firefox').touch();(source/'application.ini').touch()
            runtime=stage(source,p/'product')
            self.assertIn('pref("dom.webaudio.enabled", false)',(runtime/'defaults/pref/zz-privacy.js').read_text())
            self.assertIn('pref("network.proxy.type", 1)',(runtime/'defaults/pref/zz-privacy.js').read_text())
            self.assertTrue((runtime/'privacy-filter/manifest.json').is_file())
            self.assertFalse((source/'privacy-filter').exists())

    def test_redirect_counts_distinguish_navigation_from_subresources(self):
        routes=('/verify-start','/verify-hop','/verify-doc','/verify-download-hop','/verify-download-file')
        rows=[('localhost:12345',route,{},b'') for route in routes]
        css=('localhost:12345','/verify.css',{},b'')
        # All three real desktop runs successfully rendered the fixture with
        # two stylesheet requests. Neither missing CSS nor duplicated main
        # navigation/attachment requests may pass.
        self.assertEqual(verify_redirect_requests(rows+[css])['/verify.css'],1)
        self.assertEqual(verify_redirect_requests(rows+[css,css])['/verify.css'],2)
        with self.assertRaisesRegex(AssertionError,'Missing Verify stylesheet'):
            verify_redirect_requests(rows)
        for i,route in enumerate(routes):
            with self.subTest(route=route):
                with self.assertRaises(AssertionError):
                    verify_redirect_requests(rows+[css,rows[i]])
                with self.assertRaises(AssertionError):
                    verify_redirect_requests([row for row in rows if row[1]!=route]+[css])
        for route in ('/verify-download-hop','/verify-download-file'):
            leaking=[(host,p,{'rEfErEr':'http://fixture.test/source'} if p==route else h,body) for host,p,h,body in rows]
            with self.assertRaisesRegex(AssertionError,'noreferrer was not respected'):
                verify_redirect_requests(leaking+[css])
