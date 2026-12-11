#!/usr/bin/env python3
"""Drive the actual app with a two-site checkout, cookies, a CDN, media gates and native web APIs."""
import argparse,contextlib,json,os,subprocess,sys,tempfile,time,threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from functional_site import shop,verified,verify_redirect_requests
from build import ROOT,stage_chromium
sys.path.insert(0,str(ROOT/'desktop'))
from start import run
@contextlib.contextmanager
def temporary_stage():
    # Windows holds a running executable open until its native cleanup helper
    # exits. This can briefly outlive the tested browser process, particularly
    # after an assertion failure. Retry real removal; never ignore a primary
    # browser-test failure or mark a failed run successful.
    tmp=tempfile.TemporaryDirectory()
    try:
        yield tmp.name
    finally:
        primary=sys.exc_info()[0] is not None
        deadline=time.monotonic()+20
        while True:
            try:
                tmp.cleanup()
                break
            except OSError as exc:
                retry=os.name=='nt' and getattr(exc,'winerror',None) in (5,32,33,145)
                if not retry or time.monotonic()>=deadline:
                    if not primary:raise
                    print('Additional test staging cleanup failure:',exc,flush=True)
                    break
                time.sleep(.25)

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
            with temporary_stage() as tmp:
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
                    with cv:
                        trace=[(host,route) for host,route,_,_ in hits if route.startswith(('/verify-','/verify.','/download-'))]
                    print('Local redirect fixture requests:',trace,flush=True)
                    session_file=stage/'qa-session.txt'
                    if session_file.is_file():
                        session_root=Path(session_file.read_text()).parent
                        deadline=time.monotonic()+16
                        while session_root.exists() and time.monotonic()<deadline:
                            time.sleep(.1)
                        print('Ephemeral test session removed:',not session_root.exists(),flush=True)
                print('Chromium shop:',verified(hits,result,cv,chromium=True),flush=True)
                with cv:
                    requests=list(hits)
                counts=verify_redirect_requests(requests)
                print('PASS single Verify navigation, single attachment, stylesheet requested and noreferrer respected:',counts,flush=True)
                parent=Path((stage/'qa-session.txt').read_text()).parent
                assert not parent.exists(),'Ephemeral session directory still exists'
                # Exercise the actual native app across fresh OS processes.
                # All test credentials and vault data stay in this temporary
                # stage, never the operator's installed profile.
                meta['main']='session-restart-entry.cjs'
                package.write_text(json.dumps(meta),encoding='utf-8')
                (stage/'session-restart-entry.cjs').write_text((ROOT/'tests/chromium-session-restart-probe.cjs').read_text(encoding='utf-8'),encoding='utf-8')
                restart_log=stage/'qa-restart.log'
                try:
                    for phase in range(3):
                        (stage/'qa-restart-phase.txt').write_text(str(phase),encoding='ascii')
                        subprocess.run([str(binary),*args,str(stage)],timeout=60,check=True,env=env)
                        session_root=Path((stage/'qa-restart-session.txt').read_text()).parent
                        deadline=time.monotonic()+16
                        while session_root.exists() and time.monotonic()<deadline:
                            time.sleep(.1)
                        assert not session_root.exists(),'Restart probe ephemeral session still exists'
                    assert 'PASS native process restart after application quit and window close' in restart_log.read_text(encoding='utf-8')
                finally:
                    if restart_log.is_file():print(restart_log.read_text(encoding='utf-8',errors='replace')[-10000:],flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('engine',choices=['chromium','gecko']);p.add_argument('runtime',type=Path)
    a=p.parse_args();check(a.engine,a.runtime.resolve(strict=True))

