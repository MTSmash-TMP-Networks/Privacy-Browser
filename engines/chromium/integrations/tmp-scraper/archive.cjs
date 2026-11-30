'use strict';
// Only store raster images in the actually loaded quality observed by a manually
// started collection. No new HTTP requests, no cookies, no hidden JSON.
const {raster,MAX_FILE,MAX_HTML}=require('./snapshot.cjs');
const {imageURL,MAX_IMAGES}=require('./collection.cjs');
const MAX_PREVIEW=Math.ceil(MAX_FILE/3)*4+64, MAX_CACHE=96*1024*1024, MAX_PER_SCAN=64;
function thumbnail(data){return data&&data.length<=MAX_PREVIEW?data:'';}
function previewFor(c,raw){
  const url=imageURL(raw);
  if(!url)return '';
  return c.previews.get(url)||c.previews.get(c.previewSources.get(url))||'';
}
async function cachePreviews(wc,c,refs,current){
  if(!Array.isArray(refs)||refs.length>MAX_IMAGES||!refs.length||!current())return;
  if(c.previewBytes>=MAX_CACHE){c.previewLimited=true;return;}
  let frame,resources;
  try{
    const tree=(await wc.debugger.sendCommand('Page.getResourceTree')).frameTree;
    if(!current()||tree.frame.url!==wc.getURL())return;
    frame=tree.frame;
    resources=new Map((tree.resources||[]).filter(r=>r.type==='Image'&&/^image\//i.test(r.mimeType||'')&&!r.failed&&!r.canceled&&(!Number.isFinite(r.contentSize)||r.contentSize<=MAX_FILE)).map(r=>[r.url,r]));
  }catch{
    try{
      const tree=(await wc.debugger.sendCommand('Page.getFrameTree')).frameTree;
      if(!current()||tree.frame.url!==wc.getURL())return;
      frame=tree.frame;resources=new Map();
    }catch{return;}
  }
  const candidates=new Map();
  for(const ref of refs){
    const key=imageURL(ref?.key),source=imageURL(ref?.source);
    if(!key||!source||!c.images.has(key)||c.previews.has(key)||candidates.has(key))continue;
    // A preferred variant may not be loaded; never fetch it. The visible
    // rendition remains associated with the preferred link for offline replay.
    const available=url=>resources.has(url)||!!c.responseIndex?.lookup(url,frame.id);
    const actual=available(key)?key:available(source)?source:'';
    if(actual)candidates.set(key,actual);
  }
  const rows=[...candidates].slice(0,MAX_PER_SCAN);
  for(let i=0;i<rows.length;i+=4){
    if(!current()||wc.getURL()!==frame.url)return;
    const values=await Promise.all(rows.slice(i,i+4).map(async([key,source])=>{
      let data='';
      if(resources.has(source))try{
        const result=await wc.debugger.sendCommand('Page.getResourceContent',{frameId:frame.id,url:source});
        if(result.base64Encoded)data=thumbnail(raster(result.content));
      }catch{}
      if(!data&&current()&&wc.getURL()===frame.url){
        const requestId=c.responseIndex?.lookup(source,frame.id);
        if(requestId)try{
          const result=await wc.debugger.sendCommand('Network.getResponseBody',{requestId});
          if(result.base64Encoded)data=thumbnail(raster(result.body));
        }catch{}
      }
      return {key,source,data};
    }));
    if(!current()||wc.getURL()!==frame.url)return;
    for(const {key,source,data} of values){
      if(!data||c.previews.has(key))continue;
      if(c.previewBytes+data.length>MAX_CACHE){c.previewLimited=true;continue;}
      c.previews.set(key,data);c.previewSources.set(source,key);c.previewBytes+=data.length;
    }
  }
}
module.exports={cachePreviews,previewFor,MAX_CACHE,MAX_PREVIEW,MAX_HTML};
