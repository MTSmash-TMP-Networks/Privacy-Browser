// SPDX-License-Identifier: MIT
'use strict';
// Chromium's packaged PDF component, not a user-installed extension.
// Never grant arbitrary extension URLs, WebUI pages or top-level navigation.
const PDF_ORIGIN='chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai';
const PDF_INDEX=PDF_ORIGIN+'/index.html';
const PDF_STYLE=PDF_ORIGIN+'/pdf_embedder.css';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mime=value=>typeof value==='string'&&/^(?:application|text)\/pdf(?:\s*;.*)?$/i.test(value.trim());
function parsed(raw){
  if(typeof raw!=='string'||raw.length>8192||/[\x00-\x20\\]/.test(raw))return null;
  try{const u=new URL(raw);return !u.username&&!u.password?u:null;}catch{return null;}
}
function internal(raw){
  const u=parsed(raw);
  if(!u||u.port||u.search||u.hash||!/^\/[a-zA-Z0-9_./-]+$/.test(u.pathname))return null;
  if(u.protocol==='chrome-extension:'&&u.hostname==='mhjfbmdgcfjbbpaeojofohoefgiehjai'&&raw.startsWith(PDF_ORIGIN+'/'))return {kind:'viewer',path:u.pathname};
  if(u.protocol==='chrome:'&&u.hostname==='resources'&&raw.startsWith('chrome://resources/'))return {kind:'resources',path:u.pathname};
  return null;
}
function header(headers,name){
  return Object.entries(headers||{}).filter(([k])=>k.toLowerCase()===name).flatMap(([,v])=>Array.isArray(v)?v:[v]);
}
function inlinePdf(d){
  const u=parsed(d?.url),h=header(d?.responseHeaders,'content-type'),disposition=header(d?.responseHeaders,'content-disposition');
  return !!u&&['http:','https:'].includes(u.protocol)&&['mainFrame','subFrame'].includes(d.resourceType)&&[200,206].includes(d.statusCode)&&h.length===1&&mime(h[0])&&disposition.length<=1&&!disposition.some(v=>typeof v!=='string'||/^\s*attachment\b/i.test(v));
}
function notePdf(tab,d){
  if(!tab||tab.setupFailed||!inlinePdf(d))return false;
  const u=parsed(d.url);
  // A stale main-frame response must not authorize another navigation.
  if(d.resourceType==='mainFrame'){
    const v=parsed(tab.pending||tab.contents.getURL());
    if(!v||v.origin!==u.origin||v.pathname!==u.pathname||v.search!==u.search)return false;
  }else{
    // Embedded responses must belong to a live, already committed web page,
    // not to a subframe from a tab which is navigating away.
    const committed=parsed(tab.contents.getURL()),pending=parsed(tab.pending||tab.contents.getURL());
    if(!committed||!pending||!['https:','http:'].includes(committed.protocol)||committed.origin!==pending.origin||committed.pathname!==pending.pathname||committed.search!==pending.search)return false;
  }
  tab.inlinePdf=true;return true;
}
function activePdf(tab){return !!tab&&tab.inlinePdf===true&&!tab.setupFailed;}
function viewerFrame(details){
  // Electron's URL.origin is 'null' for nonstandard schemes in Node.
  // Match the exact trusted extension URL, never a page-supplied Referer.
  try{
    const u=details.frame?.url;
    if(typeof u==='string'&&u.startsWith(PDF_ORIGIN+'/')&&internal(u)?.kind==='viewer')return true;
    return details.initiatorOrigin===PDF_ORIGIN||details.initiator===PDF_ORIGIN;
  }catch{return false;}
}
function frameNavigation(tab,url,isMainFrame){
  if(isMainFrame!==false||!activePdf(tab))return false;
  const target=internal(url);
  return target?.kind==='viewer'&&(target.path==='/index.html'||UUID.test(target.path.slice(1)));
}
function allowResource(tab,d){
  if(!activePdf(tab)||d.method!=='GET'||d.resourceType==='mainFrame')return false;
  const target=internal(d.url);if(!target)return false;
  if(d.resourceType==='subFrame')return target.kind==='viewer'&&(d.url===PDF_INDEX||UUID.test(target.path.slice(1)));
  if(target.kind==='viewer'){
    if(d.url===PDF_STYLE)return d.resourceType==='stylesheet'||d.resourceType==='other';
    // The stream URL belongs to Chromium's PDF component; the native
    // stream registry still decides whether it is valid for this frame.
    if(UUID.test(target.path.slice(1)))return ['xhr','object','other','media'].includes(d.resourceType);
    // Allow packaged static assets, not extension HTML navigation.
    return ['script','stylesheet','image','font','xhr','other'].includes(d.resourceType)&&/\.(?:js|mjs|css|svg|png|gif|webp|ico|woff2?|ttf|json|wasm)$/i.test(target.path);
  }
  // Shared Chromium UI libraries are needed by the viewer, but must never
  // become a generic WebUI exception for regular websites.
  return viewerFrame(d)&&['script','stylesheet','image','font','xhr','other'].includes(d.resourceType)&&/\.(?:js|mjs|css|svg|png|gif|webp|ico|woff2?|ttf|json|wasm)$/i.test(target.path);
}
function pdfBlob(tab,item){
  if(!activePdf(tab))return false;
  try{
    const raw=item.getURL(),u=parsed(raw);
    return !!u&&u.protocol==='blob:'&&raw.startsWith('blob:'+PDF_ORIGIN+'/')&&UUID.test(raw.slice(('blob:'+PDF_ORIGIN+'/').length))&&mime(item.getMimeType());
  }catch{return false;}
}
module.exports={PDF_ORIGIN,PDF_INDEX,PDF_STYLE,inlinePdf,notePdf,activePdf,frameNavigation,allowResource,pdfBlob};
