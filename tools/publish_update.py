#!/usr/bin/env python3
"""Create signed GitHub release manifests and optionally publish reviewed installers."""
import argparse, base64, hashlib, json, os, re, subprocess, tempfile
from pathlib import Path
REPO='MTSmash-TMP-Networks/Privacy-Browser'
LABELS={'darwin-arm64':'macOS-Apple-Silicon.pkg','darwin-x64':'macOS-Intel.pkg','win32-x64':'Windows-x64-Setup.exe','linux-x64':'Linux-amd64.deb'}
MANIFEST='Privacy-Browser-update.json'
MAX=512*1024*1024
KEYDIR=Path.home()/'.privacy-browser-release-keys'

def run(*cmd,**kw):return subprocess.run([str(x) for x in cmd],check=True,**kw)
def keys(directory):
    directory=directory.expanduser().resolve();directory.mkdir(mode=0o700,parents=True,exist_ok=True)
    private=directory/'publisher-private.pem';public=directory/'publisher-public.pem'
    if private.exists() or public.exists():raise ValueError('Key already exists. Never replace a trusted release key accidentally.')
    old=os.umask(0o077)
    try:
        run('openssl','genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:3072','-out',private)
        run('openssl','pkey','-in',private,'-pubout','-out',public)
    finally:os.umask(old)
    print('PUBLIC:',public,'\nPRIVATE (never upload):',private)
    print('SHA-256 fingerprint:')
    der=run('openssl','pkey','-pubin','-in',public,'-outform','DER',capture_output=True).stdout
    print(':'.join(f'{b:02x}' for b in hashlib.sha256(der).digest()))
    return private,public

def valid_version(v):
    if not re.fullmatch(r'(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})',v):raise ValueError('Version must be X.Y.Z')
    return v

def manifest(version,paths,private):
    v=valid_version(version);assets={}
    for original in paths:
        p=Path(original).absolute()
        target=next((k for k,label in LABELS.items() if p.name==f'Privacy-Browser-{v}-{label}'),None)
        if not target or target in assets or not p.is_file():raise ValueError('Unexpected or duplicate installer: '+str(p))
        size=p.stat().st_size
        if not 0<size<=MAX:raise ValueError('Installer size outside limit')
        h=hashlib.sha256()
        with p.open('rb') as f:
            for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
        assets[target]={'name':p.name,'size':size,'sha256':h.hexdigest()}
    if not assets:raise ValueError('No installers')
    payload=json.dumps({'schema':1,'repository':REPO,'version':v,'assets':assets},sort_keys=True,separators=(',',':')).encode()
    sig=run('openssl','dgst','-sha256','-sign',private,input=payload,capture_output=True).stdout
    return json.dumps({'payload':base64.b64encode(payload).decode(),'signature':base64.b64encode(sig).decode()},indent=2).encode()+b'\n'

def publish(version,paths,private,output,upload=False):
    output=output.expanduser().absolute();output.mkdir(parents=True,exist_ok=True)
    dst=output/MANIFEST
    data=manifest(version,paths,private)
    # Avoid clobbering an existing signed manifest; review the exact package list before publishing.
    with dst.open('xb') as f:f.write(data)
    print('Signed manifest:',dst)
    if upload:
        print('Uploading as draft first; a release is only published if all uploads succeed.')
        run('gh','auth','status')
        run('gh','release','create','v'+version,'--repo',REPO,'--draft','--title','Privacy Browser '+version,'--notes','Signed update packages. Verify the publisher key independently.',*map(lambda p:Path(p).absolute(),paths),dst)
        run('gh','release','edit','v'+version,'--repo',REPO,'--draft=false','--latest')
        print('Published:',f'https://github.com/{REPO}/releases/tag/v{version}')
    else:print('Upload the manifest and EXACT listed installers to a stable release tagged v'+version+'. Do not change the files after signing.')

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='command',required=True)
    k=sub.add_parser('keygen');k.add_argument('--key-dir',type=Path,default=KEYDIR)
    r=sub.add_parser('release');r.add_argument('version');r.add_argument('installers',nargs='+',type=Path);r.add_argument('--private-key',type=Path,default=KEYDIR/'publisher-private.pem');r.add_argument('--output',type=Path,required=True);r.add_argument('--upload',action='store_true',help='Publish to the fixed GitHub repository via authenticated gh CLI after creating draft')
    a=p.parse_args()
    try:
        if a.command=='keygen':keys(a.key_dir)
        else:publish(a.version,a.installers,a.private_key.expanduser(),a.output,a.upload)
    except (ValueError,OSError,subprocess.CalledProcessError) as e:p.exit(1,'Abbruch: '+str(e)+'\n')
if __name__=='__main__':main()
