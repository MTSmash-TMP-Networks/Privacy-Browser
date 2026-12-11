'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Profile}=require('../engines/chromium/profile.cjs');
const {SiteSessions,cookieParam,snapshot,trustedHost}=require('../engines/chromium/site-sessions.cjs');
const {exceptionKey,permit}=require('../engines/chromium/cert-exceptions.cjs');
const phrase='fixture master passphrase';
const cookie=(extra={})=>({name:'session',value:'secret-fixture-cookie',domain:'.example.test',path:'/',secure:true,httpOnly:true,session:true,expires:-1,sameSite:'Lax',priority:'Medium',sourceScheme:'Secure',sourcePort:443,...extra});
function group(cookies=[]){const state={cookies,calls:[]};const contents={id:1,isDestroyed:()=>false,getURL:()=> 'https://www.example.test/',debugger:{isAttached:()=>true,async sendCommand(m,p){state.calls.push([m,p]);if(m==='Network.getAllCookies')return {cookies:state.cookies};if(m==='Network.setCookie'){state.cookies.push(cookie({...p,domain:p.domain||new URL(p.url).hostname,session:!p.expires,expires:p.expires??-1}));return {success:true};}throw Error(m);}}};return {live:true,tabs:new Map([[1,{contents,scrapeEpoch:1}]]),trustedHosts:new Set(['www.example.test']),unsafeHosts:new Set(),state};}
test('cookie snapshot preserves scope, attributes and session status; rejects third-party, partitioned, expired and unsafe cookies',()=>{
 const hosts=new Set(['www.example.test']),rows=[cookie(),cookie({domain:'www.example.test',name:'host'}),cookie({domain:'evil-example.test'}),cookie({domain:'other.test'}),cookie({partitionKey:{topLevelSite:'https://other.test'}}),cookie({partitionKeyOpaque:true}),cookie({session:false,expires:10}),cookie({session:false,expires:3000,name:'persistent'})];
 const out=snapshot(rows,hosts,new Set(),1000);assert.deepEqual(out.cookies.map(c=>c.name),['session','host','persistent']);assert.deepEqual(out.hosts,['www.example.test']);
 const a=cookieParam(out.cookies[0],hosts,new Set(),1000);assert.equal(a.domain,'.example.test');assert.equal(a.httpOnly,true);assert.equal(a.secure,true);assert.equal(a.sameSite,'Lax');assert.equal('expires'in a,false);assert.equal(a.sourcePort,443);
 const b=cookieParam(out.cookies[1],hosts,new Set(),1000);assert.equal('domain'in b,false);assert.equal(b.url,'https://www.example.test/');assert.equal(cookieParam(out.cookies[2],hosts,new Set(),1000).expires,3000);
 assert.equal(snapshot(rows,hosts,new Set(['www.example.test']),1000).cookies.length,0);assert.equal(trustedHost('http://example.test'),null);assert.equal(trustedHost('https://www.example.test/'),'www.example.test');
});
test('encrypted profile survives a close and unlock, preserving session cookies and logout deletions',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-site-session-'));let p=new Profile(dir);
 try{await p.access(phrase,true);let s=new SiteSessions(p),g=group([cookie()]);await s.restore(g);await s.finish(g);p.lock();assert.ok(!fs.readFileSync(p.file).includes(Buffer.from('secret-fixture-cookie')));
 p=new Profile(dir);await p.access(phrase,false);s=new SiteSessions(p);g=group();await s.restore(g);assert.equal(g.state.cookies[0].value,'secret-fixture-cookie');assert.equal(g.state.cookies[0].session,true);g.state.cookies=[];await s.finish(g);p.lock();await p.access(phrase,false);assert.equal(p.read().websiteSessions.cookies.length,0);
 }finally{p.lock();fs.rmSync(dir,{recursive:true,force:true});}
});
test('final checkpoint can read the cookie jar through another live protected tab',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-site-session-retry-'));const p=new Profile(dir);
 try{
  await p.access(phrase,true);const s=new SiteSessions(p),g=group([cookie()]);
  await s.restore(g);
  const old=g.tabs.get(1),next=group([cookie({value:'newest-fixture'})]).tabs.get(1);
  old.contents.debugger.sendCommand=async()=>{throw Error('Target closed');};
  g.tabs.set(2,next);
  await s.finish(g);assert.equal(p.read().websiteSessions.cookies[0].value,'newest-fixture');
 }finally{p.lock();fs.rmSync(dir,{recursive:true,force:true});}
});
test('failed or partial cookie restoration cannot overwrite the last successful encrypted snapshot',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-site-session-failed-'));const p=new Profile(dir);
 try{
  await p.access(phrase,true);let s=new SiteSessions(p),g=group([cookie(),cookie({name:'second'})]);
  await s.restore(g);await s.finish(g);
  const previous=p.read().websiteSessions;
  s=new SiteSessions(p);g=group();
  const dbg=g.tabs.get(1).contents.debugger,send=dbg.sendCommand.bind(dbg);
  dbg.sendCommand=async(m,arg)=>{if(m==='Network.setCookie'&&arg.name==='second')return {success:false};return send(m,arg);};
  await assert.rejects(s.restore(g),/session-unavailable/);
  assert.equal(g.state.cookies.length,1);
  await s.save(g);
  await assert.rejects(s.finish(g),/session-unavailable/);
  assert.deepEqual(p.read().websiteSessions,previous);
  s=new SiteSessions(p);g=group();await s.restore(g);assert.equal(g.state.cookies.length,2);
  g.tabs.clear();await assert.rejects(s.finish(g),/session-unavailable/);
  assert.deepEqual(p.read().websiteSessions,previous);
 }finally{p.lock();fs.rmSync(dir,{recursive:true,force:true});}
});
test('new identity while locked discards saved cookie snapshot at the next unlock; opt-out removes stored cookies',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-site-session-'));const p=new Profile(dir);try{await p.access(phrase,true);let s=new SiteSessions(p),g=group([cookie()]);await s.restore(g);await s.finish(g);p.lock();await s.finish(g,{forget:true});assert.ok(fs.existsSync(path.join(dir,'discard-website-sessions')));await p.access(phrase,false);g=group();await s.restore(g);assert.equal(g.state.cookies.length,0);assert.equal(p.read().websiteSessions,undefined);g.state.cookies=[cookie()];await s.save(g);await s.option(g,false);assert.equal(p.read().rememberSessions,false);assert.equal(p.read().websiteSessions,undefined);await s.finish(g);assert.equal(p.read().websiteSessions,undefined);}finally{p.lock();fs.rmSync(dir,{recursive:true,force:true});}
});
test('certificate decision is explicit, main-frame only, exact-origin and certificate-bound',async()=>{
 const grp=group(),tab=grp.tabs.get(1),url='https://www.example.test/',cert={fingerprint:'AA:BB'},error='net::ERR_CERT_AUTHORITY_INVALID';let chosen=0,calls=0;
 const args={grp,tab,url,cert,error,isMainFrame:true,dialog:{async showMessageBox(_win,opts){calls++;assert.equal(opts.defaultId,0);return {response:chosen};}},win:{isDestroyed:()=>false},de:true,send(){}};
 const run=(extra={})=>new Promise(reply=>permit({...args,...extra,reply}));
 assert.equal(await run({isMainFrame:false}),false);assert.equal(calls,0);assert.equal(await run({error:'net::ERR_CERT_REVOKED'}),false);assert.equal(calls,0);assert.equal(await run(),false);chosen=1;assert.equal(await run(),true);assert.equal(tab.certWarning,'https://www.example.test');assert.ok(grp.unsafeHosts.has('www.example.test'));assert.equal(await run({isMainFrame:false}),true);assert.equal(calls,2);assert.equal(await run({cert:{fingerprint:'DIFFERENT'},isMainFrame:false}),false);assert.equal(await run({url:'https://other.test/',isMainFrame:false}),false);assert.equal(exceptionKey('http://www.example.test/',error,cert),null);
});
test('stale certificate dialog cannot approve a new navigation',async()=>{
 const grp=group(),tab=grp.tabs.get(1);let resolve;const decision=new Promise(r=>resolve=r);const pending=new Promise(reply=>permit({grp,tab,url:'https://www.example.test/',error:'net::ERR_CERT_DATE_INVALID',cert:{fingerprint:'fixture'},isMainFrame:true,win:{isDestroyed:()=>false},dialog:{showMessageBox:()=>decision},de:false,send(){},reply}));tab.scrapeEpoch++;resolve({response:1});assert.equal(await pending,false);assert.equal(grp.unsafeHosts.size,0);
});

test('certificate approval completes even if a navigating renderer cannot receive UI state',async()=>{
 const grp=group(),tab=grp.tabs.get(1),win={isDestroyed:()=>false};
 const args={grp,tab,win,url:'https://www.example.test/',error:'ERR_CERT_AUTHORITY_INVALID',cert:{fingerprint:'fixture'},isMainFrame:true,de:true,dialog:{showMessageBox:async()=>({response:1})},send(){throw Error('renderer unavailable');}};
 const run=extra=>new Promise(reply=>permit({...args,...extra,reply}));
 assert.equal(await run(),true);assert.ok(grp.unsafeHosts.has('www.example.test'));assert.ok(!grp.trustedHosts.has('www.example.test'));
 assert.equal(await run({isMainFrame:false}),true);
 assert.equal(await run({cert:{fingerprint:'different'},isMainFrame:false}),false);
});
test('one native sheet coalesces identical requests, not another tab, origin, or certificate',async()=>{
 const grp=group(),tab=grp.tabs.get(1),win={isDestroyed:()=>false};
 let resolve,calls=0;const decision=new Promise(r=>resolve=r);
 const args={grp,tab,win,url:'https://www.example.test/',error:'net::ERR_CERT_AUTHORITY_INVALID',cert:{fingerprint:'fixture'},isMainFrame:true,de:true,dialog:{showMessageBox(){calls++;return decision;}},send(){}};
 const run=extra=>new Promise(reply=>permit({...args,...extra,reply}));
 const a=run(),b=run();
 assert.equal(await run({cert:{fingerprint:'different'}}),false);
 assert.equal(await run({url:'https://different.test/'}),false);
 const other={contents:{...tab.contents,id:2},scrapeEpoch:tab.scrapeEpoch};grp.tabs.set(2,other);
 assert.equal(await run({tab:other}),false);assert.equal(calls,1);
 resolve({response:1});assert.deepEqual(await Promise.all([a,b]),[true,true]);
 assert.equal(other.certKeys,undefined);
});
test('native sheet errors, missing frame flag and removed tabs deny and release the pending slot',async()=>{
 const grp=group(),tab=grp.tabs.get(1),win={isDestroyed:()=>false};
 const args={grp,tab,win,url:'https://www.example.test/',error:'net::ERR_CERT_DATE_INVALID',cert:{fingerprint:'fixture'},isMainFrame:true,de:true,dialog:{showMessageBox(){throw Error('native dialog unavailable');}},send(){}};
 const run=extra=>new Promise(reply=>permit({...args,...extra,reply}));
 assert.equal(await run(),false);assert.equal(await run({isMainFrame:undefined}),false);
 assert.equal(await run({dialog:{showMessageBox:()=>Promise.reject(Error('native failure'))}}),false);
 let resolve;const decision=new Promise(r=>resolve=r);
 const p=run({dialog:{showMessageBox:()=>decision}});grp.tabs.delete(1);resolve({response:1});assert.equal(await p,false);
 assert.equal(grp.unsafeHosts.size,0);
});
