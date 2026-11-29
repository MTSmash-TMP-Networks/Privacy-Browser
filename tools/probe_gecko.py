#!/usr/bin/env python3
"""Local capability-exposure acceptance probe. Never opens an audio device."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import threading

SURFACES = {
    'audioContext': "'AudioContext' in globalThis || 'webkitAudioContext' in globalThis",
    'offlineAudio': "'OfflineAudioContext' in globalThis || 'webkitOfflineAudioContext' in globalThis",
    'microphone': "typeof navigator.mediaDevices?.getUserMedia === 'function'",
    'legacyMicrophone': "typeof navigator.mozGetUserMedia === 'function' || typeof navigator.webkitGetUserMedia === 'function' || typeof navigator.getUserMedia === 'function'",
    'displayCapture': "typeof navigator.mediaDevices?.getDisplayMedia === 'function'",
    'rtc': "'RTCPeerConnection' in globalThis || 'webkitRTCPeerConnection' in globalThis || 'mozRTCPeerConnection' in globalThis",
    'speech': "'SpeechRecognition' in globalThis || 'webkitSpeechRecognition' in globalThis",
}
CONTEXTS = ('top','frame','worker')


def result_valid(data):
    return isinstance(data,dict) and set(data)==set(CONTEXTS) and all(
        isinstance(row,dict) and set(row)=={'secure',*SURFACES} and
        all(type(v) is bool for v in row.values()) for row in data.values())


class Fixture:
    def __init__(self):
        self.token = secrets.token_urlsafe(24)
        self.done = threading.Event()
        self.result = None
        self.server = ThreadingHTTPServer(('127.0.0.1',0), self.handler())
        self.thread = threading.Thread(target=self.server.serve_forever,daemon=True)
        port = self.server.server_address[1]
        self.top = f'http://127.0.0.1:{port}'
        self.child = f'http://localhost:{port}'
        self.base = '/' + self.token + '/'

    def __enter__(self): self.thread.start(); return self
    def __exit__(self, *args): self.server.shutdown(); self.server.server_close(); self.thread.join()

    def handler(self):
        fixture = self
        probe = '({secure:isSecureContext,' + ','.join(f'{key}:({expr})' for key,expr in SURFACES.items()) + '})'
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def reply(self, code, content=b'', kind='text/plain; charset=utf-8'):
                self.send_response(code); self.send_header('Content-Type',kind)
                self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(content)))
                self.end_headers(); self.wfile.write(content)
            def do_GET(self):
                host = 'http://' + self.headers.get('Host','')
                route = self.path.removeprefix(fixture.base) if self.path.startswith(fixture.base) else None
                if route == 'worker.js' and host == fixture.top:
                    return self.reply(200,('postMessage('+probe+');').encode(),'text/javascript')
                if route == 'frame' and host == fixture.child:
                    body = '<!doctype html><script>parent.postMessage('+probe+','+json.dumps(fixture.top)+');</script>'
                elif route == 'start' and host == fixture.top:
                    js = '''
                    const childOrigin=CHILD, result={top:PROBE};
                    const frame=document.createElement('iframe');
                    const worker=new Worker('worker.js');
                    let sent=false;
                    function report(){if(!sent && result.frame && result.worker){sent=true;fetch('report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(result)});}}
                    worker.onmessage=e=>{result.worker=e.data;worker.terminate();report();};
                    window.addEventListener('message',e=>{if(e.origin===childOrigin && e.source===frame.contentWindow){result.frame=e.data;report();}});
                    frame.src=childOrigin+FRAME;document.body.append(frame);
                    '''.replace('CHILD',json.dumps(fixture.child)).replace('PROBE',probe).replace('FRAME',json.dumps(fixture.base+'frame'))
                    body = '<!doctype html><meta charset="utf-8"><title>Local policy test</title><body><script>'+js+'</script>'
                else: return self.reply(404)
                self.reply(200,body.encode(),'text/html; charset=utf-8')
            def do_POST(self):
                if self.path != fixture.base+'report' or self.headers.get('Origin') != fixture.top or 'http://'+self.headers.get('Host','') != fixture.top:
                    return self.reply(403)
                try:
                    n = int(self.headers.get('Content-Length','0'))
                    if not 0 < n <= 4096: return self.reply(400)
                    data = json.loads(self.rfile.read(n))
                except (ValueError,UnicodeDecodeError): return self.reply(400)
                if not result_valid(data): return self.reply(400)
                fixture.result=data; fixture.done.set(); self.reply(204)
        return Handler


def evaluate(data):
    if not result_valid(data): return ['invalid or incomplete report']
    failures=[]
    for context,row in data.items():
        if not row['secure']: failures.append(context+': insecure test context')
        failures.extend(context+': '+name for name in SURFACES if row[name])
    return failures


def main():
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('firefox',type=Path)
    parser.add_argument('--timeout',type=int,default=45)
    args=parser.parse_args(); binary=args.firefox.resolve(strict=True)
    with Fixture() as f, tempfile.TemporaryDirectory(prefix='privacy-lab-') as profile:
        env={**os.environ,'MOZ_CRASHREPORTER_DISABLE':'1'}
        cmd=[str(binary),'-headless','-no-remote','-profile',profile,'-private-window',f.top+f.base+'start']
        p=subprocess.Popen(cmd,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            if not f.done.wait(args.timeout): raise SystemExit('FAIL: incomplete report from local Gecko test; verify binary, policy, private mode and frame/worker availability.')
            failures=evaluate(f.result)
            if failures: raise SystemExit('FAIL: '+'; '.join(failures))
            print(f'PASS: {len(SURFACES)} exposure checks plus secure-context control in each of {len(CONTEXTS)} contexts.')
        finally:
            if p.poll() is None:
                p.terminate()
                try: p.wait(timeout=8)
                except subprocess.TimeoutExpired: p.kill(); p.wait()

if __name__=='__main__': main()
