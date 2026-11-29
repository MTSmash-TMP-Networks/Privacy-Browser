#!/usr/bin/env python3
"""Observe the same embedded cookie under two independent top-level sites, then return to the first."""
import argparse,json,subprocess,sys,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'desktop'))
from start import run
from test_proxy import drive
def test(engine,binary):
    reports=[];paths=[];cv=threading.Condition()
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def page(self,data):
            raw=data.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
        def do_GET(self):
            paths.append((self.headers.get('Host'),self.path));q=parse_qs(urlsplit(self.path).query);step=int(q.get('step',['0'])[0]);port=self.server.server_port
            sites=[f'http://127.0.0.1:{port}',f'http://127.0.0.2:{port}']
            embedded=f'http://localhost:{port}'
            if self.path.startswith('/frame?'):
                top=sites[step%2]
                self.page("""<script>try{const before=document.cookie,storage=localStorage.getItem('remember');
                  const mark=location.search.endsWith('0')?'A':'B';
                  document.cookie='part='+mark+'; Partitioned; Secure; SameSite=None; Path=/';
                  document.cookie='plain='+mark+'; Secure; SameSite=None; Path=/';
                  localStorage.setItem('remember',mark);parent.postMessage({before,storage,after:document.cookie},TOP)}catch(e){parent.postMessage({error:e.name+' '+e.message},TOP)}</script>""".replace('TOP',json.dumps(top)))
            elif self.path.startswith('/top?'):
                nxt=json.dumps(sites[(step+1)%2]+'/top?step='+str(step+1))
                body="""<script>addEventListener('message',async e=>{if(e.origin!==EMBED)return;
                  await fetch('/receipt',{method:'POST',body:JSON.stringify(e.data)});if(STEP<2)location.assign(NEXT);});</script>
                  <iframe src="FRAME"></iframe>""".replace('EMBED',json.dumps(embedded)).replace('STEP',str(step)).replace('NEXT',nxt).replace('FRAME',embedded+'/frame?step='+str(step))
                self.page(body)
            else:self.page('<title>Test</title>')
        def do_POST(self):
            o=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            with cv:reports.append(o);cv.notify_all()
            self.send_response(204);self.end_headers()
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as srv, ThreadingHTTPServer(('127.0.0.2',srv.server_port),Handler) as second:
        other=threading.Thread(target=second.serve_forever,daemon=True);other.start()
        t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
        url=f'http://127.0.0.1:{srv.server_port}/top?step=0'
        try:
            if engine=='gecko':
                def ready(proc,profile):
                    with cv:assert cv.wait_for(lambda:len(reports)>=3,30),(reports,paths)
                run(binary,url,headless=True,ready_callback=ready)
            else:
                drive(binary,"await cmd('go',"+json.dumps(url)+");await until(()=>webContents.getAllWebContents().some(w=>w.getURL().endsWith('step=2')&&!w.isLoading()),'partitioned return');await sleep(500);")
            assert len(reports)==3,reports
            assert [r['storage'] for r in reports]==[None,None,'A'],reports
            assert all('part=' not in r['before'] for r in reports[:2]) and 'part=A' in reports[2]['before'],reports
            assert 'part=A' in reports[0]['after'] and 'part=B' in reports[1]['after'],reports
            if engine=='chromium':assert all('plain=' not in r['after'] for r in reports),reports
            else:assert 'plain=A' in reports[2]['before'] and 'plain=' not in reports[1]['before'],reports
            print(engine,'PASS same embedded origin across A → B → A, partitioned cookies and localStorage',flush=True)
        finally:srv.shutdown();second.shutdown();t.join();other.join()
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('engine',choices=['chromium','gecko']);p.add_argument('runtime',type=Path)
    a=p.parse_args();test(a.engine,a.runtime.resolve())

