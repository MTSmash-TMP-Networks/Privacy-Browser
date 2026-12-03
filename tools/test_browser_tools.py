"""Exercise local collection, login, original source and media exports using the actual Chromium UI."""
import argparse
import functools
import json
import os
from pathlib import Path
import re
import ssl
import subprocess
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs
from test_proxy import drive

def run(binary,product_asar=None):
    with tempfile.TemporaryDirectory() as temp:
        base=Path(temp); media=base/'media'; out=base/'out';media.mkdir();out.mkdir()
        def command(args):subprocess.run(args,cwd=media,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        command(['ffmpeg','-y','-f','lavfi','-i','testsrc2=size=160x90:rate=12','-f','lavfi','-i','sine=frequency=330:sample_rate=44100','-t','4','-threads','2','-c:v','libx264','-pix_fmt','yuv420p','-g','12','-sc_threshold','0','-c:a','aac','-movflags','+faststart','movie.mp4'])
        command(['ffmpeg','-y','-i','movie.mp4','-c','copy','-hls_time','1','-hls_list_size','0','-hls_segment_filename','v%02d.ts','movie.m3u8'])
        command(['ffmpeg','-y','-i','movie.mp4','-map','0:v','-map','0:a','-c','copy','-f','dash','-seg_duration','1','-use_template','1','-use_timeline','1','movie.mpd'])
        command(['ffmpeg','-y','-i','movie.mp4','-threads','2','-c:v','libvpx','-deadline','realtime','-c:a','libopus','play.webm'])
        import secrets
        key=secrets.token_bytes(16);(media/'stream.bin').write_bytes(key)
        encrypted=(media/'movie.m3u8').read_text().replace('#EXT-X-MEDIA-SEQUENCE:0','#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-KEY:METHOD=AES-128,URI="stream.bin"')
        for index,segment in enumerate(sorted(media.glob('v*.ts'))):
            name='enc'+segment.name;command(['openssl','enc','-aes-128-cbc','-K',key.hex(),'-iv',f'{index:032x}','-in',segment.name,'-out',name]);encrypted=encrypted.replace(segment.name,name)
        (media/'encrypted.m3u8').write_text(encrypted)
        (media/'live.m3u8').write_text((media/'movie.m3u8').read_text().replace('#EXT-X-ENDLIST',''))
        command(['openssl','req','-x509','-newkey','rsa:2048','-noenc','-days','1','-subj','/CN=Local Test Root','-addext','basicConstraints=critical,CA:TRUE','-keyout','root.key','-out','root.pem'])
        command(['openssl','req','-newkey','rsa:2048','-noenc','-subj','/CN=localhost','-keyout','tls.key','-out','tls.csr'])
        (media/'san').write_text('subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n')
        command(['openssl','x509','-req','-CA','root.pem','-CAkey','root.key','-CAcreateserial','-days','1','-in','tls.csr','-extfile','san','-out','tls.pem'])
        for route in ('.pki/nssdb','share/pki/nssdb'):
            db=base/route;db.mkdir(parents=True);command(['certutil','-N','--empty-password','-d','sql:'+str(db)])
            command(['certutil','-A','-d','sql:'+str(db),'-n','Test Root','-t','C,,','-i','root.pem'])
        html=b'''<!doctype html><title>Fixture title</title><p id="marker">ORIGINAL-RESPONSE</p>
        <form method="post" action="/account"><input autocomplete="username" name="user"><input name="pass" type="password" autocomplete="current-password"><button type="submit">Sign in</button></form>
        <video controls preload="none" src="/movie.mp4"><source src="/partial.mp4" type="video/mp4"></video><script>
        document.getElementById('marker').textContent='DOM-CHANGED';
        fetch('/movie.m3u8');fetch('/movie.mpd');fetch('/locked.mpd');fetch('/encrypted.m3u8');fetch('/live.m3u8');</script>'''
        mpd=(media/'movie.mpd').read_bytes();(media/'locked.mpd').write_bytes(mpd.replace(b'<Representation ',b'<ContentProtection schemeIdUri="urn:mpeg:dash:mp4protection:2011"/><Representation ',1))
        calls=[]
        class Server(SimpleHTTPRequestHandler):
            def log_message(self,*_):pass
            def page(self,body):
                self.send_response(200);self.send_header('Set-Cookie','video_session=local; HttpOnly; SameSite=Lax; Secure; Path=/');self.send_header('Content-type','text/html');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
            def do_GET(self):
                if self.path=='/partial.mp4':
                    if 'video_session=local' not in self.headers.get('Cookie',''):return self.send_error(403)
                    data=(media/'movie.mp4').read_bytes()
                    rng=re.fullmatch(r'bytes=(\d+)-(\d+)',self.headers.get('Range',''))
                    first,last=(int(rng[1]),min(int(rng[2]),len(data)-1)) if rng else (0,511)
                    if first>last:return self.send_error(416)
                    self.send_response(206);self.send_header('Content-Type','video/mp4')
                    self.send_header('Content-Range',f'bytes {first}-{last}/{len(data)}')
                    self.send_header('Content-Length',str(last-first+1));self.end_headers();self.wfile.write(data[first:last+1]);return
                if self.path=='/embed-player':
                    return self.page(f'<!doctype html><title>Fixture title</title><iframe src="https://localhost:{self.server.server_port}/player"></iframe>'.encode())
                if self.path=='/player':
                    return self.page(b'''<!doctype html><title>Fixture title</title><video controls src="/play.webm"></video>''')
                if self.path=='/blob':
                    return self.page(b'''<!doctype html><title>Fixture title</title><video controls></video><script>fetch('/movie.mp4').then(r=>r.blob()).then(b=>document.querySelector('video').src=URL.createObjectURL(b));</script>''')
                if self.path=='/dynamic-login':
                    return self.page(b'''<!doctype html><meta charset=utf-8><title>Fixture title</title><div id="app"></div><script>
                    setTimeout(()=>{
                      const app=document.getElementById('app');
                      app.innerHTML='<section role="form" aria-label="Login"><label for="login_name">Username</label><input id="login_name" name="login_name"><div><label for="passwd">Password</label><input id="passwd" name="passwd" type="password"><button id="submit-login" type="button">Anmelden</button></div></section>';
                      const user=document.getElementById('login_name');
                      user.addEventListener('input',()=>{
                        const p=document.getElementById('passwd');
                        if(!p.value){const next=p.cloneNode();p.replaceWith(next);document.body.dataset.remounted='yes';}
                      });
                      document.getElementById('submit-login').addEventListener('click',()=>{
                        if(!user.value||!document.getElementById('passwd').value)return;
                        history.pushState({},'', '/dynamic-account');
                        app.textContent='Logged in (fixture)';
                      });
                    },250);
                    </script>''')
                if self.path=='/staged-signin/identifier':
                    return self.page(b'''<!doctype html><title>Fixture title</title><section>
                    <form id="identity"><input id="identifier" name="identifier" type="email" autocomplete="username"></form>
                    <button id="next" type="button">Next</button></section>
                    <script>document.getElementById('next').onclick=()=>{if(document.getElementById('identifier').value)location.assign('/staged-signin/password');};</script>''')
                if self.path=='/staged-signin/password':
                    return self.page(b'''<!doctype html><title>Fixture title</title><section id="step">
                    <form><input id="passwd" name="passwd" type="password" autocomplete="current-password"></form>
                    <button id="next" type="button">Next</button></section>
                    <script>document.getElementById('next').onclick=()=>{if(document.getElementById('passwd').value){history.pushState({},'', '/staged-signin/done');document.getElementById('step').textContent='Signed in (fixture)';}};</script>''')
                if self.path=='/simple-card':
                    return self.page(b'''<!doctype html><title>Fixture title</title><section id="login-card">
                    <input id="username" name="username"><input id="password" name="password" type="password">
                    <button id="next" type="button">OK</button></section>
                    <script>document.getElementById('next').onclick=()=>{if(document.getElementById('username').value&&document.getElementById('password').value){history.pushState({},'', '/simple-card/done');document.getElementById('login-card').textContent='Signed in (fixture)';}};</script>''')
                if self.path=='/dynamic-account':return self.page(b'<!doctype html><title>Fixture title</title><p>Logged in (fixture)</p>')
                if self.path in ('/','/account','/fresh'):return self.page(html)
                if self.path.endswith(('.key','.pem','.csr')):return self.send_error(404)
                super().do_GET()
            def do_POST(self):
                length=int(self.headers.get('Content-Length','0'))
                if length<1 or length>4096:return self.send_error(400)
                body=self.rfile.read(length)
                calls.append((self.path,body))
                print('Login fixture received POST:',self.path,'bytes:',length,flush=True)
                self.page(html.replace(b'ORIGINAL-RESPONSE',b'ORIGINAL-POST-RESPONSE'))
        with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=str(media))) as server:
            ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(media/'tls.pem',media/'tls.key');server.socket=ctx.wrap_socket(server.socket,server_side=True)
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            origin='https://127.0.0.1:'+str(server.server_port)
            env={**os.environ,'HOME':str(base),'XDG_DATA_HOME':str(base/'share'),'XDG_CONFIG_HOME':str(base/'config')}
            script=(Path(__file__).resolve().parents[1]/'tests/browser-tools.cjs').read_text()
            try:
                for stage in (1,2):
                    drive(binary,script.replace('FIXTURE_ORIGIN',json.dumps(origin)).replace('OUTPUT_DIR',json.dumps(str(out))).replace('TEST_STAGE',str(stage)),env=env,product_asar=product_asar)
            finally:server.shutdown();thread.join()
        assert len(calls)==1,'Expected exactly one original form POST'
        path,body=calls[0]
        assert path=='/account','Incorrect login destination'
        expected={'user':['person-for-test'],'pass':['Test-Only-Changed-Password']}
        assert parse_qs(body.decode('ascii'),strict_parsing=True)==expected,'POST form values differ'
        assert (out/'file.mp4').read_bytes()==(media/'movie.mp4').read_bytes()
        assert (out/'range.mp4').read_bytes()==(media/'movie.mp4').read_bytes()
        assert (out/'embed.webm').read_bytes()==(media/'play.webm').read_bytes()
        assert (out/'cancel.mp4').read_bytes()==b'existing destination'
        assert (out/'blob.mp4').read_bytes()==(media/'movie.mp4').read_bytes()
        for name in ('hls','dash','encrypted','live'):
            probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type:format=duration','-of','json',str(out/(name+'.mp4'))]))
            assert sorted(s['codec_type'] for s in probe['streams'])==['audio','video'],probe
            assert 3.8<float(probe['format']['duration'])<4.6,probe
            command(['ffmpeg','-v','error','-ss','2.2','-i',str(out/(name+'.mp4')),'-map','0:v:0','-frames:v','1','-f','null','-'])
            print(name,'single seekable MP4, video and audio, duration',probe['format']['duration'])
        recording=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type:format=duration','-of','json',str(out/'record.webm')]))
        assert sorted(s['codec_type'] for s in recording['streams'])==['audio','video'],recording
        assert 1<float(recording['format']['duration'])<5,recording
        print('PASS playback WebM includes real video and audio, duration',recording['format']['duration'])
        assert not list(out.glob('.privacy-video-*'))
        db,=list((base/'config').rglob('profile.sqlite'));data=db.read_bytes()
        for secret in (b'Test-Only-Password',b'Test-Only-Changed-Password',b'person-for-test',b'Fixture title',b'127.0.0.1'): assert secret not in data
        print('PASS encrypted profile survived two browser processes, original POST read once, full media bytes and streams verified')
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('binary',type=Path);ap.add_argument('--asar',type=Path);a=ap.parse_args();run(a.binary.resolve(),a.asar)
