'use strict';
const collect = require('./collect.cjs');
const {embedAssets,MAX_HTML}=require('./snapshot.cjs');
const {cachePreviews,previewFor}=require('./archive.cjs');
const {insertProfileGrid}=require('./profile-grid.cjs');
const {ImageCollection,MAX_AGE}=require('./collection.cjs');
const {ResponseIndex}=require('./response-index.cjs');
const {webURL} = require('../../network.cjs');
const {request,Agent}=require('node:http');
const {lookup}=require('node:dns');
const {isIP}=require('node:net');
const ENDPOINT = 'http://tmp-search.de:7001/api/index_full';
const SCRIPT = '(' + collect.toString() + ')()';
const VISUAL_SCRIPT = '(' + collect.toString() + ')(true)';
const PROFILE_SCRIPT = '(' + collect.toString() + ')(true,false,0,true)';
const IMAGE_SCRIPT = '(' + collect.toString() + ')(false,true,500)';
const MAX = 128 * 1024 * 1024;
// The target is compiled into the trusted process. The page supplies neither the endpoint nor a command.
// OPTIONS is a body-free, non-mutating check of the actual Flask POST route.
// A generic host response, redirect, captive portal or login page is not enough.
function indexerResponse(response){
  return response.status>=200&&response.status<300&&!response.redirected&&
    response.url===ENDPOINT&&String(response.headers.get('allow')||'').split(',').some(m=>m.trim().toUpperCase()==='POST');
}
// Use the OS resolver (getaddrinfo/NSS, including hosts files and split DNS)
// and a dedicated direct HTTP agent. Never inherit Chromium's SOCKS route,
// PAC/system proxy, HTTP_PROXY environment or an external DNS resolver.
function makeTransport({resolve=lookup,sendRequest=request}={}) {
  const endpoint=new URL(ENDPOINT);
  let state;
  function dispose(selected){
    if(!selected)return;
    selected.controller?.abort();
    selected.agent.destroy();
  }
  function get(group){
    if(!group?.live)throw Error('cancelled');
    if(!state||state.group!==group){
      dispose(state);
      state={group,agent:new Agent({keepAlive:false,proxyEnv:{}}),address:'',availableUntil:0,checking:null,controller:null};
    }
    return state;
  }
  function exchange(selected,method,signal,body,address=''){
    return new Promise((resolveResponse,reject)=>{
      if(signal.aborted||state!==selected||!selected.group.live)return reject(Error('cancelled'));
      const headers={Host:endpoint.host,Connection:'close','Cache-Control':'no-store'};
      if(method==='POST'){
        headers['Content-Type']='application/json';
        headers['Content-Length']=Buffer.byteLength(body);
      }
      // Only OPTIONS on the fixed hostname may resolve DNS. POST is pinned
      // to the address actually reached by the immediately preceding probe.
      const options={protocol:'http:',hostname:address||endpoint.hostname,port:Number(endpoint.port),
        path:endpoint.pathname,method,headers,agent:selected.agent,signal,
        lookup:resolve,autoSelectFamily:true};
      if(address)options.family=isIP(address);
      const req=sendRequest(options,res=>{
        const peer=res.socket?.remoteAddress||'';
        const result={status:res.statusCode,url:ENDPOINT,redirected:false,
          headers:{get:name=>res.headers[name.toLowerCase()]},address:peer};
        // Do not download a response document or follow a redirect.
        res.destroy();
        resolveResponse(result);
      });
      req.once('error',reject);
      req.end(method==='POST'?body:undefined);
    });
  }
  async function probe(group,signal){
    let selected;
    try{selected=get(group);}catch{return false;}
    if(selected.checking)return selected.checking;
    const controller=new AbortController();selected.controller=controller;
    selected.availableUntil=0;selected.address='';
    const abort=()=>controller.abort();
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
    let timer;
    const work=async()=>{
      const response=await exchange(selected,'OPTIONS',controller.signal);
      return indexerResponse(response)&&isIP(response.address)&&!controller.signal.aborted&&state===selected&&group.live?response.address:'';
    };
    selected.checking=Promise.race([work(),new Promise(resolveTimeout=>{timer=setTimeout(()=>{controller.abort();resolveTimeout('');},1800);})])
      .catch(()=>'').then(address=>{
        if(state!==selected||controller.signal.aborted||!group.live)address='';
        selected.address=address;selected.availableUntil=address?Date.now()+30000:0;
        return !!address;
      })
      .finally(()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);selected.checking=null;selected.controller=null;});
    return selected.checking;
  }
  return {
    probe,
    available(group){return !!group?.live&&state?.group===group&&!!state.address&&state.availableUntil>Date.now();},
    async post(body,group,signal){
      const selected=get(group);
      if(signal.aborted||!await probe(group,signal)||signal.aborted||selected!==state||!group.live||!selected.address)throw Error('indexer-unavailable');
      try{
        const result=await exchange(selected,'POST',signal,body,selected.address);
        const code=result.status;
        if(code===404||code===405||code>=500){selected.availableUntil=0;selected.address='';}
        return code;
      }catch(error){selected.availableUntil=0;selected.address='';throw error;}
    },
    reset(){const previous=state;state=null;dispose(previous);}
  };
}
class Scraper {
  constructor(host,transport) {this.host=host;this.transport=transport;this.origins=new Set();this.localOrigins=new Set();this.destination='server';this.generation=0;this.last=new WeakMap();this.job=null;this.timer=null;this.message='';this.http=0;this.images=0;this.visual=false;this.embedded=0;this.missing=0;this.collection=null;this.collectionTimer=null;this.collectionExpiry=null;this.limited=false;this.snapshotFallback=false;this.archiveEmbedded=0;this.archiveMissing=0;this.lastExport=null;this.detail='';this.stage='';this.payloadBytes=0;}
  active(tab) {return !!tab && this.host.current()===tab && !tab.contents.isDestroyed() && this.host.group()?.live;}
  context(tab=this.host.current()) {if(!this.active(tab))return null;return webURL(tab.contents.getURL());}
  async checkServer(){const group=this.host.group();const ok=await this.transport.probe(group);if(this.host.group()!==group||!group?.live)return false;if(!ok){this.origins.clear();this.host.send();}return ok;}
  summary() {
    const url=this.context(),c=this.collection;
    return {available:!!url,serverAvailable:this.transport.available(this.host.group()),origin:url?.origin||'',auto:!!url&&this.origins.has(url.origin),localAuto:!!url&&this.localOrigins.has(url.origin),destination:this.destination,busy:!!this.job||!!c?.flushing,message:this.message,http:this.http,detail:this.detail,stage:this.stage,payloadBytes:this.payloadBytes,profileTemplate:!!c?.profileTemplate,images:this.images,visual:this.visual,embedded:this.embedded,missing:this.missing,
      collecting:!!c,collected:c?.images.size||0,cached:c?.previews.size||0,profilePosts:c?.profileTiles.size||0,previewLimited:!!c?.previewLimited,archiveEmbedded:this.archiveEmbedded,archiveMissing:this.archiveMissing,collectionLimited:!!c?.limited,collectionReady:!!(c&&url&&c.atHome(url)&&c.images.size&&!this.job&&!c.tab.busy&&!c.navigating&&!c.flushing),collectionReturn:!!(c&&url&&!c.atHome(url)),limited:this.limited,snapshotFallback:this.snapshotFallback};
  }
  exportHTML(tab){const e=this.lastExport;return e&&this.active(tab)&&!this.job&&e.tab===tab&&e.group===this.host.group()&&e.epoch===tab.scrapeEpoch&&e.url===this.context(tab)?.href?e.html:'';}
  stopCollection(){
    this.collection?.responseIndex?.close();
    clearTimeout(this.collectionTimer);clearTimeout(this.collectionExpiry);this.collectionTimer=null;this.collectionExpiry=null;this.collection=null;
  }
  discardCollection(tab){
    if(!this.collection||this.collection.tab!==tab||this.job||this.collection.flushing)return false;
    this.stopCollection();this.host.send();return true;
  }
  startCollection(tab){
    const url=this.context(tab),group=this.host.group();
    if(!url||tab.busy||this.job||this.collection)return false;
    this.cancel();this.destination='local';this.origins.delete(url.origin);this.localOrigins.delete(url.origin);
    const c=new ImageCollection(tab,group,url);
    c.responseIndex=new ResponseIndex(tab.contents.debugger);
    this.collection=c;
    this.collectionExpiry=setTimeout(()=>{if(this.collection===c){this.cancel();this.host.send();}},MAX_AGE);
    this.collectionExpiry.unref?.();this.host.send();
    void this.captureCollection(tab);return true;
  }
  collectLater(tab,delay=25){
    clearTimeout(this.collectionTimer);this.collectionTimer=null;
    const c=this.collection;if(!c||c.tab!==tab||c.navigating||c.flushing)return;
    this.collectionTimer=setTimeout(()=>{if(this.collection===c)void this.captureCollection(tab);},delay);
    this.collectionTimer.unref?.();
  }
  async captureCollection(tab){
    const c=this.collection,url=this.context(tab),epoch=tab?.scrapeEpoch,generation=this.generation;
    if(!c||c.tab!==tab||c.navigating)return false;
    if(!url||this.host.group()!==c.group||!c.permits(url)){this.stopCollection();this.host.send();return false;}
    if(c.inFlight)return c.inFlight;
    if(this.job||tab.busy){this.collectLater(tab);return false;}
    const current=()=>this.collection===c&&!this.job&&!c.navigating&&this.generation===generation&&this.active(tab)&&this.host.group()===c.group&&(tab.scrapeEpoch===epoch&&this.context(tab)?.href===url.href||c.sameCarousel(url,this.context(tab)));
    const work=(async()=>{
      try{
        const result=await tab.contents.executeJavaScriptInIsolatedWorld(1624,[{code:IMAGE_SCRIPT}]);
        if(!current())return false;
        if(result?.error==='size'){c.limited=true;this.notice('size',0,'scan-size');return false;}
        if(['sensitive','page'].includes(result?.error)){this.stopCollection();this.notice(result.error);return false;}
        const count=c.images.size,limited=c.limited,cached=c.previews.size,previewLimited=c.previewLimited;
        if(!c.ingest(result,url)){this.stopCollection();this.notice('page');return false;}
        await cachePreviews(tab.contents,c,result.image_refs,current);
        if(!current())return false;
        // Capture the profile shell while the original grid is still mounted.
        // It stays in RAM, scoped to this manually started collection.
        let templateAdded=false;
        if(c.profile&&c.atHome(url)&&c.profileTiles.size&&result.profile_geometry&&!c.profileTemplate){
          try{
            const r=await tab.contents.executeJavaScriptInIsolatedWorld(1624,[{code:PROFILE_SCRIPT}]);
            if(!current())return false;
            if(r?.error==='sensitive'){this.stopCollection();this.notice('sensitive');return false;}
            const payload=r?.payload,layout=r?.snapshot?.profile;
            if(r?.documentURL===url.href&&payload&&webURL(payload.url)?.origin===url.origin&&typeof payload.html_content==='string'&&typeof payload.text_content==='string'&&Array.isArray(payload.image_urls)&&Array.isArray(payload.video_urls)&&layout){
              // Validate the actual slot before retaining the shell. Embed only
              // bounded resources from the current document, not new requests.
              if(!/^pbprofile-[a-f0-9]{32}$/.test(layout.marker)||!payload.html_content.includes('<div id="'+layout.marker+'"></div>'))throw Error('profile layout');
              const snapshot=await embedAssets(tab.contents,payload.html_content,r.snapshot,current,{limit:8*1024*1024,preview:u=>previewFor(c,u)});
              if(!current())return false;
              c.profileTemplate={payload:{...payload,html_content:snapshot.html},indexMeta:r.indexMeta,layout,embedded:snapshot.embedded,missing:snapshot.missing};
              templateAdded=true;
            }
          }catch{/* A later scan or explicit send can try again. */}
        }
        if(count!==c.images.size||limited!==c.limited||cached!==c.previews.size||previewLimited!==c.previewLimited||templateAdded)this.host.send();return true;
      }catch{if(current()){this.notice('failed',0,'scan');}return false;}
    })();
    c.inFlight=work;
    try{return await work;}
    finally{if(c.inFlight===work)c.inFlight=null;if(this.collection===c&&!this.job&&!c.navigating&&!c.flushing)this.collectLater(tab);}
  }
  navigation(tab,target,sameDocument){
    const c=this.collection;
    const keep=!!(c&&c.tab===tab&&c.permitsNavigation(target,sameDocument));
    // A slide change via history.pushState is still the same public post.
    // Preserve its active observation window; unrelated navigation still cancels it.
    if(keep&&sameDocument&&!this.job&&!c.flushing&&c.sameCarousel(this.context(tab),target))return;
    this.cancel(keep);
    if(keep){if(!sameDocument)c.responseIndex?.clear();clearTimeout(this.collectionTimer);this.collectionTimer=null;c.navigating=true;}
  }
  navigationCommitted(tab,target){
    const c=this.collection;if(!c||c.tab!==tab)return;
    if(!c.permits(target)){this.cancel();this.host.send();return;}
    c.navigating=false;this.collectLater(tab,75);this.host.send();
  }
  notice(message,http=0,detail=''){this.message=message;this.http=http;this.detail=detail;this.host.send();}
  setStage(stage){this.stage=stage;this.host.send();}
  cancel(keepCollection=false){this.generation++;clearTimeout(this.timer);this.timer=null;if(this.job)this.job.abort();this.job=null;this.message='';this.http=0;this.images=0;this.visual=false;this.embedded=0;this.missing=0;this.limited=false;this.snapshotFallback=false;this.archiveEmbedded=0;this.archiveMissing=0;this.lastExport=null;this.detail='';this.stage='';this.payloadBytes=0;if(!keepCollection)this.stopCollection();}
  reset(){this.cancel();this.origins.clear();this.localOrigins.clear();this.last=new WeakMap();this.transport.reset();}
  schedule(tab){
    if (!this.active(tab)) return;
    if(this.collection){this.collectLater(tab,75);return;}
    clearTimeout(this.timer);this.timer=null;
    const url=this.context(tab),epoch=tab?.scrapeEpoch;
    if(!url || !(this.origins.has(url.origin)||this.localOrigins.has(url.origin)) || tab.busy || this.last.get(tab)===epoch)return;
    this.timer=setTimeout(()=>{if(this.active(tab)&&tab.scrapeEpoch===epoch){const target=this.localOrigins.has(url.origin)?'local':this.origins.has(url.origin)?'server':null;if(target)void this.send(tab,true,false,false,target);}},1200);
  }
  auto(tab,origin,on,target='server'){const url=this.context(tab);if(!url||url.origin!==origin||this.collection||!['local','server'].includes(target)||target==='local'&&!this.host.local)return false;
    if(on&&target==='server'&&!this.transport.available(this.host.group()))return false;
    const chosen=target==='local'?this.localOrigins:this.origins,other=target==='local'?this.origins:this.localOrigins;
    if(on){other.delete(origin);chosen.add(origin);this.last.delete(tab);}else {chosen.delete(origin);this.cancel();}
    this.schedule(tab);this.host.send();return true;
  }
  async send(tab,automatic=false,visual=false,collected=false,target='server'){
    if(!['local','server'].includes(target)||target==='local'&&!this.host.local)return false;
    const url=this.context(tab),group=this.host.group(),epoch=tab?.scrapeEpoch,c=this.collection;
    if(!url||this.job||tab.busy||(automatic&&visual)||automatic&&(!(target==='local'?this.localOrigins:this.origins).has(url.origin)||this.last.get(tab)===epoch))return false;
    if(collected?(!c||c.tab!==tab||c.group!==group||!c.atHome(url)||!c.images.size||c.navigating||c.flushing||automatic):!!c)return false;
    if(target==='server'){
      const beforeProbe=this.generation;
      const available=await this.checkServer();
      if(!available||this.generation!==beforeProbe||!this.active(tab)||this.host.group()!==group||tab.scrapeEpoch!==epoch||this.context(tab)?.href!==url.href||this.collection!==c||this.job||tab.busy||automatic&&!this.origins.has(url.origin))return false;
    }
    // Finish the active observation window (or take one final window) before
    // the compact snapshot. A send racing a scan must not lose its last images.
    if(collected){
      const before=this.generation;c.flushing=true;
      clearTimeout(this.collectionTimer);this.collectionTimer=null;this.payloadBytes=0;this.stage='scan';this.notice('sending');
      let scanned=false;
      try{scanned=await this.captureCollection(tab);}
      finally{c.flushing=false;}
      if(this.collection!==c||this.generation!==before||this.job||c.navigating||tab.busy||tab.scrapeEpoch!==epoch||this.context(tab)?.href!==url.href){if(this.collection===c){this.collectLater(tab);this.notice('failed',0,'changed');}this.host.send();return false;}
      // Never use an older shell after a sensitive/invalid page. A size-only
      // scan failure is recoverable if the earlier valid shell is available.
      if(!scanned&&!(this.detail==='scan-size'&&c.profileTemplate)){this.collectLater(tab);this.notice('failed',0,this.detail||'scan');return false;}
    }
    const generation=this.generation, controller=new AbortController();this.job=controller;this.destination=target;this.last.set(tab,epoch);this.images=0;this.visual=false;this.embedded=0;this.missing=0;this.limited=false;this.snapshotFallback=false;this.archiveEmbedded=0;this.archiveMissing=0;this.lastExport=null;this.visual=visual;this.payloadBytes=0;this.stage='snapshot';this.notice('sending');
    const current=()=>this.active(tab)&&this.host.group()===group&&this.generation===generation&&tab.scrapeEpoch===epoch&&this.context(tab)?.href===url.href&&!controller.signal.aborted;
    const timeout=setTimeout(()=>controller.abort(),180000);
    try{
      let p,body,indexMeta;
      const wantProfile=collected&&visual&&c.profile&&c.profileTiles.size>0;
      const fallback=()=>{visual=false;this.visual=false;this.snapshotFallback=true;this.embedded=0;this.missing=0;this.archiveEmbedded=0;this.archiveMissing=0;};
      // Keep the existing five-field indexer contract and payload budget.
      // On large pages, send a smaller sanitized snapshot rather than silently
      // failing the entire collection. The menu explicitly reports the fallback.
      for(;;){
        const saved=wantProfile&&c.profileTemplate;
        const result=saved?{documentURL:url.href,payload:{...saved.payload},indexMeta:saved.indexMeta,snapshot:{profile:saved.layout}}:await tab.contents.executeJavaScriptInIsolatedWorld(1624,[{code:visual?(wantProfile?PROFILE_SCRIPT:VISUAL_SCRIPT):SCRIPT}]);
        if(!current())return false;
        if(result?.error==='size'&&visual&&!wantProfile){fallback();continue;}
        if(result?.error==='sensitive'||result?.error==='size'||result?.error==='page'){if(result.error==='sensitive'&&collected&&this.collection===c)this.stopCollection();this.notice(result.error,0,result.error==='size'?'snapshot-size':result.error==='page'?'snapshot':'');return false;}
        p=result?.payload;indexMeta=result?.indexMeta;
        if(result?.documentURL!==url.href||!p||webURL(p.url)?.origin!==url.origin||typeof p.html_content!=='string'||typeof p.text_content!=='string'||!Array.isArray(p.image_urls)||!Array.isArray(p.video_urls)){this.notice('page',0,'snapshot');return false;}
        if(collected){const merged=c.merge(p.image_urls);p.image_urls=merged.urls;this.limited=merged.limited;}
        if(visual){
          if(wantProfile&&!result.snapshot?.profile){this.notice('failed',0,'layout');return false;}
          const reserve=wantProfile?c.previewBytes:0;
          if(saved){this.embedded=saved.embedded;this.missing=saved.missing;}
          else{
            const snapshot=await embedAssets(tab.contents,p.html_content,result.snapshot,current,{limit:Math.max(Buffer.byteLength(p.html_content),MAX_HTML-reserve-1024*1024),preview:url=>c?previewFor(c,url):''});
            if(!current())return false;
            p.html_content=snapshot.html;this.embedded=snapshot.embedded;this.missing=snapshot.missing;
          }
          if(wantProfile){
            this.setStage('layout');
            const assembled=insertProfileGrid(p.html_content,result.snapshot.profile,c,MAX_HTML);
            p.html_content=assembled.html;this.archiveEmbedded=assembled.embedded;this.archiveMissing=assembled.missing;
          }
        }
        this.setStage('serialize');
        if(!automatic&&visual)this.lastExport={tab,group,epoch,url:url.href,html:p.html_content};
        body=JSON.stringify(p);this.payloadBytes=Buffer.byteLength(body);
        if(this.payloadBytes>MAX){
          if(visual&&!wantProfile){fallback();continue;}
          this.notice('size',0,'payload-size');return false;
        }
        break;
      }
      this.setStage(target==='local'?'index':'upload');
      // Same sanitized capture pipeline, but no HTTP request at all for local mode.
      if(target==='local'&&!current())return false;
      const status=target==='local'?(await this.host.local.request('ingest',{payload:{...p,page_links:indexMeta?.links,image_labels:indexMeta?.imageLabels},title:indexMeta?.title||tab.title}),200):await this.transport.post(body,group,controller.signal);
      if(!current())return false;
      if(target==='server'&&!this.transport.available(group))this.origins.clear();
      const ok=status>=200&&status<300;this.images=p.image_urls.length;
      if(ok&&collected&&this.collection===c)this.stopCollection();this.notice(ok?'sent':status===413?'size':'failed',target==='local'?0:status,ok?'':status===413?'server-size':'server');return ok;
    }catch(error){if(target==='server'&&this.host.group()===group&&!this.transport.available(group))this.origins.clear();if(this.generation===generation)this.notice('failed',0,controller.signal.aborted?'timeout':this.stage==='index'?(error.message==='archive-quota'?'local-quota':'local-storage'):this.stage==='upload'?'network':this.stage==='layout'?'layout':'snapshot');return false;}
    finally{clearTimeout(timeout);if(this.job===controller){this.job=null;this.stage='';if(this.collection===c&&c)this.collectLater(tab);this.host.send();}}
  }
}
module.exports={Scraper,makeTransport,indexerResponse,ENDPOINT,MAX};
