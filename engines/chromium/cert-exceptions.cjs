'use strict';
const {webURL}=require('./network.cjs');
const {X509Certificate}=require('node:crypto');
// Explicit, narrow exception for a top-level navigation. Never trust revoked,
// weak, intercepted or otherwise unsupported TLS errors.
const allowed=new Set(['net::ERR_CERT_AUTHORITY_INVALID','net::ERR_CERT_COMMON_NAME_INVALID','net::ERR_CERT_DATE_INVALID']);
const pending=new WeakMap();
function errorCode(error){
  if(typeof error!=='string')return null;
  const code=error.startsWith('ERR_CERT_')?'net::'+error:error;
  return allowed.has(code)?code:null;
}
function fingerprint(cert){
  const fp=cert?.fingerprint;
  if(typeof fp==='string'&&fp.length>0&&fp.length<=256)return fp;
  // Some native certificate representations supply the PEM but not a
  // fingerprint. Derive a leaf fingerprint; never accept an unbound exception.
  try{
    if(!(typeof cert?.data==='string'||Buffer.isBuffer(cert?.data))||cert.data.length>128*1024)return null;
    return new X509Certificate(cert.data).fingerprint256;
  }catch{return null;}
}
function exceptionKey(raw,error,cert){
  const u=webURL(raw),fp=fingerprint(cert),code=errorCode(error);
  if(u?.protocol!=='https:'||!code||!fp)return null;
  return JSON.stringify([u.origin,code,fp]);
}
function permit({grp,tab,url,error,cert,isMainFrame,dialog,win,de,reply,send}){
  const key=exceptionKey(url,error,cert),u=webURL(url);
  const live=()=>!!grp?.live&&!!tab&&!tab.contents.isDestroyed()&&grp.tabs.get(tab.contents.id)===tab&&!!win&&!win.isDestroyed();
  const respond=(callback,accept)=>{try{callback(accept);}catch{/* Native request may already have been canceled. */}};
  const notify=()=>{try{send();}catch{/* UI state delivery must not strand the TLS callback. */}};
  if(!key||!live())return respond(reply,false);
  if(grp.unsafeHosts.has(u.hostname)&&tab.certKeys?.has(key)&&(isMainFrame===true||webURL(tab.contents.getURL())?.origin===u.origin)){
    tab.certWarning=u.origin;notify();return respond(reply,true);
  }
  if(isMainFrame!==true)return respond(reply,false);
  const epoch=tab.scrapeEpoch;
  const current=pending.get(win);
  if(current){
    // macOS only allows one attached sheet at a time. Coalesce identical
    // requests, but never let a different tab, origin, certificate or
    // navigation inherit another request's confirmation.
    if(current.grp===grp&&current.tab===tab&&current.epoch===epoch&&current.key===key&&current.replies.length<32)current.replies.push(reply);
    else respond(reply,false);
    return;
  }
  const record={grp,tab,epoch,key,replies:[reply]};
  pending.set(win,record);
  const finish=accepted=>{
    if(pending.get(win)!==record)return;
    pending.delete(win);
    const accept=accepted===true&&live()&&tab.scrapeEpoch===epoch;
    if(accept){
      (tab.certKeys??=new Set()).add(key);grp.unsafeHosts.add(u.hostname);grp.trustedHosts?.delete(u.hostname);
      tab.certWarning=u.origin;
      // Disable credential capture and mark the host unsafe before Chromium
      // resumes. A disappearing renderer or failed send cannot block it.
      notify();
    }
    for(const callback of record.replies)respond(callback,accept);
  };
  const options={type:'warning',title:de?'Unsichere Verbindung':'Unsafe connection',message:de?'Das Zertifikat dieser Webseite ist ungültig.':'This website has an invalid certificate.',detail:u.origin+'\n'+errorCode(error)+'\n\n'+(de?'Die Identität des Servers ist nicht verifiziert. Passwörter und Sitzungscookies könnten abgefangen werden. Nur fortfahren, wenn du diesem Server ausdrücklich vertraust.':'The server identity is not verified. Passwords and session cookies may be intercepted. Continue only if you explicitly trust this server.'),buttons:de?['Abbrechen','Trotzdem öffnen']:['Cancel','Open anyway'],defaultId:0,cancelId:0,noLink:true};
  try{
    Promise.resolve(dialog.showMessageBox(win,options)).then(result=>finish(result?.response===1),()=>finish(false));
  }catch{finish(false);}
}
module.exports={exceptionKey,permit};
