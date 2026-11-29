#!/usr/bin/env python3
"""Check native audio and RTC preferences with functioning JavaScript in a page, frame and worker."""
import argparse
from pathlib import Path
import shutil, subprocess, sys, tempfile
ROOT=Path(__file__).resolve().parents[1]
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('source',type=Path);a=p.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        dst=Path(tmp)/'engine';shutil.copytree(a.source,dst,symlinks=False)
        config=dst/'distribution';config.mkdir(exist_ok=True)
        if (config/'policies.json').exists():p.error('Clean vendor directory required')
        shutil.copyfile(ROOT/'engines/gecko/distribution/policies.json',config/'policies.json')
        subprocess.run([sys.executable,str(ROOT/'tools/probe_gecko.py'),str(dst/'firefox')],check=True)
