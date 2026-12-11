'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'../engines/chromium');
const {Scraper,makeTransport,ENDPOINT}=require(path.join(root,'integrations/tmp-scraper/sender.cjs'));
const collect=require(path.join(root,'integrations/tmp-scraper/collect.cjs'));
const {chromeWords,extraWords}=require(path.join(root,'chrome-words.cjs'));
const {parseBookmarks}=require(path.join(root,'bookmarks.cjs'));
const {raster,cachedIcon}=require(path.join(root,'favicon.cjs'));

function fixture(){
  let url='https://news.example/article',answer,handler,status=201,reachable=true;
  const posted=[],group={live:true,route:'socks5://localhost:1080'};
  const tab={scrapeEpoch:1,contents:{isDestroyed:()=>false,getURL:()=>url,
    async executeJavaScriptInIsolatedWorld(id,scripts){
      assert.equal(id,1624);assert.equal(scripts.length,1);assert.match(scripts[0].code,/collectPage/);
      if (handler) return handler();
      return answer||{documentURL:url,payload:{url,html_content:'<p>A</p>',text_content:'A',image_urls:[],video_urls:[]}};
    }}};
  let current=tab;
  const scraper=new Scraper({current:()=>current,group:()=>group,send(){}},{reset(){},probe:async g=>{assert.equal(g,group);return reachable;},available:g=>g===group&&reachable,post:async(body,g,signal)=>{assert.equal(g,group);assert.equal(signal.aborted,false);posted.push(JSON.parse(body));return status;}});
  return {tab,group,scraper,posted,setURL(v){url=v;},setAnswer(v){answer=v;},setHandler(v){handler=v;},select(v){current=v;},setStatus(v){status=v;},setReachable(v){reachable=v;}};
}

test('menubar has the eight reference labels and every supported locale has complete toolbar text',()=>{
  const fields=['file','edit','view','history','bookmarks','profile','tools','help'];
  assert.deepEqual(fields.map(k=>chromeWords('de')[k]),['Datei','Bearbeiten','Ansicht','Chronik','Lesezeichen','Profile','Extras','Hilfe']);
  const locales=fs.readdirSync(path.resolve(root,'../gecko/extension/_locales'));
  for(const code of locales){
    assert.ok(Object.values({...chromeWords(code),...extraWords(code)}).every(s=>typeof s==='string'&&s.trim().length));
  }
  const html=fs.readFileSync(path.join(root,'ui/index.html'),'utf8');
  for(const id of ['menubar','tabbar','navigation','bookmarkBar','scraper']) assert.match(html,new RegExp('id="'+id+'"'));
  assert.ok(html.indexOf('id="menubar"')<html.indexOf('id="tabbar"')&&html.indexOf('id="navigation"')<html.indexOf('id="bookmarkBar"'));
});

test('native TMP menu discloses receiver and cleartext before sending and ignores a changed active page',()=>{
  const f=fixture(),file=path.join(root,'menus.cjs'),module={exports:{}};
  let template,coords;
  const electron={Menu:{buildFromTemplate(items){template=items;return {popup(pos){coords=pos;}};}},dialog:{}};
  const scoped=createRequire(file);
  vm.runInNewContext('(function(require,module){'+fs.readFileSync(file,'utf8')+'\n})')(name=>name==='electron'?electron:scoped(name),module);
  const host={win:{getContentSize:()=>[800,500]},platform:'linux',code:'de',labels:extraWords('de'),words:chromeWords('de'),tab:f.tab,current:()=>f.tab,epoch:1,tools:{history:[]},bookmarks:[],scraper:f.scraper};
  assert.equal(module.exports.showMenu('scraper',{x:-5,y:82},host),true);
  assert.ok(template.some(x=>x.label===ENDPOINT));assert.ok(template.some(x=>x.label?.includes('Unverschlüsseltes HTTP')));
  assert.equal(coords.x,0);assert.equal(coords.y,82);
  const auto=template.find(x=>x.type==='checkbox');assert.equal(auto.checked,false);assert.match(auto.label,/news\.example/);
  assert.equal(template.some(x=>x.label==='Kompakt senden'),false);
  f.setReachable(false);
  assert.equal(module.exports.showMenu('scraper',{},host),true);
  assert.ok(!template.some(x=>x.label===ENDPOINT||x.label?.includes('Unverschlüsseltes HTTP')||x.label==='Seite jetzt senden …'||x.label?.startsWith('Kompakt-Automodus')));
  assert.ok(template.some(x=>x.label==='Eigene Suchmaschine öffnen'));
  assert.ok(template.some(x=>x.label==='Seite lokal indexieren …'));
  f.setReachable(true);
  assert.equal(module.exports.showMenu('scraper',{},host),true);
  f.tab.scrapeEpoch++;template.find(x=>x.label==='Seite jetzt senden …').click();assert.equal(f.scraper.job,null);
  // The menu is intentionally evaluated in an isolated VM without a
  // global process object. The trusted host supplies the OS explicitly.
  const calls=[];host.run=(...args)=>calls.push(args);
  for(const [platform,modifier] of [['linux','Strg'],['win32','Strg'],['darwin','⌘']]){
    host.platform=platform;
    assert.equal(module.exports.showMenu('view',{},host),true);
    const reload=template.find(x=>x.label==='Neu laden (F5)');
    const hard=template.find(x=>x.label==='Ohne Cache neu laden ('+modifier+'+Umschalt+R)');
    assert.ok(reload);assert.ok(hard);reload.click();hard.click();
    assert.deepEqual(calls.splice(0),[['reload',null],['hardReload',null]]);
  }
});

test('one selected tab sends the expected five fields only on demand and reports server errors',async()=>{
  const f=fixture();
  assert.equal(f.scraper.summary().auto,false);f.scraper.schedule(f.tab);assert.equal(f.scraper.timer,null);
  assert.equal(await f.scraper.send(f.tab,true),false);assert.equal(f.posted.length,0);
  assert.equal(await f.scraper.send(f.tab),true);
  assert.deepEqual(Object.keys(f.posted[0]).sort(),['html_content','image_urls','text_content','url','video_urls']);
  assert.equal(f.scraper.summary().http,201);assert.equal(f.scraper.summary().message,'sent');
  f.setStatus(503);assert.equal(await f.scraper.send(f.tab),false);assert.equal(f.scraper.summary().message,'failed');
  f.setAnswer({error:'sensitive'});assert.equal(await f.scraper.send(f.tab),false);assert.equal(f.posted.length,2);
});

test('scraper reports the number of image links sent, and resets the count on errors or cancellation',async()=>{
  const f=fixture(),url='https://news.example/article';
  f.setAnswer({documentURL:url,payload:{url,html_content:'<img src="https://news.example/image.png">',text_content:'',image_urls:['https://news.example/image.png'],video_urls:[]}});
  assert.equal(await f.scraper.send(f.tab),true);assert.equal(f.scraper.summary().images,1);
  f.setAnswer({error:'sensitive'});assert.equal(await f.scraper.send(f.tab),false);assert.equal(f.scraper.summary().images,0);
  f.scraper.cancel();assert.equal(f.scraper.summary().images,0);
});

test('auto-send is scoped to the allowed origin and selected tab, ignores repeat and background events and resets',async(t)=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture();
  assert.equal(f.scraper.auto(f.tab,'https://other.example',true),false);
  assert.equal(f.scraper.auto(f.tab,'https://news.example',true),true);
  const timer=f.scraper.timer;
  f.scraper.schedule({contents:{isDestroyed:()=>false}});assert.equal(f.scraper.timer,timer);
  t.mock.timers.tick(1199);assert.equal(f.posted.length,0);t.mock.timers.tick(1);
  await new Promise(setImmediate);assert.equal(f.posted.length,1);
  f.scraper.schedule(f.tab);assert.equal(f.scraper.timer,null);
  f.tab.scrapeEpoch++;f.setURL('https://other.example/x');f.scraper.schedule(f.tab);assert.equal(f.scraper.summary().auto,false);
  assert.equal(await f.scraper.send(f.tab,true),false);f.scraper.reset();f.setURL('https://news.example/x');
  assert.equal(f.scraper.summary().auto,false);
});

test('navigation, tab switch or reset during collection drops collected page data',async()=>{
  for(const change of [f=>{f.tab.scrapeEpoch++;},f=>f.select(null),f=>f.scraper.reset(),f=>f.setURL('https://news.example/else')]){
    const f=fixture();let finish;
    f.setHandler(()=>new Promise(r=>{finish=r;}));
    const job=f.scraper.send(f.tab);
    // Wait until the capability probe completes and the DOM capture is pending.
    await new Promise(setImmediate);assert.equal(typeof finish,'function');change(f);
    finish({documentURL:'https://news.example/article',payload:{url:'https://news.example/article',html_content:'x',text_content:'x',image_urls:[],video_urls:[]}});
    assert.equal(await job,false);assert.equal(f.posted.length,0);
  }
});

test('a pending indexer probe cannot authorize capture after navigation or reset',async()=>{
  for(const change of [f=>{f.tab.scrapeEpoch++;},f=>f.select(null),f=>f.scraper.reset(),f=>f.setURL('https://news.example/else')]){
    const f=fixture();let complete,captures=0;
    f.scraper.transport.probe=()=>new Promise(resolve=>{complete=resolve;});
    f.setHandler(()=>{captures++;throw Error('capture must not start');});
    const job=f.scraper.send(f.tab);
    assert.equal(typeof complete,'function');
    change(f);complete(true);
    assert.equal(await job,false);
    assert.equal(captures,0);assert.equal(f.posted.length,0);
  }
});

test('transport admits only OPTIONS and POST on one target, uses the chosen proxy and omits credentials, cache and redirects',async()=>{
  const seen=[],permissions={},s={webRequest:{onBeforeRequest(_urls,fn){s.filter=fn;}},
    async setProxy(p){seen.push(p);},async fetch(url,options){seen.push({url,options});return {status:204,url,redirected:false,headers:new Headers({allow:'OPTIONS, POST'}),body:null};},
    on(){},setSpellCheckerEnabled(){},setSpellCheckerLanguages(){},async closeAllConnections(){}};
  for(const k of ['PermissionCheck','PermissionRequest','DisplayMediaRequest','DevicePermission'])s['set'+k+'Handler']=fn=>{permissions[k]=fn;};
  const service=makeTransport({fromPartition(name,options){assert.ok(!name.startsWith('persist:'));assert.equal(options.cache,false);return s;}});
  const group={live:true,route:'socks5://localhost:1080'};
  assert.equal(await service.post('{}',group,new AbortController().signal),204);
  assert.equal(seen[0].proxyRules,group.route);assert.equal(seen[1].url,ENDPOINT);
  assert.equal(seen.length,3);assert.equal(seen[2].url,ENDPOINT);
  assert.deepEqual(seen.slice(1).map(({options:o})=>[o.method,o.credentials,o.redirect,o.cache,o.referrerPolicy]),[['OPTIONS','omit','error','no-store','no-referrer'],['POST','omit','error','no-store','no-referrer']]);
  assert.equal(seen[1].options.body,undefined);assert.equal(seen[2].options.body,'{}');
  for(const [method,url,allowed] of [['OPTIONS',ENDPOINT,true],['POST',ENDPOINT,true],['GET',ENDPOINT,false],['POST',ENDPOINT+'/other',false],['OPTIONS',ENDPOINT+'/other',false]])
    s.filter({method,url},result=>assert.equal(result.cancel,!allowed));
  assert.equal(permissions.PermissionCheck(),false);service.reset();
});

test('collection skips password documents and private UI before reading DOM contents',()=>{
  function run(protocol,hasPassword){
    return vm.runInNewContext('('+collect.toString()+')()',{
      location:{href:protocol+'//unit.example/',protocol},
      document:{documentElement:{},body:{},querySelector(sel){assert.equal(sel,'input[type=password]');return hasPassword;}},URL});
  }
  assert.equal(run('https:',true).error,'sensitive');assert.equal(run('privacy-ui:',false).error,'page');
});

test('HTML bookmark import decodes exported titles, deduplicates URLs and excludes local or credentialled targets',()=>{
  const raw='<DL><DT><A HREF="https://a.example/x?q=1&amp;n=2">München &amp; Köln</A>\n<DT><A HREF="https://a.example/x?q=1&amp;n=2">dup</A><DT><A HREF="file:///tmp/local">local</A><DT><A HREF="https://me:pw@a.example/">login</A><DT><A HREF=about:blank>empty</A></DL>';
  assert.deepEqual(parseBookmarks(raw),[{url:'https://a.example/x?q=1&n=2',title:'München & Köln'}]);
});

test('favicon can use a local raster and never fetches arbitrary image URLs from the trusted UI',async()=>{
  const image=fs.readFileSync(path.join(root,'ui/tmp-scraper.png')).toString('base64');assert.ok(raster(image).startsWith('data:image/png;base64,'));
  assert.equal(raster(Buffer.from('<svg/>').toString('base64')),'');
  const methods=[],urls=['https://one.example/favicon.png','https://cdn.example/icon.png'];
  const wc={isDestroyed:()=>false,getURL:()=>'https://one.example/',debugger:{async sendCommand(name){
    methods.push(name);return name==='Page.getResourceTree'?{frameTree:{frame:{id:'root',url:'https://one.example/'},resources:urls.map(url=>({type:'Image',url}))}}:{content:image,base64Encoded:true};
  }}};
  assert.equal(await cachedIcon(wc,['https://two.example/pixel']),'');assert.deepEqual(methods,['Page.getResourceTree']);
  for(const url of urls)assert.ok((await cachedIcon(wc,[url])).startsWith('data:image/png;'));
  assert.equal(methods.at(-1),'Page.getResourceContent');
});

test('visual snapshot embeds only allowlisted loaded raster resources; never fetches private URLs',async()=>{
  const {embedAssets}=require(path.join(root,'integrations/tmp-scraper/snapshot.cjs'));
  const png=fs.readFileSync(path.join(root,'ui/tmp-scraper.png')).toString('base64');
  const t=i=>'pbasset-'+('a'.repeat(32))+'-'+i+'-end';
  const url='https://news.example/article';
  const list=[{url:'https://cdn.example/p.png',token:t(0)},{url:'https://cdn.example/p.png?sig=secret',token:t(1)},{url:'https://cdn.example/missing.png',token:t(2)},{url:'data:image/png;base64,'+png,token:t(3)},{url:'https://cdn.example/not-image',token:t(4)}];
  const calls=[];const wc={getURL:()=>url,debugger:{async sendCommand(name,arg){calls.push([name,arg]);if(name==='Page.getResourceTree')return {frameTree:{frame:{id:'main',url},resources:[{url:list[0].url,type:'Image',mimeType:'image/png'},{url:list[1].url,type:'Image',mimeType:'image/png'},{url:list[4].url,type:'Document',mimeType:'text/html'}]}};return {content:png,base64Encoded:true};}}};
  const result=await embedAssets(wc,list.map(a=>'<img src="'+a.token+'">').join(''),{assets:list,omitted:0},()=>true);
  assert.equal(result.embedded,2);assert.equal(result.missing,3);assert.ok(!result.html.includes('pbasset-'));assert.ok(!result.html.includes('secret'));
  assert.deepEqual(calls.filter(x=>x[0]==='Page.getResourceContent').map(x=>x[1].url),[list[0].url]);
  await assert.rejects(embedAssets(wc,'<p>'+t(0),{assets:[list[0]],omitted:0},()=>false),/cancelled/);
});

test('visual sends require manual choice and retain exact existing API fields',async()=>{
  const f=fixture(),url='https://news.example/article',token='pbasset-'+('b'.repeat(32))+'-0-end';
  const png=fs.readFileSync(path.join(root,'ui/tmp-scraper.png')).toString('base64');
  f.setAnswer({documentURL:url,payload:{url,html_content:'<img src="'+token+'">',text_content:'',image_urls:[],video_urls:[]},snapshot:{assets:[{url:'data:image/png;base64,'+png,token}],omitted:0}});
  assert.equal(await f.scraper.send(f.tab,true,true),false);
  assert.equal(await f.scraper.send(f.tab,false,true),true);
  assert.equal(f.scraper.summary().embedded,1);assert.equal(f.scraper.summary().visual,true);
  assert.deepEqual(Object.keys(f.posted[0]).sort(),['html_content','image_urls','text_content','url','video_urls']);
  assert.match(f.posted[0].html_content,/data:image\/png;base64,/);
});

test('large visual copy falls back to the existing five-field compact payload and reports the limit',async()=>{
  const f=fixture();let calls=0;
  f.setHandler(()=>++calls===1?{error:'size'}:{documentURL:'https://news.example/article',payload:{url:'https://news.example/article',html_content:'<p>compact</p>',text_content:'compact',image_urls:['https://cdn.example/photo.jpg'],video_urls:[]}});
  assert.equal(await f.scraper.send(f.tab,false,true),true);
  assert.equal(calls,2);assert.equal(f.posted.length,1);
  assert.deepEqual(Object.keys(f.posted[0]).sort(),['html_content','image_urls','text_content','url','video_urls']);
  assert.equal(f.scraper.summary().snapshotFallback,true);assert.equal(f.scraper.summary().visual,false);
  assert.equal(f.scraper.summary().images,1);
});
