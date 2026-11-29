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
function driver(grp){return [...grp?.tabs.values()||[]].map(t=>t.contents).find(w=>!w.isDestroyed()&&w.debugger?.isAttached());}
class SiteSessions{
  constructor(profile,onError=()=>{}){this.profile=profile;this.onError=onError;this.timer=null;this.pending=Promise.resolve();this.active=null;}
  enabled(){return this.profile.unlocked&&this.profile.read().rememberSessions!==false;}
  stop(){clearTimeout(this.timer);this.timer=null;this.active=null;}
  async restore(grp){
    this.stop();if(!this.profile.unlocked)return;this.profile.applyWebsiteSessionDiscard();if(!grp||!this.enabled())return;
    const wc=driver(grp);if(!wc)throw Error('session-unavailable');
    const d=this.profile.read().websiteSessions;
    if(d&&Array.isArray(d.hosts)&&Array.isArray(d.cookies)){
      const hosts=new Set(d.hosts.filter(h=>hostOf(h)===h).slice(0,2000));
      let failures=0;
      for(const c of d.cookies.slice(0,MAX)){
        const param=cookieParam(c,hosts,grp.unsafeHosts);if(!param)continue;
        try{const result=await wc.debugger.sendCommand('Network.setCookie',param);if(result?.success===false)failures++;}catch{failures++;}
      }
      for(const h of hosts)grp.trustedHosts.add(h);
      if(failures){this.active=grp;throw Error('session-unavailable');}
    }
    this.active=grp;
  }
  schedule(grp){
    if(this.active!==grp||this.timer)return;
    this.timer=setTimeout(()=>{this.timer=null;void this.save(grp).catch(()=>this.onError());},1500);this.timer.unref?.();
  }
  save(grp){
    const run=async()=>{
      if(!grp||this.active!==grp||!this.enabled())return;
      const wc=driver(grp);if(!wc)throw Error('session-unavailable');
      const data=await wc.debugger.sendCommand('Network.getAllCookies');
      if(!Array.isArray(data.cookies))throw Error('session-unavailable');
      if(this.active!==grp||!this.enabled())return;
      const value=snapshot(data.cookies,grp.trustedHosts,grp.unsafeHosts);
      this.profile.change(d=>{if(d.rememberSessions!==false)d.websiteSessions=value;});
    };
    const result=this.pending.then(run);this.pending=result.catch(()=>{});return result;
  }
  async finish(grp,{forget=false}={}){
    clearTimeout(this.timer);this.timer=null;
    if(forget){this.stop();await this.pending;this.profile.forgetWebsiteSessions();}
    else {try{await this.save(grp);}finally{this.stop();await this.pending;}}
  }
  async option(grp,enabled){
    if(!this.profile.unlocked)throw Error('locked');
    if(!enabled){this.stop();await this.pending;this.profile.change(d=>{d.rememberSessions=false;delete d.websiteSessions;});}
    else {this.profile.change(d=>{d.rememberSessions=true;});this.active=grp;await this.save(grp);}
  }
}
module.exports={SiteSessions,cookieParam,snapshot,hostOf,matches,trustedHost};
