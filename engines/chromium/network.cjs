// SPDX-License-Identifier: MIT
'use strict';
const {randomUUID} = require('node:crypto');
const path = require('node:path');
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
function seal(s, owns=()=>false) {
  s.setSpellCheckerEnabled(false);
  if(process.platform!=='darwin') s.setSpellCheckerLanguages([]);
  s.setPermissionCheckHandler(()=>false);
  s.setPermissionRequestHandler((_w,_perm,reply)=>reply(false));
  s.setDevicePermissionHandler(()=>false);
  s.setDisplayMediaRequestHandler((_req,reply)=>reply({}));
  s.on('will-download',(event,item,wc)=>{
    if(!wc || !owns(wc.id) || !/^(?:https?:|blob:https?:)/i.test(item.getURL())){event.preventDefault();return;}
    const safe=path.basename(item.getFilename()).replace(/[\x00-\x1f<>:"/\\|?*]/g,'_');
    item.setSaveDialogOptions({defaultPath:safe||'download',properties:['showOverwriteConfirmation']});
  });
}
const types={mainFrame:'main_frame',subFrame:'sub_frame',script:'script',image:'image',stylesheet:'stylesheet',
  font:'font',xhr:'xmlhttprequest',ping:'ping',cspReport:'csp_report',media:'media',webSocket:'websocket',
  object:'object',other:'other'};
function bindNetwork(s,owner,adapter,config,increment) {
  seal(s,id=>owner.tabs.has(id));
  const all={urls:['<all_urls>']};
  function context(d) {
    const network=d.url.replace(/^ws(s?):/,'http$1:'), target=webURL(network);
    if(!target || !owner.live)return null;
    const tab=owner.tabs.get(d.webContentsId);
    const resource=types[d.resourceType];if(!resource)return null;
    const hinted=[d.initiator,d.frame?.url,d.referrer].map(webURL).find(Boolean);
    // Network requests from dedicated/service workers can lack a WebContents id.
    // Only dispatch when a document in this identity already visited their own origin.
    if(!tab && (!hinted || !owner.origins.has(hinted.origin)))return null;
    const top=tab ? webURL(tab.contents.getURL()) || webURL(tab.pending) || hinted : hinted;
    const doc=webURL(d.frame?.url)||hinted||top;
    return {url:target.href,type:resource,tabId:tab?.contents.id??0,frameId:0,
      documentUrl:top?.href,method:d.method,top,doc};
  }
  function local(d) {
    return owner.live && owner.tabs.has(d.webContentsId) && d.resourceType!=='mainFrame' && /^(?:data:|blob:|about:)/.test(d.url);
  }
  function before(d,done){
    try{
      if(local(d))return done({});
      const c=context(d);
      const reason=c?adapter.decide(c,config()):'context';
      if(reason!=='allow')increment(reason);
      else if(c.type==='main_frame'){owner.origins.add(new URL(c.url).origin);if(owner.origins.size>512)owner.origins.delete(owner.origins.values().next().value);}
      done({cancel:reason!=='allow'});
    }catch{increment('context');done({cancel:true});}
  }
  s.webRequest.onBeforeRequest(all,(d,done)=>{
    const t=owner.tabs.get(d.webContentsId);
    if (t?.networkReady) t.networkReady.then(()=>before(d,done),()=>done({cancel:true}));
    else before(d,done);
  });
  function revise(d,dir) {
    if(local(d))return {};
    const c=context(d);if(!c)return {cancel:true};
    const response=dir==='response',key=response?'responseHeaders':'requestHeaders';
    c[key]=Object.entries(d[key]||{}).flatMap(([name,v])=>(Array.isArray(v)?v:[v]).map(value=>({name,value})));
    const result=adapter.revise(c,dir,config());for(const e of result.events)increment(e);
    if(result.cancel)return {cancel:true};
    const out=Object.create(null);
    for(const {name,value} of result.headers) {
      const k=name.toLowerCase();if(response)(out[k]??=[]).push(value);else out[k]=value;
    }
    return {[key]:out};
  }
  s.webRequest.onBeforeSendHeaders(all,(d,cb)=>{try{cb(revise(d,'request'));}catch{cb({cancel:true});}});
  s.webRequest.onHeadersReceived(all,(d,cb)=>{try{cb(revise(d,'response'));}catch{cb({cancel:true});}});
}
module.exports={webURL,address,routes,seal,bindNetwork,partition:()=>'pb-'+randomUUID()};
