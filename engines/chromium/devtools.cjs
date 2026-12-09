'use strict';
const {webURL}=require('./network.cjs');
// The developer frontend is native Chromium UI, never the trusted browser
// shell. No remote debugging port or protocol is exposed to page JavaScript.
function canInspect(tab,group){
  const wc=tab?.contents;
  return !!(group?.live&&wc&&!wc.isDestroyed()&&group.tabs.get(wc.id)===tab&&
    !tab.closing&&tab.networkGate&&!tab.setupFailed&&tab.protectionPhase==='ready'&&
    wc.debugger.isAttached()&&webURL(wc.getURL()));
}
function toggleDevTools(tab,group,{inspect=null,notify=()=>{},title='Privacy Browser – DevTools'}={}){
  if(!canInspect(tab,group))return false;
  const wc=tab.contents;
  if(inspect!==null&&(!inspect||!Number.isInteger(inspect.x)||!Number.isInteger(inspect.y)||inspect.x<0||inspect.y<0||inspect.x>100000||inspect.y>100000))return false;
  try{
    if((wc.isDevToolsOpened()||tab.devtoolsPending)&&inspect===null){tab.devtoolsPending=false;wc.closeDevTools();return true;}
    if(tab.devtoolsPending&&!wc.isDevToolsOpened())return false;
    // A detached frontend does not compete with the WebContentsView layout
    // of the tab or the chrome. Only explicit native user actions call this.
    if(!wc.isDevToolsOpened()){
      if([...group.tabs.values()].some(t=>t!==tab&&t.devtoolsPending))return false;
      tab.devtoolsPending=true;
      wc.openDevTools({mode:'detach',activate:true,title});
    }
    if(!canInspect(tab,group)){tab.devtoolsPending=false;if(!wc.isDestroyed())wc.closeDevTools();return false;}
    if(inspect!==null)wc.inspectElement(inspect.x,inspect.y);
    notify();return true;
  }catch{tab.devtoolsPending=false;return false;}
}
function watchProtection(tab,group,onLost){
  const wc=tab.contents;
  wc.debugger.on('detach',()=>{
    if(!group.live||tab.closing||wc.isDestroyed()||group.tabs.get(wc.id)!==tab||tab.setupFailed)return;
    // Never continue a browsing target that lost its internal protection CDP
    // session. The network adapter checks these flags for subsequent requests.
    tab.setupFailed=true;tab.networkGate=false;tab.protectionPhase='detached';
    onLost(tab);
  });
}
module.exports={canInspect,toggleDevTools,watchProtection};
