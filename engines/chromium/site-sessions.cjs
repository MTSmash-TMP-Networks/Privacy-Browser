'use strict';
// Only browser-process code can access the encrypted first-party cookie snapshot.
const {webURL}=require('./network.cjs');
const MAX=2000, MAX_BYTES=3*1024*1024;
function hostOf(domain){
  if(typeof domain!=='string'||!domain||domain.length>253)return null;
  const host=domain.replace(/^\./,'');
  try{const u=new URL('https://'+host+'/');return u.hostname===host&&u.port===''&&u.pathname==='/'&&!u.username&&!u.password&&!u.search&&!u.hash?host:null;}catch{return null;}
}
function matches(domain,host){const d=hostOf(domain);return !!d&&(host===d||(domain.startsWith('.')&&host.endsWith('.'+d)));}
function cookieParam(c,hosts,blocked=new Set(),now=Date.now()/1000){
  if(!c||c.partitionKey||c.partitionKeyOpaque||c.sourceScheme==='NonSecure'||typeof c.name!=='string'||typeof c.value!=='string'||c.name.length+c.value.length>8192||typeof c.path!=='string'||!c.path.startsWith('/')||c.path.length>4096||/[\r\n\u0000]/.test(c.name+c.value+c.path)||typeof c.secure!=='boolean'||typeof c.httpOnly!=='boolean'||typeof c.session!=='boolean')return null;
  const host=hostOf(c.domain);if(!host||![...hosts].some(h=>matches(c.domain,h))||[...blocked].some(h=>matches(c.domain,h)))return null;
  if(!c.session&&(!Number.isFinite(c.expires)||c.expires<=now))return null;
  // URL establishes a host-only cookie; a Domain attribute would broaden it.
  const param={url:'https://'+host+'/',name:c.name,value:c.value,path:c.path,secure:c.secure,httpOnly:c.httpOnly};
  if(c.domain.startsWith('.'))param.domain=c.domain;
  if(['Strict','Lax','None'].includes(c.sameSite))param.sameSite=c.sameSite;
  if(['Low','Medium','High'].includes(c.priority))param.priority=c.priority;
  if(['Secure','NonSecure','Unset'].includes(c.sourceScheme))param.sourceScheme=c.sourceScheme;
  if(Number.isInteger(c.sourcePort)&&c.sourcePort>=-1&&c.sourcePort<=65535&&c.sourcePort!==0)param.sourcePort=c.sourcePort;
  if(!c.session)param.expires=c.expires;
  return param;
}
function snapshot(cookies,hosts,blocked,now=Date.now()/1000){
  const rows=[];let bytes=0;
  for(const c of cookies){
    if(!cookieParam(c,hosts,blocked,now))continue;
    const row={name:c.name,value:c.value,domain:c.domain,path:c.path,secure:c.secure,httpOnly:c.httpOnly,session:c.session,expires:c.expires,sameSite:c.sameSite,priority:c.priority,sourceScheme:c.sourceScheme,sourcePort:c.sourcePort};
    bytes+=Buffer.byteLength(JSON.stringify(row));if(rows.length>=MAX||bytes>MAX_BYTES)throw Error('session-full');rows.push(row);
  }
  // Keep only host associations necessary to restore the saved cookies, not a URL history.
  return {hosts:[...hosts].filter(h=>rows.some(c=>matches(c.domain,h))),cookies:rows};
}
function trustedHost(raw){const u=webURL(raw);return u?.protocol==='https:'?u.hostname:null;}
function drivers(grp){
  return [...grp?.tabs.values()||[]].filter(t=>!t.closing&&!t.setupFailed).map(t=>t.contents).filter(w=>!w.isDestroyed()&&w.debugger?.isAttached());
}
async function cookieCommand(wc,method,params){
  let timer;
  try{return await Promise.race([(params===undefined?wc.debugger.sendCommand(method):wc.debugger.sendCommand(method,params)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('session-unavailable')),4000);})]);}
  finally{clearTimeout(timer);}
}
async function readCookies(grp){
  // A tab may disappear during native window teardown. The cookie jar is
  // shared by the group's session; another protected tab can read it.
  // Never substitute Electron cookies.get(), which does not preserve the
  // partition/source metadata needed by the first-party snapshot policy.
  const tried=new Set();
  for(let n=0;n<3;n++){
    const available=drivers(grp),wc=available.find(w=>!tried.has(w))||available[0];
    if(!wc)break;
    tried.add(wc);
    try{const data=await cookieCommand(wc,'Network.getAllCookies');if(Array.isArray(data?.cookies))return data.cookies;}catch{}
  }
  throw Error('session-unavailable');
}
class SiteSessions{
  constructor(profile,onError=()=>{}){this.profile=profile;this.onError=onError;this.timer=null;this.pending=Promise.resolve();this.active=null;this.restoreFailed=null;}
  enabled(){return this.profile.unlocked&&this.profile.read().rememberSessions!==false;}
  stop(){clearTimeout(this.timer);this.timer=null;this.active=null;this.restoreFailed=null;}
  async restore(grp){
    this.stop();await this.pending;if(!this.profile.unlocked)return;this.profile.applyWebsiteSessionDiscard();if(!grp||!this.enabled())return;
    this.restoreFailed=grp;
    if(!drivers(grp).length)throw Error('session-unavailable');
    const d=this.profile.read().websiteSessions;
    if(d&&Array.isArray(d.hosts)&&Array.isArray(d.cookies)){
      const hosts=new Set(d.hosts.filter(h=>hostOf(h)===h).slice(0,2000));
      for(const c of d.cookies.slice(0,MAX)){
        const param=cookieParam(c,hosts,grp.unsafeHosts);if(!param)continue;
        const wc=drivers(grp)[0];if(!wc)throw Error('session-unavailable');
        const result=await cookieCommand(wc,'Network.setCookie',param);
        if(result?.success===false)throw Error('session-unavailable');
      }
      for(const h of hosts)grp.trustedHosts.add(h);
    }
    this.restoreFailed=null;this.active=grp;
  }
  schedule(grp){
    if(this.active!==grp||this.timer)return;
    this.timer=setTimeout(()=>{this.timer=null;void this.save(grp).catch(()=>this.onError());},1500);this.timer.unref?.();
  }
  save(grp){
    const run=async()=>{
      if(!grp||this.active!==grp||!this.enabled())return;
      const cookies=await readCookies(grp);
      if(this.active!==grp||!this.enabled())return;
      const value=snapshot(cookies,grp.trustedHosts,grp.unsafeHosts);
      this.profile.change(d=>{if(d.rememberSessions!==false)d.websiteSessions=value;});
    };
    const result=this.pending.then(run);this.pending=result.catch(()=>{});return result;
  }
  async finish(grp,{forget=false}={}){
    clearTimeout(this.timer);this.timer=null;
    if(forget){this.stop();await this.pending;this.profile.forgetWebsiteSessions();}
    else {try{if(grp&&this.restoreFailed===grp&&this.enabled())throw Error('session-unavailable');await this.save(grp);}finally{this.stop();await this.pending;}}
  }
  async option(grp,enabled){
    if(!this.profile.unlocked)throw Error('locked');
    if(!enabled){this.stop();await this.pending;this.profile.change(d=>{d.rememberSessions=false;delete d.websiteSessions;});}
    else {this.profile.change(d=>{d.rememberSessions=true;});if(this.restoreFailed===grp){await this.restore(grp);return;}this.active=grp;await this.save(grp);}
  }
}
module.exports={SiteSessions,cookieParam,snapshot,hostOf,matches,trustedHost};
