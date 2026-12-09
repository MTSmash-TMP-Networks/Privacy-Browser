'use strict';
const {dialog,shell}=require('electron');
const {FileDownloads}=require('./file-downloads.cjs');
const {normalizeHome,readHome}=require('./homepage.cjs');
const {analyzeDOM,checkSelector}=require('./html-analysis.cjs');
const {importBookmarks}=require('./bookmarks.cjs');
const {importPasswords}=require('./password-import.cjs');
const {Profile,addVisit,saveLogin,bookmarkId}=require('./profile.cjs');
const {loginForm,captureLogin}=require('./forms.cjs');
const {loginDiagnostics}=require('./login-diagnostics.cjs');
const {webURL}=require('./network.cjs');
const {suggestAddresses}=require('./address-suggestions.cjs');
const {SiteSessions}=require('./site-sessions.cjs');
const {Downloads,proposedName}=require('./downloads.cjs');
const {siteInfo}=require('./whois.cjs');
const sections=new Set(['history','bookmarks','passwords','source','analysis','videos','downloads','profile','whois','search']);
function historyURL(raw){
  const url=webURL(raw);if(!url)return '';
  for(const key of [...url.searchParams.keys()])if(/^(?:access_token|refresh_token|id_token|password|sessionid|code|state)$/i.test(key))url.searchParams.delete(key);
  if(/(?:access_token|id_token|refresh_token|password)=/i.test(url.hash))url.hash='';
  return url.href;
}
class BrowserTools{
  constructor(directory, host){
    this.profile=new Profile(directory);this.siteSessions=new SiteSessions(this.profile,()=>{this.sessionError=true;this.host.send();});this.sessionError=false;this.host=host;this.downloads=new Downloads();this.files=new FileDownloads({notify:()=>this.host.send(),reveal:file=>shell.showItemInFolder(file)});
    this.bar=[];this.homepage=readHome(null);this.history=[];this.addressRevision=0;this.candidates=new Map();this.loginSteps=new Map();this.loginObservations=new Map();this.section='';this.saveHistory=false;this.passwordOptions={fill:false,save:false};this.fillRequests=new WeakMap();this.historyWrites=[];this.historyTimer=null;
  }
  summary(){
    const tab=this.host.current(),pending=tab?this.candidates.get(tab.contents.id):null;
    return {section:this.section,profile:this.profile.unlocked?'open':this.profile.exists()?'locked':'none',
      homepage:{...this.homepage},canManageLogins:!!tab&&this.profile.unlocked&&this.secureTab(tab),
      prompt:pending&&pending.until>Date.now()?{token:pending.token,origin:pending.origin,username:pending.username,update:pending.update}:null,activeDownloads:this.files.active()+this.downloads.list().filter(j=>j.status==='loading'||j.status==='mux').length};
  }
  show(section){if(!sections.has(section))return false;this.section=section;this.host.show();return true;}
  hide(){this.section='';}
  refreshBar(){const d=this.profile.unlocked?this.profile.read():null;this.bar=(d?.bookmarks||[]).map(({id,title,url,icon})=>({id,title,url,icon}));this.homepage=readHome(d);this.addressRevision++;}
  addressSuggestions(raw){
    const d=this.profile.unlocked?this.profile.read():null;
    const rows=[...new Map([...(d?.history||[]),...this.history].map(x=>[x.id,x])).values()];
    return suggestAddresses(raw,rows,d?.bookmarks||[]);
  }
  secureTab(tab){const u=webURL(tab?.contents.getURL());return !!u&&u.protocol==='https:'&&!this.host.group()?.unsafeHosts?.has(u.hostname)&&!tab.certWarning;}
  configureTab(tab){
    if(!tab||tab.contents.isDestroyed())return;
    const active=this.profile.unlocked&&this.host.current()===tab&&this.secureTab(tab);
    if(!active){this.loginSteps.delete(tab.contents.id);this.loginObservations.delete(tab.contents.id);}
    tab.contents.send('profile-active',{fill:active&&this.passwordOptions.fill,save:active&&this.passwordOptions.save});
  }
  setCapture(){
    this.refreshBar();
    const d=this.profile.unlocked?this.profile.read():null;
    this.passwordOptions={fill:!!d&&d.autoFill!==false,save:!!d&&d.savePrompts!==false};
    if(!this.passwordOptions.save){this.candidates.clear();this.loginSteps.clear();this.loginObservations.clear();}
    for(const tab of this.host.group()?.tabs.values()||[])this.configureTab(tab);
    this.host.send();
  }
  selection(){for(const tab of this.host.group()?.tabs.values()||[]){if(tab!==this.host.current())this.loginSteps.delete(tab.contents.id);this.configureTab(tab);}}
  navigation(tab,raw){const id=tab.contents.id,step=this.loginSteps.get(id);if(step&&webURL(raw)?.origin!==step.origin)this.loginSteps.delete(id);}
  cancelLoginObservation(tab){if(tab)this.loginObservations.delete(tab.contents.id);}
  loginNavigation(tab){
    const id=tab.contents.id,record=this.loginObservations.get(id);this.loginObservations.delete(id);
    if(record&&record.until>Date.now()&&this.profile.unlocked&&this.passwordOptions.save&&this.host.current()===tab&&this.secureTab(tab)&&webURL(tab.contents.getURL())?.origin===record.p.origin)this.offerLogin(tab,record.p);
  }
  observation(event,obj){
    if(!this.profile.unlocked||!this.passwordOptions.save||!obj)return;
    const target=this.validSender(event);if(!target)return;
    const id=target.tab.contents.id;
    if(obj.action==='cancel'){this.loginObservations.delete(id);return;}
    if(obj.action==='complete'){this.loginNavigation(target.tab);return;}
    if(obj.action!=='arm')return;
    let p=obj.p;
    if(!p||p.origin!==target.origin||typeof p.username!=='string'||p.username.length>512||typeof p.password!=='string'||!p.password||p.password.length>4096)return;
    if(p.stage==='password'&&!p.username){const step=this.loginSteps.get(id);if(step?.origin===target.origin&&step.until>Date.now())p={...p,username:step.username};else if(p.needsUsername!==false)return;}
    if(p.stage!==undefined&&p.stage!=='password')return;
    const record={p:{origin:target.origin,username:p.username,password:p.password},until:Date.now()+15000};
    this.loginObservations.set(id,record);
    setTimeout(()=>{if(this.loginObservations.get(id)===record)this.loginObservations.delete(id);},15000).unref();
  }
  clearLoginStep(tab){if(tab){this.loginSteps.delete(tab.contents.id);this.loginObservations.delete(tab.contents.id);}}
  validSender(event){
    const tab=this.host.group()?.tabs.get(event.sender.id),frame=event.senderFrame;
    if(!tab||this.host.current()!==tab||!frame||tab.contents.isDestroyed()||frame!==tab.contents.mainFrame)return null;
    const url=webURL(frame.url);
    if(!this.secureTab(tab)||!url||url.protocol!=='https:'||webURL(tab.contents.getURL())?.origin!==url.origin)return null;
    return {tab,origin:url.origin};
  }
  async autoFill(event){
    if(!this.profile.unlocked||!this.passwordOptions.fill||!this.host.visible())return;
    const target=this.validSender(event);if(!target)return;
    const {tab,origin}=target,now=Date.now(),previous=this.fillRequests.get(tab);
    if(previous&&previous.epoch===tab.scrapeEpoch&&previous.frame===tab.contents.mainFrame&&(previous.busy||now-previous.at<750))return;
    const request={busy:true,at:now,epoch:tab.scrapeEpoch,frame:tab.contents.mainFrame};this.fillRequests.set(tab,request);
    try{
      const matches=this.profile.read().logins.filter(l=>l.origin===origin);
      // Multiple accounts require a matching existing identifier or explicit selection.
      if(!matches.length)return;
      await this.form(tab,matches.length===1?{username:matches[0].username,password:matches[0].password}:matches,origin,true);
    }catch{}finally{request.busy=false;}
  }
  lock(){this.flushHistory();this.siteSessions.stop();this.profile.lock();this.saveHistory=false;this.candidates.clear();this.loginSteps.clear();this.loginObservations.clear();this.setCapture();}
  async rotate(previous,{forget=true}={}){this.flushHistory();this.history=[];this.addressRevision++;this.hide();try{await this.siteSessions.finish(previous,{forget});this.sessionError=false;}catch{this.sessionError=true;}this.lock();if(previous){this.files.closeGroup(previous);await this.downloads.closeGroup(previous);}}
  forget(tab,id){this.loginObservations.delete(id);this.loginSteps.delete(id);this.candidates.delete(id);this.downloads.cancelTab(tab);}
  queueHistory(op){
    if(!this.saveHistory||!this.profile.unlocked)return;
    this.historyWrites.push(op);
    if(this.historyWrites.length>=64){this.flushHistory();return;}
    if(this.historyTimer===null){this.historyTimer=setTimeout(()=>this.flushHistory(),200);this.historyTimer.unref?.();}
  }
  flushHistory(){
    clearTimeout(this.historyTimer);this.historyTimer=null;
    const batch=this.historyWrites.splice(0);
    if(!batch.length||!this.profile.unlocked||!this.saveHistory)return;
    try{
      this.profile.change(d=>{
        if(!d.saveHistory)return;
        for(const op of batch){
          if(op.visit)addVisit(d.history,op.visit);
          else{const row=d.history.find(i=>i.id===op.id);if(row)row.title=op.title;}
        }
      });
    }catch{this.saveHistory=false;}
  }
  visit(tab,raw){
    const url=historyURL(raw);if(!url)return;
    const record={id:bookmarkId(),url,title:'',at:Date.now()};
    addVisit(this.history,record);tab.visitId=this.history[0].id;this.addressRevision++;
    this.queueHistory({visit:{...record,id:tab.visitId}});
  }
  title(tab){
    if(!tab.visitId||tab.contents.isDestroyed())return;
    const item=this.history.find(i=>i.id===tab.visitId),title=tab.contents.getTitle().slice(0,240);
    if(!item||!title||item.title===title)return;
    item.title=title;this.addressRevision++;
    this.queueHistory({id:item.id,title});
  }
  candidate(event,obj){
    if(!this.profile.unlocked||!this.passwordOptions.save||!obj||typeof obj!=='object')return;
    const target=this.validSender(event);if(!target||target.origin!==obj.origin||
       typeof obj.username!=='string'||obj.username.length>512)return;
    const {tab}=target,id=tab.contents.id;
    this.loginObservations.delete(id);
    if(obj.stage==='username'){
      if(!obj.username.trim()||obj.password!==undefined)return;
      const step={origin:target.origin,username:obj.username,until:Date.now()+120000};
      this.loginSteps.set(id,step);
      setTimeout(()=>{if(this.loginSteps.get(id)===step)this.loginSteps.delete(id);},120000).unref();
      return;
    }
    if(obj.stage!==undefined&&obj.stage!=='password')return;
    if(typeof obj.password!=='string'||!obj.password.length||obj.password.length>4096)return;
    if(obj.stage==='password'){
      if(obj.username!=='')return;
      const step=this.loginSteps.get(id);
      if(step?.origin===target.origin&&step.until>Date.now()){
        obj={...obj,username:step.username};
        // Click and submit can both be emitted for the same attempt. Keep the
        // association just long enough to deduplicate those two events.
        step.until=Math.min(step.until,Date.now()+3000);
        setTimeout(()=>{if(this.loginSteps.get(id)===step&&step.until<=Date.now())this.loginSteps.delete(id);},3000).unref();
      }else if(obj.needsUsername!==false)return;
      else this.loginSteps.delete(id);
    }else this.loginSteps.delete(id);
    this.offerLogin(tab,obj);
  }
  offerLogin(tab,obj){
    const id=tab.contents.id;
    if(!this.profile.unlocked||!obj||typeof obj.username!=='string'||obj.username.length>512||typeof obj.password!=='string'||!obj.password.length||obj.password.length>4096)return false;
    let existing;try{existing=this.profile.read().logins.find(l=>l.origin===obj.origin&&l.username===obj.username);}catch{return;}
    if(existing?.password===obj.password)return false;
    const pending=this.candidates.get(id);
    if(pending&&pending.until>Date.now()&&pending.origin===obj.origin&&pending.username===obj.username&&pending.password===obj.password)return true;
    const token=bookmarkId();
    this.candidates.set(id,{origin:obj.origin,username:obj.username,password:obj.password,update:!!existing,until:Date.now()+90000,token});
    setTimeout(()=>{if(this.candidates.get(id)?.token===token){this.candidates.delete(id);this.host.send();}},90000).unref();
    this.host.send();return true;
  }
  async form(tab,values,origin,auto=false){
    if(!this.profile.unlocked||!tab||tab.contents.isDestroyed()||!this.secureTab(tab)||this.host.current()!==tab||webURL(tab.contents.getURL())?.origin!==origin||!origin.startsWith('https://'))throw Error('https');
    if(auto&&(!this.passwordOptions.fill||!this.host.visible()))throw Error('form');
    const frame=tab.contents.mainFrame,epoch=tab.scrapeEpoch;
    const valid=()=>this.profile.unlocked&&this.secureTab(tab)&&this.host.current()===tab&&!tab.contents.isDestroyed()&&tab.contents.mainFrame===frame&&tab.scrapeEpoch===epoch&&webURL(tab.contents.getURL())?.origin===origin&&(!auto||(this.passwordOptions.fill&&this.host.visible()));
    const run=async (input,options)=>{
      if(!valid())throw Error('form');
      const code=input===null?'('+captureLogin.toString()+')('+JSON.stringify(origin)+',{kind:"manual"})':'('+loginForm.toString()+')('+JSON.stringify(origin)+','+JSON.stringify(input)+','+JSON.stringify(options)+')';
      const result=await tab.contents.executeJavaScriptInIsolatedWorld(1004,[{code}]);
      if(!valid())throw Error('form');
      return result;
    };
    // Do not hand the password to the renderer until the username has settled.
    // The first pass can detect a password-ready form without exposing the secret.
    let res,requireAccount=false;
    if(Array.isArray(values)){
      const account=await run({}, {auto,accountProbe:true});
      const matches=values.filter(l=>typeof account==='string'&&account&&l.username===account);
      if(matches.length!==1)throw Error('form');
      values={username:matches[0].username,password:matches[0].password};requireAccount=true;
    }
    if(values===null)res=await run(null,{auto});
    else {
      const first=await run({username:values.username,password:''},{auto,deferPassword:true,prepare:true,requireAccount});
      if(first==='identifier-filled')return true;
      if(first==='username-ready')await new Promise(resolve=>setTimeout(resolve,100));
      else if(first!=='password-ready')throw Error('form');
      // Verify after the page's event handlers have settled. If a framework
      // cleared/remounted the password field, retry at most once; never replace
      // a manually edited or nonempty password during recovery.
      const settle=()=>new Promise(resolve=>setTimeout(resolve,120));
      for(let attempt=0;attempt<2;attempt++){
        if(await run(values,{auto,passwordPhase:true,deferCommit:true,retry:attempt>0,requireAccount})!=='password-written')throw Error('form');
        await settle();
        res=await run(values,{auto,passwordPhase:true,verify:true,requireAccount});
        if(res!=='password-rejected')break;
      }
      if(res!==true)throw Error('form');
    }
    if(!res)throw Error('form');
    return res;
  }
  async analyze(tab,raw=''){
    const selector=checkSelector(raw);
    if(!tab||tab.contents.isDestroyed()||tab.busy||!this.host.group()?.live||!webURL(tab.contents.getURL()))return null;
    const wc=tab.contents,frame=wc.mainFrame,epoch=tab.scrapeEpoch,url=wc.getURL(),group=this.host.group();
    const valid=()=>this.host.group()===group&&group.live&&this.host.current()===tab&&!wc.isDestroyed()&&!tab.busy&&wc.mainFrame===frame&&tab.scrapeEpoch===epoch&&wc.getURL()===url;
    if(!valid())return null;
    const report=await wc.executeJavaScriptInIsolatedWorld(1005,[{code:'('+analyzeDOM.toString()+')('+JSON.stringify(url)+','+JSON.stringify(selector)+')'}]);
    return valid()?report:null;
  }
  async list(name,tab){
    const d=this.profile.unlocked?this.profile.read():null;
    if(name==='whois')return siteInfo(tab,this.host.group());
    if(name==='history'){
      const all=new Map([...(d?.history||[]),...this.history].map(x=>[x.id,x]));
      return [...all.values()].sort((a,b)=>b.at-a.at);
    }
    if(name==='bookmarks')return d?.bookmarks||[];
    if(name==='passwords'){
      const p=tab?this.candidates.get(tab.contents.id):null;
      return {logins:(d?.logins||[]).map(({id,origin,username})=>({id,origin,username})),pending:p&&p.until>Date.now()?{origin:p.origin,username:p.username,token:p.token,update:p.update}:null,autoFill:d?.autoFill!==false,savePrompts:d?.savePrompts!==false};
    }
    if(name==='profile')return {saveHistory:d?.saveHistory||false,rememberSessions:d?.rememberSessions!==false,homepage:readHome(d)};
    if(name==='analysis')return this.analyze(tab);
    if(name==='source')return tab?.url?tab.docs.source():null;
    if(name==='downloads')return {files:this.files.list(),jobs:this.downloads.list()};
    if(name==='videos')return {items:tab?.url?await tab.docs.scan():[],jobs:this.downloads.list()};
    throw Error('invalid');
  }
  async command(action,arg){
    const tab=this.host.current(), profile=this.profile;
    try{
      const origin=tab&&webURL(tab.contents.getURL())?.origin;
      if(action==='tool.open'){this.show(arg);return {ok:sections.has(arg)};}
      if(action==='tool.close'){this.hide();this.host.close();return {ok:true};}
      if(action==='tool.list')return {ok:true,value:await this.list(arg,tab)};
      if(action==='tool.whois'){
        const grp=this.host.group(),info=siteInfo(tab,grp),epoch=tab?.scrapeEpoch;
        if(this.section!=='whois'||!info||info.local||this.whoisBusy)return {ok:false,error:'unavailable'};
        const valid=()=>this.section==='whois'&&this.host.current()===tab&&this.host.group()===grp&&tab.scrapeEpoch===epoch&&JSON.stringify(siteInfo(tab,grp))===JSON.stringify(info);
        this.whoisBusy=true;
        try{const value=await this.host.whois.lookup(info,grp,valid);
          return valid()&&value?{ok:true,value}:{ok:false,error:'unavailable'};
        }finally{this.whoisBusy=false;}
      }
      if(action==='tool.analyze')return {ok:true,value:await this.analyze(tab,arg)};
      if(action==='tool.jobs')return {ok:true,value:this.downloads.list()};
      if(action==='tool.fileJobs')return {ok:true,value:{files:this.files.list(),jobs:this.downloads.list()}};
      if(action==='tool.fileControl'){const ok=this.files.control(arg?.id,arg?.action);return ok?{ok:true}:{ok:false,error:'unavailable'};}
      if(action==='tool.clearFiles'){this.files.clear();return {ok:true};}
      if(action==='tool.unlock'||action==='tool.create'){await profile.access(arg,action==='tool.create');this.saveHistory=profile.read().saveHistory;this.siteSessions.profile=profile;try{await this.siteSessions.restore(this.host.group());this.sessionError=false;}catch{this.sessionError=true;}this.setCapture();this.host.activateHome?.(this.homepage);}
      else if(action==='tool.lock'){if(this.host.lockSession)await this.host.lockSession();else this.lock();}
      else if(action==='tool.rememberSessions'){if(typeof arg!=='boolean')throw Error('invalid');await this.siteSessions.option(this.host.group(),arg);}
      else if(action==='tool.homepage'){
        const next=normalizeHome(arg);profile.change(d=>{d.homepage=next;});this.refreshBar();
      }
      else if(action==='tool.rememberHistory'){this.flushHistory();profile.change(d=>{d.saveHistory=arg===true;});this.saveHistory=arg===true;}
      else if(action==='tool.historyDelete'||action==='tool.historyClear'){
        this.flushHistory();const keep=x=>action==='tool.historyDelete'&&x.id!==arg;
        if(profile.unlocked)profile.change(d=>{d.history=d.history.filter(keep);});
        this.history=this.history.filter(keep);this.addressRevision++;
      }else if(action==='tool.bookmark'){
        this.show('bookmarks');
        if(!profile.unlocked)throw Error('locked');
        const url=historyURL(tab?.contents.getURL());if(!url)throw Error('page');
        profile.change(d=>{if(d.bookmarks.some(b=>b.url===url))return;if(d.bookmarks.length>=3000)throw Error('full');
          d.bookmarks.unshift({id:bookmarkId(),url,...(tab.icon&&tab.icon.length<=8192?{icon:tab.icon}:{}),title:tab.contents.getTitle().slice(0,240)||url});});
      }else if(action==='tool.importBookmarks'){
        const count=await importBookmarks(profile,dialog,this.host.window());this.refreshBar();this.host.send();return {ok:true,value:count};
      }else if(action==='tool.renameBookmark'){
        if(!arg||typeof arg.title!=='string'||!arg.title.trim())throw Error('invalid');
        profile.change(d=>{const b=d.bookmarks.find(x=>x.id===arg.id);if(!b)throw Error('missing');b.title=arg.title.trim().slice(0,240);});
      }else if(action==='tool.removeBookmark')profile.change(d=>{d.bookmarks=d.bookmarks.filter(x=>x.id!==arg);});
      else if(action==='tool.importPasswords'){
        if(!profile.unlocked)throw Error('locked');
        if(this.importingPasswords)throw Error('unavailable');
        this.importingPasswords=true;
        try{
          const value=await importPasswords(profile,dialog,this.host.window(),{de:arg==='de'});
          this.host.send();return {ok:true,value};
        }finally{this.importingPasswords=false;}
      }else if(action==='tool.passwordOption'){
        if(!arg||!['autoFill','savePrompts'].includes(arg.key)||typeof arg.value!=='boolean')throw Error('invalid');
        profile.change(d=>{d[arg.key]=arg.value;});this.setCapture();
      }else if(action==='tool.removeLogin')profile.change(d=>{d.logins=d.logins.filter(x=>x.id!==arg);});
      else if(action==='tool.loginDiagnostics'){
        if(!profile.unlocked||!this.secureTab(tab)||!origin)throw Error('https');
        const epoch=tab.scrapeEpoch,frame=tab.contents.mainFrame;
        const data=await tab.contents.executeJavaScriptInIsolatedWorld(1004,[{code:'('+loginDiagnostics.toString()+')('+JSON.stringify(origin)+')'}]);
        if(!data||!profile.unlocked||this.host.current()!==tab||tab.scrapeEpoch!==epoch||tab.contents.mainFrame!==frame||!this.secureTab(tab))throw Error('form');
        return {ok:true,value:{origin,...data}};
      }else if(action==='tool.capture'){
        if(!profile.unlocked)throw Error('locked');
        const p=await this.form(tab,null,origin);
        if(p.origin!==origin||p.needsUsername)throw Error('form');
        this.offerLogin(tab,p);
      }else if(action==='tool.saveLogin'){
        if(!this.secureTab(tab)||!origin?.startsWith('https://')||arg?.origin!==origin)throw Error('https');
        profile.change(d=>saveLogin(d,origin,arg.username,arg.password));
      }else if(action==='tool.confirmLogin'||action==='tool.dismissLogin'){
        const p=tab&&this.candidates.get(tab.contents.id);
        if(!p||p.until<Date.now()||p.token!==arg)throw Error('missing');
        if(action==='tool.confirmLogin')profile.change(d=>saveLogin(d,p.origin,p.username,p.password));
        this.candidates.delete(tab.contents.id);
      }else if(action==='tool.fill'){
        const login=profile.read().logins.find(x=>x.id===arg);
        if(!login||login.origin!==origin)throw Error('https');
        await this.form(tab,{username:login.username,password:login.password},login.origin);this.hide();this.host.close();
      }else if(action==='tool.download'){
        const item=tab?.docs.item(arg);if(!item||item.protected)throw Error(item?.protected?'protected':'missing');
        const choice=await dialog.showSaveDialog(this.host.window(),{defaultPath:proposedName(item),properties:['showOverwriteConfirmation']});
        if(!choice.canceled&&choice.filePath){
          if(this.host.current()!==tab||tab.contents.isDestroyed()||tab.docs.item(arg)!==item)throw Error('missing');
          return {ok:true,value:this.downloads.start(tab,this.host.group(),item,choice.filePath)};
        }
      }else if(action==='tool.cancel'||action==='tool.finish')this.downloads.control(arg,action==='tool.finish');
      else throw Error('invalid');
      if(['tool.bookmark','tool.renameBookmark','tool.removeBookmark'].includes(action))this.refreshBar();
      this.host.send();return {ok:true};
    }catch(e){
      const messages=['invalid','locked','phrase','full','form','https','page','missing','source','protected','unavailable','csvSize','csvFormat'];
      return {ok:false,error:messages.includes(e.message)?e.message:action==='tool.unlock'||action==='tool.create'?'profile':action==='tool.list'&&arg==='source'?'source':'unavailable'};
    }
  }
}
module.exports={BrowserTools,historyURL};
