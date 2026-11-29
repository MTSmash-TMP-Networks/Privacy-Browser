#!/usr/bin/env python3
"""Fetch the exact public runtime during an explicitly invoked build or CI job."""
import argparse, hashlib, json
from pathlib import Path
import tarfile, tempfile
from electron_runtime import get,digest_file,unpack,VERSION
ROOT=Path(__file__).resolve().parents[1]
GECKO='160.0.1'
GECKO_HASH='6b4ba211d8a006d4685f826f7e3ea327cc620dc87fef481ddb1ce154d620d7ebc46d7d09b26cc68689e8eab03f81218b80aa14b6589c3a21a0fa0bd2a9f63dee'
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('target');p.add_argument('destination',type=Path);p.add_argument('--unpack',type=Path)
    args=p.parse_args();dst=args.destination.resolve();dst.parent.mkdir(parents=True,exist_ok=True)
    gecko=args.target=='gecko-linux-x64'
    name=f'electron-v{VERSION}-{args.target}.zip'
    if gecko: url=f'https://archive.mozilla.org/pub/firefox/releases/{GECKO}/linux-x86_64/de/firefox-{GECKO}.tar.xz'
    else:
        lock=json.loads((ROOT/'packaging/electron-lock.json').read_text())['sha256'][name]
        url=f'https://github.com/electron/electron/releases/download/v{VERSION}/'+name
    with tempfile.TemporaryDirectory(dir=dst.parent) as tmp:
        d=Path(tmp)/'download'
        with d.open('xb') as out:get(url,out,650_000_000)
        if gecko:
            with d.open('rb') as f:h=hashlib.file_digest(f,'sha512').hexdigest()
            if h!=GECKO_HASH:raise ValueError('Mozilla SHA-512 mismatch')
        elif digest_file(d)!=lock:raise ValueError('Electron SHA-256 mismatch')
        d.replace(dst)
    if args.unpack:
        loc=args.unpack.resolve();loc.mkdir(parents=True,exist_ok=False)
        if gecko:
            with tarfile.open(dst,'r:xz') as t:t.extractall(loc,filter='data')
        else:unpack(dst,loc)
    print(dst)
