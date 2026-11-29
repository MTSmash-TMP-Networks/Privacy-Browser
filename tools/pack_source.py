#!/usr/bin/env python3
"""Create the complete, deterministic source archive, excluding installed tools and build output."""
import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED,ZipFile,ZipInfo
ROOT=Path(__file__).resolve().parents[1]
V=json.loads((ROOT/'engines/chromium/package.json').read_text(encoding='utf-8'))['version']
def pack(destination):
    names=['README.md','SECURITY.md','LICENSE','.gitignore','.gitattributes']
    paths=[ROOT/n for n in names]
    for name in ('.github','core','desktop','docs','engines','packaging','tests','tools'):
        paths += [p for p in (ROOT/name).rglob('*') if p.is_file() and not {'node_modules','__pycache__'}.intersection(p.parts) and p.suffix not in ('.pyc','.pyo')]
    with ZipFile(destination,'w',compression=ZIP_DEFLATED,compresslevel=9) as z:
        for p in sorted(paths):
            n='Privacy-Browser-'+V+'/'+p.relative_to(ROOT).as_posix()
            i=ZipInfo(n,(2026,1,1,0,0,0));i.create_system=3;i.external_attr=0o100644<<16
            z.writestr(i,p.read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=9)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('destination',type=Path);pack(p.parse_args().destination)
