// SPDX-License-Identifier: MIT
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {webURL}=require('./network.cjs');
const {safeName}=require('./file-downloads.cjs');
const MAX_BYTES=64*1024*1024,MAX_PIXELS=24*1024*1024,MAX_BASE64=Math.ceil(MAX_BYTES/3)*4;
const TYPES=new Map([
  ['image/png','png'],['image/apng','png'],['image/jpeg','jpg'],['image/jpg','jpg'],
  ['image/gif','gif'],['image/webp','webp'],['image/avif','avif'],['image/bmp','bmp'],
  ['image/x-ms-bmp','bmp'],['image/x-icon','ico'],['image/vnd.microsoft.icon','ico'],
  ['image/tiff','tif'],['image/jxl','jxl']
]);
function kind(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<4||bytes.length>MAX_BYTES)return '';
  const ascii=(a,b)=>bytes.toString('ascii',a,b);
  if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'png';
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpg';
  if(bytes.length>=10&&['GIF87a','GIF89a'].includes(ascii(0,6)))return 'gif';
  if(bytes.length>=12&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP')return 'webp';
  if(bytes.length>=16&&ascii(4,8)==='ftyp'&&['avif','avis'].includes(ascii(8,12)))return 'avif';
  if(bytes.length>=26&&ascii(0,2)==='BM')return 'bmp';
  if(bytes.length>=22&&bytes.readUInt32LE(0)===65536&&bytes.readUInt16LE(4)>0)return 'ico';
  if(bytes.length>=8&&['49492a00','4d4d002a'].includes(bytes.subarray(0,4).toString('hex')))return 'tif';
  if(bytes[0]===255&&bytes[1]===10||bytes.length>=12&&bytes.subarray(0,12).toString('hex')==='0000000c4a584c200d0a870a')return 'jxl';
  return '';
}
function checked(bytes,mime=''){
  const ext=kind(bytes);
  if(!ext||mime&&TYPES.get(mime.toLowerCase().split(';')[0].trim())!==ext)return null;
  return {bytes,ext};
}
function fromBase64(text,mime=''){
  if(typeof text!=='string'||!text||text.length>MAX_BASE64||!/^[A-Za-z0-9+/]+={0,2}$/.test(text)||text.length%4===1)return null;
  return checked(Buffer.from(text,'base64'),mime);
}
// Decode original embedded raster bytes. Unlike the network URL validator,
// this accepts large data URLs, but does not turn them into navigation or
// permit arbitrary data: downloads from websites.
function embeddedImage(raw){
  if(typeof raw!=='string'||raw.length>MAX_BYTES*3+256||!/^data:image\//i.test(raw))return null;
  const comma=raw.indexOf(',');if(comma<0||comma>160)return null;
  const header=raw.slice(5,comma).toLowerCase().split(';'),mime=header.shift();
  if(!TYPES.has(mime))return null; // Active SVG is rendered, not written as executable XML.
  const body=raw.slice(comma+1);
  if(header.includes('base64')){
    try{return fromBase64(body.includes('%')?decodeURIComponent(body):body,mime);}catch{return null;}
  }
  if(body.length>MAX_BYTES*3)return null;
  const bytes=Buffer.allocUnsafe(Math.min(body.length,MAX_BYTES));let n=0;
  for(let i=0;i<body.length;i++){
    if(n>=MAX_BYTES)return null;
    const c=body.charCodeAt(i);
    if(c===37){
      const hex=body.slice(i+1,i+3);if(!/^[a-f0-9]{2}$/i.test(hex))return null;
      bytes[n++]=parseInt(hex,16);i+=2;
    }else if(c<=127)bytes[n++]=c;
    else return null;
  }
  return checked(bytes.subarray(0,n),mime);
}
function imageName(raw,ext){
  let base='image';
  try{
    const u=new URL(raw);
    if(['https:','http:'].includes(u.protocol))base=safeName(decodeURIComponent(u.pathname.split('/').at(-1)||'image'));
  }catch{}
  const original=path.extname(base).toLowerCase();
  if(original===('.'+ext)||ext==='jpg'&&original==='.jpeg'||ext==='tif'&&original==='.tiff')return base;
  return safeName((path.basename(base,original)||'image')+'.'+ext);
}
function point(params){
  return Number.isInteger(params?.x)&&Number.isInteger(params?.y)&&params.x>=0&&params.y>=0&&params.x<=32768&&params.y<=32768;
}
function mainFrame(wc,params){
  try{
    const here=wc.getURL();
    return !!webURL(here)&&(!params.pageURL||params.pageURL===here)&&(!params.frameURL||params.frameURL===here)&&(!params.frame||params.frame===wc.mainFrame);
  }catch{return false;}
}
// Serialized into a protected isolated world. No new resource fetch, no
// clipboard access, no page state changes. Only inspect the hit image,
// canvas, SVG or local background element, never a document-wide search.
function visualAt(x,y,media,expected,wantPixels,maxPixels){
  if(location.protocol!=='https:'&&location.protocol!=='http:')return null;
  let hit=document.elementFromPoint(x,y);
  for(let depth=0;depth<6&&hit?.shadowRoot;depth++){
    const child=hit.shadowRoot.elementFromPoint?.(x,y);if(!child||child===hit)break;hit=child;
  }
  if(!hit||hit.closest('input,textarea,select,[contenteditable=true]'))return null;
  let element=null,type='',src='';
  for(let n=hit,i=0;n&&i<6&&n!==document.body&&n!==document.documentElement;n=n.parentElement,i++){
    if(n instanceof HTMLImageElement){
      if(media==='canvas'||!n.complete||!n.naturalWidth||!n.naturalHeight)break;
      src=n.currentSrc||n.src;if(expected&&src!==expected)break;
      type='image';element=n;break;
    }
    if(n instanceof HTMLCanvasElement&&media!=='image'){type='canvas';element=n;break;}
    if(n instanceof SVGSVGElement&&media!=='image'){type='svg';element=n;break;}
    if(media==='none'){
      const bg=getComputedStyle(n).backgroundImage;
      if(bg&&bg!=='none'&&/(?:url\(|image-set\(|gradient\()/i.test(bg)){
        // Do not export the background of an entire form or app shell.
        if(n.querySelector('input,textarea,select,[contenteditable=true]'))break;
        type='background';element=n;src=bg;break;
      }
    }
  }
  if(!element)return null;
  const r=element.getBoundingClientRect();
  const left=Math.max(0,r.left),top=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
  if(right-left<1||bottom-top<1||x<left||x>=right||y<top||y>=bottom)return null;
  const result={type,signature:type+':'+src.length+':'+src.slice(0,512)+':'+src.slice(-128),left,top,right,bottom,viewportWidth:innerWidth,viewportHeight:innerHeight};
  if(wantPixels&&(type==='image'||type==='canvas')){
    const w=type==='image'?element.naturalWidth:element.width,h=type==='image'?element.naturalHeight:element.height;
    if(w>0&&h>0&&w*h<=maxPixels&&w<=16384&&h<=16384){
      try{
        const out=document.createElement('canvas');out.width=w;out.height=h;
        const ctx=out.getContext('2d');ctx.drawImage(element,0,0);
        result.png=out.toDataURL('image/png');
      }catch{} // Cross-origin/tainted or protected surfaces: visible PNG only.
    }
  }
  return result;
}
async function inspectVisual(wc,params,current,pixels=false){
  if(!current()||wc.isDestroyed()||!point(params)||!mainFrame(wc,params)||!['image','canvas','none'].includes(params.mediaType))return null;
  try{
    const z=wc.getZoomFactor();
    if(!Number.isFinite(z)||z<0.25||z>5)return null;
    const expected=params.mediaType==='image'&&typeof params.srcURL==='string'&&params.srcURL.length<=8192?params.srcURL:'';
    const args=[params.x/z,params.y/z,params.mediaType,expected,pixels,MAX_PIXELS];
    const result=await wc.executeJavaScriptInIsolatedWorld(1627,[{code:'('+visualAt.toString()+')('+args.map(a=>JSON.stringify(a)).join(',')+')'}]);
    if(!current()||!result||!['image','canvas','svg','background'].includes(result.type)||typeof result.signature!=='string'||result.signature.length>700)return null;
    const {left,top,right,bottom,viewportWidth,viewportHeight}=result;
    if(![left,top,right,bottom,viewportWidth,viewportHeight].every(Number.isFinite)||left<0||top<0||right>viewportWidth||bottom>viewportHeight||right<=left||bottom<=top)return null;
    const x=Math.ceil(left*z),y=Math.ceil(top*z),width=Math.floor(right*z)-x,height=Math.floor(bottom*z)-y;
    if(width<1||height<1||width*height>MAX_PIXELS||width>16384||height>16384)return null;
    return {type:result.type,signature:result.signature,rect:{x,y,width,height},png:pixels&&typeof result.png==='string'?result.png:''};
  }catch{return null;}
}
function sameVisual(a,b){
  return !!a&&!!b&&a.type===b.type&&a.signature===b.signature&&['x','y','width','height'].every(k=>a.rect[k]===b.rect[k]);
}
async function loadedImage(wc,params,raw,current){
  // Read only a raster image already loaded in the exact originating frame.
  // Never query an arbitrary resource, API response, document or other tab.
  if(!current()||typeof raw!=='string'||raw.length>8192||!(webURL(raw)||raw.startsWith('blob:')))return null;
  try{
    const tree=(await wc.debugger.sendCommand('Page.getResourceTree')).frameTree;
    const url=params.frameURL||wc.getURL(),matches=[];
    function find(t){
      if(t.frame?.url===url){
        for(const r of t.resources||[])if(r.url===raw&&r.type==='Image'&&!r.failed&&!r.canceled&&TYPES.has(String(r.mimeType||'').toLowerCase())&&(!Number.isFinite(r.contentSize)||r.contentSize<=MAX_BYTES))matches.push({id:t.frame.id,r});
      }
      for(const child of t.childFrames||[])find(child);
    }
    if(mainFrame(wc,params)){
      if(tree.frame?.url!==wc.getURL())return null;
      find({...tree,childFrames:[]});
    }else find(tree);
    if(matches.length!==1||!current())return null;
    const {id,r}=matches[0];
    const answer=await wc.debugger.sendCommand('Page.getResourceContent',{frameId:id,url:raw});
    return current()&&answer?.base64Encoded?fromBase64(answer.content,r.mimeType):null;
  }catch{return null;}
}
// Read a live blob from the same document without sending a network request.
// A blob cannot authorize an arbitrary external URL or another frame.
async function blobBytes(url,max){
  try{
    const u=new URL(url);
    if(u.protocol!=='blob:'||u.origin!==location.origin)return '';
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3000);
    try{
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok||!response.body)return '';
      const mime=(response.headers.get('content-type')||'').split(';')[0].trim();
      if(!/^image\//i.test(mime))return '';
      const length=Number(response.headers.get('content-length'));if(length>max)return '';
      const chunks=[],reader=response.body.getReader();let size=0;
      try{
        while(true){
          const {value,done}=await reader.read();if(done)break;
          if(!value||size+value.byteLength>max){await reader.cancel();return '';}
          size+=value.byteLength;chunks.push(value);
        }
      }finally{reader.releaseLock();}
      if(!size)return '';
      const b=new Blob(chunks,{type:mime});
      return await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(typeof r.result==='string'?r.result:'');r.onerror=()=>resolve('');r.readAsDataURL(b);});
    }finally{clearTimeout(timer);}
  }catch{return '';}
}
async function liveBlob(wc,params,url,current,visual){
  if(!current()||!mainFrame(wc,params)||visual?.type!=='image'||typeof url!=='string'||url.length>8192)return null;
  try{
    const parsed=new URL(url);
    if(parsed.protocol!=='blob:'||parsed.origin!==new URL(wc.getURL()).origin||!sameVisual(visual,await inspectVisual(wc,params,current))||!current())return null;
    const data=await wc.executeJavaScriptInIsolatedWorld(1627,[{code:'('+blobBytes.toString()+')('+JSON.stringify(url)+','+MAX_BYTES+')'}]);
    return current()?embeddedImage(data):null;
  }catch{return null;}
}
async function writeImage({wc,win,dialog,current,de,data,raw='',visible=false,onSaved,write=fs.writeFile}){
  if(!data||!current()||wc.isDestroyed())return false;
  const name=visible?'image-visible.png':imageName(raw,data.ext);
  const choice=await dialog.showSaveDialog(win,{title:visible?(de?'Sichtbaren Bildbereich als PNG speichern':'Save visible image area as PNG'):(de?'Bild speichern unter':'Save image as'),
    defaultPath:name,filters:[{name:data.ext.toUpperCase(),extensions:[data.ext,...(data.ext==='jpg'?['jpeg']:[])]}],properties:['showOverwriteConfirmation']});
  if(choice.canceled||!choice.filePath||!path.isAbsolute(choice.filePath)||!current()||wc.isDestroyed())return false;
  await write(choice.filePath,data.bytes);
  if(current())onSaved?.(choice.filePath,data.bytes.length);
  return true;
}
async function saveImage(options){
  const {wc,params,visual,current,dialog,win,de,originalURL='',visibleOnly=false}=options;
  if(!current()||wc.isDestroyed())return false;
  try{
    if(!visibleOnly&&params.mediaType==='image'){
      const raw=params.srcURL;
      let data=embeddedImage(raw);
      if(!data&&originalURL)data=await loadedImage(wc,params,originalURL,current);
      if(!data&&originalURL.startsWith('blob:'))data=await liveBlob(wc,params,originalURL,current,visual);
      if(!current())return false;
      if(data)return await writeImage({...options,data,raw});
      // Try the decoded image at its native pixel dimensions before using
      // the ordinary download path (particularly for revoked blob URLs).
      if(visual&&(!originalURL||originalURL.startsWith('blob:'))){
        const decoded=await inspectVisual(wc,params,current,true);
        data=sameVisual(visual,decoded)?embeddedImage(decoded.png):null;
        if(data)return await writeImage({...options,data,raw});
      }
      if(originalURL&&current()){wc.downloadURL(originalURL);return true;}
    }
    if(!visual||!current())throw Error('image unavailable');
    if(!visibleOnly){
      const answer=await dialog.showMessageBox(win,{type:'question',title:'Privacy Browser',
        message:de?'Originaldatei nicht verfügbar. Sichtbaren Bildbereich als PNG speichern?':'Original image unavailable. Save the visible image area as PNG?',
        detail:de?'Nur der aktuell sichtbare Ausschnitt wird gespeichert; überlagernde Seitenelemente können enthalten sein.':'Only the currently visible area is saved; overlapping page elements may be included.',
        buttons:de?['Abbrechen','PNG speichern']:['Cancel','Save PNG'],defaultId:0,cancelId:0});
      if(answer.response!==1||!current())return false;
    }
    const now=await inspectVisual(wc,params,current);
    if(!sameVisual(visual,now)||!current())throw Error('image changed');
    const capture=await wc.capturePage(now.rect,{stayHidden:true});
    if(!current())return false;
    if(capture.isEmpty())throw Error('empty capture');
    const data=checked(capture.toPNG(),'image/png');
    if(!data)throw Error('image unavailable');
    return await writeImage({...options,data,visible:true});
  }catch{
    if(current())await dialog.showMessageBox(win,{type:'warning',title:'Privacy Browser',message:de?'Bild konnte nicht gespeichert werden.':'Could not save image.',
      detail:de?'Das Bild ist nicht mehr verfügbar, die Seite hat sich geändert oder die Datei konnte nicht geschrieben werden.':'The image is no longer available, the page changed, or the file could not be written.'}).catch(()=>{});
    return false;
  }
}
module.exports={embeddedImage,kind,imageName,inspectVisual,sameVisual,loadedImage,saveImage,MAX_BYTES};
