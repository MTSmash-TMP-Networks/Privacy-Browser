'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {publicIP,domainName,siteInfo,registry,makeLookup}=require('../engines/chromium/whois.cjs');
const {Documents}=require('../engines/chromium/documents.cjs');
test('private, local and reserved addresses stay out of public registry lookups',()=>{
  for(const ip of ['192.168.1.176','10.1.2.3','172.16.0.1','100.64.1.1','127.0.0.1','169.254.1.1','192.0.2.1','::1','::ffff:8.8.8.8','fd00::1','fe80::1','2001:db8::1'])assert.equal(publicIP(ip),false,ip);
  for(const ip of ['8.8.8.8','185.204.184.1','2606:4700::1111','2a01:4f8::1'])assert.equal(publicIP(ip),true,ip);
  for(const name of ['eva','eva.local','foo.internal','foo.test','192.168.1.1','foo.onion'])assert.equal(domainName(name),'');
  assert.equal(domainName('WWW.Example.COM.'),'www.example.com');
  const tab={contents:{isDestroyed:()=>false,getURL:()=> 'https://eva.example.com/'},docs:{serverIP:()=> '192.168.1.176'}};
  const info=siteInfo(tab,{live:true});assert.equal(info.local,true);assert.equal(info.domain,'');assert.equal(info.queryIP,'');
});
test('RDAP bootstrap chooses longest prefix and suffix with HTTPS only',()=>{
  const rows={services:[[['8.0.0.0/8'],['https://rir.example.com/rdap/']],[['8.8.8.0/24'],['http://invalid.example.com/','https://specific.example.com/']],[['8.8.8.0/24'],['https://127.0.0.1/']]]};
  assert.equal(registry(rows,'ip','8.8.8.8').href,'https://specific.example.com/');
  assert.equal(registry({services:[[['2600::/12'],['https://rir.example.com/']],[['2606:4700::/32'],['https://specific.example.com/']]]},'ip','2606:4700::1111').hostname,'specific.example.com');
  assert.equal(registry({services:[[['com'],['https://registry.example.com/']],[['example.com'],['https://specific.example.com/']]]},'domain','www.example.com').hostname,'specific.example.com');
  assert.equal(registry({services:[[['com'],['http://insecure.example.com/']]]},'domain','www.example.com'),null);
});
test('server IP is bound to the committed top-level loader, not a subresource or stale page',()=>{
  const dbg=new EventEmitter(),docs=new Documents({debugger:dbg});
  const emit=(method,data,sid)=>dbg.emit('message',{},method,data,sid);
  assert.equal(docs.serverIP('https://example.com/'),'');
  emit('Network.responseReceived',{type:'Document',loaderId:'first',frameId:'top',requestId:'1',response:{url:'https://example.com/',status:200,remoteIPAddress:'8.8.8.8',mimeType:'text/html'}});
  emit('Page.frameNavigated',{frame:{id:'top',loaderId:'first',url:'https://example.com/'}});
  emit('Network.responseReceived',{type:'Document',loaderId:'child',frameId:'child',requestId:'2',response:{url:'https://other.com/',status:200,remoteIPAddress:'1.1.1.1',mimeType:'text/html'}},'child-session');
  assert.equal(docs.serverIP('https://example.com/path'),'8.8.8.8');
  assert.equal(docs.serverIP('https://other.com/'),'');
  emit('Page.frameNavigated',{frame:{id:'top',loaderId:'second',url:'https://other.com/'}});
  assert.equal(docs.serverIP('https://other.com/'),'');
  assert.equal(docs.serverIP('https://example.com/'),'');
});
test('explicit RDAP lookup uses session route, exact HTTPS requests and no browser cookies or paths',async()=>{
  const seen=[],handlers={};const ses={setSpellCheckerEnabled(){},setSpellCheckerLanguages(){},setPermissionCheckHandler(){},setPermissionRequestHandler(){},setDevicePermissionHandler(){},setDisplayMediaRequestHandler(){},on(){},webRequest:{onBeforeRequest(_filter,h){handlers.before=h;}},async setProxy(p){seen.push(p);},async closeAllConnections(){},async fetch(url,options){
    assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.referrerPolicy,'no-referrer');
    handlers.before({url,method:'GET'},r=>assert.equal(r.cancel,false));
    handlers.before({url:'https://unrelated.example.com/',method:'GET'},r=>assert.equal(r.cancel,true));
    seen.push(url);
    if(url.endsWith('/dns.json'))return new Response(JSON.stringify({services:[[['com'],['https://registry.example.com/']]]}));
    if(url.endsWith('/ipv4.json'))return new Response(JSON.stringify({services:[[['8.0.0.0/8'],['https://rir.example.com/']]]}));
    if(url.endsWith('/domain/www.example.com'))return new Response('',{status:404});
    return new Response(JSON.stringify({handle:'fixture'}));
  }};
  const lookup=makeLookup({fromPartition:()=>ses}),grp={live:true,route:'socks5://127.0.0.1:1080'};
  const info={domain:'www.example.com',queryIP:'8.8.8.8',local:false};
  assert.equal(seen.length,0);
  const out=await lookup.lookup(info,grp,()=>true);
  assert.equal(out.domain.query,'example.com');assert.equal(out.ip.query,'8.8.8.8');
  assert.equal(seen[0].proxyRules,grp.route);assert.ok(seen.includes('https://rir.example.com/ip/8.8.8.8'));
  assert.equal(await lookup.lookup({...info,local:true},grp,()=>true),null);
  lookup.reset();
});
