'use strict';
const {webURL}=require('./network.cjs');
// Explicit, narrow exception for a top-level navigation. Never trust revoked,
// weak, intercepted or otherwise unsupported TLS errors.
const allowed=new Set(['net::ERR_CERT_AUTHORITY_INVALID','net::ERR_CERT_COMMON_NAME_INVALID','net::ERR_CERT_DATE_INVALID']);
function exceptionKey(raw,error,cert){
  const u=webURL(raw),fp=cert?.fingerprint;
  if(u?.protocol!=='https:'||!allowed.has(error)||typeof fp!=='string'||!fp||fp.length>256)return null;
  return JSON.stringify([u.origin,error,fp]);
}
function permit({grp,tab,url,error,cert,isMainFrame,dialog,win,de,reply,send}){
  const key=exceptionKey(url,error,cert),u=webURL(url);
  if(!key||!grp?.live||!tab||tab.contents.isDestroyed()||!win||win.isDestroyed())return reply(false);
  if(grp.unsafeHosts.has(u.hostname)&&tab.certKeys?.has(key)&&(isMainFrame||webURL(tab.contents.getURL())?.origin===u.origin)){tab.certWarning=u.origin;send();return reply(true);}
  if(!isMainFrame)return reply(false);
  const epoch=tab.scrapeEpoch;
  const options={type:'warning',title:de?'Unsichere Verbindung':'Unsafe connection',message:de?'Das Zertifikat dieser Webseite ist ungültig.':'This website has an invalid certificate.',detail:u.origin+'\n'+error+'\n\n'+(de?'Die Identität des Servers ist nicht verifiziert. Passwörter und Sitzungscookies könnten abgefangen werden. Nur fortfahren, wenn du diesem Server ausdrücklich vertraust.':'The server identity is not verified. Passwords and session cookies may be intercepted. Continue only if you explicitly trust this server.'),buttons:de?['Abbrechen','Trotzdem öffnen']:['Cancel','Open anyway'],defaultId:0,cancelId:0,noLink:true};
  dialog.showMessageBox(win,options).then(({response})=>{
    if(response!==1||!grp.live||tab.contents.isDestroyed()||tab.scrapeEpoch!==epoch||grp.tabs.get(tab.contents.id)!==tab)return reply(false);
    (tab.certKeys??=new Set()).add(key);grp.unsafeHosts.add(u.hostname);tab.certWarning=u.origin;send();reply(true);
  },()=>reply(false));
}
module.exports={exceptionKey,permit};
