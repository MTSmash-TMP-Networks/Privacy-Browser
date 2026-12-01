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
import time
import uuid
import zipfile
import stat

import github_release as gr

TARGET = 'darwin-arm64'
RECEIPT = 'local-arm64-receipt.json'
MIN_SIZE = 20 * 1024 * 1024
MAX_RECEIPT = 16384
MAX_SIZE = gr.publisher.MAX
IMPORT_WORKFLOW = '.github/workflows/import-local-arm64.yml'
IMPORT_ARTIFACT = 'local-arm64-handoff'
MAX_ARCHIVE = MAX_SIZE + 4*1024*1024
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
    require(m is not None, 'Expected local ARM64 reference: numeric ID:receipt SHA256:installer SHA256')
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
    return ('- Operator handoff import run ID: '+str(ident)+'\n- Commit: '+sha+
            '\n- Version: '+version+'\n- Receipt SHA-256: '+rh+
            '\n- Apple Silicon installer SHA-256: '+ph+'\n')


def ci_source():
    e=os.environ
    require(e.get('GITHUB_ACTIONS')=='true' and e.get('GITHUB_EVENT_NAME')=='workflow_dispatch'
            and e.get('GITHUB_REPOSITORY','').lower()==gr.REPO.lower()
            and e.get('GITHUB_REF')=='refs/heads/main',
            'Local package import is allowed only in manual workflows on original main')
    sha=e.get('GITHUB_SHA','')
    require(re.fullmatch(r'[0-9a-f]{40}',sha) and gr.output('git','rev-parse','HEAD',cwd=gr.ROOT)==sha,
            'Local handoff checkout mismatch')
    return sha,gr.version()


def import_draft(destination):
    # This separate manual workflow alone receives a short-lived contents
    # write token to access unpublished drafts. It never writes releases,
    # executes package contents, or receives the production signing secret.
    sha,version=ci_source()
    require(os.environ.get('GITHUB_WORKFLOW_REF')==gr.REPO+'/'+IMPORT_WORKFLOW+'@refs/heads/main',
            'Draft handoff restricted to the dedicated import workflow')
    require(gr.api_json('branches/main').get('commit',{}).get('sha')==sha,'Main changed before import')
    reference=os.environ.get('PB_LOCAL_ARM64_DRAFT','')
    ident,rh,ph=parse_reference(reference)
    release=gr.api_json('releases/'+str(ident))
    assets=stage_assets(release,ident,sha,version,rh,ph)
    destination.mkdir(parents=True,exist_ok=False)
    receipt=destination/RECEIPT
    fetch_asset(assets[RECEIPT],receipt)
    value=json.loads(receipt.read_text(encoding='utf-8'))
    p=validate_receipt(value,sha,version,ph,runtime_hash(gr.ROOT))
    require(p['size']==assets[p['name']]['size'],'Receipt and GitHub asset size differ')
    package=destination/p['name']
    fetch_asset(assets[p['name']],package)
    verify_package(package,p['size'],ph)
    print('Draft imported and verified. Only these two files will be archived.',flush=True)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a',encoding='utf-8') as out:
            out.write('## Operator-built Apple Silicon handoff\n\n- Draft ID: '+str(ident)+
                      '\n- Commit: '+sha+'\n- Version: '+version+
                      '\n- Receipt SHA-256: '+rh+'\n- Installer SHA-256: '+ph+
                      '\n- Local test log SHA-256: '+value['log_sha256']+
                      '\n\nLocal test results are operator-attested. No package code was executed in this job.\n')


def import_artifact_record(run,sha):
    record=gr.api_json('actions/runs/'+str(run))
    require(record.get('id')==run and record.get('repository',{}).get('full_name','').lower()==gr.REPO.lower()
            and record.get('path')==IMPORT_WORKFLOW and record.get('event')=='workflow_dispatch'
            and record.get('head_branch')=='main' and record.get('head_sha')==sha
            and record.get('status')=='completed' and record.get('conclusion')=='success',
            'Expected successful dedicated local import for this exact main commit')
    data=gr.api_json('actions/runs/'+str(run)+'/artifacts?per_page=100')
    rows=data.get('artifacts',[])
    require(data.get('total_count')==1 and len(rows)==1,'Expected exactly one local handoff artifact')
    a=rows[0];source=a.get('workflow_run') or {}
    require(a.get('name')==IMPORT_ARTIFACT and not a.get('expired')
            and type(a.get('id')) is int and a['id']>0
            and type(a.get('size_in_bytes')) is int and 0<a['size_in_bytes']<=MAX_ARCHIVE
            and isinstance(a.get('digest'),str) and re.fullmatch(r'sha256:[0-9a-f]{64}',a['digest'])
            and source.get('id')==run and source.get('head_sha')==sha and source.get('head_branch')=='main',
            'Local handoff artifact provenance or digest differs')
    return a


def extract_handoff(archive,destination,version,rh,ph,sha,expected_runtime):
    # Both files are explicitly named; never extract arbitrary paths, links,
    # extra members or an executable from a user-controlled ZIP.
    pkg=name(version)
    with zipfile.ZipFile(archive) as z:
        entries=z.infolist()
        require(len(entries)==2 and {i.filename for i in entries}=={RECEIPT,pkg},
                'Expected exactly the local receipt and installer in the handoff archive')
        for i in entries:
            minimum,maximum=(1,MAX_RECEIPT) if i.filename==RECEIPT else (MIN_SIZE,MAX_SIZE)
            require(not i.is_dir() and stat.S_IFMT((i.external_attr>>16)&0xffff) in (0,stat.S_IFREG)
                    and not i.flag_bits&1 and minimum<=i.file_size<=maximum,
                    'Unsafe or oversized local handoff archive member')
        receipt_bytes=z.read(RECEIPT)
        require(hashlib.sha256(receipt_bytes).hexdigest()==rh,'Imported receipt SHA-256 differs')
        value=json.loads(receipt_bytes.decode('utf-8'))
        p=validate_receipt(value,sha,version,ph,expected_runtime)
        require(z.getinfo(pkg).file_size==p['size'],'Imported package size differs from receipt')
        with z.open(pkg) as inp,destination.open('xb') as out:
            count=0;h=hashlib.sha256()
            while block:=inp.read(1024*1024):
                count+=len(block)
                require(count<=p['size'],'Imported package exceeds declared size')
                h.update(block);out.write(block)
            require(count==p['size'] and h.hexdigest()==ph,'Imported package bytes differ')
        verify_package(destination,p['size'],ph)
    return value


def import_ci(destination):
    sha,version=ci_source()
    reference=os.environ.get('PB_LOCAL_ARM64','')
    run,rh,ph=parse_reference(reference)
    a=import_artifact_record(run,sha)
    destination.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory(dir=destination.parent,prefix='pb-local-package-') as tmp:
        archive=Path(tmp)/'handoff.zip'
        with archive.open('xb') as out:
            # The pinned GitHub artifact ID belongs to the validated run.
            proc=subprocess.Popen(['gh','api','repos/'+gr.REPO+'/actions/artifacts/'+str(a['id'])+'/zip'],
                                  stdout=subprocess.PIPE)
            try:
                count=0;h=hashlib.sha256()
                while block:=proc.stdout.read(1024*1024):
                    count+=len(block)
                    require(count<=a['size_in_bytes'],'Local artifact exceeds its GitHub size')
                    h.update(block);out.write(block)
                require(proc.wait()==0 and count==a['size_in_bytes'] and 'sha256:'+h.hexdigest()==a['digest'],
                        'Local handoff archive digest differs')
            finally:
                proc.stdout.close()
                if proc.poll() is None:proc.kill();proc.wait()
        package=Path(tmp)/name(version)
        value=extract_handoff(archive,package,version,rh,ph,sha,runtime_hash(gr.ROOT))
        package.replace(destination/package.name)
    msg=summary(sha,version,reference)
    print('Local operator package verified; native tests are operator-attested, not run on this hosted runner.\n'+msg,flush=True)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a',encoding='utf-8') as f:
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
    with (output/'draft-handoff.txt').open('x',encoding='utf-8') as out:
        out.write(reference+'\n')
    print('\nDraft handoff reference (keep the draft unpublished):\n'+reference,flush=True)


def import_run(output):
    # Dispatch a distinct, narrowly scoped manual import job and save its
    # immutable artifact reference. No runner installation or new secrets.
    reference=(output/'draft-handoff.txt').read_text(encoding='utf-8').strip()
    ident,rh,ph=parse_reference(reference)
    sha=gr.output('git','rev-parse','HEAD',cwd=gr.ROOT)
    version=gr.version()
    value=json.loads((output/RECEIPT).read_text(encoding='utf-8'))
    require(gr.digest(output/RECEIPT)==rh,'Local receipt changed')
    p=validate_receipt(value,sha,version,ph,runtime_hash(gr.ROOT))
    verify_package(output/p['name'],p['size'],ph)
    require(gr.api_json('branches/main').get('commit',{}).get('sha')==sha,'Main changed; rebuild first')
    require(not (output/'handoff.txt').exists(),'Import reference already saved; use that handoff.txt')
    request=uuid.uuid4().hex
    gr.gh('workflow','run','import-local-arm64.yml','--ref','main',
          '-f','draft='+reference,'-f','request_id='+request)
    for _ in range(90):
        rows=json.loads(gr.gh('run','list','--workflow','import-local-arm64.yml','--commit',sha,
                             '--event','workflow_dispatch','--limit','30',
                             '--json','databaseId,displayTitle,headSha',capture=True))
        matches=[r for r in rows if r['headSha']==sha and r['displayTitle']=='Local ARM64 import '+request]
        if len(matches)==1:break
        time.sleep(2)
    else:raise ValueError('Import run not found; inspect GitHub Actions')
    run=matches[0]['databaseId']
    print('Import run: https://github.com/'+gr.REPO+'/actions/runs/'+str(run),flush=True)
    gr.gh('run','watch',str(run),'--exit-status')
    import_artifact_record(run,sha)
    with (output/'handoff.txt').open('x',encoding='utf-8') as out:
        out.write(str(run)+':'+rh+':'+ph+'\n')
    print('Verified local import reference saved to '+str(output/'handoff.txt'),flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['build','upload','import-run','import-draft','import-ci'])
    parser.add_argument('--output',type=Path,required=True)
    a=parser.parse_args()
    try:
        output=a.output.expanduser().resolve()
        {'build':build_local,'upload':upload,'import-run':import_run,'import-draft':import_draft,'import-ci':import_ci}[a.action](output)
    except (ValueError,OSError,KeyError,TypeError,subprocess.CalledProcessError,zipfile.BadZipFile) as e:
        parser.exit(1,'Local ARM64 handoff stopped: '+str(e)+'\n')


if __name__=='__main__':
    main()
