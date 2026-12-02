'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {FileDownloads,safeName}=require('../engines/chromium/file-downloads.cjs');
const {publicUserAgent,chipDownloadTarget,chipNavigation,beginChip,clearChip,noteChip,requestOwners,responseKind,bindNetwork,seal}=require('../engines/chromium/network.cjs');
require('../engines/gecko/extension/policy-data.js');require('../engines/gecko/extension/reviewed.js');require('../engines/gecko/extension/adapter.js');
const adapter=makePrivacyAdapter(policyData);
const signed='https://www.chip.de/downloads/getfile/fluentcleaner_351051?t=1795985890&v=3600&deliver=web&dl=test%3D&s=3c2f693676783f4c7c189d7f172077b6&src=d3d3LmNoaXAuZGU%253D';
const wrap=(v=signed)=>'https://x.chip.de/intern/dl/?url='+encodeURIComponent(v)+'&a001=tracking';
class Item extends EventEmitter{
  constructor(file=''){super();this.file=file;this.n=0;this.paused=false;this.cancelled=false;this.name='file.txt';}
  getURL(){return 'https://files.example/file?secret=never-log';}getFilename(){return this.name;}
  getReceivedBytes(){return this.n;}getTotalBytes(){return 4096;}getSavePath(){return this.file;}
  canResume(){return true;}isPaused(){return this.paused;}
  setSaveDialogOptions(o){this.options=o;}
  pause(){this.paused=true;this.emit('updated',{},'progressing');}
  resume(){this.paused=false;this.emit('updated',{},'progressing');}
  cancel(){this.cancelled=true;this.emit('done',{},'cancelled');}
}
function group(){return {live:true,tabs:new Map([[1,{contents:{id:1,getURL:()=> 'https://www.chip.de/'},pending:'https://x.chip.de/'}]]),origins:new Set()};}
test('public Chromium UA advertises current browser once without Electron',()=>{
  const base='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.109 Safari/537.36';
  for(const p of ['PrivacyBrowser','privacy-browser','Privacy Browser','Electron'])
    assert.equal(publicUserAgent(base.replace(' Chrome/',' '+p+'/0.6.3 Chrome/'),'0.6.7'),base+' PrivacyBrowser/0.6.7');
  assert.equal(publicUserAgent(base,'0.6.7'),base+' PrivacyBrowser/0.6.7');
  assert.equal(publicUserAgent(publicUserAgent(base,'0.6.7'),'0.6.7'),base+' PrivacyBrowser/0.6.7');
});
test('exact CHIP wrapper preserves signed query and rejects arbitrary, malformed or duplicate destinations',()=>{
  assert.equal(chipDownloadTarget(wrap()),signed);
  for(const v of [signed.replace('www.chip.de','evil.example'),signed.replace('https:','http:'),signed.replace('www.chip.de','www.chip.de.evil.example'),signed.replace('www.chip.de','user@www.chip.de'),signed.replace('getfile','login'),signed+'&s=duplicate',signed+'#fragment',signed.replace('deliver=web','deliver=other'),signed.replace('&s=','&bad=')])
    assert.equal(chipDownloadTarget(wrap(v)),null,v);
  assert.equal(chipDownloadTarget(wrap().replace('x.chip.de','x.chip.de.evil.example')),null);
  assert.equal(chipDownloadTarget(wrap()+'&url='+encodeURIComponent(signed)),null);
});
function fakeSession(){
  const s=new EventEmitter();
  for(const n of ['setSpellCheckerEnabled','setSpellCheckerLanguages','setPermissionCheckHandler','setPermissionRequestHandler','setDevicePermissionHandler','setDisplayMediaRequestHandler'])s[n]=()=>{};
  s.webRequest={onBeforeRequest(_f,cb){s.before=cb;},onBeforeSendHeaders(){},onHeadersReceived(){}};
  return s;
}
test('original navigation follows ordinary filter rules; direct selection is separate',async()=>{
  const g=group(),s=fakeSession(),events=[];
  const config={mode:'balanced',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:''};
  bindNetwork(s,g,adapter,()=>adapter.parseConfig(config),x=>events.push(x));
  const req=(changes={})=>new Promise(resolve=>s.before({url:wrap(),resourceType:'mainFrame',webContentsId:1,method:'GET',...changes},resolve));
  assert.deepEqual(await req(),{cancel:false});
  config.blocked='x.chip.de';assert.deepEqual(await req(),{cancel:true});
  assert.equal(g.tabs.get(1).downloadIssue.reason,'rule');
  config.blocked='www.chip.de';assert.deepEqual(await req(),{cancel:false});
  config.blocked='';config.mode='strict';assert.deepEqual(await req(),{cancel:false});
  config.mode='balanced';config.isolated='www.chip.de';assert.deepEqual(await req(),{cancel:false});
  config.isolated='';assert.deepEqual(await req({method:'POST'}),{cancel:false});
  assert.deepEqual(await req({resourceType:'xhr'}),{cancel:false});
  assert.deepEqual(await req({webContentsId:999}),{cancel:true});
  assert.ok(events.includes('rule'));
});
test('file manager measures transfer, pauses, resumes, reveals only saved path and forgets metadata without deleting file',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-file-test-'));
  try{
    const saved=path.join(dir,'file.txt');fs.writeFileSync(saved,'fixture');
    let time=0,shown=[],notices=0;
    const m=new FileDownloads({clock:()=>time,notify:()=>notices++,reveal:p=>shown.push(p)}),g=group(),item=new Item(saved);
    assert.equal(m.track(item,g,{id:9}),false);
    assert.equal(m.track(item,g,{id:1}),true);
    const id=m.list()[0].id;
    time=500;item.n=1024;item.emit('updated',{},'progressing');
    assert.equal(m.list()[0].speed,2048);assert.equal(m.list()[0].bytes,1024);
    assert.equal(m.control(id,'reveal'),false);assert.equal(m.control(id,'remove'),false);
    assert.equal(m.control(id,'pause'),true);assert.equal(m.list()[0].status,'paused');
    assert.equal(m.control(id,'resume'),true);assert.equal(m.list()[0].status,'loading');
    item.emit('updated',{},'interrupted');assert.equal(m.list()[0].canResume,true);
    assert.equal(m.control(id,'resume'),true);
    time=1000;item.n=4096;item.emit('done',{},'completed');
    assert.equal(m.active(),0);assert.equal(m.list()[0].status,'saved');assert.equal(m.list()[0].bytes,4096);
    assert.ok(!JSON.stringify(m.list()).includes('secret='));
    assert.ok(!JSON.stringify(m.list()).includes(dir));
    assert.equal(m.control(id,'reveal'),true);assert.deepEqual(shown,[saved]);
    m.clear();assert.equal(m.list().length,0);assert.ok(fs.existsSync(saved));assert.ok(notices>=4);
    const pending=new Item();m.track(pending,g,{id:1});m.clear();assert.equal(m.active(),1);
    m.closeGroup(g);assert.equal(m.list().length,0);assert.equal(pending.cancelled,true);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('session hook rejects unknown tabs and still prompts for a safe save name',()=>{
  const s=fakeSession(),m=new FileDownloads(),g=group();seal(s,id=>g.tabs.has(id),(item,wc)=>m.track(item,g,wc));
  let denied=0;const e={preventDefault(){denied++;}},item=new Item();item.name='../CON.txt';
  s.emit('will-download',e,item,{id:999});assert.equal(denied,1);assert.equal(m.active(),0);
  s.emit('will-download',e,item,{id:1});assert.equal(denied,1);assert.equal(m.active(),1);
  assert.equal(item.options.defaultPath,'_CON.txt');
  assert.equal(safeName('..'),'download');
  assert.equal(safeName('bad\u202ename.exe'),'bad_name.exe');
  m.closeGroup(g);
});

test('realistic CHIP long signed link remains byte-for-byte intact at navigation boundary',()=>{
  // Synthetic metadata mirrors the outer percent encoding of the reported
  // Franz link. No real expiring download signature or browsing data retained.
  const inner='https://www.chip.de/downloads/getfile/franz-fuer-windows_126177?t=1795988373&v=3600&deliver=web&lastchanged=x20261129124133&dl='+Buffer.from(JSON.stringify({pageTitle:'Franz für Windows',payload:'x'.repeat(1300)})).toString('base64url')+'&s='+'a'.repeat(32)+'&src=d3d3LmNoaXAuZGU%3D';
  const raw=wrap(inner)+'&a016=126177&a018='+encodeURIComponent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/156.0.8078.109');
  const cfg={mode:'balanced',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:''};
  assert.equal(chipNavigation(raw,adapter,adapter.parseConfig(cfg),1),inner);
  for(const changes of [{mode:'strict'},{mode:'isolated'},{blocked:'x.chip.de'},{blocked:'www.chip.de'},{isolated:'x.chip.de'},{trackers:'www.chip.de'}]){
    assert.equal(chipNavigation(raw,adapter,adapter.parseConfig({...cfg,...changes}),1),null);
  }
  assert.equal(chipNavigation(raw,adapter,adapter.parseConfig(cfg),0),null);
  const tab={};beginChip(tab,raw,'wrapper');noteChip(tab,'direct',inner);noteChip(tab,'http',inner,{http:403});
  noteChip(tab,'network-error',inner,{error:'net::ERR_ABORTED'});
  assert.deepEqual(tab.chipTrace.map(x=>[x.stage,x.host,x.http||0]),[['wrapper','x.chip.de',0],['direct','www.chip.de',0],['http','www.chip.de',403],['network-error','www.chip.de',0]]);
  assert.ok(!JSON.stringify(tab.chipTrace).includes('126177'));
  assert.ok(!JSON.stringify(tab.chipTrace).includes('src='));
  for(let i=0;i<40;i++)noteChip(tab,'http',inner,{http:200+i});
  assert.equal(tab.chipTrace.length,32);clearChip(tab);assert.deepEqual(tab.chipTrace,[]);
});
test('request ownership supports Electron optional webContents ID without trusting anonymous downloads',async()=>{
  const g=group(),s=fakeSession();
  const cfg=adapter.parseConfig({mode:'balanced',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:''});
  bindNetwork(s,g,adapter,()=>cfg,()=>{});
  const req=changes=>new Promise(resolve=>s.before({url:wrap(),resourceType:'mainFrame',method:'GET',...changes},resolve));
  assert.deepEqual(await req({webContents:{id:1}}),{cancel:false});
  assert.deepEqual(await req({}),{cancel:true});
});

test('redirect provenance survives missing Electron ownership only for exact native request chain',()=>{
  const g=group();let time=0;
  const o=requestOwners(g,()=>time);
  const first={id:13,url:wrap(),resourceType:'mainFrame',webContentsId:1};
  const missing={id:13,url:wrap(),resourceType:'mainFrame'};
  assert.equal(o.tab(missing),undefined);
  o.allow(first,o.tab(first));
  assert.equal(o.tab(missing),g.tabs.get(1));
  assert.equal(o.tab({...missing,url:'https://evil.example/'}),undefined);
  assert.equal(o.tab({...missing,id:14}),undefined);
  assert.equal(o.tab({...missing,webContentsId:999}),undefined);
  assert.equal(o.tab({...missing,webContentsId:1,webContents:{id:999}}),undefined);
  assert.equal(o.tab({...missing,resourceType:'xhr'}),undefined);
  o.redirect({...missing,redirectURL:signed});
  const next={...missing,url:signed};
  assert.equal(o.tab(next),g.tabs.get(1));o.allow(next,o.tab(next));
  assert.equal(o.tab(missing),undefined);
  time=10*60*1000+1;assert.equal(o.tab(next),undefined);
  o.allow(first,o.tab(first));o.finish(first);assert.equal(o.tab(missing),undefined);
  o.allow(first,o.tab(first));g.tabs.delete(1);assert.equal(o.tab(missing),undefined);
});
test('known redirect request remains filterable when Electron omits tab ID',async()=>{
  const g=group(),s=fakeSession(),input={mode:'balanced',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:''};
  s.webRequest.onBeforeRedirect=(_f,cb)=>s.redirect=cb;
  s.webRequest.onCompleted=(_f,cb)=>s.complete=cb;
  bindNetwork(s,g,adapter,()=>adapter.parseConfig(input),()=>{});
  const req=d=>new Promise(resolve=>s.before(d,resolve));
  const first={id:9,url:wrap(),resourceType:'mainFrame',method:'GET',webContentsId:1};
  const next={id:9,url:signed,resourceType:'mainFrame',method:'GET'};
  assert.deepEqual(await req(first),{cancel:false});
  s.redirect({...first,redirectURL:signed,statusCode:302});
  input.blocked='www.chip.de';assert.deepEqual(await req(next),{cancel:true});
  input.blocked='';assert.deepEqual(await req(next),{cancel:true});
  const again={...first,id:10},later={...next,id:10};
  assert.deepEqual(await req(again),{cancel:false});
  s.redirect({...again,redirectURL:signed,statusCode:302});
  assert.deepEqual(await req(later),{cancel:false});
  s.complete({...later,statusCode:200});
  assert.deepEqual(await req(later),{cancel:true});
  assert.deepEqual(await req(next),{cancel:true});
  assert.equal(responseKind({'Content-Disposition':['attachment; filename="private.exe"']}),'attachment');
  assert.equal(responseKind({'content-type':['text/html; charset=utf-8']}),'html');
});

test('first main-frame navigation does not depend on a stale or destroyed frame',async()=>{
  const g=group(),s=fakeSession(),input={mode:'balanced',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:''};
  s.webRequest.onBeforeSendHeaders=(_f,cb)=>s.headers=cb;
  s.webRequest.onHeadersReceived=(_f,cb)=>s.response=cb;
  bindNetwork(s,g,adapter,()=>adapter.parseConfig(input),()=>{});
  const details={id:43,url:'https://docs.example/verify.html',resourceType:'mainFrame',method:'GET',webContentsId:1,
    get frame(){throw Error('Render frame was destroyed');}};
  assert.deepEqual(await new Promise(resolve=>s.before(details,resolve)),{cancel:false});
  const request=Object.create(details);request.requestHeaders={'User-Agent':'Chrome/156.0 PrivacyBrowser/0.6.8'};
  assert.equal((await new Promise(resolve=>s.headers(request,resolve))).cancel,undefined);
  const response=Object.create(details);response.responseHeaders={'Content-Type':['text/html']};
  assert.equal((await new Promise(resolve=>s.response(response,resolve))).cancel,undefined);
  input.blocked='docs.example';
  assert.deepEqual(await new Promise(resolve=>s.before(details,resolve)),{cancel:true});
});

test('approved script/XHR header callbacks retain original ownership during a SPA route change only',async()=>{
  const g=group(),s=fakeSession(),t=g.tabs.get(1);
  t.documentEpoch=1;t.scrapeEpoch=1;
  s.webRequest.onBeforeSendHeaders=(_f,cb)=>s.headers=cb;
  s.webRequest.onHeadersReceived=(_f,cb)=>s.response=cb;
  s.webRequest.onBeforeRedirect=(_f,cb)=>s.redirect=cb;
  s.webRequest.onCompleted=(_f,cb)=>s.complete=cb;
  const cfg=adapter.parseConfig({mode:'balanced',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:''});
  bindNetwork(s,g,adapter,()=>cfg,()=>{});
  const call=(fn,d)=>new Promise(resolve=>fn(d,resolve));
  for(const [id,resourceType] of [[81,'script'],[82,'xhr']]){
    const req={id,url:'https://www.chip.de/app',resourceType,method:'GET',webContentsId:1};
    const absent={id,url:req.url,resourceType,method:'GET',requestHeaders:{'If-None-Match':'"v1"'}};
    assert.deepEqual(await call(s.before,req),{cancel:false});
    t.scrapeEpoch++;
    assert.equal((await call(s.headers,absent)).requestHeaders['if-none-match'],'"v1"');
    assert.equal((await call(s.response,{...absent,responseHeaders:{ETag:['"v1"']}})).responseHeaders.etag[0],'"v1"');
    for(const bad of [{id:999},{url:'https://other.example/app'},{method:'POST'},{webContentsId:999}]){
      assert.equal((await call(s.headers,{...absent,...bad})).cancel,true);
    }
    assert.equal((await call(s.before,absent)).cancel,true,'A header receipt never grants a new ownerless request');
    // A denied new request invalidates the old record. Register a fresh
    // native request before checking the full-document navigation boundary.
    assert.deepEqual(await call(s.before,req),{cancel:false});
    t.documentEpoch++;
    assert.equal((await call(s.headers,absent)).cancel,true);
  }
});
