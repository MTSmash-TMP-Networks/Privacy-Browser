'use strict';
// Electron's native managed DevTools WebContents is of type "remote" and
// shares the inspected tab's BrowserContext. Its initial bundled URL arrives
// before the public devToolsWebContents property is populated. Bind that
// one bootstrap request to the sole explicit pending developer-tools action.
// Never allow devtools:// navigation from a guest or an anonymous request.
function bundledURL(raw){
  if(typeof raw!=='string'||raw.length>8192||!/^devtools:\/\/devtools\/bundled\//.test(raw))return null;
  try{
    const u=new URL(raw);
    if(u.protocol!=='devtools:'||u.host!=='devtools'||u.username||u.password||!/^\/bundled\/[A-Za-z0-9._/-]+$/.test(u.pathname)||
       /(?:^|\/)\.{1,2}(?:\/|$)/.test(raw.split(/[?#]/,1)[0])||raw.includes('\\'))return null;
    return u;
  }catch{return null;}
}
function frontendPolicy(owner){
  const frontends=new Map(),requests=new Map();
  function valid(entry){
    const {wc,tab}=entry;
    try{
      return owner.live&&!wc.isDestroyed()&&!tab.contents.isDestroyed()&&!tab.setupFailed&&!tab.closing&&tab.networkGate&&
        owner.tabs.get(tab.contents.id)===tab&&wc.session===owner.ses&&
        (tab.devtoolsPending||tab.contents.devToolsWebContents?.id===wc.id);
    }catch{return false;}
  }
  function forget(id){requests.delete(id);}
  function decision(d,headers=false){
    try{
      const a=d.webContentsId,b=d.webContents?.id;
      if(Number.isInteger(a)&&Number.isInteger(b)&&a!==b)return /^devtools:/i.test(d.url)||frontends.has(a)||frontends.has(b)?false:null;
      const id=a??b,old=requests.get(d.id),native=d.webContents;
      let entry=frontends.get(id),u=bundledURL(d.url);
      if(old&&headers){
        if(!valid(old.entry)||old.url!==d.url||old.method!==d.method||id!=null&&id!==old.entry.wc.id)return false;
        return true;
      }
      if(!owner.live)return /^devtools:/i.test(d.url)||entry?false:null;
      if(!entry&&u&&d.method==='GET'&&d.resourceType==='mainFrame'&&u.pathname==='/bundled/devtools_app.html'&&!headers&&
        Number.isSafeInteger(id)&&id>0&&native&&native.id===id&&!native.isDestroyed()&&native.getType()==='remote'&&
        native.session===owner.ses&&!owner.tabs.has(id)){
        const candidates=[...owner.tabs.values()].filter(t=>t.devtoolsPending&&!t.setupFailed&&t.networkGate&&!t.closing&&!t.contents.isDestroyed());
        if(candidates.length===1){
          const tab=candidates[0];
          // At most one native frontend per pending target; do not allow an
          // unrelated remote view to claim a second bootstrap.
          if(![...frontends.values()].some(e=>e.tab===tab&&valid(e))){
            entry={wc:native,tab};frontends.set(id,entry);
            native.once('destroyed',()=>{frontends.delete(id);for(const [k,r] of requests)if(r.entry===entry)requests.delete(k);});
          }
        }
      }
      if(!entry)return /^devtools:/i.test(d.url)?false:null;
      // A bound frontend has no direct HTTP(S), file, remote or custom
      // protocol access. Inspected webpage requests use its original policy.
      if(!valid(entry)||!u||d.method!=='GET'||d.resourceType==='mainFrame'&&u.pathname!=='/bundled/devtools_app.html')return false;
      if(!headers&&Number.isInteger(d.id)){
        requests.set(d.id,{entry,url:d.url,method:d.method});
        while(requests.size>4096)requests.delete(requests.keys().next().value);
      }
      return true;
    }catch{return /^devtools:/i.test(d.url)||frontends.has(d.webContentsId)?false:null;}
  }
  return {decision,forget};
}
module.exports={bundledURL,frontendPolicy};
