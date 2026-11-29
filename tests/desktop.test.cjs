'use strict';
const t=require('node:test'), a=require('node:assert/strict');
const {webURL,address,bindNetwork,routes}=require('../engines/chromium/network.cjs');
require('../engines/gecko/extension/policy-data');require('../engines/gecko/extension/adapter');
const adapter=makePrivacyAdapter(policyData), raw={mode:'isolated',identity:'uniform',blocked:'',trackers:'',isolated:'',pairs:''};
function setup(mode='isolated'){
  const hooks={},session={webRequest:{},on:(n,f)=>hooks[n]=f};
  for(const n of ['setSpellCheckerEnabled','setSpellCheckerLanguages','setPermissionCheckHandler','setPermissionRequestHandler','setDevicePermissionHandler','setDisplayMediaRequestHandler'])session[n]=f=>hooks[n]=f;
  for(const n of ['onBeforeRequest','onBeforeSendHeaders','onHeadersReceived'])session.webRequest[n]=(_,f)=>hooks[n]=f;
  const origin='https://a.example';const owner={origin,live:true,origins:new Set([origin]),tabs:new Map([
    [19,{contents:{id:19,getURL:()=>origin},pending:origin}]])};
  const cfg=adapter.parseConfig({...raw,mode});const counts=[];
  bindNetwork(session,owner,adapter,()=>cfg,k=>counts.push(k));
  function call(name,extra={}) {let result;hooks[name]({url:owner.origin+'/res',webContentsId:19,resourceType:'image',method:'GET',...extra},r=>{result=r;});return result;}
  return {hooks,call,counts};
}
t('address bar accepts web addresses and rejects dangerous or ambiguous schemes',()=>{
  a.equal(address('example.org').origin,'https://example.org');a.equal(address('localhost:8080').port,'8080');
  for(const x of ['file:///a','javascript:alert(1)','data:text/plain,x','https://user:password@a.example','https://a.example\\evil','ftp://host','','chrome://flags'])a.equal(address(x),null);
  a.equal(webURL('https://a.example/x y'),null);
});
t('native permission checks and downloads have default-deny handlers',()=>{
  const {hooks}=setup();a.equal(hooks.setPermissionCheckHandler(null,'media'),false);
  for(const p of ['microphone','media','camera','unknown'])hooks.setPermissionRequestHandler(null,p,x=>a.equal(x,false));
  hooks.setDisplayMediaRequestHandler({},x=>a.deepEqual(x,{}));a.equal(hooks.setDevicePermissionHandler({}),false);
  let blocked=false;hooks['will-download']({preventDefault:()=>blocked=true});a.ok(blocked);
});
t('request adapter binds the owning view and rejects unknown, third-party and ownerless requests',()=>{
  const {call}=setup();
  a.equal(call('onBeforeRequest').cancel,false);
  for(const extra of [{webContentsId:1},{webContentsId:undefined},{resourceType:'missing'},{resourceType:'script'},{url:'https://other.example/i.gif'},{url:'https://a.example/1x1.gif'},{url:'https://a.example/x',resourceType:'media'}])
    a.equal(call('onBeforeRequest',extra).cancel,true);
});
t('cumulative site CSP, cookies, ETag and conditional writes',()=>{
  const {call}=setup();
  const d=call('onHeadersReceived',{resourceType:'mainFrame',responseHeaders:{ETag:['x'],'content-security-policy':["default-src 'self'"],'set-cookie':['site=a']}});
  a.equal(d.responseHeaders.etag,undefined);a.equal(d.responseHeaders['content-security-policy'].length,2);
  a.deepEqual(d.responseHeaders['set-cookie'],['site=a']);a.match(d.responseHeaders['permissions-policy'][0],/microphone=\(\)/);
  a.ok(call('onBeforeSendHeaders',{method:'PUT',requestHeaders:{'If-Match':'x'}}).cancel);
  a.deepEqual({...call('onBeforeSendHeaders',{requestHeaders:{Referer:'a',Cookie:'ok'}}).requestHeaders},{cookie:'ok'});
});
t('default browsing preserves cross-site POST, CDN assets, validators, native cookie attributes and WebSockets',()=>{
  const {call}=setup('balanced');
  for(const resourceType of ['mainFrame','subFrame','script','image','stylesheet','font','xhr','media','webSocket','other'])
    a.equal(call('onBeforeRequest',{url:'https://b.example/app',method:'POST',resourceType}).cancel,false);
  const resp=call('onHeadersReceived',{responseHeaders:{'Set-Cookie':['x=1; HttpOnly; Secure; SameSite=None; Partitioned'],ETag:['stock']}});
  a.ok(resp.responseHeaders['set-cookie'][0].includes('Partitioned'));a.deepEqual(resp.responseHeaders.etag,['stock']);
  const write=call('onBeforeSendHeaders',{url:'https://b.example/item',method:'PUT',requestHeaders:{'If-Match':'stock',Origin:'https://a.example'}});
  a.equal(write.requestHeaders['if-match'],'stock');a.equal(write.requestHeaders.origin,'https://a.example');
});
t('proxy routes accept SOCKS5 only, validate all entries, and forbid DIRECT fallbacks',()=>{
  a.deepEqual(routes('socks5://127.0.0.1:1080\nsocks5://[::1]:9050'),['socks5://127.0.0.1:1080','socks5://[::1]:9050']);
  for(const value of ['direct://','http://bad:123','socks5://u:p@host:123','socks5://host','socks5://host:1080/path','socks5://host:1080,DIRECT'])a.throws(()=>routes(value));
  a.deepEqual(routes(''),[]);
});
t('stable session/site identity only in script-blocked documents',()=>{
  const ua='Mozilla/5.0 (X11; Linux x86_64; rv:153.0) Gecko/20100101 Firefox/153.0';
  const d={url:'https://example.org/',type:'main_frame',tabId:1,frameId:0,method:'GET',requestHeaders:[{name:'User-Agent',value:ua}]};
  for(const identity of ['session','site']){
    const cfg=adapter.parseConfig({...raw,identity});const r=()=>adapter.revise(d,'request',cfg);
    a.equal(r().headers[0].value,r().headers[0].value);a.ok(r().events.includes('header'));
    const normal=adapter.revise(d,'request',adapter.parseConfig({...raw,mode:'strict',identity}));
    a.equal(normal.headers[0].value,ua);a.deepEqual(normal.events,[]);
  }
});
t('built-in trackers match DNS label boundaries and ignore unrelated hosts',()=>{
  const cfg=adapter.parseConfig(raw), decide=host=>adapter.decide({url:'https://'+host+'/',type:'main_frame',tabId:4,frameId:0},cfg);
  a.equal(decide('stats.g.doubleclick.net'),'tracker');a.equal(decide('notdoubleclick.net'),'allow');
});
t('opt-in scripting belongs to the exact HTTPS origin and a blocking rule wins',()=>{
  const d={url:'https://a.example/app.js',documentUrl:'https://a.example/app',type:'script',tabId:2,frameId:0,method:'GET'};
  const config=overrides=>adapter.parseConfig({...raw,active:'https://a.example',...overrides});
  a.equal(adapter.decide(d,config({})),'allow');
  a.equal(adapter.decide({...d,url:'https://a.example:8443/app.js',documentUrl:'https://a.example:8443/app'},config({})),'script');
  a.equal(adapter.decide(d,config({isolated:'a.example'})),'script');
  for(const active of ['http://a.example','https://user@a.example','https://a.example/scope','https://*.a.example'])a.throws(()=>config({active}));
});
