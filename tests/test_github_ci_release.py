import os, sys, tempfile, unittest, zipfile
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
import github_ci_release as ci

class CiReleaseTests(unittest.TestCase):
    def test_review_required_and_main_only(self):
        environment={'id':42,'protection_rules':[{'type':'required_reviewers','reviewers':[{'id':1}]}],
                     'deployment_branch_policy':{'custom_branch_policies':True,'protected_branches':False}}
        policy={'total_count':1,'branch_policies':[{'name':'main','type':'branch'}]}
        approval={'state':'approved','user':{'id':1},'environments':[{'id':42,'name':ci.ENVIRONMENT}]}
        with patch.object(ci.gr,'api_json',side_effect=[environment,policy,[approval]]):
            ci.require_approval('123')
        for env,rows,approvals in [
            ({**environment,'protection_rules':[]},policy,[approval]),
            (environment,{'total_count':2,'branch_policies':policy['branch_policies']+[{'name':'*'}]},[approval]),
            (environment,{'total_count':1,'branch_policies':[{'name':'main','type':'tag'}]},[approval]),
            (environment,policy,[]),
            (environment,policy,[{**approval,'state':'rejected'}]),
            (environment,policy,[{**approval,'environments':[{'id':99,'name':ci.ENVIRONMENT}]}])]:
            with patch.object(ci.gr,'api_json',side_effect=[env,rows,approvals]):
                with self.assertRaises(ValueError):ci.require_approval('123')

    def test_versions_cannot_overwrite_or_rollback(self):
        stable={'tag_name':'v0.6.9','draft':False,'prerelease':False}
        with patch.object(ci.gr,'api_json',side_effect=[stable,[[]]]),patch.object(ci.gr,'output',return_value=''):
            ci.require_new_version('0.6.10')
        for v in ('0.6.9','0.6.8'):
            with patch.object(ci.gr,'api_json',return_value=stable):
                with self.assertRaises(ValueError):ci.require_new_version(v)
        with patch.object(ci.gr,'api_json',side_effect=[stable,[[{'tag_name':'v0.6.10','draft':True}]]]):
            with self.assertRaises(ValueError):ci.require_new_version('0.6.10')

    def test_only_four_current_artifacts(self):
        sha='a'*40
        rows=[{'id':i+1,'name':'release-'+target,'expired':False,'size_in_bytes':1024,
               'digest':'sha256:'+'b'*64,'workflow_run':{'id':123,'head_sha':sha,'head_branch':'main'}}
              for i,target in enumerate(ci.gr.publisher.LABELS)]
        with patch.object(ci.gr,'api_json',return_value={'total_count':4,'artifacts':rows}):
            self.assertEqual(len(ci.artifact_records(sha,'123')),4)
        for bad in (rows[:-1],[*rows,rows[0]],[{**rows[0],'digest':None},*rows[1:]],
                    [{**rows[0],'workflow_run':{'id':124,'head_sha':sha,'head_branch':'main'}},*rows[1:]]):
            with patch.object(ci.gr,'api_json',return_value={'total_count':len(bad),'artifacts':bad}):
                with self.assertRaises(ValueError):ci.artifact_records(sha,'123')

    def test_zip_must_contain_only_expected_file(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(ci,'MIN_INSTALLER',1):
            d=Path(tmp);name='Privacy-Browser-0.6.10-Linux-amd64.deb'
            for n,entries in enumerate([[name],['../'+name],[name,'extra'],['unexpected']]):
                archive=d/('test'+str(n)+'.zip')
                with zipfile.ZipFile(archive,'w') as z:
                    for entry in entries:z.writestr(entry,b'fixture')
                if n==0:
                    ci.extract_installer(archive,d/'valid',name)
                    self.assertEqual((d/'valid'/name).read_bytes(),b'fixture')
                else:
                    with self.assertRaises(ValueError):ci.extract_installer(archive,d/('bad'+str(n)),name)

    def test_verify_only_never_signs_or_publishes(self):
        for command in (ci.prepare,ci.sign,ci.publish):
            with self.assertRaises(ValueError):command('a'*40,'123','0.6.10','verify-only')

    def test_inventory_detects_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'fixture';p.write_bytes(b'one')
            expected=ci.inventory([p])
            with patch.dict(os.environ,{'PB_EXPECTED_INVENTORY':expected}):
                ci.require_inventory([p])
                p.write_bytes(b'two')
                with self.assertRaises(ValueError):ci.require_inventory([p])

    def test_absent_key_fails_without_generation(self):
        with patch.dict(os.environ,{ci.SECRET:''}),patch.object(ci.gr.publisher,'keys') as keys:
            with self.assertRaises(ValueError):ci.sign('a'*40,'123','0.6.10','publish')
            keys.assert_not_called()

    def test_wrong_key_stops_before_manifest_signing(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)/'artifacts';folder.mkdir()
            def derive(_args,**kwargs):
                kwargs['stdout'].write(b'fixture public key')
            with patch.dict(os.environ,{ci.SECRET:'test-only-fake-key'}), \
                 patch.object(ci,'stage',return_value=folder), \
                 patch.object(ci.gr,'installers',return_value=[]), \
                 patch.object(ci,'require_inventory'), \
                 patch.object(ci.subprocess,'run',side_effect=derive), \
                 patch.object(ci,'public_fingerprint',return_value='0'*64), \
                 patch.object(ci.gr.publisher,'manifest') as manifest:
                with self.assertRaisesRegex(ValueError,'not the original trusted'):
                    ci.sign('a'*40,'123','0.6.10','publish')
                manifest.assert_not_called()
            self.assertFalse((folder/ci.gr.publisher.MANIFEST).exists())
            self.assertEqual(list(Path(tmp).glob('pb-publisher-key-*')),[])

    def test_context_rejects_wrong_branch_and_reapproved_reruns(self):
        sha='a'*40
        e={'GITHUB_ACTIONS':'true','GITHUB_EVENT_NAME':'workflow_dispatch',
           'GITHUB_REPOSITORY':ci.gr.REPO,'GITHUB_REF':'refs/heads/main',
           'GITHUB_WORKFLOW_REF':ci.gr.REPO+'/'+ci.WORKFLOW+'@refs/heads/main',
           'GITHUB_SHA':sha,'GITHUB_RUN_ID':'123','GITHUB_RUN_ATTEMPT':'1',
           'PB_RELEASE_VERSION':'0.6.10','PB_RELEASE_MODE':'publish'}
        with patch.dict(os.environ,e,clear=True),patch.object(ci.gr,'output',return_value=sha),patch.object(ci.gr,'version',return_value='0.6.10'):
            self.assertEqual(ci.context(),(sha,'123','0.6.10','publish'))
        for change in ({'GITHUB_REF':'refs/heads/other'},{'GITHUB_RUN_ATTEMPT':'2'},
                       {'GITHUB_EVENT_NAME':'pull_request'},{'PB_RELEASE_VERSION':'0.6.11'}):
            with patch.dict(os.environ,{**e,**change},clear=True),patch.object(ci.gr,'output',return_value=sha),patch.object(ci.gr,'version',return_value='0.6.10'):
                with self.assertRaises(ValueError):ci.context()
