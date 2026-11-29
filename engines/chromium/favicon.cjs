'use strict';
// Read icons Chromium already knows about. No favicon service and no network fetch.
const {webURL}=require('./network.cjs');
function raster(body){
  if(typeof body!=='string'||body.length>32768||!/^[a-zA-Z0-9+/]+=*$/.test(body))return '';
  const b=Buffer.from(body,'base64');let type='';
  if(b.length>=24&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&b.readUInt32BE(16)<=512&&b.readUInt32BE(20)<=512)type='png';
  else if(b.length>=22&&b.readUInt32LE(0)===65536&&b.readUInt16LE(4)<=32)type='x-icon';
  else if(b.length>=10&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6))&&b.readUInt16LE(6)<=512&&b.readUInt16LE(8)<=512)type='gif';
  return type?'data:image/'+type+';base64,'+b.toString('base64'):'';
}
async function cachedIcon(wc,list){
  if(!Array.isArray(list)||wc.isDestroyed())return '';const here=webURL(wc.getURL());if(!here)return '';
  const frame=(await wc.debugger.sendCommand('Page.getFrameTree')).frameTree.frame;
  for(const raw of list.slice(0,4)){
    if(typeof raw!=='string')continue;
    if(raw.startsWith('data:image/')){const m=/^data:image\/(?:png|gif|x-icon|vnd.microsoft.icon);base64,(.+)$/i.exec(raw);const icon=m&&raster(m[1]);if(icon)return icon;continue;}
    const url=webURL(raw);if(!url||url.origin!==here.origin)continue;
    try{const result=await wc.debugger.sendCommand('Page.getResourceContent',{frameId:frame.id,url:url.href});const icon=result.base64Encoded&&raster(result.content);if(icon)return icon;}catch{}
  }
  return '';
}
module.exports={raster,cachedIcon};
