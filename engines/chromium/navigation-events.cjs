// SPDX-License-Identifier: MIT
'use strict';
// Modern Electron puts navigation metadata on the event itself; older
// versions also supply positional arguments. Never infer a main frame.
function navigationDetails(event,details,same,main){
  const nested=details&&typeof details==='object'?details:{};
  const url=[event?.url,nested.url,details].find(x=>typeof x==='string')||'';
  const flag=(...xs)=>xs.find(x=>typeof x==='boolean');
  return {url,isMainFrame:flag(event?.isMainFrame,nested.isMainFrame,main),
    isSameDocument:flag(event?.isSameDocument,nested.isSameDocument,same)===true};
}
function inPageDetails(event,details,main){
  return navigationDetails(event,details,true,main);
}
module.exports={navigationDetails,inPageDetails};
