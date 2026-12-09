// SPDX-License-Identifier: MIT
'use strict';
const {randomUUID} = require('node:crypto');
const {safeName}=require('./file-downloads.cjs');
const {mayWriteClipboard}=require('./clipboard-policy.cjs');
const {mayLockPointer}=require('./pointer-lock-policy.cjs');
const pdf=require('./pdf-viewer.cjs');
const {frontendPolicy}=require('./devtools-network.cjs');
function webURL(raw) {
  if (typeof raw !== 'string' || raw.length > 8192 || /[\u0000-\u0020\\]/.test(raw)) return null;
  try {
    const u=new URL(raw);
    return ['https:','http:'].includes(u.protocol) && !u.username && !u.password ? u : null;
  } catch { return null; }
}
function address(raw) {
  if (typeof raw !== 'string') return null;
  const input=raw.trim();
  if (!input || input.length>8192 || /[\x00-\x1f\\]/.test(input)) return null;
  if (/^[a-z][\w+.-]*:/i.test(input) && !/^[\w.-]+:\d+(?:[/?#]|$)/.test(input)) return webURL(input);
  if (!/\s/.test(input) && /^(?:localhost\b|[^/#?]*[.:]|^\[)/i.test(input)) return webURL('https://'+input);
  const search=new URL('https://duckduckgo.com/'); search.searchParams.set('q',input); return search;
}
function routes(value='') {
  if(typeof value!=='string' || value.length>4096) throw Error('Proxy');
  const rows=value.trim().split(/[\s,]+/).filter(Boolean);
  if(rows.length>16) throw Error('Proxy');
  return [...new Set(rows.map(raw=>{
    const u=new URL(raw);
    if(u.protocol!=='socks5:' || !u.hostname || !u.port || u.username || u.password ||
       !['','/'].includes(u.pathname) || u.search || u.hash || /[\\%]/.test(raw) ||
       Number(u.port)<1 || Number(u.port)>65535) throw Error('SOCKS5');
    return 'socks5://'+u.host;
  }))];
}
// Advertise the product and its actual version, without Electron's extra token.
function publicUserAgent(raw,version=require('./package.json').version) {
  if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid browser version');
  const base=String(raw||'').replace(/(?:^|\s)(?:Electron|Privacy[- ]?Browser)\/[^\s;()]+/gi,'').replace(/\s{2,}/g,' ').trim();
  return base+' PrivacyBrowser/'+version;
}
// Only the known CHIP download wrapper, not generic open redirect URLs.
// Decode precisely the outer query; preserve the embedded signature.
function chipDownloadTarget(raw) {
  const wrapper=webURL(raw);
  if(!wrapper||wrapper.origin!=='https://x.chip.de'||wrapper.pathname!=='/intern/dl/'||wrapper.hash||
     wrapper.searchParams.getAll('url').length!==1)return null;
  const signed=wrapper.searchParams.get('url'),target=webURL(signed);
  if(!target||target.origin!=='https://www.chip.de'||target.hash||
     !/^\/downloads\/getfile\/[a-z0-9_-]+_\d+$/i.test(target.pathname)||target.href!==signed)return null;
  for(const k of ['s','t','v','deliver'])if(target.searchParams.getAll(k).length!==1)return null;
  if(!/^(?:[a-f0-9]{32}|[a-f0-9]{64})$/i.test(target.searchParams.get('s'))||
     !/^\d{1,16}$/.test(target.searchParams.get('t'))||
     !/^\d{1,8}$/.test(target.searchParams.get('v'))||target.searchParams.get('deliver')!=='web')return null;
  return signed;
}
// Shared check for browser-initiated navigation, popups and the network hook.
// Never widen an explicit block, strict/isolated mode, or an untrusted scheme.
function chipNavigation(raw,adapter,cfg,id){
  const target=chipDownloadTarget(raw);
  if(!target||!Number.isInteger(id)||id<=0||cfg.mode!=='balanced'||
     cfg.isolated?.has('x.chip.de')||cfg.isolated?.has('www.chip.de'))return null;
  const allowed=url=>adapter.decide({url,type:'main_frame',frameId:0,tabId:id,method:'GET'},cfg)==='allow';
  return allowed(raw)&&allowed(target)?target:null;
}
function beginChip(tab,raw,stage){
  if(!tab||!chipDownloadTarget(raw))return false;
  if(tab.chipWrapper!==raw){tab.chipWrapper=raw;tab.chipTrace=[];}
  noteChip(tab,stage,raw);
  return true;
}
function clearChip(tab){if(tab){tab.chipWrapper=null;tab.chipTrace=[];tab.chipChoice=null;}}
function noteChip(tab,stage,raw,extra={}){
  if(!tab?.chipWrapper||!Array.isArray(tab.chipTrace))return;
  const u=webURL(raw);
  if(!u||!['wrapper','direct','request','redirect','http','complete','network-error','download','blocked','retry','original','download-denied'].includes(stage))return;
  const row={stage,host:u.hostname};
  if(Number.isInteger(extra.http)&&extra.http>=100&&extra.http<=599)row.http=extra.http;
  if(typeof extra.error==='string'&&/^(?:net::)?ERR_[A-Z0-9_]{1,70}$/.test(extra.error))row.error=extra.error;
  if(['tracker','rule','context','conditional','script','ping','media','image'].includes(extra.reason))row.reason=extra.reason;
  if(['attachment','html','binary','other'].includes(extra.content))row.content=extra.content;
  if(['mainFrame','subFrame','script','xhr','other'].includes(extra.resource))row.resource=extra.resource;
  const old=tab.chipTrace.at(-1);
  if(old&&JSON.stringify(old)===JSON.stringify(row))return;
  // Never retain full URLs, headers, payloads or signed download parameters in the report.
  if(tab.chipTrace.length>=32)tab.chipTrace.shift();
  tab.chipTrace.push(row);
}
// Associate only a previously allowed main-frame request with its original
// live tab. Electron exposes optional WebContents fields on every WebRequest
// stage. A missing field is NOT permission to trust a new anonymous request.
function requestOwners(owner,now=()=>Date.now()){
  const records=new Map(),resources=new Map(),ttl=10*60*1000,max=2048;
  const nativeId=d=>{
    const a=d.webContentsId,b=d.webContents?.id;
    const valid=n=>Number.isInteger(n)&&n>0;
    if(valid(a)&&valid(b)&&a!==b)return -1;
    return valid(a)?a:valid(b)?b:null;
  };
  function record(d){
    if(!owner.live||!Number.isInteger(d.id)||d.resourceType!=='mainFrame')return null;
    const r=records.get(d.id);
    if(r&&now()-r.time<=ttl&&owner.tabs.get(r.tabId)===r.tab&&
       (r.url===d.url||r.next===d.url))return r;
    return null;
  }
  function tab(d){
    if(!owner.live)return undefined;
    const id=nativeId(d);
    return id!==null?owner.tabs.get(id):record(d)?.tab||resourceHop(d)?.tab;
  }
  function allow(d,t){
    if(!t||d.resourceType!=='mainFrame'||!Number.isInteger(d.id)||!owner.live||
       owner.tabs.get(t.contents.id)!==t||tab(d)!==t||!webURL(d.url))return;
    const prior=records.get(d.id);
    // Do not allow an ID to change owner, even when a later event carries one.
    if(prior&&prior.tab!==t){records.delete(d.id);return;}
    records.delete(d.id);
    records.set(d.id,{tab:t,tabId:t.contents.id,url:d.url,next:null,time:now()});
    while(records.size>max)records.delete(records.keys().next().value);
  }
  function redirect(d){
    const r=record(d),t=tab(d);
    if(r&&t===r.tab&&r.url===d.url&&webURL(d.redirectURL))r.next=d.redirectURL;
    const sub=resource(d);
    if(sub&&webURL(d.redirectURL)){
      const method=d.method;
      const nextMethod=(d.statusCode===303&&method!=='HEAD')||
        ([301,302].includes(d.statusCode)&&method==='POST')?'GET':method;
      if([301,302,303,307,308].includes(d.statusCode))sub.next={url:d.redirectURL,method:nextMethod};
    }
  }
  // Remember only requests already approved by onBeforeRequest with a
  // native tab ID. Later header callbacks may omit that ID or lose their
  // frame during a reload. Never use this index to authorize a new request.
  function rememberResource(d,t,c){
    if(d.resourceType==='mainFrame'||!Number.isInteger(d.id)||!t||!c?.top||!c?.doc||
       !owner.live||(nativeId(d)!==t.contents.id&&resourceHop(d)?.tab!==t)||owner.tabs.get(t.contents.id)!==t||t.setupFailed)return;
    const previous=resources.get(d.id);
    resources.delete(d.id);
    if(previous&&previous.tab!==t)return;
    resources.set(d.id,{tab:t,url:d.url,type:d.resourceType,method:d.method,epoch:t.documentEpoch,time:now(),context:c,next:null});
    while(resources.size>4096)resources.delete(resources.keys().next().value);
  }
  function resource(d){
    if(!Number.isInteger(d.id)||d.resourceType==='mainFrame')return null;
    const r=resources.get(d.id);if(!r)return null;
    const id=nativeId(d);
    if(!owner.live||r.url!==d.url||r.type!==d.resourceType||r.method!==d.method||now()-r.time>ttl||
       r.tab.setupFailed||r.tab.contents.isDestroyed?.()||r.tab.documentEpoch!==r.epoch||
       owner.tabs.get(r.tab.contents.id)!==r.tab||(id!==null&&id!==r.tab.contents.id))return false;
    return r;
  }
  // A redirect is a new policy decision, not a blanket permission. Only a
  // native-observed 30x hop may carry its original document context forward.
  function resourceHop(d){
    if(!Number.isInteger(d.id)||d.resourceType==='mainFrame')return null;
    const r=resources.get(d.id);if(!r?.next)return null;
    const id=nativeId(d);
    if(!owner.live||r.next.url!==d.url||r.next.method!==d.method||r.type!==d.resourceType||
       now()-r.time>ttl||r.tab.setupFailed||r.tab.contents.isDestroyed?.()||
       r.tab.documentEpoch!==r.epoch||owner.tabs.get(r.tab.contents.id)!==r.tab||
       (id!==null&&id!==r.tab.contents.id))return null;
    return r;
  }
  const finish=d=>{records.delete(d.id);resources.delete(d.id);};
  return {tab,allow,redirect,finish,rememberResource,resource,resourceHop,forgetResource:d=>resources.delete(d.id)};
}
function responseKind(headers){
  const value=name=>Object.entries(headers||{}).filter(([k])=>k.toLowerCase()===name).flatMap(([,v])=>Array.isArray(v)?v:[v]).join('; ');
  if(/^\s*attachment(?:\s*;|\s*$)/i.test(value('content-disposition')))return 'attachment';
  const type=value('content-type');
  return /^(?:text\/html|application\/xhtml\+xml)\b/i.test(type)?'html':/^application\/(?:octet-stream|zip|x-msdownload)\b/i.test(type)?'binary':'other';
}
function seal(s, owns=()=>false, onDownload=null, rejected=()=>{}, allowPdfBlob=()=>false) {
  s.setSpellCheckerEnabled(false);
  if(process.platform!=='darwin') s.setSpellCheckerLanguages([]);
  s.setPermissionCheckHandler(()=>false);
  s.setPermissionRequestHandler((_w,_perm,reply)=>reply(false));
  s.setDevicePermissionHandler(()=>false);
  s.setDisplayMediaRequestHandler((_req,reply)=>reply({}));
  s.on('will-download',(event,item,wc)=>{
    if(!wc || !owns(wc.id) || !(/^(?:https?:|blob:https?:)/i.test(item.getURL())||allowPdfBlob(item,wc))){event.preventDefault();rejected(item,wc);return;}
    item.setSaveDialogOptions({defaultPath:safeName(item.getFilename()),properties:['showOverwriteConfirmation']});
    if(onDownload&&onDownload(item,wc)!==true){event.preventDefault();rejected(item,wc);}
  });
}
const types={mainFrame:'main_frame',subFrame:'sub_frame',script:'script',image:'image',stylesheet:'stylesheet',
  font:'font',xhr:'xmlhttprequest',ping:'ping',cspReport:'csp_report',media:'media',webSocket:'websocket',
  object:'object',other:'other'};
function bindNetwork(s,owner,adapter,config,increment,onDownload=null,notify=()=>{}) {
  const all={urls:['<all_urls>']},owners=requestOwners(owner),developer=frontendPolicy(owner);
  const tabFor=owners.tab;
  const signal=()=>{try{notify();}catch{}};
  seal(s,id=>owner.live&&owner.tabs.has(id)&&!owner.tabs.get(id).setupFailed,onDownload,(item,wc)=>{
    const t=wc&&owner.live&&owner.tabs.get(wc.id);
    if(t?.chipWrapper){noteChip(t,'download-denied',item.getURL(),{reason:'context'});signal();}
  },(item,wc)=>owner.live&&pdf.pdfBlob(owner.tabs.get(wc.id),item));
  // Only ordinary guest sessions have scoped clipboard-write and pointer
  // lock policies. Requests are answered synchronously; internal UI,
  // downloader, transport and default sessions stay sealed.
  const allowed=(wc,permission,details,origin)=>mayWriteClipboard(owner,wc,permission,details,origin)||mayLockPointer(owner,wc,permission,details,origin);
  s.setPermissionCheckHandler((wc,permission,origin,details)=>allowed(wc,permission,details,origin));
  s.setPermissionRequestHandler((wc,permission,reply,details)=>reply(allowed(wc,permission,details)));
  const trace=(d,stage,raw=d.url,extra={})=>{
    const tab=tabFor(d);
    if(owner.live&&tab?.chipWrapper&&(d.resourceType==='mainFrame'||stage==='blocked')){
      noteChip(tab,stage,raw,{...extra,resource:d.resourceType});signal();
    }
  };
  function frameURL(d){try{return webURL(d.frame?.url);}catch{return null;}}
  function context(d,headers=false) {
    const network=d.url.replace(/^ws(s?):/,'http$1:'), target=webURL(network);
    if(!target || !owner.live)return null;
    const tab=tabFor(d);
    if(tab?.setupFailed)return null;
    const resource=types[d.resourceType];if(!resource)return null;
    const prior=headers?owners.resource(d):null;
    if(prior===false)return null;
    if(prior)return {...prior.context};
    const hop=!headers?owners.resourceHop(d):null;
    if(hop)return {...hop.context,url:target.href,method:d.method};
    // A main-frame request is first-party to its destination in the adapter.
    // Its old frame can be destroyed during a process swap (notably COOP and
    // new external tabs). Do not dereference it to classify a navigation.
    if(resource==='main_frame'){
      if(!tab)return null;
      return {url:target.href,type:resource,tabId:tab.contents.id,frameId:0,
        documentUrl:target.href,method:d.method,top:target,doc:target};
    }
    const frame=frameURL(d),hinted=[webURL(d.initiatorOrigin),webURL(d.initiator),frame,webURL(d.referrer)].find(Boolean);
    // Workers without a WebContents id still need a previously visited origin.
    if(!tab&&(!hinted||!owner.origins.has(hinted.origin)))return null;
    const top=tab ? webURL(tab.contents.getURL()) || webURL(tab.pending) || hinted : hinted;
    const doc=frame||hinted||top;
    return {url:target.href,type:resource,tabId:tab?.contents.id??0,frameId:0,
      documentUrl:top?.href,method:d.method,top,doc};
  }
  function local(d) {
    const tab=tabFor(d);
    return owner.live && !!tab && !tab.setupFailed && (pdf.allowResource(tab,d)||(d.resourceType!=='mainFrame' && /^(?:data:|blob:|about:)/.test(d.url)));
  }
  function issue(d,reason){
    const tab=tabFor(d);
    if(tab){if(d.resourceType==='mainFrame')tab.downloadIssue={reason};trace(d,'blocked',d.url,{reason});}
  }
  function before(d,done){
    try{
      const dev=developer.decision(d);
      if(dev!==null)return done({cancel:!dev});
      if(local(d))return done({});
      const c=context(d);
      const cfg=config(), reason=c?adapter.decide(c,cfg):'context';
      const tab=tabFor(d);
      if(tab&&d.resourceType==='mainFrame'&&d.method==='GET'&&beginChip(tab,d.url,'wrapper'))signal();
      if(reason!=='allow'){increment(reason);issue(d,reason);owners.finish(d);return done({cancel:true});}
      if(c.type!=='main_frame')owners.rememberResource(d,tab,c);
      if(c.type==='main_frame'){
        // Follow the original server redirect by default. An explicitly chosen
        // direct URL has already been validated at the browser navigation boundary.
        owners.allow(d,tab);
        trace(d,'request');
        owner.origins.add(new URL(c.url).origin);if(owner.origins.size>512)owner.origins.delete(owner.origins.values().next().value);
      }
      done({cancel:false});
    }catch{increment('context');issue(d,'context');owners.finish(d);done({cancel:true});}
  }
  s.webRequest.onBeforeRequest(all,(d,done)=>{
    try{
      const t=tabFor(d);
      if(t?.networkReady)t.networkReady.then(()=>before(d,done),()=>{owners.finish(d);done({cancel:true});});
      else before(d,done);
    }catch{owners.finish(d);done({cancel:true});}
  });
  function revise(d,dir) {
    const dev=developer.decision(d,true);
    if(dev!==null)return dev?{}:{cancel:true};
    if(local(d))return {};
    const c=context(d,true);if(!c){increment('context');issue(d,'context');owners.finish(d);return {cancel:true};}
    const response=dir==='response',key=response?'responseHeaders':'requestHeaders';
    c[key]=Object.entries(d[key]||{}).flatMap(([name,v])=>(Array.isArray(v)?v:[v]).map(value=>({name,value})));
    const nativePDF=response&&pdf.inlinePdf(d);
    const result=adapter.revise(c,dir,config(),{nativePDF});for(const e of result.events)increment(e);
    if(result.cancel){issue(d,result.events[0]||'conditional');owners.finish(d);return {cancel:true};}
    const out=Object.create(null);
    for(const {name,value} of result.headers) {
      const k=name.toLowerCase();if(response)(out[k]??=[]).push(value);else out[k]=value;
    }
    if(nativePDF)pdf.notePdf(tabFor(d),d);
    return {[key]:out};
  }
  s.webRequest.onBeforeSendHeaders(all,(d,cb)=>{try{cb(revise(d,'request'));}catch{issue(d,'context');owners.finish(d);cb({cancel:true});}});
  s.webRequest.onHeadersReceived(all,(d,cb)=>{
    try{trace(d,'http',d.url,{http:d.statusCode,content:responseKind(d.responseHeaders)});cb(revise(d,'response'));}catch{issue(d,'context');owners.finish(d);cb({cancel:true});}
  });
  s.webRequest.onBeforeRedirect?.(all,d=>{trace(d,'redirect',d.redirectURL,{http:d.statusCode});owners.redirect(d);});
  s.webRequest.onCompleted?.(all,d=>{trace(d,'complete',d.url,{http:d.statusCode});owners.finish(d);developer.forget(d.id);});
  s.webRequest.onErrorOccurred?.(all,d=>{trace(d,'network-error',d.url,{error:d.error});owners.finish(d);developer.forget(d.id);});
}
module.exports={webURL,address,routes,seal,bindNetwork,publicUserAgent,chipDownloadTarget,chipNavigation,beginChip,clearChip,noteChip,requestOwners,responseKind,partition:()=>'pb-'+randomUUID()};
