'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {ImageCollection,MAX_IMAGES,MAX_BYTES}=require('../engines/chromium/integrations/tmp-scraper/collection.cjs');
const {Scraper}=require('../engines/chromium/integrations/tmp-scraper/sender.cjs');
const home='https://www.instagram.com/fixture/',post='https://www.instagram.com/p/abc/?img_index=2';
const image=n=>'https://cdn.example.test/photo-'+n+'.jpg';
const row=(documentURL,image_urls,post_paths=[])=>({documentURL,image_urls,post_paths,limited:false});
test('collection keeps earlier gallery images and permits only known linked Instagram posts',()=>{
  const c=new ImageCollection({}, {},home);
  assert.equal(c.ingest(row(home,[image(1),image(1)+'#x',image(2)+'?token=secret',image(3)+'?sig=secret'],['/p/abc','/p/abc','/other','/p/../accounts']),home),true);
  assert.deepEqual([...c.images],[image(1)]);
  assert.equal(c.permits(post),true);assert.equal(c.atHome(post),false);
  assert.equal(c.permits('https://www.instagram.com/p/unknown/'),false);
  assert.equal(c.permits('https://www.instagram.com/other/'),false);
  assert.equal(c.permits('https://instagram.com/p/abc/'),false);
  assert.equal(c.permits('https://www.instagram.com.evil.test/p/abc/'),false);
  assert.equal(c.ingest(row(post,[image(2)],['/p/unrelated']),post),true);
  assert.equal(c.permits('https://www.instagram.com/p/unrelated/'),false);
  assert.equal(c.ingest(row(home,[image(99)]),post),false);
  assert.deepEqual(c.merge([image(2),image(3),'file:///etc/passwd','https://a:b@cdn.example.test/photo.jpg']),{urls:[image(1),image(2),image(3)],limited:false});
});
test('collection count and byte caps are enforced without dropping previous entries',()=>{
  const c=new ImageCollection({}, {},home);
  assert.equal(c.ingest(row(home,Array.from({length:MAX_IMAGES},(_,i)=>image(i))),home),true);
  const result=c.merge([image(MAX_IMAGES)]);
  assert.equal(result.urls.length,MAX_IMAGES);assert.equal(result.limited,true);
  assert.equal(result.urls[0],image(0));
  const long=new ImageCollection({}, {},home);
  const urls=Array.from({length:MAX_IMAGES},(_,i)=>image(i)+'?v='+'x'.repeat(2048));
  assert.equal(long.ingest(row(home,urls),home),true);
  assert.ok(long.bytes<=MAX_BYTES);assert.equal(long.limited,true);
});
test('sender collects locally; explicit confirmed export from start page merges deduplicated URLs',async t=>{
  let url=home,next=row(home,[image(1)],['/p/abc']),sent=[];
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>url,isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:async(_id,scripts)=>{
    if(scripts[0].code.endsWith('(false,true,500)'))return next;
    return {documentURL:url,payload:{url,html_content:'<html>fixture</html>',text_content:'fixture',image_urls:[image(2),image(3)],video_urls:[]}};
  }}};
  const scraper=new Scraper({current:()=>tab,group:()=>group,send:()=>{}},{probe:async()=>true,available:()=>true,post:async body=>{sent.push(JSON.parse(body));return 201;},reset:()=>{}});
  t.after(()=>scraper.reset());
  scraper.origins.add(new URL(home).origin);
  assert.equal(scraper.startCollection(tab),true);
  await new Promise(r=>setImmediate(r));
  assert.equal(scraper.summary().collected,1);assert.equal(scraper.summary().auto,false);
  assert.equal(await scraper.send(tab,true),false);assert.equal(await scraper.send(tab),false);
  tab.scrapeEpoch++;url=post;next=row(post,[image(2)]);scraper.navigation(tab,post,false);
  assert.equal(scraper.summary().collectionReady,false);
  assert.equal(await scraper.captureCollection(tab),false);
  scraper.navigationCommitted(tab,post);
  assert.equal(await scraper.captureCollection(tab),true);
  assert.equal(scraper.summary().collectionReturn,true);assert.equal(await scraper.send(tab,false,false,true),false);
  tab.scrapeEpoch++;url=home;next=row(home,[image(3)]);scraper.navigation(tab,home,false);scraper.navigationCommitted(tab,home);
  assert.equal(await scraper.captureCollection(tab),true);
  assert.equal(scraper.summary().collectionReady,true);assert.equal(sent.length,0);
  assert.equal(await scraper.send(tab,false,false,true),true);
  assert.deepEqual(sent[0].image_urls,[image(1),image(2),image(3)]);
  assert.equal(scraper.summary().collecting,false);assert.equal(scraper.summary().images,3);
  assert.equal(scraper.startCollection(tab),true);await new Promise(r=>setImmediate(r));
  scraper.navigation(tab,'https://www.instagram.com/p/unknown/',false);assert.equal(scraper.summary().collecting,false);
});
test('stale asynchronous scan cannot repopulate a discarded collection',async t=>{
  let finish;
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>home,isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:()=>new Promise(r=>finish=r)}};
  const s=new Scraper({current:()=>tab,group:()=>group,send:()=>{}},{probe:async()=>true,available:()=>true,post:()=>{throw Error('unexpected transfer');},reset:()=>{}});
  t.after(()=>s.reset());
  assert.equal(s.startCollection(tab),true);s.cancel();
  finish(row(home,[image(1)]));await new Promise(r=>setImmediate(r));
  assert.equal(s.summary().collected,0);assert.equal(s.summary().collecting,false);
});
test('sensitive document discards local collection without transmission',async t=>{
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>home,isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:async()=>({error:'sensitive'})}};
  const s=new Scraper({current:()=>tab,group:()=>group,send:()=>{}},{probe:async()=>true,available:()=>true,post:()=>{throw Error('unexpected transfer');},reset:()=>{}});
  t.after(()=>s.reset());assert.equal(s.startCollection(tab),true);
  await new Promise(r=>setImmediate(r));
  assert.equal(s.summary().collecting,false);assert.equal(s.summary().message,'sensitive');
});

test('full navigation is restricted to the starting Instagram profile and observed posts',()=>{
  const c=new ImageCollection({}, {},home);
  c.ingest(row(home,[image(1)],['/p/abc']),home);
  assert.equal(c.permitsNavigation(post,false),true);
  assert.equal(c.permitsNavigation(home,false),true);
  for(const u of ['https://www.instagram.com/p/unknown/','https://www.instagram.com/direct/inbox/','https://www.instagram.com/accounts/login/','https://instagram.com/p/abc/','https://www.instagram.com/p/abc/?token=secret'])assert.equal(c.permitsNavigation(u,false),false);
  const generic=new ImageCollection({}, {},'https://example.test/gallery');
  assert.equal(generic.permitsNavigation('https://example.test/gallery',false),false);
  assert.equal(generic.permitsNavigation('https://example.test/gallery#next',true),true);
});
test('send waits for last active scan and preserves its images',async t=>{
  let finish,sent=[],calls=0;
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>home,isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:async(_id,scripts)=>{
    if(scripts[0].code.endsWith('(false,true,500)')){
      if(++calls===1)return row(home,[image(1)]);
      return new Promise(r=>finish=r);
    }
    return {documentURL:home,payload:{url:home,html_content:'<html>fixture</html>',text_content:'fixture',image_urls:[image(3)],video_urls:[]}};
  }}};
  const scraper=new Scraper({current:()=>tab,group:()=>group,send:()=>{}},{probe:async()=>true,available:()=>true,post:async body=>{sent.push(JSON.parse(body));return 201;},reset:()=>{}});
  t.after(()=>scraper.reset());
  assert.equal(scraper.startCollection(tab),true);
  await new Promise(r=>setImmediate(r));
  const scan=scraper.captureCollection(tab);
  const sending=scraper.send(tab,false,false,true);
  // Allow the capability probe to finish while the final image scan is still pending.
  await new Promise(r=>setImmediate(r));
  assert.equal(sent.length,0);assert.equal(scraper.summary().collectionReady,false);
  finish(row(home,[image(2)]));
  assert.equal(await scan,true);
  assert.equal(await sending,true);
  assert.deepEqual(sent[0].image_urls,[image(1),image(2),image(3)]);
});
test('redirect or committed unexpected URL discards collection',async t=>{
  let url=home;
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>url,isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:async()=>row(url,[image(1)],['/p/abc'])}};
  const scraper=new Scraper({current:()=>tab,group:()=>group,send:()=>{}},{probe:async()=>true,available:()=>true,post:()=>{throw Error('unexpected transfer');},reset:()=>{}});
  t.after(()=>scraper.reset());
  assert.equal(scraper.startCollection(tab),true);await new Promise(r=>setImmediate(r));
  scraper.navigation(tab,post,false);
  assert.equal(scraper.summary().collecting,true);
  scraper.navigation(tab,'https://www.instagram.com/accounts/login/',false);
  assert.equal(scraper.summary().collecting,false);
  assert.equal(scraper.startCollection(tab),true);await new Promise(r=>setImmediate(r));
  scraper.navigation(tab,post,false);
  url='https://www.instagram.com/other/';
  scraper.navigationCommitted(tab,url);
  assert.equal(scraper.summary().collecting,false);
});

test('direct Instagram post retains collection across full navigation to another slide of the same post',()=>{
  const c=new ImageCollection({}, {},post);
  assert.equal(c.permitsNavigation('https://www.instagram.com/p/abc/?img_index=3',false),true);
  assert.equal(c.permitsNavigation('https://www.instagram.com/p/other/?img_index=3',false),false);
  assert.equal(c.permitsNavigation('https://www.instagram.com/p/abc/?token=private',false),false);
  assert.equal(c.sameCarousel(post,'https://www.instagram.com/p/abc/?img_index=3'),true);
  assert.equal(c.sameCarousel(post,'https://www.instagram.com/p/abc/?other=3'),false);
  const profile=new ImageCollection({}, {},home);
  profile.ingest(row(home,[],['/fixture/p/abc']),home);
  assert.equal(profile.permitsNavigation('https://www.instagram.com/fixture/p/abc/?img_index=2',false),true);
  assert.equal(profile.permitsNavigation('https://www.instagram.com/other/p/abc/',false),false);
});
test('in-flight collection survives an Instagram same-document slide change without losing earlier images',async t=>{
  let url=post,finish,calls=0;
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>url,isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:async()=>{
    if(++calls===1)return new Promise(r=>finish=r);
    return row(url,[image(3)]);
  }}};
  const scraper=new Scraper({current:()=>tab,group:()=>group,send:()=>{}},{probe:async()=>true,available:()=>true,post:()=>{throw Error('unexpected transfer');},reset:()=>{}});
  t.after(()=>scraper.reset());
  assert.equal(scraper.startCollection(tab),true);
  const scan=scraper.captureCollection(tab);
  const next='https://www.instagram.com/p/abc/?img_index=3';
  tab.scrapeEpoch++;scraper.navigation(tab,next,true);url=next;scraper.navigationCommitted(tab,url);
  finish(row(post,[image(1),image(2)]));
  assert.equal(await scan,true);
  assert.equal(await scraper.captureCollection(tab),true);
  assert.deepEqual([...scraper.collection.images],[image(1),image(2),image(3)]);
});

test('original profile grid restores 77 observed posts in order without a separate gallery',async t=>{
  const {previewFor}=require('../engines/chromium/integrations/tmp-scraper/archive.cjs');
  const gif='R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  let urls=[],sent=[],shellCalls=0;
  const all=Array.from({length:77},(_,i)=>image(i+1));
  const marker='pbprofile-'+'a'.repeat(32),geometry={columns:3,width:306,gapX:3,gapY:3};
  const entries=urls=>urls.map(u=>({path:'/p/post'+(all.indexOf(u)+1),image:u,source:u,alt:'post '+(all.indexOf(u)+1),ratio:0.8,fit:'cover',radius:0}));
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>home,isDestroyed:()=>false,
    debugger:{async sendCommand(name,arg){
      if(name==='Page.getResourceTree')return {frameTree:{frame:{id:'main',url:home},resources:urls.map(url=>({url,type:'Image',mimeType:'image/gif',contentSize:42}))}};
      assert.equal(name,'Page.getResourceContent');assert.ok(urls.includes(arg.url));
      return {content:gif,base64Encoded:true};
    }},
    async executeJavaScriptInIsolatedWorld(_id,scripts){
      if(scripts[0].code.endsWith('(false,true,500)'))return {...row(home,urls,entries(urls).map(t=>t.path)),image_refs:urls.map(key=>({key,source:key})),profile_tiles:entries(urls),profile_geometry:geometry};
      assert.ok(scripts[0].code.endsWith('(true,false,0,true)'));
      if(++shellCalls>1)return {error:'size'};
      return {documentURL:home,payload:{url:home,html_content:'<html><body><main><header>fixture</header><div id="'+marker+'"></div><footer>end</footer></main></body></html>',text_content:'fixture',image_urls:urls,video_urls:[]},snapshot:{assets:[],omitted:0,profile:{marker,...geometry}}};
    }
  }};
  const s=new Scraper({current:()=>tab,group:()=>group,send:()=>{}},{probe:async()=>true,available:()=>true,post:async body=>{sent.push(JSON.parse(body));return 201;},reset(){}});
  t.after(()=>s.reset());
  urls=all.slice(0,25);assert.equal(s.startCollection(tab),true);
  await s.captureCollection(tab);
  assert.equal(s.summary().cached,25);
  for(const batch of [all.slice(25,50),all.slice(50,75),all.slice(75)]){
    urls=batch;assert.equal(await s.captureCollection(tab),true);
  }
  assert.equal(s.summary().collected,77);assert.equal(s.summary().cached,77);assert.equal(sent.length,0);
  assert.ok(previewFor(s.collection,all[0]).startsWith('data:image/gif;'));
  assert.equal(s.summary().profilePosts,77);assert.equal(s.summary().profileTemplate,true);
  assert.equal(await s.send(tab,false,true,true),true);
  assert.deepEqual(Object.keys(sent[0]).sort(),['html_content','image_urls','text_content','url','video_urls']);
  assert.deepEqual(sent[0].image_urls,all);
  assert.equal((sent[0].html_content.match(/data:image\/gif;base64,/g)||[]).length,77);
  assert.ok(!sent[0].html_content.includes('Gesammelte Bilder'));
  assert.ok(!sent[0].html_content.includes(marker));
  assert.match(sent[0].html_content,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.ok(sent[0].html_content.indexOf('<header>fixture</header>')<sent[0].html_content.indexOf('alt="post 1"'));
  assert.ok(sent[0].html_content.indexOf('alt="post 1"')<sent[0].html_content.indexOf('alt="post 77"'));
  assert.ok(sent[0].html_content.indexOf('alt="post 77"')<sent[0].html_content.indexOf('<footer>end</footer>'));
  assert.equal(s.summary().archiveEmbedded,77);assert.equal(s.summary().archiveMissing,0);assert.equal(shellCalls,1);
  assert.equal(s.exportHTML(tab),sent[0].html_content);
  s.cancel();assert.equal(s.exportHTML(tab),'');
  assert.equal(s.summary().collecting,false);
});
test('preview cache uses loaded variants only, rejects private URLs and never reads missing or unrelated resources',async()=>{
  const {cachePreviews,previewFor}=require('../engines/chromium/integrations/tmp-scraper/archive.cjs');
  const gif='R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const c=new ImageCollection({}, {},home),large=image(1),small=image(2),missing=image(3),secret=image(4)+'?token=secret',unrelated=image(5);
  c.ingest(row(home,[large,missing,secret]),home);
  const calls=[];
  const wc={getURL:()=>home,debugger:{async sendCommand(name,arg){
    if(name==='Page.getResourceTree')return {frameTree:{frame:{id:'main',url:home},resources:[small,secret,unrelated].map(url=>({url,type:'Image',mimeType:'image/gif'}))}};
    calls.push(arg.url);return {base64Encoded:true,content:gif};
  }}};
  await cachePreviews(wc,c,[{key:large,source:small},{key:missing,source:missing},{key:missing,source:secret},{key:unrelated,source:unrelated}],()=>true);
  assert.deepEqual(calls,[small]);assert.equal(c.previews.size,1);
  assert.equal(previewFor(c,small),previewFor(c,large));
  assert.equal(previewFor(c,secret),'');assert.equal(previewFor(c,missing),'');
});

test('only approved loaded image responses can supply previews when resource-tree reads fail',async()=>{
  const {EventEmitter}=require('node:events');
  const {ResponseIndex}=require('../engines/chromium/integrations/tmp-scraper/response-index.cjs');
  const {cachePreviews}=require('../engines/chromium/integrations/tmp-scraper/archive.cjs');
  const gif='R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const c=new ImageCollection({}, {},home),dbg=new EventEmitter(),calls=[];
  c.responseIndex=new ResponseIndex(dbg);
  function request(id,url,frame='main',method='GET',sessionId=''){
    dbg.emit('message',{},'Network.requestWillBeSent',{requestId:id,type:'Image',frameId:frame,request:{url,method}},sessionId);
    dbg.emit('message',{},'Network.responseReceived',{requestId:id,type:'Image',frameId:frame,response:{url,status:200,mimeType:'image/gif'}},sessionId);
    dbg.emit('message',{},'Network.loadingFinished',{requestId:id,encodedDataLength:42},sessionId);
  }
  const good=image(1),other=image(2),postUrl=image(3),child=image(4),privateURL=image(5)+'?token=secret',unobserved=image(6);
  c.ingest(row(home,[good,other,postUrl,child,privateURL]),home);
  request('good',good);request('other',other,'subframe');request('post',postUrl,'main','POST');request('child',child,'main','GET','subsession');request('private',privateURL);request('unobserved',unobserved);
  dbg.sendCommand=async(name,arg)=>{
    if(name==='Page.getResourceTree')throw Error('unavailable');
    if(name==='Page.getFrameTree')return {frameTree:{frame:{id:'main',url:home}}};
    assert.equal(name,'Network.getResponseBody');calls.push(arg.requestId);return {base64Encoded:true,body:gif};
  };
  await cachePreviews({getURL:()=>home,debugger:dbg},c,[good,other,postUrl,child,privateURL,unobserved].map(key=>({key,source:key})),()=>true);
  assert.deepEqual(calls,['good']);assert.equal(c.previews.size,1);
  c.responseIndex.close();assert.equal(dbg.listenerCount('message'),0);assert.equal(c.responseIndex.lookup(good,'main'),'');
  assert.equal(c.previews.get(good),'data:image/gif;base64,'+gif);
});

test('profile tile identity deduplicates CDN variants and retains overlapping scroll order',()=>{
  const c=new ImageCollection({}, {},home);
  const sample=n=>({path:'/p/t'+n,image:image(n),source:image(n),alt:'t'+n,ratio:1,fit:'cover',radius:0});
  function ingest(ns){const tiles=ns.map(sample);assert.ok(c.ingest({...row(home,tiles.map(t=>t.image),tiles.map(t=>t.path)),profile_tiles:tiles},home));}
  ingest([2,3]);ingest([1,2,3]);ingest([3,4]);assert.deepEqual([...c.profileTiles.keys()],['p/t1','p/t2','p/t3','p/t4']);
  const variant={...sample(3),image:image(99),source:image(99)};
  assert.ok(c.ingest({...row(home,[variant.image],[variant.path]),profile_tiles:[variant]},home));
  assert.equal(c.profileTiles.size,4);
  const {MAX}=require('../engines/chromium/integrations/tmp-scraper/sender.cjs');
  assert.equal(MAX,128*1024*1024);
});

test('missing grid keeps collection and reports a specific preparation error without upload',async t=>{
  const img=image(1),path='/p/t1';let posts=0;
  const group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>home,isDestroyed:()=>false,async executeJavaScriptInIsolatedWorld(_id,scripts){
    if(scripts[0].code.endsWith('(false,true,500)'))return {...row(home,[img],[path]),profile_tiles:[{path,image:img,source:img,ratio:1,fit:'cover',radius:0}]};
    return {documentURL:home,payload:{url:home,html_content:'<html><body>profile</body></html>',text_content:'profile',image_urls:[img],video_urls:[]},snapshot:{assets:[],omitted:0}};
  }}};
  const s=new Scraper({current:()=>tab,group:()=>group,send(){}},{probe:async()=>true,available:()=>true,post:async()=>{posts++;return 201;},reset(){}});
  t.after(()=>s.reset());assert.equal(s.startCollection(tab),true);await s.captureCollection(tab);
  assert.equal(await s.send(tab,false,true,true),false);
  assert.equal(posts,0);assert.equal(s.summary().detail,'layout');assert.equal(s.summary().collecting,true);assert.equal(s.summary().collected,1);
});
test('HTTP 413 retains collection, archive and byte count for retry or local export',async t=>{
  const img=image(1),group={live:true},tab={busy:false,scrapeEpoch:0,contents:{getURL:()=>home,isDestroyed:()=>false,async executeJavaScriptInIsolatedWorld(_id,scripts){
    if(scripts[0].code.endsWith('(false,true,500)'))return row(home,[img]);
    return {documentURL:home,payload:{url:home,html_content:'<html><body>profile</body></html>',text_content:'profile',image_urls:[img],video_urls:[]},snapshot:{assets:[],omitted:0}};
  }}};
  const s=new Scraper({current:()=>tab,group:()=>group,send(){}},{probe:async()=>true,available:()=>true,post:async()=>413,reset(){}});
  t.after(()=>s.reset());assert.equal(s.startCollection(tab),true);await s.captureCollection(tab);
  assert.equal(await s.send(tab,false,true,true),false);assert.equal(s.summary().http,413);assert.equal(s.summary().detail,'server-size');assert.ok(s.summary().payloadBytes>0);assert.equal(s.summary().collecting,true);assert.match(s.exportHTML(tab),/profile/);
});
