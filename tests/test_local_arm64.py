import json, tempfile, unittest, sys
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
import local_arm64 as m

class LocalArmTests(unittest.TestCase):
    def setUp(self):
        self.sha='a'*40
        self.v='0.6.25'
        self.rh='b'*64
        self.ph='c'*64
        self.rt='d'*64
        self.receipt={'schema':1,'repo':m.gr.REPO,'commit':self.sha,'version':self.v,'target':m.TARGET,
                      'runtime_sha256':self.rt,'package':{'name':m.name(self.v),'size':m.MIN_SIZE,'sha256':self.ph},
                      'checks':list(m.CHECKS),'log_sha256':'e'*64,
                      'toolchain':{'architecture':'arm64','macos':'27.2.1','python':'3.11.9','node':'v24.16.0'}}
        self.release={'id':42,'draft':True,'prerelease':False,'target_commitish':self.sha,
                      'tag_name':'pb-local-arm64-v'+self.v+'-'+self.sha[:12]+'-'+'f'*16,
                      'assets':[{'id':1,'name':m.RECEIPT,'size':1024,'state':'uploaded','digest':'sha256:'+self.rh},
                                {'id':2,'name':m.name(self.v),'size':m.MIN_SIZE,'state':'uploaded','digest':'sha256:'+self.ph}]}

    def test_reference_exact_numeric_id_and_two_hashes(self):
        self.assertEqual(m.parse_reference('42:'+self.rh+':'+self.ph),(42,self.rh,self.ph))
        for bad in ('', '0:'+self.rh+':'+self.ph, 'https://evil.test/', '42:'+self.rh, '42:'+self.rh+':'+self.ph+'\n'):
            with self.assertRaises(ValueError): m.parse_reference(bad)

    def test_receipt_requires_exact_source_and_all_checks(self):
        self.assertEqual(m.validate_receipt(self.receipt,self.sha,self.v,self.ph,self.rt),self.receipt['package'])
        for changes in ({'commit':'f'*40},{'version':'0.6.24'},{'target':'darwin-x64'},
                        {'checks':m.CHECKS[:-1]},{'runtime_sha256':'e'*64},
                        {'package':{**self.receipt['package'],'sha256':'f'*64}}):
            with self.assertRaises(ValueError):
                m.validate_receipt({**self.receipt,**changes},self.sha,self.v,self.ph,self.rt)

    def test_only_exact_unpublished_draft_and_assets(self):
        def run(release): return m.stage_assets(release,42,self.sha,self.v,self.rh,self.ph)
        self.assertEqual(len(run(self.release)),2)
        for changes in ({'draft':False},{'prerelease':True},{'target_commitish':'main'},
                        {'tag_name':'v'+self.v},{'id':43},{'assets':self.release['assets'][:1]},
                        {'assets':[self.release['assets'][0],{**self.release['assets'][1],'digest':'sha256:'+'f'*64}]},
                        {'assets':[self.release['assets'][0],{**self.release['assets'][1],'id':1}]}):
            with self.assertRaises(ValueError): run({**self.release,**changes})

    def test_inventory_must_contain_exact_operator_bytes(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(m,'MIN_SIZE',1):
            p=Path(tmp)/m.name(self.v)
            p.write_bytes(b'xar!fixture')
            ref='42:'+self.rh+':'+m.gr.digest(p)
            m.verify_inventory([p],self.sha,self.v,ref)
            with self.assertRaises(ValueError): m.verify_inventory([],self.sha,self.v,ref)
            p.write_bytes(b'xar!changed')
            with self.assertRaises(ValueError): m.verify_inventory([p],self.sha,self.v,ref)

    def test_local_import_disallows_push_and_pr_events(self):
        import os
        for event in ('push','pull_request','pull_request_target'):
            with patch.dict(os.environ,{'GITHUB_ACTIONS':'true','GITHUB_EVENT_NAME':event,
                                       'GITHUB_REPOSITORY':m.gr.REPO,'GITHUB_REF':'refs/heads/main'},clear=True):
                with self.assertRaises(ValueError): m.import_ci(Path('never-created'))

    def test_hosted_mode_does_not_read_local_assets(self):
        with patch.object(m,'fetch_asset') as fetch:
            m.verify_inventory([],self.sha,self.v,'')
            fetch.assert_not_called()
