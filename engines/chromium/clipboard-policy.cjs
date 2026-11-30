// SPDX-License-Identifier: MIT
'use strict';
const {performance}=require('node:perf_hooks');
const WINDOW_MS=2500;
function secureOrigin(raw){
  if(typeof raw!=='string'||raw.length>8192)return '';
  try{
    const u=new URL(raw);
    if(u.username||u.password)return '';
    if(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))return u.origin;
  }catch{}
  return '';
}
// Bound the native permission to a recent physical input, tab and navigation.
// No page-supplied IPC, no persistent permissions, no clipboard reads.
class ClipboardWriteGate{
  constructor(clock=()=>performance.now()){this.clock=clock;this.clear();}
  clear(){this.until=-1;this.url='';this.epoch=-1;}
  arm(url,epoch){
    if(!secureOrigin(url)||!Number.isSafeInteger(epoch)){this.clear();return false;}
    this.url=url;this.epoch=epoch;this.until=this.clock()+WINDOW_MS;return true;
  }
  allowed(url,epoch){return this.until>=this.clock()&&this.url===url&&this.epoch===epoch;}
}
function mouseActivation(input){return !!input&&['mouseDown','mouseUp'].includes(input.type)&&input.button==='left';}
function keyActivation(input){
  return !!input&&input.type==='keyDown'&&!input.isAutoRepeat&&!input.isComposing&&!input.alt&&
    ((!input.control&&!input.meta&&['Enter',' ','Space','Spacebar'].includes(input.key))||
      (!!(input.control||input.meta)&&String(input.key).toLowerCase()==='c'));
}
function mayWriteClipboard(owner,wc,permission,details,requestingOrigin){
  if(permission!=='clipboard-sanitized-write'||!owner?.live||!wc||details?.isMainFrame!==true)return false;
  try{
    const tab=owner.tabs.get(wc.id);
    if(!tab||tab.contents!==wc||tab.setupFailed||wc.isDestroyed()||!owner.clipboardActive?.(tab))return false;
    const url=wc.getURL(),origin=secureOrigin(url);
    if(!origin||secureOrigin(details.requestingUrl)!==origin||requestingOrigin!==undefined&&secureOrigin(requestingOrigin)!==origin)return false;
    return !!tab.clipboardGate?.allowed(url,tab.scrapeEpoch);
  }catch{return false;}
}
module.exports={ClipboardWriteGate,mayWriteClipboard,mouseActivation,keyActivation,WINDOW_MS};
