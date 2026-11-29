#!/usr/bin/env python3
"""Run the two-origin checkout using the installed Linux executable and its sealed ASAR."""
import argparse,subprocess
from pathlib import Path
from functional_site import shop,verified
def probe(binary):
    for i in range(2):
        with shop() as (url,hits,result,cv):
            proc=subprocess.Popen([str(binary),'--ozone-platform=headless',url],stdin=subprocess.DEVNULL)
            try:print('Installed browser, fresh start',i+1,verified(hits,result,cv,chromium=True),flush=True)
            finally:
                proc.terminate()
                try:proc.wait(timeout=7)
                except subprocess.TimeoutExpired:proc.kill();proc.wait()
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('binary',type=Path);a=p.parse_args();probe(a.binary.resolve(strict=True))

