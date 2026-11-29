// SPDX-License-Identifier: MIT
'use strict';
const {randomUUID} = require('node:crypto');
const {safeName}=require('./file-downloads.cjs');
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
// Keep the real Chromium engine/version/platform; remove only our app brand.
function publicUserAgent(raw) {
  return String(raw||'').replace(/(?:^|\s)(?:Electron|Privacy[- ]?Browser)\/[^\s;()]+/gi,'').replace(/\s{2,}/g,' ').trim();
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
function clearChip(tab){if(tab){tab.chipWrapper=null;tab.chipTrace=[];}}
function noteChip(tab,stage,raw,extra={}){
  if(!tab?.chipWrapper||!Array.isArray(tab.chipTrace))return;
  const u=webURL(raw);
  if(!u||!['wrapper','direct','request','redirect','http','complete','network-error','download','blocked','retry'].includes(stage))return;
  const row={stage,host:u.hostname};
  if(Number.isInteger(extra.http)&&extra.http>=100&&extra.http<=599)row.http=extra.http;
  if(typeof extra.error==='string'&&/^(?:net::)?ERR_[A-Z0-9_]{1,70}$/.test(extra.error))row.error=extra.error;
  if(['tracker','rule','context','conditional','script','ping','media','image'].includes(extra.reason))row.reason=extra.reason;
  const old=tab.chipTrace.at(-1);
  if(old&&JSON.stringify(old)===JSON.stringify(row))return;
  // Never retain full URLs, headers, payloads or signed download parameters in the report.
  if(tab.chipTrace.length>=16)tab.chipTrace.shift();
  tab.chipTrace.push(row);
}
function seal(s, owns=()=>false, onDownload=null) {
  s.setSpellCheckerEnabled(false);
  if(process.platform!=='darwin') s.setSpellCheckerLanguages([]);
  s.setPermissionCheckHandler(()=>false);
  s.setPermissionRequestHandler((_w,_perm,reply)=>reply(false));
  s.setDevicePermissionHandler(()=>false);
  s.setDisplayMediaRequestHandler((_req,reply)=>reply({}));
  s.on('will-download',(event,item,wc)=>{
    if(!wc || !owns(wc.id) || !/^(?:https?:|blob:https?:)/i.test(item.getURL())){event.preventDefault();return;}
    item.setSaveDialogOptions({defaultPath:safeName(item.getFilename()),properties:['showOverwriteConfirmation']});
    if(onDownload&&onDownload(item,wc)!==true)event.preventDefault();
  });
}
const types={mainFrame:'main_frame',subFrame:'sub_frame',script:'script',image:'image',stylesheet:'stylesheet',
  font:'font',xhr:'xmlhttprequest',ping:'ping',cspReport:'csp_report',media:'media',webSocket:'websocket',
  object:'object',other:'other'};
function bindNetwork(s,owner,adapter,config,increment,onDownload=null,notify=()=>{}) {
  seal(s,id=>owner.live&&owner.tabs.has(id),onDownload);
  const all={urls:['<all_urls>']};
  const idFor=d=>d.webContentsId??d.webContents?.id;
  const tabFor=d=>owner.tabs.get(idFor(d));
  const trace=(d,stage,raw=d.url,extra={})=>{
    const tab=tabFor(d);
    if(owner.live&&tab?.chipWrapper&&d.resourceType==='mainFrame'){noteChip(tab,stage,raw,extra);notify();}
  };
  function context(d) {
    const network=d.url.replace(/^ws(s?):/,'http$1:'), target=webURL(network);
    if(!target || !owner.live)return null;
    const tab=tabFor(d);
    const resource=types[d.resourceType];if(!resource)return null;
    const hinted=[d.initiatorOrigin,d.initiator,d.frame?.url,d.referrer].map(webURL).find(Boolean);
    // Network requests from dedicated/service workers can lack a WebContents id.
    // Only dispatch when a document in this identity already visited their own origin.
    if(!tab && (!hinted || !owner.origins.has(hinted.origin)))return null;
    const top=tab ? webURL(tab.contents.getURL()) || webURL(tab.pending) || hinted : hinted;
    const doc=webURL(d.frame?.url)||hinted||top;
    return {url:target.href,type:resource,tabId:tab?.contents.id??0,frameId:0,
      documentUrl:top?.href,method:d.method,top,doc};
  }
  function local(d) {
    return owner.live && owner.tabs.has(idFor(d)) && d.resourceType!=='mainFrame' && /^(?:data:|blob:|about:)/.test(d.url);
  }
  function issue(d,reason){
    const tab=tabFor(d);
    if(tab&&d.resourceType==='mainFrame'){tab.downloadIssue={reason};trace(d,'blocked',d.url,{reason});}
  }
  function before(d,done){
    try{
      if(local(d))return done({});
      const c=context(d);
      const cfg=config(), reason=c?adapter.decide(c,cfg):'context';
      const tab=tabFor(d);
      if(tab&&d.resourceType==='mainFrame'&&d.method==='GET'&&beginChip(tab,d.url,'wrapper'))notify();
      if(reason!=='allow'){increment(reason);issue(d,reason);return done({cancel:true});}
      if(c.type==='main_frame'){
        const direct=d.method==='GET'&&tab&&chipNavigation(c.url,adapter,cfg,tab.contents.id);
        if(direct){trace(d,'direct',direct);return done({redirectURL:direct});}
        trace(d,'request');
        owner.origins.add(new URL(c.url).origin);if(owner.origins.size>512)owner.origins.delete(owner.origins.values().next().value);
      }
      done({cancel:false});
    }catch{increment('context');issue(d,'context');done({cancel:true});}
  }
  s.webRequest.onBeforeRequest(all,(d,done)=>{
    const t=tabFor(d);
    if (t?.networkReady) t.networkReady.then(()=>before(d,done),()=>done({cancel:true}));
    else before(d,done);
  });
  function revise(d,dir) {
    if(local(d))return {};
    const c=context(d);if(!c){issue(d,'context');return {cancel:true};}
    const response=dir==='response',key=response?'responseHeaders':'requestHeaders';
    c[key]=Object.entries(d[key]||{}).flatMap(([name,v])=>(Array.isArray(v)?v:[v]).map(value=>({name,value})));
    const result=adapter.revise(c,dir,config());for(const e of result.events)increment(e);
    if(result.cancel){issue(d,result.events[0]||'conditional');return {cancel:true};}
    const out=Object.create(null);
    for(const {name,value} of result.headers) {
      const k=name.toLowerCase();if(response)(out[k]??=[]).push(value);else out[k]=value;
    }
    return {[key]:out};
  }
  s.webRequest.onBeforeSendHeaders(all,(d,cb)=>{try{cb(revise(d,'request'));}catch{cb({cancel:true});}});
  s.webRequest.onHeadersReceived(all,(d,cb)=>{
    try{trace(d,'http',d.url,{http:d.statusCode});cb(revise(d,'response'));}catch{cb({cancel:true});}
  });
  s.webRequest.onBeforeRedirect?.(all,d=>trace(d,'redirect',d.redirectURL,{http:d.statusCode}));
  s.webRequest.onCompleted?.(all,d=>trace(d,'complete',d.url,{http:d.statusCode}));
  s.webRequest.onErrorOccurred?.(all,d=>trace(d,'network-error',d.url,{error:d.error}));
}
module.exports={webURL,address,routes,seal,bindNetwork,publicUserAgent,chipDownloadTarget,chipNavigation,beginChip,clearChip,noteChip,partition:()=>'pb-'+randomUUID()};
