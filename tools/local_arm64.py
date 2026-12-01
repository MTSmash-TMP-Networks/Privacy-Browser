#!/usr/bin/env python3
"""Operator-built macOS ARM64 handoff; no signing key and no self-hosted runner."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import uuid

import github_release as gr

TARGET = 'darwin-arm64'
RECEIPT = 'local-arm64-receipt.json'
MIN_SIZE = 20 * 1024 * 1024
MAX_RECEIPT = 16384
MAX_SIZE = gr.publisher.MAX
CHECKS = [
    'gecko-policy-and-unit-tests', 'chromium-source-build',
    'packaging-dependencies-and-audit', 'media-dependencies-and-audit',
    'media-rebuild-and-source-integrity', 'pinned-runtime-sha256',
    'native-chromium-desktop-tests', 'native-installer-build',
    'native-package-expansion'
]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def parse_reference(raw):
    m = re.fullmatch(r'([1-9][0-9]{0,18}):([0-9a-f]{64}):([0-9a-f]{64})', raw or '')
    require(m is not None, 'Expected local ARM64 reference: draft ID:receipt SHA256:installer SHA256')
    return int(m[1]), m[2], m[3]


def name(version):
    return 'Privacy-Browser-' + gr.publisher.valid_version(version) + '-macOS-Apple-Silicon.pkg'


def runtime_hash(root):
    lock = json.loads((root / 'packaging/electron-lock.json').read_text(encoding='utf-8'))
    # Use the exact version required by the checked-out runtime helper.
    from electron_runtime import VERSION
    return lock['sha256']['electron-v' + VERSION + '-darwin-arm64.zip']


def validate_receipt(value, sha, version, package_hash, expected_runtime):
    require(isinstance(value, dict), 'Invalid local build receipt')
    require(set(value) == {'schema','repo','commit','version','target','runtime_sha256','package','checks','log_sha256','toolchain'},
            'Unexpected local build receipt fields')
    require(type(value['schema']) is int and value['schema'] == 1
            and value['repo'] == gr.REPO and value['commit'] == sha
            and value['version'] == version and value['target'] == TARGET,
            'Local receipt does not match this repository, commit, version or architecture')
    require(value['runtime_sha256'] == expected_runtime and value['checks'] == CHECKS,
            'Local runtime or required test list differs')
    p = value['package']
    require(isinstance(p, dict) and set(p) == {'name','size','sha256'}
            and p['name'] == name(version) and type(p['size']) is int
            and MIN_SIZE <= p['size'] <= MAX_SIZE and p['sha256'] == package_hash,
            'Local package receipt has wrong name, size or digest')
    require(isinstance(value['log_sha256'], str) and re.fullmatch(r'[0-9a-f]{64}', value['log_sha256']),
            'Missing local build log digest')
    toolchain = value['toolchain']
    require(isinstance(toolchain, dict) and set(toolchain) == {'architecture','macos','python','node'}
            and toolchain['architecture'] == 'arm64'
            and all(isinstance(toolchain[k], str) and re.fullmatch(r'[0-9A-Za-z.+_-]{1,64}', toolchain[k])
                    for k in ('macos','python','node')), 'Unexpected local toolchain metadata')
    return p


def stage_assets(release, ident, sha, version, receipt_hash, package_hash):
    prefix = 'pb-local-arm64-v' + version + '-' + sha[:12] + '-'
    tag = release.get('tag_name', '')
    require(release.get('id') == ident and release.get('draft') is True
            and release.get('prerelease') is False and release.get('target_commitish') == sha
            and isinstance(tag,str) and re.fullmatch(re.escape(prefix)+r'[0-9a-f]{16}',tag),
            'Local handoff must be an unpublished staging draft for this exact commit')
    assets = release.get('assets', [])
    require(isinstance(assets,list) and len(assets)==2
            and {a.get('name') for a in assets} == {RECEIPT,name(version)}, 'Expected exactly receipt and local ARM64 installer')
    entries = {a['name']:a for a in assets}
    for key, digest, minimum, maximum in (
        (RECEIPT,receipt_hash,1,MAX_RECEIPT),(name(version),package_hash,MIN_SIZE,MAX_SIZE)
    ):
        a = entries[key]
        require(type(a.get('id')) is int and a['id'] > 0 and a.get('state') == 'uploaded'
                and type(a.get('size')) is int and minimum <= a['size'] <= maximum
                and a.get('digest') == 'sha256:'+digest, 'Staging asset metadata or pinned hash differs: '+key)
    require(entries[RECEIPT]['id'] != entries[name(version)]['id'], 'Duplicate staging asset IDs')
    return entries


def fetch_asset(asset, destination):
    # gh handles the authenticated GitHub asset redirect. Do not accept
    # caller-provided URLs, do not extract or execute the uploaded package.
    expected = asset['size']
    with destination.open('xb') as out:
        proc = subprocess.Popen(['gh','api','repos/'+gr.REPO+'/releases/assets/'+str(asset['id']),
                                 '-H','Accept: application/octet-stream'], stdout=subprocess.PIPE)
        try:
            h=hashlib.sha256()
            count=0
            while block:=proc.stdout.read(1024*1024):
                count+=len(block)
                require(count<=expected,'Staged asset exceeds declared size')
                h.update(block)
                out.write(block)
            require(proc.wait()==0 and count==expected and 'sha256:'+h.hexdigest()==asset['digest'],
                    'Staged asset download or SHA-256 verification failed')
        finally:
            proc.stdout.close()
            if proc.poll() is None:
                proc.kill()
                proc.wait()


def load_receipt(sha, version, reference):
    ident, rh, ph = parse_reference(reference)
    release = gr.api_json('releases/'+str(ident))
    assets = stage_assets(release,ident,sha,version,rh,ph)
    with tempfile.TemporaryDirectory(prefix='pb-local-receipt-') as tmp:
        receipt = Path(tmp)/RECEIPT
        fetch_asset(assets[RECEIPT],receipt)
        value = json.loads(receipt.read_text(encoding='utf-8'))
    p = validate_receipt(value,sha,version,ph,runtime_hash(gr.ROOT))
    require(p['size']==assets[name(version)]['size'],'Receipt and GitHub asset size differ')
    return ident, assets, value


def verify_package(path, size, digest):
    require(path.is_file() and not path.is_symlink() and path.stat().st_size==size
            and MIN_SIZE<=size<=MAX_SIZE,'Unexpected local ARM64 installer size')
    with path.open('rb') as f:
        require(f.read(4)==b'xar!','Local ARM64 package is not a flat macOS installer')
    require(gr.digest(path)==digest,'Local ARM64 package SHA-256 differs')


def summary(sha,version,reference):
    ident,rh,ph=parse_reference(reference)
    return ('- Operator staging draft ID: '+str(ident)+'\n- Commit: '+sha+
            '\n- Version: '+version+'\n- Receipt SHA-256: '+rh+
            '\n- Apple Silicon installer SHA-256: '+ph+'\n')


def import_ci(destination):
    e=os.environ
    require(e.get('GITHUB_ACTIONS')=='true' and e.get('GITHUB_EVENT_NAME')=='workflow_dispatch'
            and e.get('GITHUB_REPOSITORY','').lower()==gr.REPO.lower()
            and e.get('GITHUB_REF')=='refs/heads/main',
            'Local package import is allowed only in manual workflows on original main')
    sha=e.get('GITHUB_SHA','')
    require(re.fullmatch(r'[0-9a-f]{40}',sha) and gr.output('git','rev-parse','HEAD',cwd=gr.ROOT)==sha,
            'Local handoff checkout mismatch')
    version=gr.version()
    reference=e.get('PB_LOCAL_ARM64','')
    ident,assets,value=load_receipt(sha,version,reference)
    p=value['package']
    destination.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory(dir=destination.parent,prefix='pb-local-package-') as tmp:
        package=Path(tmp)/p['name']
        fetch_asset(assets[p['name']],package)
        verify_package(package,p['size'],p['sha256'])
        package.replace(destination/p['name'])
    msg=summary(sha,version,reference)
    print('Local operator package verified; native tests are operator-attested, not run on this hosted runner.\n'+msg,flush=True)
    if e.get('GITHUB_STEP_SUMMARY'):
        with open(e['GITHUB_STEP_SUMMARY'],'a',encoding='utf-8') as f:
            f.write('## Operator-built Apple Silicon package\n\n'+msg+'\nLocal test receipt: '+', '.join(CHECKS)+'\n\nLocal log SHA-256: '+value['log_sha256']+'\n')


def verify_inventory(paths,sha,version,reference):
    if not reference:
        return
    _,_,ph=parse_reference(reference)
    matches=[p for p in paths if p.name==name(version)]
    require(len(matches)==1,'Local ARM64 installer absent from verified inventory')
    verify_package(matches[0],matches[0].stat().st_size,ph)


def build_local(output):
    require(sys.platform=='darwin' and platform.machine()=='arm64',
            'Run the local build in a native ARM64 macOS terminal, not Rosetta')
    require(sys.version_info >= (3,11),'Python 3.11 or newer required; 3.12 recommended')
    for exe in ('git','gh','node','npm','clang++','pkgbuild','pkgutil'):
        require(shutil.which(exe), 'Missing build tool: '+exe)
    node=gr.output('node','--version')
    require(re.fullmatch(r'v24\.\d+\.\d+',node),'Node.js 24 required')
    subprocess.run(['gh','auth','status','--hostname','github.com'],check=True)
    sha=gr.output('git','rev-parse','HEAD',cwd=gr.ROOT)
    remote=gr.output('git','ls-remote','https://github.com/'+gr.REPO+'.git','refs/heads/main').split()
    require(len(remote)==2 and remote[0]==sha,'Update the local checkout to current main first')
    require(not gr.output('git','status','--porcelain','--untracked-files=no',cwd=gr.ROOT),
            'Tracked local source modifications must be committed or removed first')
    version=gr.version()
    require(not output.exists(),'Choose a new output directory; existing build files are never overwritten')
    output.mkdir(parents=True,mode=0o700)
    log=output/'build.log'
    # Fresh checkout, not a working tree with stale or untracked app files.
    with tempfile.TemporaryDirectory(prefix='pb-local-arm64-') as tmp:
        root=Path(tmp)/'source'
        subprocess.run(['git','clone','--quiet','--depth','1','--branch','main',
                        'https://github.com/'+gr.REPO+'.git',str(root)],check=True)
        require(gr.output('git','rev-parse','HEAD',cwd=root)==sha,'Main changed during checkout')
        env={k:v for k,v in os.environ.items()
             if k not in ('GH_TOKEN','GITHUB_TOKEN','PB_PUBLISHER_PRIVATE_KEY','NODE_OPTIONS','LD_PRELOAD','SSLKEYLOGFILE')
             and not k.startswith(('PB_MAC_','PB_WINDOWS_','DYLD_','ELECTRON_','CHROME_','GITHUB_'))}
        commands=[
            [[sys.executable,'tools/build.py','--engine','gecko','--test']],
            [[sys.executable,'tools/build.py','--engine','chromium','--out','out-chromium']],
            [['npm','ci','--prefix','packaging','--ignore-scripts','--no-fund'],
             ['npm','audit','--prefix','packaging','--audit-level=high']],
            [['npm','ci','--prefix','packaging/media','--ignore-scripts','--no-fund'],
             ['npm','audit','--prefix','packaging/media','--audit-level=high']],
            [['node','packaging/media/build.cjs'],['git','diff','--exit-code','--','engines/chromium/vendor']],
            [[sys.executable,'-u','tools/ci_runtime.py',TARGET,'vendor.zip','--unpack','engine']],
            [[sys.executable,'-u','tools/e2e_desktop.py','chromium','engine/Electron.app/Contents/MacOS/Electron']],
            [[sys.executable,'-u','packaging/release.py',TARGET,'vendor.zip','--output','dist']],
            [['pkgutil','--expand','dist/'+name(version),'expanded']]
        ]
        completed=[]
        with log.open('x',encoding='utf-8') as out:
            for check,group in zip(CHECKS,commands):
                line='\n=== '+check+' ==='
                print(line,flush=True)
                out.write(line+'\n');out.flush()
                for cmd in group:
                    with subprocess.Popen(cmd,cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                                          text=True,encoding='utf-8',errors='replace') as proc:
                        for line in proc.stdout:
                            print(line,end='',flush=True)
                            out.write(line);out.flush()
                        if proc.wait()!=0:
                            raise ValueError('Local check failed: '+check+'; see '+str(log))
                completed.append(check)
        require(not gr.output('git','status','--porcelain','--untracked-files=no',cwd=root),
                'Tracked source changed during local build')
        package=output/name(version)
        shutil.copyfile(root/'dist'/package.name,package)
        p={'name':package.name,'size':package.stat().st_size,'sha256':gr.digest(package)}
        verify_package(package,p['size'],p['sha256'])
        value={'schema':1,'repo':gr.REPO,'commit':sha,'version':version,'target':TARGET,
               'runtime_sha256':runtime_hash(root),'package':p,'checks':completed,
               'log_sha256':gr.digest(log),
               'toolchain':{'architecture':'arm64','macos':platform.mac_ver()[0],
                            'python':platform.python_version(),'node':node}}
        validate_receipt(value,sha,version,p['sha256'],runtime_hash(root))
        with (output/RECEIPT).open('x',encoding='utf-8') as out:
            json.dump(value,out,sort_keys=True,indent=2);out.write('\n')
    print('Local build and tests completed. Package, receipt and private log: '+str(output),flush=True)


def upload(output):
    receipt=output/RECEIPT
    require(receipt.is_file() and not receipt.is_symlink() and receipt.stat().st_size<=MAX_RECEIPT,'Local receipt missing')
    value=json.loads(receipt.read_text(encoding='utf-8'))
    sha=gr.output('git','rev-parse','HEAD',cwd=gr.ROOT)
    version=gr.version()
    package=output/name(version)
    ph=gr.digest(package)
    p=validate_receipt(value,sha,version,ph,runtime_hash(gr.ROOT))
    verify_package(package,p['size'],ph)
    require(gr.digest(output/'build.log')==value['log_sha256'],'Local build log changed')
    remote=gr.output('git','ls-remote','https://github.com/'+gr.REPO+'.git','refs/heads/main').split()
    require(len(remote)==2 and remote[0]==sha,'Main changed; rebuild before handing off')
    rh=gr.digest(receipt)
    tag='pb-local-arm64-v'+version+'-'+sha[:12]+'-'+uuid.uuid4().hex[:16]
    print('Package SHA-256: '+ph+'\nReceipt SHA-256: '+rh,flush=True)
    gr.confirm('Lokales Paket und Pruefbericht als unveroeffentlichten GitHub-Entwurf hochladen?')
    gr.gh('release','create',tag,'--draft','--target',sha,'--title','INTERNAL local ARM64 build '+version,
          '--notes','Unpublished operator build handoff. Do not publish this draft. Local test results are operator-attested. No update manifest or private signing key.',
          str(package),str(receipt))
    release=gr.draft_for(tag,sha)
    ident=release['id']
    stage_assets(release,ident,sha,version,rh,ph)
    reference=str(ident)+':'+rh+':'+ph
    with (output/'handoff.txt').open('x',encoding='utf-8') as out:
        out.write(reference+'\n')
    print('\nLocal handoff reference (keep the draft unpublished):\n'+reference,flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['build','upload','import-ci'])
    parser.add_argument('--output',type=Path,required=True)
    a=parser.parse_args()
    try:
        output=a.output.expanduser().resolve()
        {'build':build_local,'upload':upload,'import-ci':import_ci}[a.action](output)
    except (ValueError,OSError,KeyError,TypeError,subprocess.CalledProcessError) as e:
        parser.exit(1,'Local ARM64 handoff stopped: '+str(e)+'\n')


if __name__=='__main__':
    main()
