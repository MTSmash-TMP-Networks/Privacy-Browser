// SPDX-License-Identifier: MIT
'use strict';
// Runs before the page's first script in each attached document or worker.
const restrictSurface=require('./surface.cjs');
async function protect(contents,group,approved,audit,allowNetwork) {
  const dbg=contents.debugger;
  dbg.attach('1.3');
  const source='('+restrictSurface.toString()+')('+JSON.stringify(approved)+','+group.cores+')';
  const send=(m,p={},id)=>dbg.sendCommand(m,p,id);
  const cookiePolicy={enableThirdPartyCookieRestriction:true,disableThirdPartyCookieMetadata:true,disableThirdPartyCookieHeuristics:true};
  async function setup(type,id) {
    if(['page','iframe'].includes(type)) {
      await send('Network.enable',{maxTotalBufferSize:24*1024*1024,maxResourceBufferSize:8*1024*1024},id);
      await send('Network.setCookieControls',cookiePolicy,id);
      // A native popup's navigation can already be waiting in onBeforeRequest.
      // Cookie controls must be installed first, but waiting for Page.enable
      // or auto-attach to finish before releasing that request can deadlock.
      // Retain the tested navigation interlock order from 0.6.7.
      if (!id) allowNetwork();
      await send('Emulation.setHardwareConcurrencyOverride',{hardwareConcurrency:group.cores},id);
      await send('Page.enable',{},id);
      await send('Page.addScriptToEvaluateOnNewDocument',{source,runImmediately:true},id);
    }else{
      // Short-lived workers can disappear during startup. Native session restrictions also apply to them.
      await send('Emulation.setHardwareConcurrencyOverride',{hardwareConcurrency:group.cores},id).catch(()=>{});
      return;
    }
    await send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:true,flatten:true},id);
  }
  const attached=new Set();
  dbg.on('message',(_event,method,params)=>{
    if(method==='Target.detachedFromTarget')attached.delete(params.sessionId);
    if(method==='Network.responseReceivedExtraInfo')for(const c of params.blockedCookies??[])if(c.blockedReasons?.length)audit('cookie');
    if(method==='Network.requestWillBeSentExtraInfo')for(const c of params.associatedCookies??[])if(c.blockedReasons?.length)audit('cookie');
    if(method==='Target.attachedToTarget'){
      const id=params.sessionId, type=params.targetInfo.type;attached.add(id);
      (async()=>{
        if(['page','iframe','worker','shared_worker','service_worker'].includes(type))await setup(type,id);
        await send('Runtime.runIfWaitingForDebugger',{},id);
      })().catch(async()=>{
        if(!attached.has(id)||contents.isDestroyed())return;
        if(type==='iframe'||type==='page') {
          // Discard only a child which still exists and could not install its document policy.
          await send('Target.closeTarget',{targetId:params.targetInfo.targetId}).catch(()=>{});
        }else await send('Runtime.runIfWaitingForDebugger',{},id).catch(()=>{});
      });
    }
  });
  await setup('page');
}
module.exports={protect};
