'use strict';
// Resolve only already-loaded, allowlisted raster resources from the current main
// frame. Never fetch URLs, forward cookies, or export executable SVG/HTML bytes.
const {webURL}=require('../../network.cjs');
const MAX_FILE=8*1024*1024, MAX_HTML=112*1024*1024;
const TOKEN=/^pbasset-[a-f0-9]{32}-\d{1,4}-end$/;
const PRIVATE=/(?:passw(?:or)?d|token|secret|session|authorization|signature|authcode|^code$|^state$|^key$|api.?key|^sig$|^auth$|^jwt$|^credentials?$|^policy$|^key-pair-id$|^x-amz-|^x-goog-)/i;
function raster(content){
  if(typeof content!=='string'||content.length>Math.ceil(MAX_FILE/3)*4||!/^[a-zA-Z0-9+/]+={0,2}$/.test(content))return '';
  const b=Buffer.from(content,'base64');if(b.length>MAX_FILE)return '';
  let mime='';
  if(b.length>=24&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))mime='png';
  else if(b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255)mime='jpeg';
  else if(b.length>=10&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6)))mime='gif';
  else if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')mime='webp';
  else if(b.length>=16&&b.toString('ascii',4,8)==='ftyp'&&['avif','avis'].includes(b.toString('ascii',8,12)))mime='avif';
  else if(b.length>=26&&b.toString('ascii',0,2)==='BM')mime='bmp';
  return mime?'data:image/'+mime+';base64,'+b.toString('base64'):'';
}
async function embedAssets(wc,html,metadata,current,options={}){
  if(typeof html!=='string'||!Array.isArray(metadata?.assets)||metadata.assets.length>1024||!Number.isSafeInteger(metadata.omitted)||metadata.omitted<0||metadata.omitted>500000)throw Error('snapshot');
  let embedded=0,missing=metadata.omitted,bytes=Buffer.byteLength(html);
  const limit=Math.min(MAX_HTML,options.limit??MAX_HTML);
  if(bytes>limit)throw Error('snapshot size');
  const rows=metadata.assets, seen=new Set(), resources=new Map(), replacements=new Map(), counts=new Map();
  for(const token of html.matchAll(/pbasset-[a-f0-9]{32}-\d{1,4}-end/g))counts.set(token[0],(counts.get(token[0])||0)+1);
  let frame;
  try{
    const tree=(await wc.debugger.sendCommand('Page.getResourceTree')).frameTree;
    frame=tree.frame;
    if(frame.url!==wc.getURL())throw Error('frame changed');
    for(const r of tree.resources||[])if(r.type==='Image'&&/^image\//i.test(r.mimeType||'')&&!r.failed&&!r.canceled)resources.set(r.url,r);
  }catch{frame=null;}
  for(const row of rows){
    if(!current())throw Error('cancelled');
    if(!row||typeof row.token!=='string'||!TOKEN.test(row.token)||seen.has(row.token)||typeof row.url!=='string')throw Error('snapshot reference');
    seen.add(row.token);const count=counts.get(row.token)||0;
    if(!count)continue;
    let data='';
    const inline=/^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,(.+)$/i.exec(row.url);
    if(inline)data=raster(inline[1]);
    else{
      const url=webURL(row.url),r=resources.get(row.url);
      if(url&&!url.hash&&![...url.searchParams.keys()].some(k=>PRIVATE.test(k)))data=options.preview?.(row.url)||'';
      if(!data&&frame&&url&&!url.hash&&![...url.searchParams.keys()].some(k=>PRIVATE.test(k))&&r&&(!Number.isFinite(r.contentSize)||r.contentSize<=MAX_FILE)){
        try{const result=await wc.debugger.sendCommand('Page.getResourceContent',{frameId:frame.id,url:row.url});if(result.base64Encoded)data=raster(result.content);}catch{}
      }
    }
    if(!current())throw Error('cancelled');
    if(data&&bytes+(data.length-row.token.length)*count<=limit){embedded++;}
    else{data='data:,';missing++;}
    bytes+=(data.length-row.token.length)*count;replacements.set(row.token,data);
  }
  // Every remaining placeholder is inert, even if a resource could not be read.
  html=html.replace(/pbasset-[a-f0-9]{32}-\d{1,4}-end/g,token=>replacements.get(token)||'data:,');
  return {html,embedded,missing};
}
module.exports={embedAssets,raster,MAX_FILE,MAX_HTML};
