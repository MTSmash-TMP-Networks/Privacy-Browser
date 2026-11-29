// SPDX-License-Identifier: MIT
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../engines/gecko/extension');
require(path.join(root,'policy-data.js'));
require(path.join(root,'adapter.js'));
const adapter = makePrivacyAdapter(policyData);
const base = {mode:'strict', blocked:'', trackers:'', isolated:'', pairs:''};
const cfg = props => adapter.parseConfig({...base,...props});
const top = 'https://main.example';
const d = additions => ({url:top+'/r', type:'script',tabId:3,frameId:0,documentUrl:top+'/page',method:'GET',...additions});
const verdict = (details, props={}) => adapter.decide(d(details),cfg(props));
const headers = (details, direction='response', props={}) => adapter.revise(d(details),direction,cfg(props));
test('positive control and unknown resource types',()=>{
  assert.equal(verdict({}),'allow'); assert.equal(verdict({type:'new-type'}),'context');
  assert.equal(verdict({type:'main_frame',documentUrl:undefined}),'allow');
});
test('unknown, opaque and ownerless contexts fail closed',()=>{
  for(const z of [{documentUrl:'data:text/html,x'},{tabId:-1},{frameId:-1},{frameId:7,frameAncestors:[]},{url:'file:///tmp/x'},{type:'main_frame',frameId:-1,documentUrl:null}])
    assert.equal(verdict(z),'context');
});
test('sibling host, port and scheme are distinct in the prototype',()=>{
  for (const url of ['https://sub.main.example/x','http://main.example/x','https://main.example:444/x'])
    assert.equal(verdict({url}),'script');
});
test('deep frame cannot upgrade a third-party initiator to first party',()=>{
  const z={frameId:2,frameAncestors:[{frameId:1,url:'https://else.example'},{frameId:0,url:top}],documentUrl:top,url:top+'/x'};
  assert.equal(verdict(z),'script');
  assert.equal(verdict({...z,frameAncestors:[{frameId:0,url:'about:blank'}]}),'context');
});
test('exact script exception works for this top origin only',()=>{
  const p={pairs:top+' https://cdn.example'}, z={url:'https://cdn.example/a.js'};
  assert.equal(verdict(z,p),'allow');
  for(const change of [{documentUrl:'https://different.example'},{url:'https://cdn.example:444/a'},{url:'https://sub.cdn.example/a'}])
    assert.equal(verdict({...z,...change},p),'script');
  assert.equal(verdict({...z,frameId:2,frameAncestors:[{frameId:0,url:top}]},p),'script');
});
test('denials and closed script mode outrank exceptions',()=>{
  const p={pairs:top+' https://cdn.example'}, z={url:'https://cdn.example/a.js'};
  for(const [extra,reason] of [[{blocked:'cdn.example'},'rule'],[{trackers:'cdn.example'},'tracker'],[{isolated:'main.example'},'script'],[{mode:'isolated'},'script']])
    assert.equal(verdict(z,{...p,...extra}),reason);
});
test('only foreign images are blocked by image rule, pings and media are sealed',()=>{
  assert.equal(verdict({type:'image'}),'allow');
  for(const type of ['image','imageset']) assert.equal(verdict({url:'https://img.example/x',type}),'image');
  for(const type of ['ping','beacon','csp_report']) assert.equal(verdict({type}),'ping');
  assert.equal(verdict({type:'media'}),'media');
});
test('exact IDNA hosts and label boundaries, no suffix guessing',()=>{
  assert.equal(verdict({url:'https://xn--bcher-kva.example/p',type:'image'},{blocked:'Bücher.example.'}),'rule');
  assert.equal(verdict({url:'https://notblocked.example/x',type:'image'},{blocked:'blocked.example'}),'image');
});
test('invalid entries cannot silently enlarge a permission',()=>{
  for(const input of [{blocked:'*.example.org'},{blocked:'ok.example/a'},{blocked:'user@host'},{blocked:'-bad.example'},{blocked:'host:80'},{pairs:top+' https://cdn.example/a.js'},{pairs:'https://user:pass@main.example https://cdn.example'},{pairs:'* *'},{pairs:'https://*.example https://cdn.example'},{pairs:top+' '+top+' '+top},{mode:'typo'},{trackers:'a\n'.repeat(129)}])
    assert.throws(()=>cfg(input));
});
test('all visible third-party cookie headers removed, existing CSP and HSTS preserved',()=>{
  const h=[{name:'Set-Cookie',value:'a=1'},{name:'SET-cookie',value:'b=2'},{name:'Content-Security-Policy',value:"default-src 'self'"},{name:'Strict-Transport-Security',value:'max-age=60'}];
  const r=headers({responseHeaders:h,url:'https://cdn.example/x'});
  assert.deepEqual(r.headers,h.slice(2)); assert.deepEqual(r.events,['cookie','cookie']);
  assert.equal(headers({responseHeaders:h}).headers.length,4);
});
test('conditional write is cancelled; no unconditional application write',()=>{
  for(const method of ['POST','PUT','PATCH','DELETE']) for(const name of ['If-Match','If-None-Match','If-Unmodified-Since'])
    assert.equal(headers({method,requestHeaders:[{name,value:'opaque'}]},'request').cancel,true);
  const r=headers({requestHeaders:[{name:'If-None-Match',value:'x'},{name:'Authorization',value:'example'}]},'request');
  assert.deepEqual(r.headers,[{name:'Authorization',value:'example'}]);
});
test('ETags, hints, referrer and reporting removed; unknown field names preserved safely',()=>{
  assert.deepEqual(headers({responseHeaders:[{name:'eTaG'},{name:'ACCEPT-CH'},{name:'Reporting-Endpoints'},{name:'NEL'},{name:'Last-Modified'}]}).headers,[]);
  const h=[{name:'Sec-CH-UA-Model'},{name:'Referer'},{name:'Origin'},{name:'constructor'}];
  assert.deepEqual(headers({requestHeaders:h},'request').headers,h.slice(2));
});
test('isolation adds its policy without editing the site CSP',()=>{
  const first={name:'content-security-policy',value:"default-src 'self'"};
  const r=headers({type:'main_frame',responseHeaders:[first]},'response',{mode:'isolated'});
  assert.equal(r.headers[0],first); assert.match(r.headers[1].value,/script-src 'none'/);
});
test('published manifest and translations contain no network or storage permission beyond request filtering',()=>{
  const m=JSON.parse(fs.readFileSync(path.join(root,'manifest.json')));
  assert.deepEqual(m.permissions,['<all_urls>','webRequest','webRequestBlocking']);
  assert.ok(!m.content_scripts && !m.externally_connectable && !m.update_url);
  const langs=fs.readdirSync(path.join(root,'_locales'));
  const messages=lang=>JSON.parse(fs.readFileSync(path.join(root,'_locales',lang,'messages.json')));
  const keys=Object.keys(messages('de')).sort(); assert.equal(langs.length,17);
  for(const lang of langs) {const bundle=messages(lang); assert.deepEqual(Object.keys(bundle).sort(),keys); for(const k of keys)assert.ok(bundle[k].message.trim());}
});
test('real background listeners wire filters, counters, validation and popup-only IPC',async()=>{
  const hooks={}; const event=key=>({addListener:fn=>{hooks[key]=fn;}});
  const id='policy-lab@privacy.invalid', getURL=x=>'moz-extension://local/'+x;
  const browser={webRequest:{onBeforeRequest:event('request'),onBeforeSendHeaders:event('send'),onHeadersReceived:event('received')},runtime:{onMessage:event('ipc'),id,getURL}};
  const env=vm.createContext({URL,browser});
  for(const file of ['policy-data.js','adapter.js','background.js']) vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),env);
  const caller={id,url:getURL('popup.html')}, ipc=(msg,from=caller)=>hooks.ipc(msg,from);
  assert.equal(ipc({type:'read'},{id,url:top}),undefined);
  assert.equal(ipc({type:'read'},{id:'foreign',url:caller.url}),undefined);
  assert.equal(hooks.request(d({url:'https://assets.example/p',type:'image'})).cancel,undefined);
  assert.equal(hooks.request(d({url:'https://assets.example/tracking-pixel.gif',type:'image'})).cancel,true);
  assert.equal((await ipc({type:'counts'})).tracker,1);
  assert.equal(await ipc({type:'apply',config:{...base,mode:'isolated'}}),true);
  assert.equal(await ipc({type:'apply',config:{...base,mode:'bad'}}),false);
  assert.equal((await ipc({type:'read'})).mode,'isolated');
  assert.equal(hooks.request(d({})).cancel,true);
  assert.equal(hooks.send(d({method:'PUT',requestHeaders:[{name:'If-Match',value:'x'}]})).cancel,true);
  assert.equal(hooks.received(d({responseHeaders:[{name:'ETag',value:'x'}]})).responseHeaders.length,0);
  const snapshot=await ipc({type:'counts'}); assert.ok(Object.values(snapshot).every(Number.isInteger));
});

test('third-party document receives cumulative script protection even in strict mode',()=>{
  const r=headers({type:'sub_frame',frameId:2,frameAncestors:[{frameId:0,url:top}],url:'https://other.example/',responseHeaders:[]});
  assert.match(r.headers[0].value,/worker-src 'none'/);
});
test('malformed engine metadata is denied without a partial header mutation',()=>{
  assert.equal(verdict({frameId:3,frameAncestors:[null]}),'context');
  assert.equal(headers({responseHeaders:[{name:'ETag'},null]}).cancel,true);
});

test('reviewed login SDK exception is limited to the exact HTTPS pair in everyday mode',()=>{
  const site='https://portal.example',cdn='https://connect.facebook.net';
  const q={url:cdn+'/sdk.js',documentUrl:site,type:'script',tabId:3,frameId:0,method:'GET'};
  const c={...base,mode:'balanced',pairs:site+' '+cdn};
  assert.equal(adapter.decide(q,adapter.parseConfig(c)),'allow');
  for(const [change,extra] of [[{type:'image'},{}],[{documentUrl:'https://other.example'},{}],[{},{trackers:'connect.facebook.net'}]])
    assert.equal(adapter.decide({...q,...change},adapter.parseConfig({...c,...extra})),'tracker');
});