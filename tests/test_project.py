# SPDX-License-Identifier: MIT
from pathlib import Path
import json
import sys
import tempfile
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from probe_gecko import Fixture, SURFACES, CONTEXTS, evaluate
from stage_gecko import stage
from probe_filter import FilterSite, verdict

class ProjectTests(unittest.TestCase):
    def test_locked_baseline(self):
        p=json.loads((ROOT/'engines/gecko/distribution/policies.json').read_text())['policies']
        self.assertEqual(p['PrivateBrowsingModeAvailability'],2)
        for k in ['Camera','Microphone']:
            self.assertEqual(p['Permissions'][k],{'BlockNewRequests':True,'Locked':True})
        for k in ['media.peerconnection.enabled','media.navigator.enabled','media.navigator.mozgetusermedia.enabled','dom.webaudio.enabled','media.getusermedia.screensharing.enabled','media.webspeech.recognition.enable']:
            self.assertEqual(p['Preferences'][k],{'Value':False,'Status':'locked'})
        self.assertTrue(p['DisableTelemetry']); self.assertTrue(p['Cookies']['Locked'])
        self.assertEqual(p['Cookies']['BehaviorPrivateBrowsing'],'reject-tracker-and-partition-foreign')
        self.assertEqual(p['ExtensionSettings']['*']['installation_mode'],'blocked')

    def test_stage_preserves_source_and_refuses_existing(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp); src=base/'source'; src.mkdir(); (src/'firefox').touch(); (src/'application.ini').touch()
            dst=stage(src,base/'copy'); self.assertTrue((dst/'distribution/policies.json').is_file())
            self.assertFalse((src/'distribution').exists())
            for forbidden in [src, dst, src/'nested']:
                with self.assertRaises(ValueError): stage(src,forbidden)
            (src/'distribution').mkdir(); (src/'distribution/policies.json').write_text('{}')
            with self.assertRaises(ValueError): stage(src,base/'another')

    def test_bundle_layout(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp); app=base/'Engine.app'; (app/'Contents/MacOS').mkdir(parents=True); (app/'Contents/Resources').mkdir()
            (app/'Contents/MacOS/firefox').touch(); (app/'Contents/Resources/application.ini').touch()
            self.assertTrue((stage(app,base/'Test.app')/'Contents/Resources/distribution/policies.json').is_file())

    def test_exposure_reports_require_real_negative_and_positive_controls(self):
        ok={c:{'secure':True, **{k:False for k in SURFACES}} for c in CONTEXTS}
        self.assertEqual(evaluate(ok),[])
        for invalid in [None,{}, {'top':ok['top']}, {**ok, 'frame':{'audioContext':False}}]: self.assertTrue(evaluate(invalid))
        self.assertTrue(evaluate({**ok,'worker':{**ok['worker'],'secure':False}}))
        self.assertTrue(evaluate({**ok,'frame':{**ok['frame'],'microphone':True}}))

    def test_local_fixture_contract(self):
        with Fixture() as f:
            with urlopen(f.top+f.base+'start',timeout=3) as response: self.assertIn(b'new Worker',response.read())
            with urlopen(f.child+f.base+'frame',timeout=3) as response: self.assertIn(b'parent.postMessage',response.read())
            with self.assertRaises(HTTPError): urlopen(f.top+'/not-the-token',timeout=3)
            data={c:{'secure':True,**{k:False for k in SURFACES}} for c in CONTEXTS}
            def send(origin,body):
                return urlopen(Request(f.top+f.base+'report',data=json.dumps(body).encode(),headers={'Origin':origin}),timeout=3)
            for origin,body in [('http://wrong.invalid',data),(f.top,{})]:
                with self.assertRaises(HTTPError): send(origin,body)
            with send(f.top,data) as response: self.assertEqual(response.status,204)
            self.assertEqual(f.result,data)

    def test_filter_fixture_and_independent_receipts(self):
        with FilterSite() as site:
            with urlopen(site.top+site.base+'start',timeout=3) as r: self.assertIn(b'window.testResult',r.read())
            for route in ['fixture.js','pixel.gif','etag']:
                with urlopen(site.top+site.base+route,timeout=3) as r:
                    if route=='etag': self.assertEqual(r.getheader('ETag'),'"test-entity"')
            with urlopen(Request(site.top+site.base+'control-write',method='PUT'),timeout=3) as r: self.assertEqual(r.status,204)
            good=dict.fromkeys(['ownScript','ownImage','foreignScript','foreignImage','entity','write','blocked'], True)
            self.assertTrue(verdict(good,site.snapshot())); self.assertFalse(verdict(None,site.snapshot()))
            with urlopen(site.third+site.base+'pixel.gif',timeout=3) as r: self.assertEqual(r.status,200)
            self.assertFalse(verdict(good,site.snapshot()))
