#!/usr/bin/env python3
"""Run a network-filter acceptance test with a local Firefox build and geckodriver."""
import argparse
import base64
from contextlib import contextmanager, suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from queue import Queue, Empty
import re
import secrets
import subprocess
import threading
import time
from urllib.request import Request, ProxyHandler, build_opener

PIXEL=base64.b64decode('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==')
ROOT=Path(__file__).resolve().parents[1]


class FilterSite:
    def __init__(self):
        self.hits=set()
        self.lock=threading.Lock()
        self.base='/'+secrets.token_urlsafe(22)+'/'
        self.server=ThreadingHTTPServer(('127.0.0.1',0), self.handler())
        self.port=self.server.server_address[1]
        self.top=f'http://127.0.0.1:{self.port}'
        self.third=f'http://localhost:{self.port}'
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True)
    def __enter__(self): self.thread.start(); return self
    def __exit__(self,*args): self.server.shutdown(); self.server.server_close(); self.thread.join()
    def snapshot(self):
        with self.lock: return set(self.hits)

    def handler(self):
        f=self
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*args): pass
            def reply(self, status, content=b'', mime='text/plain', fields=()):
                self.send_response(status); self.send_header('Content-Type',mime)
                self.send_header('Content-Length',str(len(content))); self.send_header('Cache-Control','no-store')
                for key,value in fields: self.send_header(key,value)
                self.end_headers(); self.wfile.write(content)
            def route(self):
                origin='http://'+self.headers.get('Host','')
                if not self.path.startswith(f.base) or origin not in [f.top,f.third]: return self.reply(404)
                name=self.path[len(f.base):]; party='a' if origin==f.top else 'b'
                with f.lock: f.hits.add((party,self.command,name))
                if self.command=='PUT' and party=='a' and name in ('guarded','control-write'): return self.reply(204)
                if self.command!='GET': return self.reply(405)
                if name=='pixel.gif': return self.reply(200,PIXEL,'image/gif')
                if name=='etag': return self.reply(200,b'fixture',fields=(('ETag','"test-entity"'),))
                if name=='fixture.js': return self.reply(200,f'window.{party}Script=true'.encode(),'text/javascript')
                if party!='a' or name!='start': return self.reply(404)
                html='''<!doctype html><meta charset="utf-8"><title>Local network filter test</title><body>
<script>
const third=__THIRD__, base=__BASE__;
function load(tag,url){return new Promise(resolve=>{const el=document.createElement(tag);
  el.onload=()=>resolve(true);el.onerror=()=>resolve(false);el.src=url;document.body.append(el);});}
(async()=>{
 const [ownScript,ownImage,foreignScript,foreignImage]=await Promise.all([
   load('script','fixture.js'),load('img','pixel.gif'),load('script',third+base+'fixture.js'),load('img',third+base+'pixel.gif')]);
 const resp=await fetch('etag');const entity=(await resp.text())==='fixture' && resp.headers.get('ETag')===null;
 const write=(await fetch('control-write',{method:'PUT'})).ok;
 let blocked=false;try{await fetch('guarded',{method:'PUT',headers:{'If-Match':'"fixture"'}});}catch{blocked=true;}
 window.testResult={ownScript:ownScript && window.aScript===true,ownImage,foreignScript:!foreignScript && !window.bScript,
 foreignImage:!foreignImage,entity,write,blocked};
})().catch(()=>{window.testResult={error:true};});
</script>'''.replace('__THIRD__',json.dumps(f.third)).replace('__BASE__',json.dumps(f.base))
                self.reply(200,html.encode(),'text/html; charset=utf-8')
            do_GET=do_PUT=route
        return Handler


def verdict(result,hits):
    keys={'ownScript','ownImage','foreignScript','foreignImage','entity','write','blocked'}
    if not isinstance(result,dict) or set(result)!=keys or any(v is not True for v in result.values()): return False
    positive={('a','GET','fixture.js'),('a','GET','pixel.gif'),('a','GET','etag'),('a','PUT','control-write')}
    negative={('b','GET','fixture.js'),('b','GET','pixel.gif'),('a','PUT','guarded')}
    return positive<=hits and negative.isdisjoint(hits)


@contextmanager
def driver_service(driver):
    p=subprocess.Popen([str(driver),'--host','127.0.0.1','--port','0','--log','info'],
                       stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,errors='replace')
    ports=Queue(maxsize=1)
    def collect():
        for line in p.stdout:
            match=re.search(r'Listening on 127\.0\.0\.1:(\d+)',line)
            if match and ports.empty(): ports.put(int(match.group(1)))
    reader=threading.Thread(target=collect,daemon=True); reader.start()
    try:
        try: port=ports.get(timeout=15)
        except Empty as e: raise RuntimeError('Local geckodriver did not announce a listening port.') from e
        if not 0<port<65536: raise RuntimeError('Invalid WebDriver port.')
        yield f'http://127.0.0.1:{port}'
    finally:
        if p.poll() is None:
            p.terminate()
            try: p.wait(timeout=8)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
        reader.join(timeout=3); p.stdout.close()


def run(driver, firefox, xpi):
    # Loopback WebDriver requests never use the host's configured HTTP proxy.
    opener=build_opener(ProxyHandler({}))
    with FilterSite() as site, driver_service(driver) as address:
        def rpc(method, route, payload=None):
            data=None if payload is None else json.dumps(payload).encode()
            req=Request(address+route,data=data,method=method,headers={'Content-Type':'application/json'})
            with opener.open(req,timeout=45) as resp: return json.load(resp)['value']
        session=rpc('POST','/session',{'capabilities':{'alwaysMatch':{'browserName':'firefox',
                'moz:firefoxOptions':{'binary':str(firefox),'args':['-headless','-private']}}}})
        base='/session/'+session['sessionId']
        try:
            addon=base64.b64encode(xpi.read_bytes()).decode('ascii')
            addon_id=rpc('POST',base+'/moz/addon/install',{'addon':addon,'temporary':True})
            if addon_id!='policy-lab@privacy.invalid': raise RuntimeError('Unexpected add-on ID.')
            rpc('POST',base+'/url',{'url':site.top+site.base+'start'})
            deadline=time.monotonic()+20
            result=None
            while time.monotonic()<deadline and result is None:
                result=rpc('POST',base+'/execute/sync',{'script':'return window.testResult || null','args':[]})
                if result is None: time.sleep(.15)
            if not verdict(result,site.snapshot()): raise RuntimeError('Filter or positive control failed. Site result: '+str(result)+'; local requests: '+str(sorted(site.snapshot())))
            print('PASS: first-party controls, third-party scripts/images, ETag removal and safe conditional-write rejection.')
        finally:
            with suppress(OSError,ValueError): rpc('DELETE',base)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('firefox',type=Path);p.add_argument('geckodriver',type=Path);p.add_argument('--xpi',type=Path,default=ROOT/'out/privacy-filter-dev.xpi')
    a=p.parse_args();run(a.geckodriver.resolve(strict=True),a.firefox.resolve(strict=True),a.xpi.resolve(strict=True))
