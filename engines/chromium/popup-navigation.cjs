// SPDX-License-Identifier: MIT
'use strict';
const {webURL}=require('./network.cjs');

const policies=new Set(['default','unsafe-url','no-referrer-when-downgrade','no-referrer','origin','strict-origin-when-cross-origin','same-origin','strict-origin','origin-when-cross-origin']);

// Called only with the native main-process window-open event. Never accept
// a renderer IPC request or synthesize a POST with a different initiator.
function independentNavigation(details){
  if(details.url==='about:blank'&&details.postBody==null)return null;
  const url=webURL(details.url);
  if(!url)throw Error('invalid-popup-url');
  if(details.postBody!=null)throw Error('popup-post');
  const options={};
  const ref=details.referrer;
  if(ref&&policies.has(ref.policy)&&ref.policy!=='no-referrer'){
    const u=webURL(ref.url);
    if(u){u.hash='';options.httpReferrer={url:u.href,policy:ref.policy};}
  }
  return {url:url.href,options};
}

function cancelIndependentPopup(tab){
  if(tab?.independentPopup)tab.independentPopup=null;
}

async function startIndependentPopup(tab,details,{live,notify=()=>{}}){
  const token={};
  tab.independentPopup=token;
  const valid=()=>tab.independentPopup===token&&live()&&!tab.contents.isDestroyed();
  try{
    const navigation=independentNavigation(details);
    if(!navigation){cancelIndependentPopup(tab);return true;}
    // A newly created WebContents can be primed at about:blank without
    // making any external request. Wait for its actual privacy setup first.
    await tab.ready;
    if(!valid())return false;
    cancelIndependentPopup(tab);
    await tab.contents.loadURL(navigation.url,navigation.options);
    return true;
  }catch(error){
    // ERR_ABORTED is normal for a navigation converted to a download.
    if(live()&&!tab.contents.isDestroyed()&&(tab.independentPopup===token||tab.pending===details.url)){
      if(error?.code!=='ERR_ABORTED'&&!/ERR_ABORTED\b/.test(error?.message||'')){
        tab.status='failed';tab.busy=false;
        tab.downloadIssue={reason:error?.message==='popup-post'?'popup-post':'context'};
        notify();
      }
    }
    return false;
  }finally{
    if(tab.independentPopup===token)cancelIndependentPopup(tab);
  }
}
module.exports={independentNavigation,startIndependentPopup,cancelIndependentPopup};
