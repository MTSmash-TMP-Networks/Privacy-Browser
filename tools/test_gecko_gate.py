#!/usr/bin/env python3
"""Assert that a dedicated test copy with its packaged filter missing cannot browse."""
import argparse, os, subprocess, tempfile, time
from pathlib import Path
from e2e_desktop import site
from stage_gecko import stage,layout
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('source',type=Path);a=p.parse_args()
    with tempfile.TemporaryDirectory() as tmp, site() as (url,hits,cv):
        work=Path(tmp);engine=stage(a.source,work/'engine');rel,bin=layout(engine)
        filterdir=engine/rel/'privacy-filter';filterdir.rename(work/'withheld-filter')
        profile=work/'profile';profile.mkdir()
        proc=subprocess.Popen([str(engine/bin),'-headless','-no-remote','-profile',str(profile),'-private-window',url],env={**os.environ,'MOZ_CRASHREPORTER_DISABLE':'1'})
        try:
            stop=time.monotonic()+6
            while time.monotonic()<stop:
                if proc.poll() is not None:raise RuntimeError('Missing live browser for negative control')
                time.sleep(.1)
            if hits or (profile/'privacy-filter.ready').exists():raise RuntimeError('Unconfirmed filter allowed a request')
            print('Live Gecko process, missing built-in filter: no request at fixture and no readiness receipt.')
        finally:
            proc.terminate()
            try:proc.wait(timeout=8)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
