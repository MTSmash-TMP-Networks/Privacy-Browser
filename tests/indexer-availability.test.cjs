'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Scraper,makeTransport,indexerResponse,ENDPOINT}=require('../engines/chromium/integrations/tmp-scraper/sender.cjs');
const response=(status=204,allow='OPTIONS, POST',url=ENDPOINT,redirected=false)=>({status,url,redirected,headers:new Headers({allow}),body:null});
const http=require('node:http');
async function harness(t){
  const calls=[],requests=[],lookups=[];
  let status=204,allow='OPTIONS, POST',location='',lookupError=false,stall=false;
  const server=http.createServer((req,res)=>{
    const parts=[];
    req.on('data',chunk=>parts.push(chunk));
    req.on('end',()=>{
      requests.push({method:req.method,url:req.url,headers:req.headers,body:Buffer.concat(parts).toString()});
      if(stall)return;
      res.writeHead(req.method==='OPTIONS'?status:201,{'Allow':allow,...(location?{Location:location}:{})});
      res.end();
    });
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const service=makeTransport({
    resolve(host,options,callback){
      lookups.push({host,options});
      if(lookupError)return callback(Object.assign(Error('local DNS failure'),{code:'ENOTFOUND'}));
      if(options.all)callback(null,[{address:'127.0.0.1',family:4}]);
      else callback(null,'127.0.0.1',4);
    },
    sendRequest(options,callback){
      calls.push(options);
      // Override only the fixture port, not the hostname, resolver or agent.
      return http.request({...options,port:server.address().port},callback);
    }
  });
  t.after(async()=>{service.reset();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  return {calls,requests,lookups,service,setStatus:v=>status=v,setAllow:v=>allow=v,setLocation:v=>location=v,setLookupError:v=>lookupError=v,setStall:v=>stall=v};
}
test('only the exact index endpoint advertising POST is accepted',()=>{
  assert.equal(indexerResponse(response()),true);
  for(const r of [response(404),response(401),response(403),response(500),response(200,'GET, OPTIONS'),response(200,'POST','http://another.example/'),response(200,'POST',ENDPOINT,true)])assert.equal(indexerResponse(r),false);
});
test('OS lookup and direct socket reach internal endpoint without Chromium proxy; POST pins actual peer',async t=>{
  const h=await harness(t),group={live:true,route:'socks5://127.0.0.1:1'};
  const {service,calls,requests,lookups}=h,target=new URL(ENDPOINT);
  assert.equal(service.available(group),false);assert.equal(calls.length,0);
  assert.equal(await service.probe(group),true);assert.equal(service.available(group),true);
  assert.equal(lookups[0].host,target.hostname);
  assert.equal(calls[0].hostname,target.hostname);assert.equal(calls[0].port,Number(target.port));assert.equal(calls[0].path,target.pathname);
  assert.equal(requests[0].method,'OPTIONS');assert.equal(requests[0].body,'');
  assert.equal(requests[0].headers.host,target.host);
  assert.equal(requests[0].headers.cookie,undefined);assert.equal(requests[0].headers.referer,undefined);assert.equal(requests[0].headers.authorization,undefined);assert.equal(requests[0].headers['proxy-authorization'],undefined);
  assert.equal(calls[0].agent.options.keepAlive,false);
  assert.deepEqual(calls[0].agent.options.proxyEnv,{});
  assert.equal(await service.post('reviewed payload',group,new AbortController().signal),201);
  assert.deepEqual(requests.map(r=>r.method),['OPTIONS','OPTIONS','POST']);
  assert.equal(lookups.length,2,'POST must not resolve DNS again');
  assert.equal(calls.at(-1).hostname,'127.0.0.1');
  assert.equal(requests.at(-1).headers.host,target.host);
  assert.equal(requests.at(-1).body,'reviewed payload');
  assert.equal(requests.at(-1).headers['content-length'],String(Buffer.byteLength('reviewed payload')));
  service.reset();assert.equal(service.available(group),false);
});
test('unreachable, redirected or incompatible service never receives an upload',async t=>{
  const h=await harness(t),group={live:true};
  assert.equal(await h.service.probe(group),true);
  h.setStatus(503);
  await assert.rejects(h.service.post('PRIVATE_FIXTURE',group,new AbortController().signal),/indexer-unavailable/);
  assert.equal(h.service.available(group),false);
  h.setStatus(302);h.setLocation('http://127.0.0.1:1/other');
  assert.equal(await h.service.probe(group),false);
  h.setStatus(204);h.setAllow('OPTIONS, GET');
  assert.equal(await h.service.probe(group),false);
  h.setAllow('OPTIONS, POST');h.setLookupError(true);
  await assert.rejects(h.service.post('PRIVATE_FIXTURE',group,new AbortController().signal),/indexer-unavailable/);
  assert.equal(h.service.available(group),false);
  assert.ok(h.requests.every(r=>r.method==='OPTIONS'&&r.body===''));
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
test('timed out capability check never permits upload or leaves a stale positive state',async t=>{
  const h=await harness(t),group={live:true};
  h.setStall(true);
  assert.equal(await h.service.probe(group),false);
  assert.equal(h.service.available(group),false);
  assert.ok(h.calls[0].signal.aborted);
});
