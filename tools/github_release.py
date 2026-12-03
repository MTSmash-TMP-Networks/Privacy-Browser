#!/usr/bin/env python3
"""Publish a complete source tree, build on GitHub, and sign tested installers locally.
Requires Python 3.10+, git, openssl and an authenticated GitHub CLI with repo/workflow permissions.
The private key never leaves the publisher's computer. No force push or release overwrite.
"""
import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
import publish_update as publisher

ROOT = Path(__file__).resolve().parents[1]
REPO = publisher.REPO
WORKFLOW = 'build-release.yml'
SOURCE_DIRS = ('.github', 'core', 'desktop', 'docs', 'engines', 'packaging', 'tests', 'tools')
ROOT_FILES = ('README.md', 'SECURITY.md', 'LICENSE', '.gitignore', '.gitattributes')
EXCLUDED = {'node_modules', '__pycache__', '.git', 'dist', 'runtime'}


def run(*args, cwd=None, capture=False):
    return subprocess.run([str(a) for a in args], cwd=cwd, check=True,
                          stdout=subprocess.PIPE if capture else None,
                          text=True).stdout


def output(*args, cwd=None):
    return run(*args, cwd=cwd, capture=True).strip()


def gh(*args, capture=False):
    return run('gh', *args, '--repo', REPO, capture=capture)


def version(root=ROOT):
    return publisher.valid_version(json.loads((root/'engines/chromium/package.json').read_text())['version'])


def source_files(root=ROOT):
    root=root.resolve();paths=[root/name for name in ROOT_FILES]
    for dirname in SOURCE_DIRS:
        folder=root/dirname
        if not folder.is_dir() or folder.is_symlink():raise ValueError('Missing source directory: '+dirname)
        paths.extend(p for p in folder.rglob('*') if p.is_file() and not EXCLUDED.intersection(p.relative_to(root).parts) and p.suffix not in {'.pyc','.pyo'})
    result=[]
    for p in sorted(paths):
        rel=p.relative_to(root)
        if not p.is_file() or p.is_symlink() or not p.resolve().is_relative_to(root):raise ValueError('Unexpected source path: '+str(rel))
        if p.suffix.lower() in {'.pem','.key','.p12','.pfx','.jks'} or p.name.startswith('.env'):raise ValueError('Credential-like file in source: '+str(rel))
        if p.suffix not in {'.tgz','.png','.ico','.xpi'}:
            raw=p.read_bytes()
            if re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}',raw):raise ValueError('Possible private credential: '+str(rel))
        result.append(rel)
    return result


def confirm(text):
    if input(text+' [ja/NEIN] ').strip().lower()!='ja':raise ValueError('Vom Betreiber abgebrochen.')


def publish_source(root, checkout, v):
    run('git','clone','--branch','main','https://github.com/'+REPO+'.git',checkout)
    old=checkout/'engines/chromium/package.json'
    if old.exists():
        old_v=version(checkout)
        if tuple(map(int,old_v.split('.')))>tuple(map(int,v.split('.'))):raise ValueError('Remote source is newer than this archive.')
    paths=source_files(root)
    for rel in paths:
        target=checkout/rel
        if target.is_symlink() or not target.resolve().is_relative_to(checkout.resolve()):raise ValueError('Unsafe checkout path: '+str(rel))
        target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(root/rel,target)
    run('git','add','--',*paths,cwd=checkout)
    changed=output('git','diff','--cached','--name-only',cwd=checkout)
    if changed:
        run('git','--no-pager','diff','--cached','--stat',cwd=checkout)
        confirm('Vollstaendigen geprueften Quellcode in das OEFFENTLICHE Repository '+REPO+' pushen?')
        login=output('gh','api','user','--jq','.login');uid=output('gh','api','user','--jq','.id')
        run('git','-c','user.name='+login,'-c','user.email='+uid+'+'+login+'@users.noreply.github.com','commit','-m','Privacy Browser '+v+' source and release workflow',cwd=checkout)
        run('git','push','origin','HEAD:main',cwd=checkout)
    sha=output('git','rev-parse','HEAD',cwd=checkout)
    remote=output('git','ls-remote','origin','refs/heads/main',cwd=checkout).split()[0]
    if sha!=remote:raise ValueError('Remote main changed. Refusing to build a different commit.')
    # Check that all expected local files are actually tracked in the committed tree.
    tracked=set(output('git','ls-files',cwd=checkout).splitlines())
    if not all(rel.as_posix() in tracked for rel in paths):raise ValueError('Source upload incomplete')
    print('Quellcode auf GitHub:',f'https://github.com/{REPO}/tree/{sha}',flush=True)
    return sha


def require_browser_checks(sha):
    # Full Browser checks is dispatched explicitly before a release. The
    # separate quick-syntax workflow is never a substitute for this gate.
    # Older commits may still have a successful full check from a push.
    if not re.fullmatch(r'[0-9a-f]{40}',sha):raise ValueError('Invalid source commit')
    data=api_json('actions/workflows/check.yml/runs?head_sha='+sha+'&branch=main&per_page=30')
    runs=[r for r in data.get('workflow_runs',[]) if r.get('head_sha')==sha
          and r.get('head_branch')=='main' and r.get('path')=='.github/workflows/check.yml'
          and r.get('event') in ('push','workflow_dispatch')]
    latest=max(runs,key=lambda r:r.get('id',0),default=None)
    if not latest or latest.get('status')!='completed' or latest.get('conclusion')!='success':
        link=f'https://github.com/{REPO}/actions/workflows/check.yml'
        if latest and isinstance(latest.get('id'),int):
            link=f'https://github.com/{REPO}/actions/runs/{latest["id"]}'
        state=(latest.get('conclusion') or latest.get('status')) if latest else 'missing'
        raise ValueError('Browser checks fuer diesen exakten Commit noch nicht erfolgreich ('+str(state)+'): '+link)
    print('Browser checks erfolgreich:',f'https://github.com/{REPO}/actions/runs/{latest["id"]}',flush=True)


def build(sha):
    require_browser_checks(sha)
    request=uuid.uuid4().hex
    gh('workflow','run',WORKFLOW,'--ref','main','-f','request_id='+request)
    for _ in range(90):
        rows=json.loads(gh('run','list','--workflow',WORKFLOW,'--commit',sha,'--event','workflow_dispatch','--limit','30','--json','databaseId,displayTitle,headSha',capture=True))
        runs=[r for r in rows if r['headSha']==sha and r['displayTitle']=='Release build '+request]
        if len(runs)==1:break
        time.sleep(2)
    else:raise ValueError('Build wurde nicht eindeutig gefunden. Siehe GitHub Actions.')
    ident=str(runs[0]['databaseId']);print('Build:',f'https://github.com/{REPO}/actions/runs/{ident}',flush=True)
    gh('run','watch',ident,'--exit-status')
    state=json.loads(gh('run','view',ident,'--json','headSha,status,conclusion',capture=True))
    if state!={'headSha':sha,'status':'completed','conclusion':'success'}:raise ValueError('Build has not succeeded for the exact commit.')
    return ident


def installers(folder,v):
    result=[]
    for target,label in publisher.LABELS.items():
        matches=list(folder.rglob(f'Privacy-Browser-{v}-{label}'))
        if len(matches)!=1 or matches[0].parent.name!='release-'+target:raise ValueError('Missing or duplicate platform installer: '+target)
        p=matches[0]
        if p.is_symlink() or p.stat().st_size<20*1024*1024 or p.stat().st_size>publisher.MAX:raise ValueError('Invalid installer size: '+p.name)
        with p.open('rb') as f:head=f.read(8)
        if not head.startswith({'.pkg':b'xar!','.deb':b'!<arch>\n','.exe':b'MZ'}[p.suffix]):raise ValueError('Invalid installer format: '+p.name)
        result.append(p)
    return result


def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()


def publisher_keys(directory):
    directory=directory.expanduser().resolve();private=directory/'publisher-private.pem';public=directory/'publisher-public.pem'
    if not private.exists() and not public.exists():publisher.keys(directory)
    if not private.is_file() or not public.is_file() or private.is_symlink() or public.is_symlink():raise ValueError('Incomplete key pair; restore the original key, do not replace it.')
    if os.name!='nt' and private.stat().st_mode&0o077:raise ValueError('Private key permissions must be 0600.')
    derived=subprocess.check_output(['openssl','pkey','-in',str(private),'-pubout','-outform','DER'])
    public_der=subprocess.check_output(['openssl','pkey','-pubin','-in',str(public),'-outform','DER'])
    if derived!=public_der:raise ValueError('Public and private keys differ.')
    print('Oeffentlicher Schluessel:',public,'\nSHA-256:',':'.join(f'{b:02x}' for b in hashlib.sha256(public_der).digest()),flush=True)
    return private,public


def api_json(path, *args):
    return json.loads(output('gh','api','repos/'+REPO+'/'+path,*args))


def successful_build(ident):
    if not re.fullmatch(r'[1-9][0-9]*',str(ident)):
        raise ValueError('Invalid workflow run ID')
    r=api_json('actions/runs/'+str(ident))
    sha=r.get('head_sha','')
    if (r.get('repository',{}).get('full_name','').lower()!=REPO.lower()
        or r.get('path')!='.github/workflows/'+WORKFLOW
        or r.get('event')!='workflow_dispatch' or r.get('head_branch')!='main'
        or r.get('status')!='completed' or r.get('conclusion')!='success'
        or not re.fullmatch(r'[0-9a-f]{40}',sha)):
        raise ValueError('Expected a successful release build of this repository')
    return sha


def draft_for(tag, sha, ident=None):
    if ident is None:
        # Draft releases may not have a Git tag yet. Enumerate releases
        # and use the numeric release ID, never /releases/tags/<tag>.
        pages=api_json('releases?per_page=100','--paginate','--slurp')
        matches=[r for page in pages for r in page if r.get('tag_name')==tag]
        if len(matches)!=1:raise ValueError('Expected exactly one release for '+tag)
        ident=matches[0]['id']
    if not re.fullmatch(r'[1-9][0-9]*',str(ident)):
        raise ValueError('Invalid release ID')
    r=api_json('releases/'+str(ident))
    if (r.get('id')!=int(ident) or r.get('draft') is not True
        or r.get('prerelease') or r.get('tag_name')!=tag
        or r.get('target_commitish')!=sha):
        raise ValueError('Release draft does not match the exact tested commit and version')
    return r


def verify_remote_assets(release, paths):
    entries=release.get('assets',[])
    assets={a['name']:a for a in entries}
    if len(assets)!=len(entries) or set(assets)!={p.name for p in paths}:
        raise ValueError('Unexpected draft assets.')
    for p in paths:
        a=assets[p.name]
        if a['size']!=p.stat().st_size or a['state']!='uploaded':
            raise ValueError('Upload incomplete: '+p.name)
        expected=digest(p)
        if a.get('digest'):
            if a['digest']!='sha256:'+expected:raise ValueError('Remote hash differs: '+p.name)
        else:
            with tempfile.TemporaryDirectory() as temp:
                target=Path(temp)/p.name
                with target.open('xb') as out:
                    subprocess.run(['gh','api','repos/'+REPO+'/releases/assets/'+str(a['id']),
                                    '-H','Accept: application/octet-stream'],stdout=out,check=True)
                if digest(target)!=expected:raise ValueError('Downloaded draft hash differs: '+p.name)
    print('Alle Release-Dateien stimmen bytegenau mit den lokalen Dateien ueberein.',flush=True)


def verify_signed_assets(folder, v, paths, trusted_public):
    signed=folder/publisher.MANIFEST
    pubcopy=folder/'publisher-public.pem'
    if any(not p.is_file() or p.is_symlink() for p in (signed,pubcopy,trusted_public)):
        raise ValueError('Signed manifest or existing trusted public key missing')
    if pubcopy.read_bytes()!=trusted_public.read_bytes():
        raise ValueError('Public key differs from local trusted key')
    if signed.stat().st_size>65536:raise ValueError('Manifest too large')
    envelope=json.loads(signed.read_bytes())
    payload=base64.b64decode(envelope['payload'],validate=True)
    signature=base64.b64decode(envelope['signature'],validate=True)
    with tempfile.TemporaryDirectory() as temp:
        sig=Path(temp)/'signature.bin'
        sig.write_bytes(signature)
        subprocess.run(['openssl','dgst','-sha256','-verify',str(trusted_public),
                        '-signature',str(sig)],input=payload,check=True)
    expected={'schema':1,'repository':REPO,'version':v,'assets':{}}
    for target,label in publisher.LABELS.items():
        p,=[p for p in paths if p.name==f'Privacy-Browser-{v}-{label}']
        expected['assets'][target]={'name':p.name,'size':p.stat().st_size,'sha256':digest(p)}
    if json.loads(payload)!=expected:
        raise ValueError('Signed manifest does not match all four local installers')
    return [*paths,signed,pubcopy]


def finalize_draft(tag,sha,assets,ident=None):
    r=draft_for(tag,sha,ident)
    verify_remote_assets(r,assets)
    # GitHub ignores target_commitish when a tag already exists. Reject a
    # tag pointing anywhere other than the verified build commit.
    refs=output('git','ls-remote','https://github.com/'+REPO+'.git',
                'refs/tags/'+tag,'refs/tags/'+tag+'^{}')
    if refs:
        tagged=dict((name,commit) for commit,name in (line.split() for line in refs.splitlines()))
        if tagged.get('refs/tags/'+tag+'^{}',tagged.get('refs/tags/'+tag))!=sha:
            raise ValueError('Existing release tag does not match the tested commit')
    confirm('Geprueften Release-Entwurf '+tag+' (ID '+str(r['id'])+') jetzt veroeffentlichen?')
    # Re-fetch before publishing to detect any intervening changes.
    current=draft_for(tag,sha,r['id'])
    if current.get('assets')!=r.get('assets'):
        raise ValueError('Draft assets changed during confirmation')
    published=api_json('releases/'+str(r['id']),'--method','PATCH','-F','draft=false','-F','prerelease=false','-f','make_latest=true')
    if (published.get('draft') is not False or published.get('prerelease') is not False
        or published.get('tag_name')!=tag or published.get('id')!=r['id']):
        raise ValueError('Release is not a published stable version; inspect GitHub release settings')
    # GitHub's /latest endpoint excludes prereleases and drafts. Check the
    # exact channel consumed by the browser before declaring success.
    latest=api_json('releases/latest')
    if (latest.get('id')!=r['id'] or latest.get('tag_name')!=tag
        or latest.get('draft') is not False or latest.get('prerelease') is not False):
        raise ValueError('Stable release is not the current latest release; inspect GitHub release settings')
    verify_remote_assets(latest,assets)
    print('Freigabe erfolgreich (stabiler Live-Update-Kanal geprueft):',f'https://github.com/{REPO}/releases/tag/{tag}',flush=True)


def resume_release(ident, draft_id, folder, v, public):
    sha=successful_build(ident)
    paths=installers(folder,v)
    assets=verify_signed_assets(folder,v,paths,public)
    finalize_draft('v'+v,sha,assets,draft_id)
    print('Unter Hilfe > Update-Schluessel einrichten diese lokal verifizierte Datei importieren:',public,flush=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-only',action='store_true',help='Only push complete source; no build or signing')
    parser.add_argument('--key-dir',type=Path,default=publisher.KEYDIR)
    parser.add_argument('--output',type=Path,help='Directory for installers and manifest (existing directory with --resume-run)')
    parser.add_argument('--resume-run',type=int,help='Finish the existing signed draft from this successful build without rebuilding or uploading')
    parser.add_argument('--draft-id',type=int,help='Numeric release ID for --resume-run')
    args=parser.parse_args()
    try:
        for name in ('git','gh','openssl'):
            if not shutil.which(name):raise ValueError('Install required tool: '+name)
        run('gh','auth','status','--hostname','github.com');run('gh','auth','setup-git')
        v=version();tag='v'+v
        if args.resume_run is not None:
            if args.source_only:raise ValueError('--resume-run and --source-only cannot be combined')
            folder=(args.output or Path.home()/'Downloads'/('Privacy-Browser-'+v+'-GitHub-Release-'+str(args.resume_run))).expanduser().resolve(strict=True)
            public=args.key_dir.expanduser().resolve()/'publisher-public.pem'
            resume_release(args.resume_run,args.draft_id,folder,v,public)
            return
        if args.draft_id is not None:raise ValueError('--draft-id requires --resume-run')
        if not args.source_only:
            tags=json.loads(gh('release','list','--limit','100','--json','tagName',capture=True))
            if any(t['tagName']==tag for t in tags):raise ValueError('Release already exists. Never overwrite a release; use a new version or review the existing draft.')
        with tempfile.TemporaryDirectory(prefix='privacy-browser-source-') as d:
            sha=publish_source(ROOT,Path(d)/'repo',v)
        if args.source_only:return
        # Local key, no GitHub secret or CI access. Do not place private keys in checkout/output.
        private,public=publisher_keys(args.key_dir)
        ident=build(sha)
        folder=(args.output or Path.home()/'Downloads'/('Privacy-Browser-'+v+'-GitHub-Release-'+ident)).expanduser().resolve()
        folder.mkdir(parents=True,exist_ok=False)
        gh('run','download',ident,'--pattern','release-*','--dir',str(folder))
        paths=installers(folder,v)
        print('Vier Build-Artefakte vorhanden. SHA-256:',flush=True)
        for p in paths:print(digest(p),p.name,flush=True)
        confirm('Diese vier Pakete lokal signieren und als Release v'+v+' veroeffentlichen? Betriebssystemsignierung/Notarisierung ist damit nicht verbunden.')
        manifest=folder/publisher.MANIFEST
        with manifest.open('xb') as f:f.write(publisher.manifest(v,paths,private))
        pubcopy=folder/'publisher-public.pem';shutil.copyfile(public,pubcopy)
        assets=[*paths,manifest,pubcopy]
        gh('release','create',tag,'--draft','--target',sha,'--title','Privacy Browser '+v,'--notes','Signed Privacy Browser update manifest; verify the publisher public key independently. OS code signing/notarization is separate.',*map(str,assets))
        verify_signed_assets(folder,v,paths,public)
        finalize_draft(tag,sha,assets)
        print('Unter Hilfe > Update-Schluessel einrichten diese lokal verifizierte Datei importieren:',public,flush=True)
    except (ValueError,OSError,subprocess.CalledProcessError,KeyError,IndexError,TypeError) as exc:
        parser.exit(1,'Abbruch: '+str(exc)+'\nKein unvollstaendiges Paket automatisch freigegeben. GitHub Actions und ggf. Release-Entwurf pruefen.\n')

if __name__=='__main__':main()
