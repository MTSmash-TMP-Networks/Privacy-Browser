'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Scraper,makeTransport,indexerResponse,ENDPOINT}=require('../engines/chromium/integrations/tmp-scraper/sender.cjs');
const response=(status=204,allow='OPTIONS, POST',url=ENDPOINT,redirected=false)=>({status,url,redirected,headers:new Headers({allow}),body:null});
function harness(){
  const calls=[],hooks=[],sessions=[];
  let handler=async(_url,opts)=>opts.method==='OPTIONS'?response():response(201);
  const api={fromPartition(){
    const ses={setSpellCheckerEnabled(){},setSpellCheckerLanguages(){},setPermissionCheckHandler(){},setPermissionRequestHandler(){},setDevicePermissionHandler(){},setDisplayMediaRequestHandler(){},on(){},webRequest:{onBeforeRequest(_filter,fn){hooks.push(fn);}},setProxy:async config=>{ses.proxy=config;},closeAllConnections:async()=>{},fetch:async(url,opts)=>{calls.push({url,opts});return handler(url,opts);}};
    sessions.push(ses);return ses;
  }};
  return {calls,hooks,sessions,transport:makeTransport(api),setHandler:fn=>{handler=fn;}};
}
test('only the exact index endpoint advertising POST is accepted',()=>{
  assert.equal(indexerResponse(response()),true);
  for(const r of [response(404),response(401),response(403),response(500),response(200,'GET, OPTIONS'),response(200,'POST','http://another.example/'),response(200,'POST',ENDPOINT,true)])assert.equal(indexerResponse(r),false);
});
test('body-free probe uses isolated route, hides unreachable service and denies upload',async()=>{
  const h=harness(),group={live:true,route:'socks5://127.0.0.1:1080'};
  assert.equal(h.transport.available(group),false);assert.equal(h.calls.length,0);
  assert.equal(await h.transport.probe(group),true);assert.equal(h.transport.available(group),true);
  const p=h.calls[0];assert.equal(p.url,ENDPOINT);assert.equal(p.opts.method,'OPTIONS');assert.equal(p.opts.body,undefined);assert.equal(p.opts.credentials,'omit');assert.equal(p.opts.redirect,'error');assert.equal(p.opts.referrerPolicy,'no-referrer');assert.equal(h.sessions[0].proxy.proxyRules,group.route);
  const allow=(method,url)=>new Promise(resolve=>h.hooks[0]({method,url},r=>resolve(!r.cancel)));
  assert.equal(await allow('OPTIONS',ENDPOINT),true);assert.equal(await allow('POST',ENDPOINT),true);assert.equal(await allow('GET',ENDPOINT),false);assert.equal(await allow('POST',ENDPOINT+'/other'),false);
  h.setHandler(async()=>response(503));
  await assert.rejects(h.transport.post('PRIVATE_FIXTURE',group,new AbortController().signal),/indexer-unavailable/);
  assert.equal(h.transport.available(group),false);assert.ok(h.calls.every(c=>c.opts.method==='OPTIONS'&&c.opts.body===undefined));
  h.setHandler(async(_url,opts)=>opts.method==='OPTIONS'?response():response(201));
  assert.equal(await h.transport.post('reviewed payload',group,new AbortController().signal),201);
  assert.equal(h.calls.at(-1).opts.body,'reviewed payload');
  h.transport.reset();assert.equal(h.transport.available(group),false);
});
test('local indexing is independent of internal service and an unavailable service disables remote auto mode',async()=>{
  let probes=0,posts=0,ingests=0,reachable=true;
  const group={live:true},url='https://public.example.org/a',tab={busy:false,scrapeEpoch:0,contents:{isDestroyed:()=>false,getURL:()=>url,executeJavaScriptInIsolatedWorld:async()=>[{documentURL:url,payload:{url,html_content:'<p>Local</p>',text_content:'Local',image_urls:[],video_urls:[]}}][0]}};
  const transport={probe:async()=>{probes++;return reachable;},available:()=>reachable,post:async()=>{posts++;return 201;},reset(){}};
  const scraper=new Scraper({current:()=>tab,group:()=>group,send(){},local:{request:async()=>{ingests++;return {id:1};}}},transport);
  try{
    assert.equal(scraper.auto(tab,'https://public.example.org',true),true);
    reachable=false;assert.equal(await scraper.checkServer(),false);assert.equal(scraper.summary().auto,false);assert.equal(scraper.summary().serverAvailable,false);
    assert.equal(scraper.auto(tab,'https://public.example.org',true),false);
    assert.equal(await scraper.send(tab),false);assert.equal(posts,0);
    const before=probes;
    assert.equal(await scraper.send(tab,false,false,false,'local'),true);
    assert.equal(ingests,1);assert.equal(probes,before);assert.equal(posts,0);
  }finally{scraper.reset();}
});
test('timed out capability check never permits upload or leaves a stale positive state',async()=>{
  const h=harness(),group={live:true};
  h.setHandler(async()=>new Promise(()=>{}));
  assert.equal(await h.transport.probe(group),false);
  assert.equal(h.transport.available(group),false);
  assert.ok(h.calls[0].opts.signal.aborted);
});
