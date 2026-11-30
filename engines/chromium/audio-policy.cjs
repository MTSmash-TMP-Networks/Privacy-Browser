// SPDX-License-Identifier: MIT
'use strict';
const {webURL}=require('./network.cjs');
function audioOrigins(value){
  if(typeof value!=='string'||value.length>8192)throw Error('audio');
  const values=value.split(/\s+/).filter(Boolean);
  if(values.length>64)throw Error('audio');
  return [...new Set(values.map(x=>{const u=webURL(x);if(!u||u.hostname.includes('*')||u.origin!==x)throw Error('origin');return u.origin;}))];
}
function audioSite(tab){
  try{
    if(!tab||tab.contents.isDestroyed()||tab.busy||tab.setupFailed)return null;
    const url=webURL(tab.contents.getURL());
    if(!url||!Number.isSafeInteger(tab.scrapeEpoch))return null;
    return {tabId:tab.contents.id,epoch:tab.scrapeEpoch,origin:url.origin,enabled:tab.audioApproved.includes(url.origin)};
  }catch{return null;}
}
function audioChange(tab,arg){
  const site=audioSite(tab);
  if(!site||!arg||arg.tabId!==site.tabId||arg.epoch!==site.epoch||arg.origin!==site.origin||typeof arg.enabled!=='boolean'||arg.enabled===site.enabled)return null;
  const next=arg.enabled?[...tab.audioApproved,site.origin]:tab.audioApproved.filter(x=>x!==site.origin);
  try{return audioOrigins(next.join('\n'));}catch{return null;}
}
module.exports={audioOrigins,audioSite,audioChange};
