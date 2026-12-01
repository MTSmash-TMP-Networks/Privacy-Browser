#!/usr/bin/env python3
"""Manually approved GitHub-hosted releases. Never generate a replacement key."""
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import github_release as gr
import local_arm64 as local

ENVIRONMENT = 'production-release'
# The existing trusted RSA public key (SHA-256 of SubjectPublicKeyInfo DER).
TRUSTED_FINGERPRINT = '426f247d43ca806a949ec34b4e398e80a91160e692a7534964bae1d68e6dc507'
SECRET = 'PB_PUBLISHER_PRIVATE_KEY'
WORKFLOW = '.github/workflows/publish-stable.yml'
MIN_INSTALLER = 20 * 1024 * 1024
MAX_ARCHIVE = gr.publisher.MAX + 4 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def context():
    e = os.environ
    require(e.get('GITHUB_ACTIONS') == 'true' and e.get('GITHUB_EVENT_NAME') == 'workflow_dispatch',
            'Only manual GitHub Actions runs are supported.')
    require(e.get('GITHUB_REPOSITORY', '').lower() == gr.REPO.lower()
            and e.get('GITHUB_REF') == 'refs/heads/main'
            and e.get('GITHUB_WORKFLOW_REF') == gr.REPO+'/'+WORKFLOW+'@refs/heads/main',
            'Only the stable-release workflow on the original main branch is allowed.')
    sha = e.get('GITHUB_SHA', '')
    require(re.fullmatch(r'[0-9a-f]{40}', sha) and gr.output('git','rev-parse','HEAD',cwd=gr.ROOT)==sha,
            'Checkout does not match the workflow commit.')
    run = e.get('GITHUB_RUN_ID', '')
    require(re.fullmatch(r'[1-9][0-9]*',run), 'Invalid workflow run.')
    v = gr.publisher.valid_version(e.get('PB_RELEASE_VERSION',''))
    require(v==gr.version(), 'Requested version does not match package.json.')
    mode=e.get('PB_RELEASE_MODE')
    require(mode in ('verify-only','publish'), 'Invalid release mode.')
    require(mode!='publish' or e.get('GITHUB_RUN_ATTEMPT')=='1',
            'Start a fresh publish workflow instead of re-running an approved job.')
    return sha,run,v,mode


def stage():
    # A dedicated directory in GitHub's disposable runner; no source-tree keys
    # and no credentials included in uploaded artifacts.
    return Path(os.environ['RUNNER_TEMP']).resolve()/'pb-stable-release'


def require_head(sha):
    branch=gr.api_json('branches/main')
    require(branch.get('commit',{}).get('sha')==sha,
            'Main advanced; review the new commit and start a new release.')


def require_environment():
    env=gr.api_json('environments/'+ENVIRONMENT)
    rules=env.get('protection_rules',[])
    require(any(r.get('type')=='required_reviewers' and r.get('reviewers') for r in rules),
            'Configure required reviewers on production-release first.')
    policy=env.get('deployment_branch_policy') or {}
    require(policy.get('custom_branch_policies') is True and not policy.get('protected_branches'),
            'Configure selected deployment branches on production-release.')
    rows=gr.api_json('environments/'+ENVIRONMENT+'/deployment-branch-policies?per_page=100')
    branches=rows.get('branch_policies',[])
    require(rows.get('total_count')==1 and len(branches)==1
            and branches[0].get('name')=='main' and branches[0].get('type','branch')=='branch',
            'The only deployment branch policy must be main (no tags or wildcards).')
    require(env.get('can_admins_bypass') is not True,
            'Disable administrator bypass for production-release.')
    return env


def require_approval(run):
    env=require_environment()
    approvals=gr.api_json('actions/runs/'+run+'/approvals')
    require(type(env.get('id')) is int and env['id']>0,
            'Invalid production-release environment identity.')
    require(any(a.get('state')=='approved' and a.get('user',{}).get('id')
                and any(x.get('id')==env.get('id') and x.get('name')==ENVIRONMENT
                        for x in a.get('environments',[]))
                for a in approvals),
            'No recorded human approval for this production-release run.')
    print('Recorded production-release approval verified.',flush=True)


def require_new_version(v,check_absent=True):
    latest=gr.api_json('releases/latest')
    old=latest.get('tag_name','')
    require(old.startswith('v') and latest.get('draft') is False
            and latest.get('prerelease') is False,'Current stable release is not valid.')
    prior=gr.publisher.valid_version(old[1:])
    require(tuple(map(int,v.split('.')))>tuple(map(int,prior.split('.'))),
            'Version must be newer than the current stable release.')
    if check_absent:
        tag='v'+v
        pages=gr.api_json('releases?per_page=100','--paginate','--slurp')
        require(not any(r.get('tag_name')==tag for page in pages for r in page),
                'A release or draft already exists; inspect it rather than overwrite.')
        refs=gr.output('git','ls-remote','https://github.com/'+gr.REPO+'.git','refs/tags/'+tag)
        require(not refs,'Release tag already exists; refusing to overwrite.')


def preflight(sha,run,v,mode):
    require_head(sha)
    gr.require_browser_checks(sha)
    if mode=='publish':
        require_environment()
        require_new_version(v)
    print('Exact source and Browser checks verified:',sha,v,mode,flush=True)


def artifact_records(sha,run):
    data=gr.api_json('actions/runs/'+run+'/artifacts?per_page=100')
    rows=data.get('artifacts',[])
    targets={'release-'+t for t in gr.publisher.LABELS}
    require(data.get('total_count')==len(targets)==len(rows)
            and {a.get('name') for a in rows}==targets,
            'Expected exactly four artifacts from the current release matrix.')
    for a in rows:
        source=a.get('workflow_run') or {}
        require(str(source.get('id'))==run and source.get('head_sha')==sha
                and source.get('head_branch')=='main' and not a.get('expired')
                and type(a.get('id')) is int and a['id']>0
                and type(a.get('size_in_bytes')) is int and 0<a['size_in_bytes']<=MAX_ARCHIVE
                and isinstance(a.get('digest'),str)
                and re.fullmatch(r'sha256:[0-9a-f]{64}',a['digest']),
                'Artifact provenance or digest missing.')
    require(len({a['id'] for a in rows})==len(targets),'Duplicate artifact IDs.')
    return sorted(rows,key=lambda a:a['name'])


def extract_installer(archive,directory,name):
    # Never extract arbitrary ZIP member paths, symlinks, extra files or code.
    with zipfile.ZipFile(archive) as z:
        entries=z.infolist()
        require(len(entries)==1 and entries[0].filename==name,
                'Artifact must contain only the expected installer.')
        info=entries[0]
        mode=(info.external_attr>>16)&0xffff
        require(not info.is_dir() and stat.S_IFMT(mode) in (0,stat.S_IFREG)
                and MIN_INSTALLER<=info.file_size<=gr.publisher.MAX
                and not info.flag_bits&1,'Invalid archived installer.')
        directory.mkdir(parents=True,exist_ok=False)
        target=directory/name
        with z.open(info) as inp,target.open('xb') as out:
            shutil.copyfileobj(inp,out,1024*1024)
        require(target.stat().st_size==info.file_size,'Incomplete installer extraction.')


def download_artifacts(sha,run,v,folder):
    folder.mkdir(mode=0o700,parents=False,exist_ok=False)
    for a in artifact_records(sha,run):
        target=a['name'][len('release-'):]
        name='Privacy-Browser-'+v+'-'+gr.publisher.LABELS[target]
        with tempfile.TemporaryDirectory(prefix='pb-artifact-',dir=folder) as tmp:
            archive=Path(tmp)/'artifact.zip'
            with archive.open('xb') as out:
                subprocess.run(['gh','api','repos/'+gr.REPO+'/actions/artifacts/'+str(a['id'])+'/zip'],
                               stdout=out,check=True)
            require(archive.stat().st_size==a['size_in_bytes']
                    and 'sha256:'+gr.digest(archive)==a['digest'],
                    'Artifact ZIP SHA-256 or size mismatch: '+a['name'])
            extract_installer(archive,folder/a['name'],name)
    return gr.installers(folder,v)


def inventory(paths):
    rows=[{'name':p.name,'size':p.stat().st_size,'sha256':gr.digest(p)}
          for p in sorted(paths,key=lambda p:p.name)]
    return hashlib.sha256(json.dumps(rows,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def require_inventory(paths):
    expected=os.environ.get('PB_EXPECTED_INVENTORY','')
    require(re.fullmatch(r'[0-9a-f]{64}',expected) and inventory(paths)==expected,
            'Installers differ from the reviewed artifact inventory.')


def verify(sha,run,v,mode):
    preflight(sha,run,v,mode)
    paths=download_artifacts(sha,run,v,stage())
    local.verify_inventory(paths,sha,v,os.environ.get('PB_LOCAL_ARM64',''))
    verified=inventory(paths)
    with open(os.environ['GITHUB_OUTPUT'],'a') as f:
        f.write('inventory='+verified+'\n')
    with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
        f.write('## Verified release '+v+'\n\nCommit: '+sha+'\n\n')
        for p in paths:
            f.write('- '+p.name+': SHA-256 '+gr.digest(p)+'\n')
        f.write('\nMode: '+mode+'\n')
        if os.environ.get('PB_LOCAL_ARM64'):
            f.write('\nApple Silicon: operator-built, locally tested package. Review the local build log and pinned receipt before approving.\n\n'+local.summary(sha,v,os.environ['PB_LOCAL_ARM64']))
    print('All four artifact archives and installers verified.',flush=True)


def prepare(sha,run,v,mode):
    require(mode=='publish','Signing is prohibited in verify-only mode.')
    preflight(sha,run,v,mode)
    require_approval(run)
    paths=download_artifacts(sha,run,v,stage())
    local.verify_inventory(paths,sha,v,os.environ.get('PB_LOCAL_ARM64',''))
    require_inventory(paths)


def public_fingerprint(public):
    der=subprocess.check_output(['openssl','pkey','-pubin','-in',str(public),'-outform','DER'])
    return hashlib.sha256(der).hexdigest()


def sign(sha,run,v,mode):
    require(mode=='publish','Signing is prohibited in verify-only mode.')
    secret=os.environ.pop(SECRET,'')
    require(secret and len(secret)<=16384,'Original environment signing key missing.')
    folder=stage()
    paths=gr.installers(folder,v)
    require_inventory(paths)
    with tempfile.TemporaryDirectory(prefix='pb-publisher-key-',dir=folder.parent) as tmp:
        private=Path(tmp)/'signing.pem'
        fd=os.open(private,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as f:
            f.write(secret.rstrip('\r\n')+'\n')
        del secret
        public=folder/'publisher-public.pem'
        with public.open('xb') as out:
            subprocess.run(['openssl','pkey','-in',str(private),'-pubout'],
                           stdout=out,stderr=subprocess.DEVNULL,check=True)
        require(public_fingerprint(public)==TRUSTED_FINGERPRINT,
                'Signing key is not the original trusted publisher key.')
        manifest=folder/gr.publisher.MANIFEST
        with manifest.open('xb') as f:
            f.write(gr.publisher.manifest(v,paths,private))
        gr.verify_signed_assets(folder,v,paths,public)
    print('Signed and locally verified with the original publisher key.',flush=True)


def publish(sha,run,v,mode):
    require(mode=='publish','Publication is prohibited in verify-only mode.')
    preflight(sha,run,v,mode)
    require_approval(run)
    folder=stage()
    paths=gr.installers(folder,v)
    require_inventory(paths)
    public=folder/'publisher-public.pem'
    require(public_fingerprint(public)==TRUSTED_FINGERPRINT,'Unexpected publisher public key.')
    assets=gr.verify_signed_assets(folder,v,paths,public)
    tag='v'+v
    gr.gh('release','create',tag,'--draft','--target',sha,'--title','Privacy Browser '+v,
          '--notes',('Signed update manifest; Apple Silicon built and tested on the operator Mac, other installers built in CI. ' if os.environ.get('PB_LOCAL_ARM64') else 'Signed update manifest; four CI-tested installers. ')+'OS code signing/notarization is separate.',
          *map(str,assets))
    draft=gr.draft_for(tag,sha)
    gr.verify_remote_assets(draft,assets)
    # Recheck after potentially slow uploads. A newer version, stale source,
    # replaced draft, or tag mismatch must leave an unpublished draft.
    require_head(sha)
    require_new_version(v,check_absent=False)
    require_approval(run)
    current=gr.draft_for(tag,sha,draft['id'])
    require(current.get('assets')==draft.get('assets'),'Draft changed during verification.')
    refs=gr.output('git','ls-remote','https://github.com/'+gr.REPO+'.git',
                   'refs/tags/'+tag,'refs/tags/'+tag+'^{}')
    if refs:
        tagged={name:commit for commit,name in (line.split() for line in refs.splitlines())}
        require(tagged.get('refs/tags/'+tag+'^{}',tagged.get('refs/tags/'+tag))==sha,
                'Existing tag points at a different commit.')
    result=gr.api_json('releases/'+str(draft['id']),'--method','PATCH',
                       '-F','draft=false','-F','prerelease=false','-f','make_latest=true')
    latest=gr.api_json('releases/latest')
    for r in (result,latest):
        require(r.get('id')==draft['id'] and r.get('tag_name')==tag
                and r.get('draft') is False and r.get('prerelease') is False,
                'Stable latest release verification failed.')
    gr.verify_remote_assets(latest,assets)
    print('Stable update verified:',f'https://github.com/{gr.REPO}/releases/tag/{tag}',flush=True)


def main():
    commands={'preflight':preflight,'verify':verify,'prepare':prepare,'sign':sign,'publish':publish}
    try:
        require(len(sys.argv)==2,'Expected one CI release stage.')
        if sys.argv[1]=='cleanup':
            shutil.rmtree(stage(),ignore_errors=True)
        else:
            commands[sys.argv[1]](*context())
    except (ValueError,KeyError,OSError,subprocess.CalledProcessError,zipfile.BadZipFile) as e:
        # Never echo environment values or key data. No automatic draft deletion.
        print('Release stopped:',str(e),file=sys.stderr)
        return 1
    return 0


if __name__=='__main__':
    sys.exit(main())
