#!/usr/bin/env python3
"""Real Chromium DOM/replay test; simulated CDP cache responses (no network navigation)."""
import base64, json, shutil, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
MODULE='./engines/chromium/integrations/tmp-scraper/'
SCRIPT=subprocess.check_output(['node','-e',f"process.stdout.write(require('{MODULE}collect.cjs').toString())"],cwd=ROOT,text=True)
ORIGIN='https://fixture.invalid'
CDN='https://cdn.fixture.invalid'
PNG=(ROOT/'engines/chromium/ui/tmp-scraper.png').read_bytes()
B64=base64.b64encode(PNG).decode()
INLINE='data:image/png;base64,'+B64

def run():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--disable-dev-shm-usage','--disable-background-networking'],timeout=10000)
        page=browser.new_page(viewport={'width':960,'height':700},device_scale_factor=1)
        page.route('**/*',lambda r:r.abort())
        css='''body{margin:0;background:#fff;font:16px Arial}#layout{display:grid;grid-template-columns:280px 140px;gap:12px;padding:16px}#article{background:#e4f1fa;border:2px solid #2468ab;padding:8px}#sidebar{background:#f3df9b}h1{color:#203e60;font-size:24px}h1::before{content:"★ ";color:rgb(255,0,0)}#bg{width:60px;height:60px;background-image:url(/background.png);background-size:contain}'''
        html=f'''<!doctype html><html><head><base href="{ORIGIN}/"><style>{css}</style><script>window.originalScriptRan=true</script></head><body>
        <main id="layout"><article id="article"><h1>Test article</h1><p>Selectable text</p><img id="photo" src="{INLINE}" width="60" height="60"><p id="hidden" style="display:none">HIDDEN_SECRET</p><input value="FORM_SECRET"><a href="https://example.invalid/?token=URL_SECRET">Link</a></article><aside id="sidebar">Column</aside></main>
        <div id="bg"></div><svg width="30" height="30" viewBox="0 0 30 30"><path d="M0 0L30 0L0 30Z" fill="red"/></svg><iframe srcdoc="FRAME_SECRET"></iframe><img id="signed" src="/private.png?sig=PRIVATE_SECRET" width="10" height="10"></body></html>'''
        page.set_content(html,wait_until='load',timeout=8000)
        def collect():return page.evaluate('([source,url]) => (new Function("location", "return ("+source+")(true)"))(new URL(url))',[SCRIPT,ORIGIN+'/'])
        result=collect();assert 'error' not in result,result
        assert set(result['payload'])=={'url','html_content','text_content','image_urls','video_urls'}
        snapshot=result['payload']['html_content'];meta=result['snapshot'];serialized=json.dumps(result)
        for secret in ['HIDDEN_SECRET','FORM_SECRET','FRAME_SECRET','URL_SECRET','PRIVATE_SECRET']:
            assert secret not in serialized,secret
        assert 'originalScriptRan' not in snapshot and '<iframe' not in snapshot and '<input' not in snapshot and '<link' not in snapshot
        print('PASS sanitized clone and unchanged API fields',flush=True)
        # Feed the actual collector output through production Node embedder. CDP cache is simulated;
        # real Chromium HTTP navigation is unavailable in the restricted test environment.
        background=ORIGIN+'/background.png'
        tree={'frame':{'id':'root','url':ORIGIN+'/'},'resources':[{'url':background,'type':'Image','mimeType':'image/png','contentSize':len(PNG)}]}
        assets={background:{'base64Encoded':True,'content':B64}}
        command=f'''const fs=require('fs'),m=require('{MODULE}snapshot.cjs');const d=JSON.parse(fs.readFileSync(0,'utf8'));const wc={{getURL:()=>d.tree.frame.url,debugger:{{sendCommand:async(name,params)=>name==='Page.getResourceTree'?{{frameTree:d.tree}}:d.assets[params.url]}}}};m.embedAssets(wc,d.html,d.meta,()=>true).then(x=>console.log(JSON.stringify(x))).catch(e=>{{console.error(e);process.exitCode=1}});'''
        output=json.loads(subprocess.check_output(['node','-e',command],input=json.dumps({'tree':tree,'assets':assets,'html':snapshot,'meta':meta}),text=True,cwd=ROOT))
        assert output['embedded']==2,output['embedded'];assert output['missing']>=1,output['missing']
        assert 'data:image/png;base64,' in output['html'] and 'pbasset-' not in output['html']
        print('PASS production embedder and missing-resource count (simulated CDP)',flush=True)
        replay=browser.new_page(viewport={'width':960,'height':700},device_scale_factor=1);external=[]
        replay.route('**/*',lambda r:(external.append(r.request.url),r.abort()))
        replay.set_content(output['html'],wait_until='load',timeout=8000)
        assert not external,external
        assert replay.locator('#photo').evaluate('el=>el.complete&&el.naturalWidth>0')
        assert replay.locator('#bg').evaluate('el=>getComputedStyle(el).backgroundImage').startswith('url("data:image/png;')
        assert replay.locator('#layout').evaluate('el=>getComputedStyle(el).display')=='grid'
        for selector,prop in [('#article','backgroundColor'),('#article','borderTopColor'),('#layout','gridTemplateColumns'),('h1','fontSize')]:
            original=page.locator(selector).evaluate('(el,p)=>getComputedStyle(el)[p]',prop)
            copied=replay.locator(selector).evaluate('(el,p)=>getComputedStyle(el)[p]',prop)
            assert original==copied,(selector,prop,original,copied)
        assert replay.locator('h1').evaluate('el=>getComputedStyle(el,"::before").content')==page.locator('h1').evaluate('el=>getComputedStyle(el,"::before").content')
        assert replay.locator('svg path').get_attribute('d')=='M0 0L30 0L0 30Z'
        print('PASS offline replay: grid, colors, border, font size, pseudo-element, SVG path and raster images',flush=True)
        assert replay.locator('a').get_attribute('href') is None and replay.evaluate('typeof window.originalScriptRan')=='undefined'
        print('PASS no active original script or external resource requests on replay',flush=True)
        page.set_content('<html><body><input type=password></body></html>');assert collect()=={'error':'sensitive'}
        print('PASS password page blocked',flush=True)
        browser.close()
    print('5/5 snapshot checks passed (Chromium DOM/replay, simulated cache).')

if __name__=='__main__':run()
