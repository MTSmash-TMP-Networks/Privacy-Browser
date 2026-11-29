#!/usr/bin/env python3
"""Linux integration test of HTML audio, opt-in Web Audio and independent input denial."""
import argparse,base64,io,json,os,ssl,subprocess,tempfile,threading,wave
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from test_proxy import drive
def check(binary):
    with tempfile.TemporaryDirectory() as tmp:
        d=Path(tmp)
        def run(args):subprocess.run(args,cwd=d,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        run(['openssl','req','-x509','-newkey','rsa:2048','-noenc','-days','1','-subj','/CN=Local QA Root','-addext','basicConstraints=critical,CA:TRUE','-keyout','root.key','-out','root.pem'])
        run(['openssl','req','-newkey','rsa:2048','-noenc','-subj','/CN=localhost','-keyout','web.key','-out','web.csr'])
        (d/'san').write_text('subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n')
        run(['openssl','x509','-req','-CA','root.pem','-CAkey','root.key','-CAcreateserial','-days','1','-in','web.csr','-extfile','san','-out','web.pem'])
        for rel in ('.pki/nssdb','xdg/pki/nssdb'):
            db=d/rel;db.mkdir(parents=True)
            run(['certutil','-N','--empty-password','-d','sql:'+str(db)])
            run(['certutil','-A','-n','Test CA','-t','C,,','-d','sql:'+str(db),'-i',str(d/'root.pem')])
        mem=io.BytesIO()
        with wave.open(mem,'wb') as sample:
            sample.setnchannels(1);sample.setsampwidth(2);sample.setframerate(8000);sample.writeframes(b'\x00\x00'*1600)
        pcm=mem.getvalue()
        class H(BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def do_GET(self):
                audio=self.path=='/clip.wav'
                body=pcm if audio else b'<!doctype html><title>Playback control</title>'
                self.send_response(200);self.send_header('Content-Type','audio/wav' if audio else 'text/html');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        with ThreadingHTTPServer(('127.0.0.1',0),H) as server:
            ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(d/'web.pem',d/'web.key');server.socket=ctx.wrap_socket(server.socket,server_side=True)
            worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
            try:
                url='https://127.0.0.1:'+str(server.server_port)
                script="""const origin=ORIGIN;
async function page(url){return until(async()=>{const w=webContents.getAllWebContents().find(w=>w.getURL()===url+'/'&&!w.isLoading());return w && (await w.executeJavaScript('document.title'))==='Playback control'?w:null},url)}
await cmd('go',origin);let guest=await page(origin);
assert.equal(await guest.executeJavaScript('typeof AudioContext'),'undefined');
assert.equal(await guest.executeJavaScript("new Promise(async(resolve,reject)=>{const a=new Audio('/clip.wav');a.onended=()=>resolve(a.currentTime>0);a.onerror=()=>reject(Error('media'));try{await a.play()}catch(e){reject(e)}})",true),true);
assert.equal(await cmd('save',{audio:origin}),true);guest=await page(origin);
assert.equal(await guest.executeJavaScript("new Promise(async(resolve,reject)=>{try{const a=new AudioContext();await a.resume();const s=a.createOscillator();s.connect(a.destination);s.onended=()=>a.close().then(()=>resolve(true));s.start();s.stop(a.currentTime+.04)}catch(e){reject(e)}})",true),true);
assert.equal(await guest.executeJavaScript('typeof RTCPeerConnection'), 'undefined');
assert.equal(await guest.executeJavaScript('typeof navigator.mediaDevices?.getUserMedia'),'undefined');
assert.equal(await guest.executeJavaScript('typeof OfflineAudioContext'),'undefined');
const foreign=origin.replace('127.0.0.1','localhost');await cmd('go',foreign);guest=await page(foreign);
assert.equal(await guest.executeJavaScript('typeof AudioContext'),'undefined');
console.log('PASS HTML media actually played, approved Web Audio finished, microphone/RTC blocked, foreign origin denied');""".replace('ORIGIN',json.dumps(url))
                env={**os.environ,'XDG_DATA_HOME':str(d/'xdg'),'HOME':str(d)}
                drive(binary,script,env=env)
            finally:server.shutdown();worker.join()
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('binary',type=Path);check(ap.parse_args().binary.resolve())

