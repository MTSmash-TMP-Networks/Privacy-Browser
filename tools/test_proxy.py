#!/usr/bin/env python3
"""Two loopback SOCKS5 relays, a real document per exit and a dead-exit negative control."""
import argparse,contextlib,json,os,select,socket,socketserver,struct,subprocess,sys,tempfile,threading
from pathlib import Path
from build import stage_chromium
from functional_site import shop
class Socks(socketserver.ThreadingTCPServer):
    allow_reuse_address=True
    daemon_threads=True
@contextlib.contextmanager
def relay(connect):
    hits=[]
    class Handler(socketserver.StreamRequestHandler):
        def handle(self):
            try:
                version,n=self.rfile.read(2);assert version==5 and 0 in self.rfile.read(n)
                self.wfile.write(b'\x05\x00')
                version,cmd,zero,kind=self.rfile.read(4);assert (version,cmd,zero)==(5,1,0)
                if kind==3:host=self.rfile.read(self.rfile.read(1)[0]).decode('ascii')
                elif kind==1:host=socket.inet_ntop(socket.AF_INET,self.rfile.read(4))
                elif kind==4:host=socket.inet_ntop(socket.AF_INET6,self.rfile.read(16))
                else:return
                port=struct.unpack('!H',self.rfile.read(2))[0];hits.append((host,port))
                with connect(host,port) as upstream:
                    self.wfile.write(b'\x05\x00\x00\x01\x00\x00\x00\x00\x00\x00')
                    while True:
                        readable,_,_=select.select([self.connection,upstream],[],[],25)
                        if not readable:return
                        for src in readable:
                            data=src.recv(65536)
                            if not data:return
                            (upstream if src is self.connection else self.connection).sendall(data)
            except (ValueError,AssertionError,IndexError,struct.error,OSError):pass
    with Socks(('127.0.0.1',0),Handler) as server:
        worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
        try:yield 'socks5://127.0.0.1:'+str(server.server_address[1]),hits
        finally:server.shutdown();worker.join()
def drive(binary,script,args=None,env=None,product_asar=None):
    with tempfile.TemporaryDirectory() as tmp:
        app=stage_chromium(Path(tmp)/'app')
        meta=app/'package.json';j=json.loads(meta.read_text());j['main']='drive.cjs';meta.write_text(json.dumps(j))
        (app/'drive.cjs').write_text("""'use strict';const {app,BrowserWindow,webContents}=require('electron');require('./main.cjs');
const assert=require('node:assert/strict');const sleep=n=>new Promise(r=>setTimeout(r,n));
async function until(fn,label){for(let i=0;i<180;i++){const v=await fn();if(v)return v;await sleep(100)}throw Error(label)}
(async()=>{await app.whenReady();const win=await until(()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html')&&!w.webContents.isLoading()),'shell');
const cmd=(a,x=null)=>win.webContents.executeJavaScript('window.browserUI.run('+JSON.stringify(a)+','+JSON.stringify(x)+')');
"""+script+"\napp.quit()})().catch(e=>{console.error(e);app.exit(1)});")
        if product_asar:
            entry=app/'drive.cjs'
            entry.write_text(entry.read_text().replace("require('./main.cjs')", 'require('+json.dumps(str(product_asar.resolve()/'main.cjs'))+')', 1))
        default_args=['--ozone-platform=headless'] if sys.platform.startswith('linux') and not (env if env is not None else os.environ).get('DISPLAY') else []
        subprocess.run([str(binary),*(args if args is not None else default_args),str(app)],check=True,timeout=105,env=env)
def check(binary):
    with shop() as (url,hits,_,_cv):
        port=int(url.split(':')[-1].split('/')[0])
        def connect(host,p):
            if host!='service.private.test' or p!=port:raise ValueError('Local fixture only')
            return socket.create_connection(('127.0.0.1',p),3)
        with relay(connect) as (first,one),relay(connect) as (second,two),socket.socket() as dead:
            dead.bind(('127.0.0.1',0));unreachable='socks5://127.0.0.1:'+str(dead.getsockname()[1])
            remote='http://service.private.test:'+str(port)
            params=json.dumps([first,second,unreachable,remote,url])
            script="""const [one,two,dead,url,local]=PARAM;
assert.ok(await cmd('save',{proxies:one+'\\n'+two}));
for(const [index,route] of [one,two].entries()){
 assert.equal((await cmd('snapshot')).route,route);
 const target=url+'/fresh?exit='+index;await cmd('go',target);
 await until(async()=>{const w=webContents.getAllWebContents().find(w=>w.getURL()===target&&!w.isLoading());return w&&await w.executeJavaScript('document.title')==='New identity';},'relay navigation');
 if(index===0)await cmd('rotate');
}
assert.ok(await cmd('save',{proxies:dead}));await cmd('go',local+'no-direct');
await until(async()=>(await cmd('snapshot')).status==='failed','dead proxy did not fail');
console.log('PASS both SOCKS5 routes and unreachable exit');""".replace('PARAM',params)
            drive(binary,script)
            assert ('service.private.test',port) in one and ('service.private.test',port) in two
            assert sum(p=='/fresh' for _,p,_,_ in hits)==2
            assert not any(p=='/no-direct' for _,p,_,_ in hits)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('binary',type=Path);check(p.parse_args().binary.resolve())

