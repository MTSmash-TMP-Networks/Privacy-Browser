#!/usr/bin/env python3
"""Activate the native browser menu command in a temporary copy and require the privileged reset receipt."""
import argparse,sys,time
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'desktop'))
import start
def check(source):
    prepare=start.stage
    def instrument(src,destination):
        engine=prepare(src,destination);rel,_=start.layout(engine)
        cfg=engine/rel/'privacy-browser.cfg'
        # Native QA driver only. Web content has no access to the browser chrome document.
        code=cfg.read_text().replace('    navigated = true;', '''    navigated = true;
    const window = wm.getMostRecentWindow('navigator:browser');
    const entry=window.document.getElementById('privacy-identity-command');
    if(entry) entry.dispatchEvent(new window.Event('command'));''')
        cfg.write_text(code)
        return engine
    def verify(proc,profile):
        deadline=time.monotonic()+15
        while time.monotonic()<deadline and proc.poll() is None:
            if (profile/'privacy-identity.rotate').is_file():
                print('PASS native Gecko Tools menu identity action reached its privileged launcher');return
            time.sleep(.1)
        raise RuntimeError('No authenticated identity reset')
    with patch.object(start,'stage',instrument):start.run(source,headless=True,ready_callback=verify)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('firefox',type=Path);check(p.parse_args().firefox.resolve())

