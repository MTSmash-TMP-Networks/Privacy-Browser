#!/usr/bin/env python3
"""Start a dedicated Gecko instance with an ephemeral profile and a positive filter receipt."""
import argparse
import configparser
import contextlib
import json
import os
from pathlib import Path
import re
import signal
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from stage_gecko import stage, layout

VERSION = '0.4.0'


def normalize_url(text):
    if text is None or text == 'about:blank':
        return 'about:blank'
    if not text or any(ord(c) < 33 or c.isspace() or c == '\\' for c in text):
        raise ValueError('Bitte eine vollständige Webadresse eingeben.')
    url = text if '://' in text else 'https://' + text
    p = urlsplit(url)
    if p.scheme not in ('https','http') or not p.hostname or p.username is not None or p.password is not None:
        raise ValueError('Nur HTTP(S)-Webadressen ohne Zugangsdaten sind zulässig.')
    _ = p.port
    return url


def candidate_dirs():
    if sys.platform == 'win32':
        return [Path(os.environ[key])/'Mozilla Firefox' for key in ('ProgramW6432','ProgramFiles','ProgramFiles(x86)') if key in os.environ]
    if sys.platform == 'darwin':
        return [Path('/Applications/Firefox.app')]
    return [Path(p) for p in ('/usr/lib/firefox','/usr/lib/firefox-esr','/opt/firefox','/opt/firefox-esr','/usr/lib64/firefox')]


def supported(directory):
    rel, binary = layout(directory)
    ini = configparser.ConfigParser(interpolation=None)
    ini.read(directory/rel/'application.ini',encoding='utf-8')
    version = ini.get('App','Version',fallback='')
    # Release-state floor, update alongside upstream advisories. Distributions may also backport.
    nums = re.match(r'^(\d+)\.(\d+)(?:\.(\d+))?(esr)?$', version)
    if not nums:
        raise ValueError('Unbekannte Gecko-Version: '+version)
    v = tuple(int(n or 0) for n in nums.groups()[:3])
    if not (v >= (160,0,1) or (v[0] == 153 and v >= (153,7,0))):
        raise ValueError('Aktualisiertes Firefox ab 160.0.1 oder 153.7 ESR erforderlich. Gefunden: '+version)
    return binary, version


def session_base():
    if sys.platform.startswith('linux') and Path('/dev/shm').is_dir() and os.access('/dev/shm', os.W_OK):
        return Path('/dev/shm')
    return Path(tempfile.gettempdir())


def clean_env(profile):
    env = os.environ.copy()
    for key in list(env):
        if key.startswith(('MOZ_DISABLE_','MOZ_FORCE_DISABLE','MOZ_LOG','MOZ_PROFILER','MOZ_REMOTE','MOZ_AUTOMATION','MOZ_CRASHREPORTER','XRE_')) or key in ('MOZ_GMP_PATH','MOZ_PLUGIN_PATH','DYLD_INSERT_LIBRARIES','LD_PRELOAD','LD_LIBRARY_PATH','MOZ_HEADLESS','SSLKEYLOGFILE','MARIONETTE','MOZCONFIG'):
            env.pop(key,None)
    env.update({'MOZ_CRASHREPORTER_DISABLE':'1','MOZ_NO_REMOTE':'1','MOZ_LEGACY_PROFILES':'1',
                'MOZ_APP_REMOTINGNAME':'privacy-browser','MOZ_CRASHREPORTER_NO_REPORT':'1','TMPDIR':str(profile/'tmp'),
                'TMP':str(profile/'tmp'),'TEMP':str(profile/'tmp')})
    # Redirect browser-owned auxiliary paths without changing the user's login environment.
    if sys.platform.startswith('linux'):
        for key,name in [('XDG_CACHE_HOME','cache'),('XDG_CONFIG_HOME','config'),('XDG_DATA_HOME','data'),('XDG_STATE_HOME','state')]:
            (profile/name).mkdir(mode=0o700); env[key]=str(profile/name)
    if sys.platform=='win32':
        for key,name in [('APPDATA','roaming'),('LOCALAPPDATA','local')]:
            (profile/name).mkdir();env[key]=str(profile/name)
    return env


ROTATE = 89
def proxy_routes(values):
    rows = [v for value in values for v in re.split(r'[\s,]+', value.strip()) if v]
    if len(rows) > 16: raise ValueError('Maximal 16 SOCKS5-Ausgänge.')
    routes = []
    for row in rows:
        u=urlsplit(row)
        if (u.scheme != 'socks5' or not u.hostname or not u.port or u.username is not None or
                u.password is not None or u.path not in ('','/') or u.query or u.fragment or '%' in row or '\\' in row):
            raise ValueError('SOCKS5-Adresse mit Host und Port erforderlich.')
        pair=(u.hostname,u.port)
        if pair not in routes: routes.append(pair)
    return routes

def run(source, url=None, headless=False, ready_callback=None, timeout=55, proxy=None):
    url=normalize_url(url)
    binary, version = supported(source)
    rel,_=layout(source)
    bundled=(ROOT/'runtime').is_dir() and source.resolve()==(ROOT/'runtime').resolve()
    if sys.platform=='darwin' and not bundled:
        raise ValueError('Für Gecko auf macOS zuerst das native Bundle bauen. Der alternative Chromium-Start benutzt Electron.app unverändert.')
    with contextlib.ExitStack() as scope:
        if not bundled:
            work=Path(scope.enter_context(tempfile.TemporaryDirectory(prefix='privacy-engine-')))
            engine=stage(source,work/'firefox')
        else:
            engine=source
        for file in ('distribution/policies.json','defaults/pref/zz-privacy.js','privacy-browser.cfg','privacy-filter/manifest.json'):
            if not (engine/rel/file).is_file():
                raise ValueError('Produktkonfiguration unvollständig: '+file)
        root=Path(scope.enter_context(tempfile.TemporaryDirectory(prefix='privacy-session-',dir=session_base())))
        profile=root/'profile'; profile.mkdir(mode=0o700); (root/'tmp').mkdir(mode=0o700)
        prefs={'network.proxy.type':1,'network.proxy.http':'127.0.0.1','network.proxy.http_port':9,
               'network.proxy.ssl':'127.0.0.1','network.proxy.ssl_port':9,'network.proxy.no_proxies_on':'',
               'network.proxy.allow_hijacking_localhost':True, 'network.proxy.failover_direct':False,
               'browser.startup.firstrunSkipsHomepage':True,'browser.aboutwelcome.enabled':False,
               'browser.shell.checkDefaultBrowser':False,'toolkit.telemetry.reportingpolicy.firstRun':False,
               'browser.sessionstore.resume_from_crash':False}
        if proxy:
            prefs.update({'privacybrowser.proxy.active': True,'privacybrowser.proxy.host':proxy[0],'privacybrowser.proxy.port':proxy[1]})
        (profile/'user.js').write_text(''.join(f'user_pref({json.dumps(k)}, {json.dumps(v)});\n' for k,v in prefs.items()),encoding='utf-8')
        if url!='about:blank':
            (profile/'initial-url.txt').write_text(url,encoding='utf-8')
        env=clean_env(root)
        # In particular, no URL from the CLI is handed to an uninitialized browser.
        args=[str(engine/binary),'-no-remote','-new-instance','-profile',str(profile)]
        if headless: args.append('-headless')
        args.extend(['-private-window','about:blank'])
        proc=subprocess.Popen(args,env=env,stdin=subprocess.DEVNULL)
        try:
            receipt=profile/'privacy-filter.ready'
            end=time.monotonic()+timeout
            while proc.poll() is None and time.monotonic()<end and not receipt.is_file():
                time.sleep(.1)
            if not receipt.is_file():
                raise RuntimeError('Der Browser hat den aktiven Schutzfilter nicht bestätigt. Start abgebrochen.')
            if ready_callback:
                return ready_callback(proc,profile)
            while proc.poll() is None:
                if (profile/'privacy-identity.rotate').is_file(): return ROTATE
                time.sleep(.15)
            return proc.returncode
        finally:
            if proc.poll() is None:
                proc.terminate()
                try: proc.wait(timeout=8)
                except subprocess.TimeoutExpired: proc.kill(); proc.wait()


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--version',action='version',version=VERSION)
    p.add_argument('--firefox',type=Path,help='Unverändertes, entpacktes Firefox-Programmverzeichnis')
    p.add_argument('--proxy',action='append',default=[],help='SOCKS5-Ausgang, mehrfach möglich')
    p.add_argument('url',nargs='?');a=p.parse_args()
    sources=[a.firefox] if a.firefox else [ROOT/'runtime',*candidate_dirs()]
    source=next((s for s in sources if s and s.is_dir() and any((s/i).is_file() for i in ('application.ini','Contents/Resources/application.ini'))),None)
    if not source: raise ValueError('Keine unterstützte Firefox-Installation gefunden. Ein entpacktes Firefox-Programmverzeichnis mit --firefox übergeben.')
    if hasattr(signal,'SIGTERM'):
        signal.signal(signal.SIGTERM,lambda *_: sys.exit(143))
    exits=proxy_routes(a.proxy or [os.environ.get('PRIVACY_BROWSER_PROXIES','')]); index=0
    url=a.url
    while True:
        status=run(source.resolve(),url,proxy=exits[index%len(exits)] if exits else None)
        if status!=ROTATE: return status
        index+=1;url=None

if __name__=='__main__':
    try: sys.exit(main())
    except (ValueError,RuntimeError,OSError) as error:
        if sys.stderr: print(str(error),file=sys.stderr)
        if not sys.stderr or not sys.stderr.isatty():
            try:
                import tkinter as tk
                from tkinter.messagebox import showerror
                window=tk.Tk();window.withdraw();showerror('Privacy Browser',str(error));window.destroy()
            except Exception: pass
        sys.exit(1)
