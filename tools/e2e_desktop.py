#!/usr/bin/env python3
"""Drive the actual app with a two-site checkout, cookies, a CDN, media gates and native web APIs."""
import argparse,contextlib,json,os,subprocess,sys,tempfile,time,threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from functional_site import shop,verified
from build import ROOT,stage_chromium
sys.path.insert(0,str(ROOT/'desktop'))
from start import run
@contextlib.contextmanager
def site():
    # Small positive-control endpoint used for the startup interlock negative test.
    with shop() as (url,hits,_result,cv):yield url,hits,cv
def check(engine,binary):
    with shop() as (url,hits,result,cv):
        if engine=='gecko':
            def ready(proc,profile): print('Gecko shop:',verified(hits,result,cv),flush=True)
            run(binary,url,headless=True,ready_callback=ready)
        else:
            with tempfile.TemporaryDirectory() as tmp:
                stage=stage_chromium(Path(tmp)/'app')
                package=stage/'package.json';meta=json.loads(package.read_text());meta['main']='test-entry.cjs';package.write_text(json.dumps(meta),encoding='utf-8')
                (stage/'test-entry.cjs').write_text((ROOT/'tests/chromium-ui-probe.cjs').read_text(encoding='utf-8').replace('FIXTURE_URL',json.dumps(url)),encoding='utf-8')
                args=['--ozone-platform=headless'] if sys.platform.startswith('linux') and not os.getenv('DISPLAY') else []
                # GUI executables on Windows may not expose JavaScript console output.
                # Read the temporary fixture log on all outcomes, without logging real profiles.
                env={k:v for k,v in os.environ.items() if not k.startswith(('ELECTRON_','CHROME_','NODE_','DYLD_')) and k not in ('LD_PRELOAD','SSLKEYLOGFILE','LD_LIBRARY_PATH')}
                try:
                    subprocess.run([str(binary),*args,str(stage)],timeout=90,check=True,env=env)
                finally:
                    log=stage/'qa-probe.log'
                    if log.is_file():print(log.read_text(encoding='utf-8',errors='replace')[-16000:],flush=True)
                    else:print('Chromium probe did not reach its JS entry point',flush=True)
                print('Chromium shop:',verified(hits,result,cv,chromium=True),flush=True)
                parent=Path((stage/'qa-session.txt').read_text()).parent
                for _ in range(100):
                    if not parent.exists():break
                    time.sleep(.1)
                assert not parent.exists(),'Ephemeral session directory still exists'
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('engine',choices=['chromium','gecko']);p.add_argument('runtime',type=Path)
    a=p.parse_args();check(a.engine,a.runtime.resolve(strict=True))

