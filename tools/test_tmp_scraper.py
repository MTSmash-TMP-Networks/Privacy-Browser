#!/usr/bin/env python3
"""Guided desktop test of the distributed app. All sites and the indexer resolve only to loopback."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import threading
from urllib.parse import urlsplit
from test_proxy import relay

PRIMARY="scraper-browser.test"
OTHER="second-browser.test"
INDEX="tmp-search.de"
MEDIA="/picture.png"
VIDEO="/clip.mp4"

def fixture_page(p):
    title={"/a":"Artikel A","/b":"Artikel B","/login":"Anmeldung","/other":"Andere Website"}.get(p,"Test")
    login='<input type="password" value="TOPSECRET_TEST">' if p=="/login" else ""
    return f"""<!doctype html><html lang="de"><head><meta charset="utf-8"><title>{title} · TMP</title></head>
<body><h1>{title}</h1><p>Lokaler Funktionstest für den TMP Scraper Sender.</p>
<p><a href="/b?edition=2">Artikel B</a> · <a href="/login">Anmeldung</a> · <a href="http://{OTHER}/other">Andere Website</a></p>
<img src="{MEDIA}" alt="Testbild"><video preload="none" src="{VIDEO}"></video>
<input value="TOPSECRET_TEST"><p hidden>TOPSECRET_TEST</p><!-- TOPSECRET_TEST -->
<a href="/example?token=TOPSECRET_TEST">Beispiel</a>{login}</body></html>""".encode()

def test(binary,report):
    posts=[];visits=[];errors=[]
    image=(Path(__file__).resolve().parents[1]/"engines/chromium/ui/tmp-scraper.png").read_bytes()
    class Receiver(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def respond(self,status,mime,content):
            self.send_response(status);self.send_header("Content-Type",mime);self.send_header("Content-Length",str(len(content)));self.end_headers();self.wfile.write(content)
        def do_GET(self):
            p=urlsplit(self.path).path
            if self.headers.get("Host","").split(":")[0] not in (PRIMARY,OTHER):
                self.respond(404,"text/plain",b"");return
            if p in ("/a","/b","/login","/other"):
                visits.append(p);print("PAGE",p,flush=True);self.respond(200,"text/html; charset=utf-8",fixture_page(p))
            elif p==MEDIA:self.respond(200,"image/png",image)
            else:self.respond(404,"text/plain",b"")
        def do_POST(self):
            try:
                assert self.headers["Host"]==INDEX+":7001" and self.path=="/api/index_full"
                assert self.headers["Cookie"] is None and self.headers["Authorization"] is None and self.headers["Referer"] is None
                assert self.headers.get_content_type()=="application/json"
                n=int(self.headers["Content-Length"]);assert 0<n<=8*1024*1024
                raw=self.rfile.read(n);data=json.loads(raw)
                assert set(data)=={"url","html_content","text_content","image_urls","video_urls"}
                url=urlsplit(data["url"]);assert url.hostname==PRIMARY and url.path in ("/a","/b")
                assert "TOPSECRET_TEST" not in raw.decode() and url.fragment=="" and "token" not in url.query
                assert b"<input" not in data["html_content"].lower().encode() and "Lokaler Funktionstest" in data["text_content"]
                assert data["image_urls"]==["http://"+PRIMARY+MEDIA] and data["video_urls"]==["http://"+PRIMARY+VIDEO]
                posts.append(url.path);print("RECEIVED",url.path,flush=True);self.respond(201,"application/json",b'{"ok":true}')
            except (ValueError,KeyError,TypeError,AssertionError) as err:
                errors.append(type(err).__name__);self.respond(422,"text/plain",b"invalid");print("INVALID POST",repr(err),flush=True)
    with ThreadingHTTPServer(("127.0.0.1",0),Receiver) as server, tempfile.TemporaryDirectory() as tmp:
        worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
        def connect(host,port):
            if (host,port) not in ((PRIMARY,80),(OTHER,80),(INDEX,7001)):
                raise ValueError("Fixture hosts only")
            return socket.create_connection(("127.0.0.1",server.server_port),4)
        try:
            with relay(connect) as (proxy,connections):
                print("Send A manually, enable auto for this origin, visit B, login and the other site, then close the browser.",flush=True)
                env={**os.environ,"PRIVACY_BROWSER_PROXIES":proxy,"XDG_CONFIG_HOME":tmp}
                run=subprocess.run([str(binary),"--lang=de","http://"+PRIMARY+"/a?edition=1&token=TOPSECRET_TEST#private"],env=env,timeout=360)
        finally:
            server.shutdown();worker.join()
    valid=run.returncode==0 and posts==["/a","/b"] and set(visits)>={"/a","/b","/login","/other"} and not errors
    result={"passed":valid,"pages":visits,"verified_posts":posts,"invalid_posts":len(errors),"external_forwarding":False}
    if report:report.write_text(json.dumps(result,indent=2)+"\n")
    print(result,flush=True)
    if not valid:raise SystemExit(1)

if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__);cli.add_argument("browser",type=Path);cli.add_argument("--report",type=Path);args=cli.parse_args()
    test(args.browser.resolve(strict=True),args.report)
