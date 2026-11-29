import sys, tempfile, unittest
from unittest.mock import patch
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

    def test_draft_lookup_uses_id_and_checks_commit(self):
        sha='a'*40
        draft={'id':42,'draft':True,'prerelease':False,'tag_name':'v0.6.2','target_commitish':sha}
        with patch.object(gr,'api_json',side_effect=[[[draft]],draft]) as api:
            self.assertEqual(gr.draft_for('v0.6.2',sha),draft)
            self.assertEqual(api.call_args_list[1].args[0],'releases/42')
        with patch.object(gr,'api_json',return_value=draft):
            with self.assertRaises(ValueError):gr.draft_for('v0.6.2','b'*40,42)

    def test_failed_build_cannot_resume(self):
        run={'repository':{'full_name':gr.REPO},'path':'.github/workflows/'+gr.WORKFLOW,
             'event':'workflow_dispatch','head_branch':'main','status':'completed',
             'conclusion':'failure','head_sha':'a'*40}
        with patch.object(gr,'api_json',return_value=run):
            with self.assertRaises(ValueError):gr.successful_build(123)
        run['conclusion']='success'
        with patch.object(gr,'api_json',return_value=run):
            self.assertEqual(gr.successful_build(123),'a'*40)

    def test_remote_asset_digest_mismatch_blocks_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'fixture.bin'
            p.write_bytes(b'fixture')
            draft={'assets':[{'id':1,'name':p.name,'size':7,'state':'uploaded','digest':'sha256:'+'0'*64}]}
            with self.assertRaisesRegex(ValueError,'Remote hash differs'):gr.verify_remote_assets(draft,[p])
            draft['assets'][0]['digest']='sha256:'+gr.digest(p)
            gr.verify_remote_assets(draft,[p])

    def test_publish_uses_numeric_id_after_confirmation(self):
        sha='a'*40
        draft={'id':42,'draft':True,'tag_name':'v0.6.2','target_commitish':sha,'assets':[]}
        published={**draft,'draft':False,'prerelease':False}
        with patch.object(gr,'draft_for',return_value=draft),patch.object(gr,'verify_remote_assets') as verify,patch.object(gr,'output',return_value=''),patch.object(gr,'confirm'),patch.object(gr,'api_json',side_effect=[published,published]) as api:
            gr.finalize_draft('v0.6.2',sha,[],42)
            self.assertEqual(api.call_args_list[0].args,('releases/42','--method','PATCH','-F','draft=false','-F','prerelease=false','-f','make_latest=true'))
            self.assertEqual(api.call_args_list[1].args,('releases/latest',))
            self.assertEqual(verify.call_count,2)

    def test_prerelease_publication_is_not_success(self):
        sha='a'*40
        draft={'id':42,'draft':True,'tag_name':'v0.6.2','target_commitish':sha,'assets':[]}
        published={**draft,'draft':False,'prerelease':True}
        with patch.object(gr,'draft_for',return_value=draft),patch.object(gr,'verify_remote_assets'),patch.object(gr,'output',return_value=''),patch.object(gr,'confirm'),patch.object(gr,'api_json',return_value=published):
            with self.assertRaisesRegex(ValueError,'stable version'):
                gr.finalize_draft('v0.6.2',sha,[],42)

    def test_latest_must_match_published_release(self):
        sha='a'*40
        draft={'id':42,'draft':True,'tag_name':'v0.6.2','target_commitish':sha,'assets':[]}
        published={**draft,'draft':False,'prerelease':False}
        with patch.object(gr,'draft_for',return_value=draft),patch.object(gr,'verify_remote_assets'),patch.object(gr,'output',return_value=''),patch.object(gr,'confirm'),patch.object(gr,'api_json',side_effect=[published,{**published,'id':43}]):
            with self.assertRaisesRegex(ValueError,'current latest release'):
                gr.finalize_draft('v0.6.2',sha,[],42)

    def test_release_requires_successful_browser_checks_for_exact_commit(self):
        sha='a'*40
        run={'id':42,'head_sha':sha,'head_branch':'main','path':'.github/workflows/check.yml',
             'event':'push','status':'completed','conclusion':'success'}
        with patch.object(gr,'api_json',return_value={'workflow_runs':[run]}):
            gr.require_browser_checks(sha)
        for rows in ([],[{**run,'head_sha':'b'*40}],[{**run,'conclusion':'failure'}],
                     [run,{**run,'id':43,'status':'in_progress','conclusion':None}],
                     [{**run,'event':'pull_request'}],[{**run,'path':'.github/workflows/build-release.yml'}]):
            with patch.object(gr,'api_json',return_value={'workflow_runs':rows}),patch.object(gr,'gh') as gh:
                with self.assertRaisesRegex(ValueError,'Browser checks'):
                    gr.build(sha)
                gh.assert_not_called()
