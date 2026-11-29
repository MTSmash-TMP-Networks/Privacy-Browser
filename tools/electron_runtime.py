#!/usr/bin/env python3
"""Explicit setup for the pinned Electron archive. The browser never imports this module."""
import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import platform
import re
import shutil
import stat
import sys
import tarfile
import tempfile
import urllib.request
import zipfile

VERSION='45.5.0'
ROOT=Path(__file__).resolve().parents[1]


def target():
    osname={'darwin':'darwin','win32':'win32','linux':'linux'}[sys.platform]
    cpu={'amd64':'x64','x86_64':'x64','aarch64':'arm64','arm64':'arm64'}.get(platform.machine().lower())
    if not cpu: raise ValueError('Unsupported CPU')
    return f'electron-v{VERSION}-{osname}-{cpu}.zip'


def digest_file(path):
    with path.open('rb') as f:
        h=hashlib.sha256()
        for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
        return h.hexdigest()


def get(url, dest, limit):
    if not url.startswith('https://'): raise ValueError('HTTPS required')
    class SecureRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            if not newurl.startswith('https://'): raise ValueError('HTTPS required on redirect')
            return super().redirect_request(req,fp,code,msg,headers,newurl)
    with urllib.request.build_opener(SecureRedirect()).open(url,timeout=90) as resp:
        count=0
        while block:=resp.read(1024*1024):
            count+=len(block)
            if count>limit:raise ValueError('Download exceeds size limit')
            dest.write(block)


def upstream_checksum(asset):
    metadata=io.BytesIO()
    get('https://registry.npmjs.org/electron/'+VERSION,metadata,3_000_000)
    data=json.loads(metadata.getvalue())
    if data.get('name')!='electron' or data.get('version')!=VERSION: raise ValueError('Wrong upstream release metadata')
    tgz=io.BytesIO()
    get('https://registry.npmjs.org/electron/-/electron-'+VERSION+'.tgz',tgz,8_000_000)
    sri='sha512-'+base64.b64encode(hashlib.sha512(tgz.getvalue()).digest()).decode('ascii')
    if data['dist']['integrity']!=sri: raise ValueError('npm integrity mismatch')
    tgz.seek(0)
    with tarfile.open(fileobj=tgz,mode='r:gz') as t:
        info=t.getmember('package/checksums.json')
        if not info.isfile() or info.size>2_000_000: raise ValueError('Bad checksum manifest')
        value=json.load(t.extractfile(info))[asset]
    if not re.fullmatch('[0-9a-f]{64}',value): raise ValueError('Invalid vendor checksum')
    return value


def unpack(archive, dest):
    # Input was hash-verified. Keep zip members inside a new tree, including framework symlinks.
    seen=set(); links=[]
    with zipfile.ZipFile(archive) as z:
        if len(z.infolist())>30000 or sum(i.file_size for i in z.infolist())>2_500_000_000:
            raise ValueError('Unexpected runtime archive size')
        for i in z.infolist():
            rel=PurePosixPath(i.filename)
            if not rel.parts or rel.is_absolute() or '..' in rel.parts or '\\' in i.filename or ':' in i.filename:
                raise ValueError('Invalid zip member')
            name=rel.as_posix()
            if name in seen: raise ValueError('Duplicate zip entry')
            seen.add(name); path=dest.joinpath(*rel.parts)
            mode=i.external_attr>>16
            if i.is_dir(): path.mkdir(parents=True,exist_ok=True); continue
            path.parent.mkdir(parents=True,exist_ok=True)
            if stat.S_ISLNK(mode):
                if i.file_size>4096: raise ValueError('Oversize symlink')
                link=z.read(i).decode('utf-8')
                if Path(link).is_absolute() or not (path.parent/link).resolve().is_relative_to(dest.resolve()):
                    raise ValueError('External link')
                links.append((path,link));continue
            with z.open(i) as src, path.open('xb') as out: shutil.copyfileobj(src,out)
            if os.name!='nt': path.chmod(0o755 if mode&0o111 else 0o644)
        for path,link in links: path.symlink_to(link)
        for path,_ in links:
            if not path.resolve(strict=True).is_relative_to(dest.resolve()): raise ValueError('Unresolvable framework link')


def executable(engine):
    if sys.platform=='darwin':return engine/'Electron.app/Contents/MacOS/Electron'
    return engine/('electron.exe' if os.name=='nt' else 'electron')


def default_engine():
    base=(Path.home()/'Library/Application Support' if sys.platform=='darwin' else
          Path(os.environ.get('LOCALAPPDATA',Path.home())) if os.name=='nt' else
          Path(os.environ.get('XDG_DATA_HOME',Path.home()/'.local/share')))
    return base/'PrivacyBrowser'/'engines'/('electron-'+VERSION)


def install(engine, archive=None, expected=None, download=False):
    if engine.exists():raise ValueError('Engine destination already exists: '+str(engine))
    engine.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=engine.parent) as tmp:
        work=Path(tmp); dest=work/'stage';dest.mkdir(mode=0o700)
        if download:
            asset=target(); lock=json.loads((ROOT/'packaging/electron-lock.json').read_text())['sha256']
            expected=lock[asset]
            if upstream_checksum(asset)!=expected:raise ValueError('Reviewed pin and upstream release metadata differ')
            archive=work/'upstream.zip'
            with archive.open('xb') as out:
                get(f'https://github.com/electron/electron/releases/download/v{VERSION}/'+asset,out,650_000_000)
        if not archive or not expected or not re.fullmatch('[0-9a-fA-F]{64}',expected): raise ValueError('Trusted SHA-256 and local archive required')
        if digest_file(archive)!=expected.lower(): raise ValueError('Runtime SHA-256 mismatch')
        unpack(archive,dest)
        if not executable(dest).is_file():raise ValueError('Archive is for a different platform')
        (dest/'upstream.sha256').write_text(expected+'\n',encoding='ascii')
        dest.rename(engine)
    return executable(engine)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    g=p.add_mutually_exclusive_group(required=True);g.add_argument('--download',action='store_true');g.add_argument('--archive',type=Path)
    p.add_argument('--sha256');p.add_argument('--dest',type=Path,default=default_engine());a=p.parse_args()
    try: print(install(a.dest.resolve(),a.archive,a.sha256,a.download))
    except (ValueError,OSError,KeyError) as e:p.exit(1,str(e)+'\n')
