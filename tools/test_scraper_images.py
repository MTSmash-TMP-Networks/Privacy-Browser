#!/usr/bin/env python3
"""Real Chromium DOM regressions with synthetic pages; all HTTP requests intercepted locally.
Requires Playwright for Python and a locally installed Chromium executable.
No requests are forwarded to the actual scraper endpoint or Internet.
"""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
SCRIPT=subprocess.check_output(['node','-e',"process.stdout.write(require('./engines/chromium/integrations/tmp-scraper/collect.cjs').toString())"],cwd=ROOT,text=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium',default=shutil.which('chromium') or shutil.which('google-chrome'))
    args=parser.parse_args()
    if not args.chromium: raise SystemExit('Chromium not installed')
    ORIGIN='https://scraper-fixture.invalid'
    BASE=ORIGIN+'/assets/'
    # The fixture uses a synthetic location in the collector's lexical scope.
    # No navigation is needed; every resource request is blocked.
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--disable-dev-shm-usage','--disable-background-networking'],timeout=10000)
        page=browser.new_page(viewport={'width':1000,'height':800},device_scale_factor=1)
        page.route('**/*',lambda r:r.abort())
        def evaluate():
            return page.evaluate('([source, url]) => (new Function("location", "return (" + source + ")()"))(new URL(url))',[SCRIPT,ORIGIN+'/page'])
        def run(name,body,expected,absent=(),srcs=None,head=''):
            page.set_content('<!doctype html><html><head><base href="'+BASE+'">'+head+'</head><body>'+body+'</body></html>',wait_until='load',timeout=5000)
            result=evaluate();data=result['payload']; urls=data['image_urls'];html=data['html_content']
            assert set(data)=={'url','html_content','text_content','image_urls','video_urls'},name
            assert urls==expected,(name,urls,expected)
            for value in absent: assert value not in json.dumps(data),(name,value,data)
            if srcs is not None:
                parsed=page.evaluate('(html)=>Array.from(new DOMParser().parseFromString(html,"text/html").images,i=>i.getAttribute("src"))',html)
                assert parsed==srcs,(name,parsed,srcs)
            print('PASS',name,flush=True)
        run('relative base and duplicate images','<img src="one.png"><img src="one.png#part">',[BASE+'one.png'],srcs=[BASE+'one.png']*2)
        run('responsive currentSrc','<img src="fallback.png" srcset="small.png 1x, large.png 2x">',[BASE+'small.png'],srcs=[BASE+'small.png'])
        run('picture selected source','<picture><source media="(min-width: 800px)" srcset="wide.png"><source media="(max-width: 799px)" srcset="narrow.png"><img src="fallback.png"></picture>',[BASE+'wide.png'],srcs=[BASE+'wide.png'])
        run('lazy placeholder and data-src','<img src="placeholder.png" data-src="real.png"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-original="another.png">',[BASE+'real.png',BASE+'another.png'],absent=['placeholder.png','data:image'],srcs=[BASE+'real.png',BASE+'another.png'])
        run('lazy responsive variants and comma URL','<img src="placeholder.png" data-srcset="thumb.png 400w, transform,w_1200/full.png?width=1200&amp;format=webp 1200w">',[BASE+'transform,w_1200/full.png?width=1200&format=webp'],srcs=[BASE+'transform,w_1200/full.png?width=1200&format=webp'])
        run('CSS layered backgrounds, preview and video poster','<div style="background-image: url(bg.png), linear-gradient(red,blue), url(second.png); width:40px;height:40px"></div><video poster="poster.png"></video>',[BASE+'poster.png',BASE+'bg.png',BASE+'second.png',BASE+'cover.png'],head='<meta property="og:image" content="cover.png">')
        run('lazy CSS backgrounds','<div data-bg="lazy-background.png"></div><div data-background-image="url(second-background.png)"></div>',[BASE+'lazy-background.png',BASE+'second-background.png'])
        run('private image metadata excluded','<img src="public.png">',[BASE+'public.png'],absent=['DO_NOT_SEND','private.png'],head='<link rel="image_src" href="private.png?X-Goog-Credential=DO_NOT_SEND"><meta property="og:image" content="private.png?sig=DO_NOT_SEND">')
        run('CDN query encoding','<img src="cdn.png?size=1200%20x%20800&amp;format=webp&amp;x=~">',[BASE+'cdn.png?size=1200%20x%20800&format=webp&x=~'])
        run('private and non-http images excluded','<img src="signed.png?X-Amz-Signature=DO_NOT_SEND"><img src="auth.png?token=DO_NOT_SEND"><img src="https://username:password@example.invalid/test.png"><img src="blob:https://scraper-fixture.invalid/id"><img src="ok.png"><div hidden><img src="hidden.png"></div>',[BASE+'ok.png'],absent=['DO_NOT_SEND','signed.png','auth.png','username:password','hidden.png','blob:'],srcs=[None,None,None,None,BASE+'ok.png'])
        run('SVG image href','<svg width="20" height="20"><image href="vector-raster.png" width="20" height="20"/></svg>',[BASE+'vector-raster.png'])
        run('video URLs unchanged','<img src="image.png"><video preload="none" src="clip.mp4"></video>',[BASE+'image.png'])
        assert evaluate()['payload']['video_urls']==[BASE+'clip.mp4']
        page.set_content('<html><body><input type="password"><img src="private.png"></body></html>')
        assert evaluate()=={'error':'sensitive'}
        print('PASS password page blocked',flush=True)
        browser.close()
    print('13/13 real Chromium DOM cases passed; no external requests forwarded.')

if __name__=='__main__':main()
