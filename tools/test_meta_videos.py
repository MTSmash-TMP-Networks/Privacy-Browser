"""Check Instagram/Facebook shapes via loopback HTTPS, real tab IPC, CDN file reads and independent decoded frame/audio hashes."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import socket
import ssl
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from xml.sax.saxutils import escape
from test_proxy import drive, relay

IG, FB, ICDN, FCDN = 'www.instagram.com', 'www.facebook.com', 'scontent.cdninstagram.com', 'video.xx.fbcdn.net'
SIGNED = 'sig=x%2By+z&case=%2f'

def command(*args, cwd=None):
    return subprocess.check_output(args,cwd=cwd,stderr=subprocess.PIPE)

def tls(base):
    def sslcmd(*args): command('openssl',*args,cwd=base)
    sslcmd('req','-x509','-newkey','rsa:2048','-noenc','-days','1','-subj','/CN=Fixture Root','-addext',
           'basicConstraints=critical,CA:TRUE','-keyout','ca.key','-out','ca.pem')
    sslcmd('req','-newkey','rsa:2048','-noenc','-subj','/CN='+IG,'-keyout','web.key','-out','web.csr')
    (base/'extensions').write_text('subjectAltName='+','.join('DNS:'+n for n in (IG,FB,ICDN,FCDN))+'\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n')
    sslcmd('x509','-req','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-days','1','-in','web.csr','-extfile','extensions','-out','web.pem')
    for rel in ('.pki/nssdb','share/pki/nssdb'):
        db=base/rel;db.mkdir(parents=True)
        command('certutil','-N','--empty-password','-d','sql:'+str(db))
        command('certutil','-A','-d','sql:'+str(db),'-n','Reel fixture','-t','C,,','-i',str(base/'ca.pem'))
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(base/'web.pem',base/'web.key');return ctx

def media_at(base):
    for name,colour,freq in [('clip1','blue',340),('clip2','red',550),('clip3','green',770)]:
        command('ffmpeg','-v','error','-f','lavfi','-i',f'color={colour}:size=160x96:rate=12','-f','lavfi','-i',f'sine=frequency={freq}:sample_rate=48000','-t','3','-c:v','libx264','-pix_fmt','yuv420p','-threads','2','-c:a','aac','-movflags','+faststart',str(base/(name+'.mp4')))
    command('ffmpeg','-v','error','-i',str(base/'clip1.mp4'),'-threads','2','-c:v','libvpx','-deadline','realtime','-c:a','libopus',str(base/'play.webm'))
    for file,track in [('video','0:v'),('audio','0:a')]:
        command('ffmpeg','-v','error','-i',str(base/'clip3.mp4'),'-map',track,'-c','copy','-movflags','+faststart',str(base/(file+'.mp4')))

def decoded(path,kind):
    fmt='rawvideo' if kind=='v' else 's16le'
    return command('ffmpeg','-nostdin','-v','error','-i',str(path),'-map','0:'+kind+':0','-threads','1','-f',fmt,'-')

def run(binary,asar,instagram_url):
    link=urlsplit(instagram_url)
    route=re.fullmatch(r'/reels?/([A-Za-z0-9_-]{1,16})/?',link.path)
    if link.scheme!='https' or link.netloc!=IG or not route or link.query or link.fragment:
        raise ValueError('Expected an HTTPS www.instagram.com Reel permalink with no query or fragment.')
    alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    media_id=0
    for char in route[1]:media_id=(media_id<<6)+alphabet.index(char)

    with tempfile.TemporaryDirectory() as tmp:
        base=Path(tmp);out=base/'out';out.mkdir();media_at(base);context=tls(base);hits=[]
        def url(host,file,extra=''):return 'https://'+host+'/'+file+'.mp4?'+SIGNED+extra
        def adapt(kind,mime,file):
            attrs='width="160" height="96" codecs="avc1.64000b"' if kind=='video' else 'audioSamplingRate="48000" codecs="mp4a.40.2"'
            source=escape(url(FCDN,file,'&bytestart=0&byteend=511'))
            return f'<AdaptationSet mimeType="{mime}" contentType="{kind}"><Representation id="{kind}" bandwidth="48000" {attrs}><BaseURL>{source}</BaseURL><SegmentBase indexRange="150-220"><Initialization range="0-149"/></SegmentBase></Representation></AdaptationSet>'
        mpd='<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT3S" minBufferTime="PT1S"><Period>'+adapt('video','video/mp4','video')+adapt('audio','audio/mp4','audio')+'</Period></MPD>'
        ig={'items':[{'pk':media_id,'title':'Blue clip','has_audio':True,'video_duration':3,'video_versions':[{'url':url(ICDN,'expired'),'height':1080},{'url':url(ICDN,'clip1'),'height':720}]},{'pk':'128','code':'CA','title':'Red clip','video_versions':[{'url':url(ICDN,'clip2'),'height':720}]}]}
        fb={'data':{'videos':[{'id':'801','title':{'text':'Facebook split tracks'},'has_audio':True,'playable_duration_in_ms':3000,'videoDeliveryResponseFragment':{'videoDeliveryResponseResult':{'id':'opaque-delivery-wrapper','videoDeliveryLegacyFields':{'dash_manifests':[{'manifest_xml':mpd}]}}}},{'id':'802','title':'Expired','browser_native_hd_url':url(FCDN,'expired')},{'id':'803','title':'Protected','dash_manifest':mpd.replace('<Period>','<Period><ContentProtection/>'),'playable_url':url(FCDN,'clip1')}]}}
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*_):pass
            def reply(self,data,typ,status=200,headers=()):
                self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(data)))
                for k,v in headers:self.send_header(k,v)
                self.end_headers();self.wfile.write(data)
            def do_GET(self):
                host=self.headers.get('Host','');u=urlsplit(self.path);hits.append((host,u.path))
                page='<!doctype html><title>Reels fixture</title><video muted></video><script>document.querySelector("video").src=URL.createObjectURL(new MediaSource())</script>'
                if host==IG and u.path==link.path:return self.reply((page+'<script type="application/json" data-sjs>'+json.dumps(ig)+'</script>').encode(),'text/html')
                if host==IG and u.path=='/reel/DA/':
                    html='<!doctype html><title>Reels fixture</title><video controls loop></video><script>fetch("/rendered").then(r=>r.blob()).then(b=>document.querySelector("video").src=URL.createObjectURL(b));</script>'
                    return self.reply(html.encode(),'text/html')
                if host==IG and u.path=='/rendered':return self.reply((base/'play.webm').read_bytes(),'video/webm')
                if host==FB and u.path=='/reel/801/':return self.reply((page+'<button id="play">Play</button><script>document.querySelector("button").onclick=()=>fetch("/api/graphql/",{method:"POST",credentials:"same-origin"}).then(r=>r.text());</script>').encode(),'text/html',headers=[('Set-Cookie','fixture_session=yes; Path=/; Secure; HttpOnly; SameSite=Strict')])
                if host in (FCDN,ICDN):
                    file=u.path[1:]
                    if file=='expired.mp4':return self.reply(b'Expired','text/plain',403)
                    if file in ('video.mp4','audio.mp4'):
                        data=(base/file).read_bytes()
                        rng=re.fullmatch(re.escape(SIGNED)+r'&bytestart=(\d+)&byteend=(\d+)',u.query)
                        if not rng and u.query!=SIGNED:return self.reply(b'Bad signature','text/plain',403)
                        first,last=(int(rng[1]),int(rng[2])) if rng else (0,511)
                        if first<0 or last>=len(data) or first>last:return self.reply(b'Bad range','text/plain',416)
                        if rng:hits.append((host,'range '+file))
                        return self.reply(data[first:last+1],'audio/mp4' if file=='audio.mp4' else 'video/mp4',206,[('Content-Range',f'bytes {first}-{last}/{len(data)}')])
                    if file not in ['clip1.mp4','clip2.mp4'] or u.query!=SIGNED:return self.reply(b'Bad source','text/plain',403)
                    data=(base/file).read_bytes()
                    return self.reply(data,'audio/mp4' if file=='audio.mp4' else 'video/mp4')
                self.reply(b'','text/plain',404)
            def do_POST(self):
                n=int(self.headers.get('Content-Length',0));self.rfile.read(n)
                if self.path!='/api/graphql/' or self.headers.get('Host')!=FB or 'fixture_session=yes' not in self.headers.get('Cookie',''):return self.reply(b'','text/plain',403)
                hits.append((FB,'POST GraphQL'))
                self.reply(('for (;;);'+json.dumps(fb)).encode(),'application/json')
        with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
            server.socket=context.wrap_socket(server.socket,server_side=True)
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            def connect(host,port):
                if host not in (IG,FB,ICDN,FCDN) or port!=443:raise ValueError('local fixture only')
                return socket.create_connection(('127.0.0.1',server.server_port),3)
            try:
                with relay(connect) as (proxy,_):
                    env={**os.environ,'HOME':tmp,'XDG_DATA_HOME':str(base/'share'),'XDG_CONFIG_HOME':str(base/'config'),'PRIVACY_BROWSER_PROXIES':proxy}
                    script=(Path(__file__).resolve().parents[1]/'tests/meta-browser.cjs').read_text().replace('OUTPUT_DIR',json.dumps(str(out))).replace('INSTAGRAM_LINK',json.dumps(instagram_url))
                    drive(binary,script,env=env,product_asar=asar)
            finally:server.shutdown();thread.join()
        for result,source in [('instagram','clip1'),('instagram-next','clip2'),('facebook','clip3')]:
            target=out/(result+'.mp4')
            details=json.loads(command('ffprobe','-v','error','-show_entries','stream=codec_type:format=duration','-of','json',str(target)))
            assert sorted(s['codec_type'] for s in details['streams'])==['audio','video'] and 2.95<float(details['format']['duration'])<3.1,details
            for kind in ('v','a'):
                actual=decoded(target,kind);original=decoded(base/(source+'.mp4'),kind)
                if kind=='a':
                    # AAC priming and final encoder padding can differ after remux. Compare two seconds of actual PCM.
                    sample=original[24000:216000];assert sample in actual and max(sample)>0
                else:assert hashlib.sha256(actual).digest()==hashlib.sha256(original).digest()
            print('PASS decoded all video frames and verified source audio for',result,flush=True)
        replay=json.loads(command('ffprobe','-v','error','-show_entries','stream=codec_type:format=duration','-of','json',str(out/'replay.webm')))
        assert sorted(s['codec_type'] for s in replay['streams'])==['audio','video'] and 2.5<float(replay['format']['duration'])<3.4,replay
        assert len(decoded(out/'replay.webm','v')) and len(decoded(out/'replay.webm','a'))
        assert all((FCDN,'range '+m+'.mp4') in hits for m in ('audio','video'))
        assert (out/'existing.mp4').read_bytes()==b'previous destination' and not list(out.glob('.privacy-video-*'))
        assert hits.count((FB,'POST GraphQL'))==1 and (ICDN,'/expired.mp4') in hits and (FCDN,'/audio.mp4') in hits
        print('PASS signed CDN parameters, no GraphQL replay, protected source and destination cleanup',flush=True)
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('binary',type=Path);ap.add_argument('--asar',type=Path)
    ap.add_argument('--instagram-url',default='https://www.instagram.com/reels/DTestClip01/',help='Reproduce the URL shape locally with generated video (no live request).')
    a=ap.parse_args();run(a.binary.resolve(),a.asar,a.instagram_url)
