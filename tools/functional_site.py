"""A self-contained two-site shop. All requests stay on the test machine."""
import base64,contextlib,hashlib,json,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
GIF=base64.b64decode('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==')
FONT=base64.b64decode('d09GRgABAAAAAAJAAAoAAAAAAmwAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAABPUy8yAAABZAAAACMAAABgQThBeWNtYXAAAAGQAAAAKQAAADQADACUZ2x5ZgAAAcQAAAAYAAAAGKFvUqdoZWFkAAAA9AAAADYAAAA2Lvm9EGhoZWEAAAEsAAAAIAAAACQEsgGSaG10eAAAAYgAAAAGAAAABgH0AABsb2NhAAABvAAAAAYAAAAGAAwAAG1heHAAAAFMAAAAFgAAACAABAAFbmFtZQAAAdwAAABSAAAAYA0Gh3Zwb3N0AAACMAAAAA8AAAAmACgAAAABAAAAAQAAWnTnQV8PPPUAAwPoAAAAAOcpvNMAAAAA5ym80wAAAAABkAKKAAAAAwACAAAAAAAAeJxjYGRgYFb4b8HAwPiFgYEhhXECA1AEBTACAFO5A0h4nGNgZGBgYGJgZgDRIBYaAAAA+QAKAAB4nGNgZvzCOIGBlYGFgTBgRObYAwGQcgRCXECBgQEAxOEDMgAB9AAAAAAAAHicY2BgYGJgYGAGYhEgyQimWRgUgDQLEIL4jv//Q8j/B8B8BgBSlwadAAAAAAAAAAAMAAAAAQAAAAABkAKKAAIAADETE+aqAor9dgB4nCWIuw3AIBQDD4KE0mSCFEyRAZgAIRagQDRUfPbPIzlL9smA4UGxUdivN1rccqDMKc8l+V2L3cG7VMaMpa6WOwGPI1EYTKJsZdHI9BcmxgsIAAB4nGNgYsAPQPIqAACeACkA')
# Small valid, self-contained PDF fixture; no third-party content.
def pdf_fixture():
    stream=b'BT /F1 24 Tf 35 120 Td (Privacy Browser PDF fixture) Tj ET\n'
    objects=[b'<< /Type /Catalog /Pages 2 0 R >>',
             b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
             b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
             b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
             b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'endstream']
    pdf=bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    offsets=[0]
    for i,obj in enumerate(objects,1):
        offsets.append(len(pdf))
        pdf.extend(str(i).encode()+b' 0 obj\n'+obj+b'\nendobj\n')
    xref=len(pdf)
    pdf.extend(b'xref\n0 6\n0000000000 65535 f \n')
    for offset in offsets[1:]:
        pdf.extend(f'{offset:010d} 00000 n \n'.encode())
    pdf.extend(b'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+str(xref).encode()+b'\n%%EOF\n')
    return bytes(pdf)

@contextlib.contextmanager
def shop():
    hits=[];result=[];cv=threading.Condition()
    loading_gates={key:threading.Event() for key in ('tab','detached')}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def reply(self,data=b'',mime='text/html',headers=(),status=200):
            if isinstance(data,str):data=data.encode()
            self.send_response(status)
            self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)))
            for k,v in headers:self.send_header(k,v)
            self.end_headers()
            if data:self.wfile.write(data)
        def record(self,data=b''):
            path=urlsplit(self.path).path
            with cv:hits.append((self.headers['Host'],path,dict(self.headers.items()),data));cv.notify_all()
            return path
        def do_GET(self):
            p=self.record();port=self.server.server_port;a=f'http://127.0.0.1:{port}';b=f'http://localhost:{port}'
            cors=[('Access-Control-Allow-Origin','*')]
            if p=='/':
                self.reply('''<!doctype html><meta charset=utf-8><title>Testshop</title>
                <link rel=stylesheet href="CDN/style.css"><img src="CDN/image.gif"><img src="CDN/tracking-pixel.gif">
                <script src="CDN/app.js"></script><iframe id=embedded src="CDN/embed"></iframe>
                <form action="CDN/checkout" method=post><input name=cart value=lamp></form>'''.replace('CDN',b),
                headers=[('Set-Cookie','login=shop; HttpOnly; SameSite=Lax; Path=/')])
            elif p=='/app.js':self.reply(SCRIPT.replace('CDN',b), 'text/javascript',cors)
            elif p=='/style.css':self.reply('body { --shop-ready: yes; }','text/css',cors)
            elif p=='/font.woff':self.reply(FONT,'font/woff',cors)
            elif p=='/loading-fixture' and urlsplit(self.path).query in loading_gates:
                key=urlsplit(self.path).query
                self.reply('<!doctype html><title>Loading indicator fixture</title><link rel="icon" type="image/gif" href="/site-icon.gif"><img src="/loading-hold.gif?'+key+'">')
            elif p=='/loading-hold.gif' and urlsplit(self.path).query in loading_gates:
                loading_gates[urlsplit(self.path).query].wait(15)
                try:self.reply(GIF,'image/gif',cors)
                except (BrokenPipeError,ConnectionResetError):pass
            elif p=='/loading-release' and urlsplit(self.path).query in loading_gates:
                loading_gates[urlsplit(self.path).query].set()
                self.reply(status=204)
            elif p.endswith('.gif'):self.reply(GIF,'image/gif',cors)
            elif p=='/ws' and self.headers.get('Upgrade','').lower()=='websocket':
                key=hashlib.sha1((self.headers['Sec-WebSocket-Key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()
                self.protocol_version='HTTP/1.1';self.send_response_only(101)
                self.send_header('Upgrade','websocket');self.send_header('Connection','Upgrade')
                self.send_header('Sec-WebSocket-Accept',base64.b64encode(key).decode());self.end_headers()
                self.wfile.write(bytes([129,2])+b'OK');self.wfile.flush()
                # Complete the close handshake. Some clients discard application frames after an abrupt TCP FIN.
                self.connection.settimeout(4)
                try:
                    first=self.rfile.read(2)
                    if first and first[0]&15==8:
                        read=first[1]&127; mask=self.rfile.read(4) if first[1]&128 else b''
                        payload=self.rfile.read(read)
                        if mask:payload=bytes(x^mask[i%4] for i,x in enumerate(payload))
                        self.wfile.write(bytes([136,len(payload)])+payload);self.wfile.flush()
                except OSError:pass
                self.close_connection=True
            elif p=='/worker.js':self.reply('onmessage=()=>postMessage({ok:42,cpu:navigator.hardwareConcurrency})','text/javascript')
            elif p=='/cart':self.reply('cart-ready','text/plain',[('ETag','"stock"')])
            elif p=='/embed':self.reply('<script>document.cookie="third=plain; SameSite=None; Secure";document.cookie="part=embed; Partitioned; SameSite=None; Secure";parent.postMessage({ok:true,jar:document.cookie},"'+a+'")</script>')
            elif p=='/popup':self.reply('<title>Payment return</title><script>if(opener)opener.postMessage("payment-complete","'+a+'")</script>')
            elif p=='/end':self.reply('<title>Order complete</title><p>Order complete</p>')
            elif p in ('/spa-reload','/spa-route'):
                self.reply('''<!doctype html><meta charset=utf-8><title>SPA reload fixture</title><main id="state">starting</main><script>
                const n=Number(sessionStorage.getItem('pb-spa-loads')||0)+1;
                sessionStorage.setItem('pb-spa-loads',String(n));
                fetch('/spa-data').then(r=>r.json()).then(data=>{
                  document.getElementById('state').textContent=JSON.stringify({n,route:location.pathname+location.search+location.hash,ready:data.ready});
                });</script>''')
            elif p=='/spa-data':self.reply('{"ready":true}','application/json')
            elif p=='/fresh':self.reply('<title>New identity</title><link rel="icon" type="image/gif" href="/site-icon.gif">')
            elif p=='/pdf-document':self.reply(pdf_fixture(),'application/pdf',[('Content-Disposition','inline; filename="fixture.pdf"')])
            elif p=='/pdf-attachment':self.reply(pdf_fixture(),'application/pdf',[('Content-Disposition','attachment; filename="fixture.pdf"')])
            # Model a first-use external Verify link with a process boundary,
            # no opener and a redirect before the destination document.
            elif p=='/verify-start':self.reply('<!doctype html><title>Verify start</title><a id="verify" target="_blank" rel="noopener" href="'+b+'/verify-hop">Verify</a><a id="verify-download" target="_blank" rel="noopener noreferrer" href="'+b+'/verify-download-hop">Download</a>')
            elif p=='/verify-hop':self.reply(headers=[('Location',b+'/verify-doc')],status=302)
            elif p=='/verify-download-hop':self.reply(headers=[('Location',a+'/verify-download-file')],status=302)
            elif p=='/verify-download-file':self.reply(b'Privacy Browser download fixture\n','application/octet-stream',[('Content-Disposition','attachment; filename="pb-fixture.txt"'),('ETag','"fixture"')])
            elif p=='/verify-doc':self.reply('<!doctype html><title>Verify guide</title><link rel="stylesheet" href="/verify.css"><h1>Verify your ISO image</h1><script>document.documentElement.dataset.ready="yes"</script>',headers=[('Cross-Origin-Opener-Policy','same-origin')])
            elif p=='/verify.css':self.reply('h1 { --verify-loaded: yes; }','text/css')
            elif p=='/html-analysis':self.reply('<!doctype html><html lang="de"><head><title>HTML fixture</title><meta name="description" content="Local HTML analysis"></head><body><main><h1>Fixture heading</h1><a href="/link?secret=omit-me#hidden">A link</a><img src="/image.gif"><form method="post" action="/account?secret=omit-me"><input type="password" value="omit-me-password"><input type="hidden" value="omit-me-hidden"></form><p class="match">Text</p></main></body></html>')
            elif p=='/scraper-collection':self.reply('<!doctype html><title>Dynamic gallery fixture</title><main><img id="photo" src="/photo-a.gif"><img src="/private.gif?token=omit-secret"><div hidden><img src="/hidden.gif"></div></main>')
            elif p=='/download-redirect':self.reply(headers=[('Location',b+'/download-hop')],status=302)
            elif p=='/download-hop':self.reply(headers=[('Location',a+'/download-file')],status=302)
            elif p=='/download-file':self.reply(b'Privacy Browser download fixture\n','application/octet-stream',[('Content-Disposition','attachment; filename="pb-fixture.txt"'),('ETag','"fixture"'),('Last-Modified','Wed, 21 Oct 2015 07:28:00 GMT')])
            else:self.reply(status=404)
        def do_PUT(self):
            data=self.rfile.read(int(self.headers.get('Content-Length','0')));p=self.record(data)
            self.reply('accepted','text/plain',status=200 if p=='/cart' and self.headers.get('If-Match')=='"stock"' else 412)
        def do_POST(self):
            body=self.rfile.read(int(self.headers.get('Content-Length','0')));p=self.record(body)
            if p=='/report':
                with cv:result.append(json.loads(body));cv.notify_all()
                self.reply(status=204)
            elif p=='/checkout':self.reply(headers=[('Location','/end')],status=303)
            else:self.reply(status=404)
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler);t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
    try:yield f'http://127.0.0.1:{server.server_port}/',hits,result,cv
    finally:server.shutdown();server.server_close();t.join()
SCRIPT="""
const embedded=new Promise(resolve=>addEventListener('message',e=>{if(e.origin==='CDN'&&e.data.ok)resolve(e.data.jar)}));
addEventListener('load',async()=>{
 const r={};try{
 r.script=true;r.css=getComputedStyle(document.body).getPropertyValue('--shop-ready').trim()==='yes';
 const face=await new FontFace('PBfixture','url(CDN/font.woff)').load();document.fonts.add(face);r.font=face.status==='loaded';
 r.image=Boolean(document.images[0].naturalWidth);
 const v=await fetch('/cart');r.etag=v.headers.get('ETag');r.cart=(await v.text())==='cart-ready';
 r.conditional=(await fetch('/cart',{method:'PUT',headers:{'If-Match':r.etag},body:'1'})).ok;
 localStorage.setItem('cart','lamp');r.storage=localStorage.getItem('cart')==='lamp';
 r.db=await new Promise((res,rej)=>{const o=indexedDB.open('shop');o.onsuccess=()=>{o.result.close();res(true)};o.onerror=()=>rej(o.error)});
 const w=new Worker('/worker.js');const ok=await new Promise((res,rej)=>{w.onmessage=e=>res(e.data);w.onerror=()=>rej(Error('worker'));w.postMessage(1)});w.terminate();r.worker=ok.ok===42;r.workerCPU=ok.cpu;r.cpu=navigator.hardwareConcurrency;
 r.ws=await new Promise((res,rej)=>{const sock=new WebSocket(location.origin.replace('http','ws')+'/ws');sock.onmessage=e=>{res(e.data==='OK');sock.close()};sock.onerror=()=>rej(Error('websocket'))});
 r.jar=await embedded;r.rtc=typeof RTCPeerConnection;r.audio=typeof AudioContext;
 try{if(!navigator.mediaDevices?.getUserMedia) r.mic=false;else{const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getTracks().forEach(t=>t.stop());r.mic=true}}catch(e){r.mic=false}
 }catch(e){r.error=String(e)}
 await fetch('/report',{method:'POST',body:JSON.stringify(r)});
 if(!r.error)document.querySelector('form').submit();
});
"""
def verified(hits,result,cv,chromium=False):
    with cv:
        cv.wait_for(lambda:result and (result[0].get('error') or any(p=='/end' for _,p,_,_ in hits)),timeout=35)
        events=list(hits)
    if not result:raise AssertionError('Missing page result: '+str([p for _,p,_,_ in events]))
    r=result[0]
    if r.get('error'):raise AssertionError((r,[p for _,p,_,_ in events]))
    assert all(r.get(k) is True for k in ('script','css','font','image','cart','conditional','storage','db','worker','ws')),r
    assert r['rtc']=='undefined' and r['audio']=='undefined' and r['mic'] is False,r
    assert r['workerCPU']==r['cpu'],r
    if chromium:
        assert 'third=plain' not in r['jar'] and 'part=embed' in r['jar'],r
        for _,p,headers,_ in events:
            if p=='/':
                ua=next((v for k,v in headers.items() if k.lower()=='user-agent'),'')
                assert 'Chrome/' in ua and 'PrivacyBrowser/' in ua and 'electron/' not in ua.lower() and ua.count('PrivacyBrowser/')==1,ua
    assert r['etag']=='"stock"',r
    assert not any(p=='/tracking-pixel.gif' for _,p,_,_ in events),events
    assert any(p=='/checkout' and 'localhost' in host and body==b'cart=lamp' for host,p,_,body in events),events
    assert any(p=='/cart' and 'login=shop' in str(h.get('Cookie',h.get('cookie',''))) for _,p,h,_ in events),events
    assert any(p=='/end' for _,p,_,_ in events),events
    assert all('login=shop' not in str(h) for _,p,h,_ in events if p=='/'),events
    return r


def verify_redirect_requests(requests):
    """Exactly one navigation per clicked link; resource loading may repeat.

    The real browser probe separately checks the applied CSS, executed JS,
    correct tab, native download content and sandbox. Do not treat two
    stylesheet requests as two navigations or disable those checks.
    """
    counts={}
    for route in ('/verify-start','/verify-hop','/verify-doc','/verify-download-hop','/verify-download-file'):
        matches=[(host,h) for host,p,h,_ in requests if p==route]
        counts[route]=len(matches)
        assert len(matches)==1,(route,len(matches))
        if route.startswith('/verify-download-'):
            assert not any(any(k.lower()=='referer' and v for k,v in headers.items()) for _,headers in matches),'noreferrer was not respected'
    # Chromium may fetch or revalidate a subresource more than once during
    # process swaps or document setup. Require actual loading, but apply the
    # exact-once assertion only to main documents and attachment navigation.
    counts['/verify.css']=sum(p=='/verify.css' for _,p,_,_ in requests)
    assert counts['/verify.css']>=1,('Missing Verify stylesheet',counts['/verify.css'])
    return counts
