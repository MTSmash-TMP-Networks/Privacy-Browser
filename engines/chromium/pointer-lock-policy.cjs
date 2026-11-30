// SPDX-License-Identifier: MIT
'use strict';
const {performance}=require('node:perf_hooks');
const WINDOW_MS=5000;
const webURL=raw=>require('./network.cjs').webURL(raw);
// The permission is scoped to a recent native input and its actual document.
// Unlike clipboard access, pointer lock is also useful to local HTTP games.
class PointerLockGate{
  constructor(clock=()=>performance.now()){this.clock=clock;this.granted=false;this.clear();}
  clear(){const granted=this.granted;this.granted=false;this.url='';this.epoch=-1;this.until=-1;return granted;}
  arm(raw,epoch){
    const u=webURL(raw);if(!u||!Number.isSafeInteger(epoch))return false;
    this.url=u.href;this.epoch=epoch;this.until=this.clock()+WINDOW_MS;return true;
  }
  allowed(raw,epoch){return this.url===webURL(raw)?.href&&this.epoch===epoch&&this.until>=this.clock();}
}
function pointerKey(input){
  return !!input&&input.type==='keyDown'&&!input.isAutoRepeat&&!input.isComposing&&!input.control&&!input.meta&&!input.alt&&
    typeof input.key==='string'&&input.key.length>0&&
    (input.key.length===1||['Enter','Space','Spacebar','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(input.key));
}
function mayLockPointer(owner,wc,permission,details,requestingOrigin){
  if(permission!=='pointerLock'||!owner?.live||!wc||details?.isMainFrame!==true)return false;
  try{
    const tab=owner.tabs.get(wc.id);
    if(!tab||tab.contents!==wc||tab.setupFailed||wc.isDestroyed()||!owner.pointerActive?.(tab))return false;
    const url=wc.getURL(),origin=webURL(url)?.origin;
    if(!origin||webURL(details.requestingUrl||requestingOrigin)?.origin!==origin||
      requestingOrigin!==undefined&&webURL(requestingOrigin)?.origin!==origin)return false;
    if(!tab.pointerGate?.allowed(url,tab.scrapeEpoch))return false;
    // Permission may be queried before the actual request. Mark the tab for
    // safe release even when Chromium uses only the check callback.
    tab.pointerGate.granted=true;
    return true;
  }catch{return false;}
}
function releasePointerLock(tab){
  // Clear the native permission gate immediately. No page IPC or new grants.
  if(!tab?.pointerGate?.clear())return;
  const wc=tab.contents;
  try{
    if(!wc.isDestroyed())void wc.executeJavaScriptInIsolatedWorld(1626,[{
      code:"if (document.pointerLockElement) document.exitPointerLock();"
    }]).catch(()=>{});
  }catch{}
}
module.exports={PointerLockGate,mayLockPointer,pointerKey,releasePointerLock,WINDOW_MS};
