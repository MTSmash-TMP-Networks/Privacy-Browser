#!/usr/bin/env python3
"""Run the installed Electron application or assemble it from the source tree, offline."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from electron_runtime import default_engine, executable
from build import stage_chromium

def launch(binary=None):
    runtime=binary or executable(default_engine())
    if not runtime.is_file():
        raise ValueError('Electron 45.5.0 fehlt. Einmalig tools/electron_runtime.py --download ausführen oder ein geprüftes lokales Archiv mit --archive und --sha256 installieren.')
    env=os.environ.copy()
    for key in list(env):
        if key.startswith(('ELECTRON_','CHROME_','NODE_','DYLD_')) or key in ('LD_PRELOAD','SSLKEYLOGFILE','LD_LIBRARY_PATH'):env.pop(key)
    with tempfile.TemporaryDirectory(prefix='privacy-app-') as tmp:
        app=stage_chromium(Path(tmp)/'app')
        return subprocess.run([str(runtime),str(app)],env=env,check=False).returncode

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--electron',type=Path);a=p.parse_args()
    try:sys.exit(launch(a.electron))
    except (ValueError,OSError) as e:p.exit(1,str(e)+'\n')
