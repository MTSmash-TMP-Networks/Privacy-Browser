#!/usr/bin/env python3
"""Publish a complete source tree, build on GitHub, and sign tested installers locally.
Requires Python 3.10+, git, openssl and an authenticated GitHub CLI with repo/workflow permissions.
The private key never leaves the publisher's computer. No force push or release overwrite.
"""
import argparse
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


def build(sha):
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


def verify_remote_assets(tag, paths):
    r=json.loads(output('gh','api','repos/'+REPO+'/releases/tags/'+tag))
    if not r.get('draft') or r.get('tag_name')!=tag:raise ValueError('Release is not the expected draft.')
    assets={a['name']:a for a in r.get('assets',[])}
    if set(assets)!={p.name for p in paths}:raise ValueError('Unexpected draft assets.')
    for p in paths:
        a=assets[p.name]
        if a['size']!=p.stat().st_size or a['state']!='uploaded':raise ValueError('Upload incomplete: '+p.name)
        expected=digest(p)
        if a.get('digest'):
            if a['digest']!='sha256:'+expected:raise ValueError('Remote hash differs: '+p.name)
        else:
            with tempfile.TemporaryDirectory() as temp:
                gh('release','download',tag,'--pattern',p.name,'--dir',temp)
                if digest(Path(temp)/p.name)!=expected:raise ValueError('Downloaded draft hash differs: '+p.name)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-only',action='store_true',help='Only push complete source; no build or signing')
    parser.add_argument('--key-dir',type=Path,default=publisher.KEYDIR)
    parser.add_argument('--output',type=Path,help='New directory for built installers and manifest')
    args=parser.parse_args()
    try:
        for name in ('git','gh','openssl'):
            if not shutil.which(name):raise ValueError('Install required tool: '+name)
        run('gh','auth','status','--hostname','github.com');run('gh','auth','setup-git')
        v=version();tag='v'+v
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
        verify_remote_assets(tag,assets)
        gh('release','edit',tag,'--draft=false','--latest')
        print('Freigabe erfolgreich:',f'https://github.com/{REPO}/releases/tag/{tag}',flush=True)
        print('Unter Hilfe > Update-Schluessel einrichten diese lokal verifizierte Datei importieren:',public,flush=True)
    except (ValueError,OSError,subprocess.CalledProcessError,KeyError,IndexError) as exc:
        parser.exit(1,'Abbruch: '+str(exc)+'\nKein unvollstaendiges Paket automatisch freigegeben. GitHub Actions und ggf. Release-Entwurf pruefen.\n')

if __name__=='__main__':main()
