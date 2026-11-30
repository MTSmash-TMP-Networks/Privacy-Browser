'use strict';
// Only store previews of already loaded raster images observed by a manually
// started collection. No new HTTP requests, no cookies, no hidden JSON.
const {raster,MAX_FILE,MAX_HTML}=require('./snapshot.cjs');
const {imageURL,MAX_IMAGES}=require('./collection.cjs');
const MAX_PREVIEW=40*1024, MAX_CACHE=4*1024*1024, MAX_PER_SCAN=32;
function thumbnail(data){
  if(data.length<=MAX_PREVIEW)return data;
  // NativeImage is optional in plain Node regression tests. In Electron,
  // large cache entries become bounded previews, not original-quality copies.
  try{
    const {nativeImage}=require('electron');
    const img=nativeImage.createFromDataURL(data),{width,height}=img.getSize();
    if(img.isEmpty()||width<1||height<1||width*height>30000000)return '';
    for(const edge of [384,256,160]){
      const scale=Math.min(1,edge/Math.max(width,height));
      const small=img.resize({width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale)),quality:'good'});
      for(const quality of [75,55]){
        const out=raster(small.toJPEG(quality).toString('base64'));
        if(out&&out.length<=MAX_PREVIEW)return out;
      }
    }
  }catch{}
  return '';
}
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
  }catch{return;}
  const candidates=new Map();
  for(const ref of refs){
    const key=imageURL(ref?.key),source=imageURL(ref?.source);
    if(!key||!source||!c.images.has(key)||c.previews.has(key)||candidates.has(key))continue;
    // A preferred variant may not be loaded; never fetch it. The visible
    // rendition remains associated with the preferred link for offline replay.
    const actual=resources.has(key)?key:resources.has(source)?source:'';
    if(actual)candidates.set(key,actual);
  }
  const rows=[...candidates].slice(0,MAX_PER_SCAN);
  for(let i=0;i<rows.length;i+=4){
    if(!current()||wc.getURL()!==frame.url)return;
    const values=await Promise.all(rows.slice(i,i+4).map(async([key,source])=>{
      try{
        const result=await wc.debugger.sendCommand('Page.getResourceContent',{frameId:frame.id,url:source});
        const data=result.base64Encoded?thumbnail(raster(result.content)):'';
        return {key,source,data};
      }catch{return {key,source,data:''};}
    }));
    if(!current()||wc.getURL()!==frame.url)return;
    for(const {key,source,data} of values){
      if(!data||c.previews.has(key))continue;
      if(c.previewBytes+data.length>MAX_CACHE){c.previewLimited=true;continue;}
      c.previews.set(key,data);c.previewSources.set(source,key);c.previewBytes+=data.length;
    }
  }
}
function buildGallery(c,urls,budget){
  const max=Math.max(0,Math.min(MAX_CACHE,Math.floor(budget)));
  if(max<1024)return {html:'',embedded:0,missing:urls.length};
  const start='<section id="pb-collected-gallery" style="background:#fff;color:#222;padding:16px;position:relative;display:block;clear:both"><h2>Gesammelte Bilder / Collected images</h2>';
  const grid='<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px">';
  const end='</div></section>';
  let bytes=Buffer.byteLength(start+grid+end)+256,embedded=0;
  const items=[];
  for(let i=0;i<urls.length;i++){
    const data=previewFor(c,urls[i]);
    if(!data)continue;
    const item='<figure style="margin:0"><img src="'+data+'" alt="Bild '+(i+1)+'" style="display:block;width:100%;height:160px;object-fit:contain"><figcaption>Bild '+(i+1)+'</figcaption></figure>';
    const size=Buffer.byteLength(item);
    if(bytes+size>max)continue;
    items.push(item);bytes+=size;embedded++;
  }
  const missing=urls.length-embedded;
  const note='<p>'+embedded+' / '+urls.length+' Offline-Vorschaubilder; '+missing+' nicht eingebettet / unavailable.</p>';
  return {html:start+note+grid+items.join('')+end,embedded,missing};
}
function insertGallery(html,gallery){
  if(!gallery)return html;
  const lower=html.toLowerCase();
  let at=lower.lastIndexOf('</body>');
  if(at<0)at=lower.lastIndexOf('</html>');
  return at<0?html+gallery:html.slice(0,at)+gallery+html.slice(at);
}
module.exports={cachePreviews,previewFor,buildGallery,insertGallery,MAX_CACHE,MAX_PREVIEW,MAX_HTML};
