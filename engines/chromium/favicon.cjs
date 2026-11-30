'use strict';
// Icons are obtained from the guest's declared icon resources. No remote
// favicon service and no network requests from the trusted browser UI.
const {webURL}=require('./network.cjs');
const MAX_BODY=512*1024, MAX_DATA=32768;
function raster(body){
  if(typeof body!=='string'||body.length>MAX_DATA||!/^[a-zA-Z0-9+/]+=*$/.test(body))return '';
  const b=Buffer.from(body,'base64');let type='';
  if(b.length>=24&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&b.readUInt32BE(16)>0&&b.readUInt32BE(16)<=512&&b.readUInt32BE(20)>0&&b.readUInt32BE(20)<=512)type='png';
  else if(b.length>=22&&b.readUInt32LE(0)===65536&&b.readUInt16LE(4)>0&&b.readUInt16LE(4)<=32)type='x-icon';
  else if(b.length>=10&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6))&&b.readUInt16LE(6)>0&&b.readUInt16LE(6)<=512&&b.readUInt16LE(8)>0&&b.readUInt16LE(8)<=512)type='gif';
  return type?'data:image/'+type+';base64,'+b.toString('base64'):'';
}
function safeCandidate(raw,here){
  if(typeof raw!=='string'||!here)return '';
  if(raw.length<=MAX_DATA&&/^data:image\/(?:png|jpeg|gif|webp|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/]+=*$/i.test(raw))return raw;
  const u=webURL(raw);
  // Do not downgrade secure pages or fetch credentials-bearing URLs.
  if(!u||here.protocol==='https:'&&u.protocol!=='https:')return '';
  u.hash='';return u.href;
}
function candidates(list,here,declared=[]){
  const values=[...(Array.isArray(declared)?declared.slice(0,12):[]),...(Array.isArray(list)?list.slice(0,12):[])];
  if(here)values.push(new URL('/favicon.ico',here.origin).href);
  return [...new Set(values.map(x=>safeCandidate(x,here)).filter(Boolean))].slice(0,5);
}
function direct(raw){
  const match=/^data:image\/(?:png|gif|x-icon|vnd\.microsoft\.icon);base64,(.+)$/i.exec(raw);
  return match?raster(match[1]):'';
}
function normalize(body){
  const small=raster(body);if(small)return small;
  if(typeof body!=='string'||body.length>Math.ceil(MAX_BODY/3)*4||!/^[A-Za-z0-9+/]+=*$/.test(body))return '';
  const b=Buffer.from(body,'base64');
  // Never decode SVG, HTML or other active content in the privileged process.
  const png=b.length>=24&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&b.readUInt32BE(16)>0&&b.readUInt32BE(16)<=512&&b.readUInt32BE(20)>0&&b.readUInt32BE(20)<=512;
  // Only pass a bounded PNG to nativeImage; other raster formats can be
  // converted in the guest canvas below, without weakening the shell CSP.
  if(!png)return '';
  try{
    const image=require('electron').nativeImage.createFromBuffer(b);
    if(image.isEmpty())return '';
    return raster(image.resize({width:32,height:32,quality:'good'}).toPNG().toString('base64'));
  }catch{return '';}
}
async function cachedIcon(wc,list){
  if(!Array.isArray(list)||wc.isDestroyed())return '';
  const here=webURL(wc.getURL());if(!here)return '';
  let frame,resources;
  try{
    const tree=(await wc.debugger.sendCommand('Page.getResourceTree')).frameTree;
    frame=tree.frame;if(frame.url&&frame.url!==wc.getURL())return '';
    resources=new Set((tree.resources||[]).filter(x=>x.type==='Image'&&!x.failed&&!x.canceled&&(!Number.isFinite(x.contentSize)||x.contentSize<=MAX_BODY)).map(x=>x.url));
  }catch{return '';}
  for(const raw of list.slice(0,5)){
    const url=safeCandidate(raw,here);if(!url)continue;
    const inline=direct(url);if(inline)return inline;
    const parsed=webURL(url);
    if(!parsed||!resources.has(url))continue;
    try{
      const result=await wc.debugger.sendCommand('Page.getResourceContent',{frameId:frame.id,url});
      const icon=result.base64Encoded&&normalize(result.content);
      if(icon&&wc.getURL()===here.href&&!wc.isDestroyed())return icon;
    }catch{}
  }
  return '';
}
// Runs in the already protected guest, not the trusted UI. Chromium's own
// image loading, proxy, CSP and privacy policies apply. Canvas only yields
// readable same-origin/CORS pixels. Cross-origin bytes, if present, are
// read from the exact already loaded resource via CDP after the load.
function drawIcon(url){
  return new Promise(resolve=>{
    const img=new Image();let done=false;
    const finish=value=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;resolve(value);};
    const timer=setTimeout(()=>finish(''),1800);
    img.referrerPolicy='no-referrer';
    img.onload=()=>{
      if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>1024||img.naturalHeight>1024){finish('');return;}
      try{
        const c=document.createElement('canvas');c.width=c.height=32;
        const scale=Math.min(32/img.naturalWidth,32/img.naturalHeight);
        const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
        c.getContext('2d').drawImage(img,(32-w)/2,(32-h)/2,w,h);finish(c.toDataURL('image/png'));
      }catch{finish('');}
    };
    img.onerror=()=>finish('');img.src=url;
  });
}
async function loadIcon(wc,list,current){
  if(!current())return '';
  const here=webURL(wc.getURL());if(!here)return '';
  let declared=[];
  try{
    declared=await wc.executeJavaScriptInIsolatedWorld(1625,[{code:"Array.from(document.head?.querySelectorAll('link[rel~=\"icon\"],link[rel=\"apple-touch-icon\"]')||[]).slice(0,12).map(x=>x.href)"}]);
  }catch{}
  if(!current())return '';
  const urls=candidates(list,here,declared);
  const cached=await cachedIcon(wc,urls);
  if(!current())return '';if(cached)return cached;
  for(const url of urls){
    if(!current())return '';
    const inline=direct(url);if(inline)return inline;
    // The native cache can be disabled; loading the declared icon in its
    // own tab still allows normal image requests to run through the filter.
    let frame;
    try{frame=(await wc.debugger.sendCommand('Page.getFrameTree')).frameTree.frame;}catch{}
    let requestId='',response=null,bodyJob=null;
    const listener=(_event,method,params,sessionId)=>{
      if(sessionId||!current()||!frame)return;
      if(method==='Network.responseReceived'&&params.type==='Image'&&params.frameId===frame.id&&params.response?.url===url&&params.response.status>=200&&params.response.status<300&&/^image\//i.test(params.response.mimeType||'')){
        requestId=params.requestId;response=params.response;
      }else if(method==='Network.loadingFinished'&&requestId&&params.requestId===requestId&&params.encodedDataLength<=MAX_BODY&&response){
        bodyJob=wc.debugger.sendCommand('Network.getResponseBody',{requestId}).then(r=>r.base64Encoded?normalize(r.body):'').catch(()=>'');
      }
    };
    wc.debugger?.on?.('message',listener);
    try{
      let data=await wc.executeJavaScriptInIsolatedWorld(1625,[{code:'('+drawIcon.toString()+')('+JSON.stringify(url)+')'}]).catch(()=> '');
      if(!current())return '';
      const decoded=typeof data==='string'&&direct(data);if(decoded)return decoded;
      if(bodyJob){data=await bodyJob;if(current()&&data)return data;}
      data=await cachedIcon(wc,[url]);if(current()&&data)return data;
    }finally{wc.debugger?.removeListener?.('message',listener);}
  }
  return '';
}
module.exports={raster,cachedIcon,loadIcon,candidates,safeCandidate};
