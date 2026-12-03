'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const file=path.resolve(__dirname,'../engines/chromium/tools.cjs'),mod={exports:{}},req=createRequire(file);
vm.runInThisContext('(function(require,module){'+fs.readFileSync(file,'utf8')+'\n})')(n=>n==='electron'?{dialog:{}}:req(n),mod);
const {BrowserTools}=mod.exports;
function fixture(){
  const origin='https://login.example.test',frame={url:origin+'/login'},calls=[];
  let active,visible=true;
  const wc={id:1,mainFrame:frame,isDestroyed:()=>false,getURL:()=>frame.url,send(...a){calls.push(a);},async executeJavaScriptInIsolatedWorld(world,code){calls.push([world,code]);const opts=JSON.parse(code[0].code.match(/,(\{"auto":.*\})\)$/)[1]);return opts.accountProbe?null:opts.prepare?'password-ready':opts.deferCommit?'password-written':true;}};
  const tab={contents:wc,scrapeEpoch:1};active=tab;
  const group={tabs:new Map([[1,tab]])};const tools=new BrowserTools('/unused',{current:()=>active,group:()=>group,visible:()=>visible,send(){}});
  const data={bookmarks:[],logins:[{id:'a',origin,username:'alice',password:'fixture-pass'}]};
  tools.profile={unlocked:true,read:()=>data,change(fn){return fn(data);},lock(){this.unlocked=false;},exists:()=>true};tools.setCapture();calls.length=0;
  const event={sender:wc,senderFrame:frame};return {origin,frame,calls,tools,event,data,tab,select(v){active=v;},show(v){visible=v;}};
}
test('save prompt is deduplicated, update-aware, and confirmation requires the matching token',async()=>{
  const f=fixture(),p={origin:f.origin,username:'alice',password:'fixture-pass'};
  f.tools.candidate(f.event,p);assert.equal(f.tools.summary().prompt,null);
  f.tools.candidate(f.event,{...p,password:'changed'});const prompt=f.tools.summary().prompt;
  assert.equal(prompt.update,true);assert.equal(prompt.username,'alice');assert.ok(!JSON.stringify(prompt).includes('changed'));
  assert.equal((await f.tools.command('tool.confirmLogin','stale')).ok,false);
  f.tools.candidate(f.event,{...p,password:'changed'});assert.equal(f.tools.summary().prompt.token,prompt.token);
  assert.equal((await f.tools.command('tool.confirmLogin',prompt.token)).ok,true);assert.equal(f.data.logins[0].password,'changed');assert.equal(f.tools.summary().prompt,null);
});
test('candidate rejects foreign origin, iframe, inactive tab, locked vault and disabled saving',async()=>{
  const f=fixture(),p={origin:f.origin,username:'new',password:'test-only'};
  f.tools.candidate(f.event,{...p,origin:'https://other.test'});assert.equal(f.tools.summary().prompt,null);
  f.tools.candidate({...f.event,senderFrame:{url:f.frame.url}},p);assert.equal(f.tools.summary().prompt,null);
  f.select(null);f.tools.candidate(f.event,p);f.select(f.tab);assert.equal(f.tools.summary().prompt,null);
  await f.tools.command('tool.passwordOption',{key:'savePrompts',value:false});f.tools.candidate(f.event,p);assert.equal(f.tools.summary().prompt,null);
  f.tools.lock();f.tools.candidate(f.event,p);assert.equal(f.tools.summary().prompt,null);
});
test('autofill is exact-origin, selected-tab, visible, unlocked, opt-out and single-account only',async()=>{
  for(const change of [f=>{f.frame.url='https://other.test/login';},f=>f.select(null),f=>f.show(false),f=>f.tools.lock(),f=>{f.data.autoFill=false;f.tools.setCapture();},f=>{f.frame.url='http://login.example.test/login';}]){
    const f=fixture();change(f);await f.tools.autoFill(f.event);assert.equal(f.calls.filter(c=>c[0]===1004).length,0);
  }
  const f=fixture();await f.tools.autoFill(f.event);assert.equal(f.calls.length,3);assert.doesNotMatch(f.calls[0][1][0].code,/fixture-pass/);assert.match(f.calls[1][1][0].code,/fixture-pass/);assert.match(f.calls[1][1][0].code,/"auto":true/);
  await f.tools.autoFill(f.event);assert.equal(f.calls.length,3);
});

// Minimal DOM doubles exercise the same self-contained helper in an isolated context.
const {loginForm}=require('../engines/chromium/forms.cjs');
function dom({action='/account',password='',username='',autocomplete='current-password',hidden=false,form=true,buttonText='Sign in',extraPassword=false,origin='https://login.example.test'}={}){
  const events=[];
  class Input {
    constructor(type,name,value,auto=''){Object.assign(this,{type,name,id:name,autocomplete:auto,disabled:false,readOnly:false,_value:value,form:null});}
    get value(){return this._value;} set value(v){this._value=v;}
    getClientRects(){return hidden||this.hidden?[]:[{}];} checkVisibility(){return !hidden&&!this.hidden;} closest(){return null;}
    compareDocumentPosition(){return 4;} hasAttribute(){return false;} dispatchEvent(e){events.push(e.type);this.onEvent?.(e);}
  }
  class Form{constructor(){this.id='login';this.action=new URL(action,origin).href;}getAttribute(){return '';}}
  const name=new Input('text','email',username,'username'),pass=new Input('password','pass',password,autocomplete),f=form?new Form():null;
  const btn={type:form?'submit':'button',textContent:buttonText,id:'',name:'',value:'',form:f,disabled:false,hasAttribute(){return false;},getAttribute(){return '';},closest(){return f;}};
  const fields=[name,pass];if(extraPassword)fields.push(new Input('password','repeat',''));
  for(const e of fields)e.form=f;if(f)f.elements=[...fields,btn];
  const win={},ctx={location:{origin,protocol:'https:',href:origin+'/login'},window:win,top:win,HTMLInputElement:Input,HTMLFormElement:Form,URL,Node:{DOCUMENT_POSITION_FOLLOWING:4},getComputedStyle:()=>({visibility:'visible',display:'block'}),Event:class{constructor(type){this.type=type;}},document:{activeElement:null,querySelectorAll:s=>s==='input[type=password]'?fields.filter(e=>e.type==='password'):fields}};
  const run=vm.runInNewContext('('+loginForm.toString()+')',ctx);
  return {name,pass,btn,f,origin,events,run,ctx,fields,add(type,id,value='',auto='',hidden=false){const e=new Input(type,id,value,auto);e.hidden=hidden;e.form=f;fields.push(e);if(f)f.elements.push(e);return e;},replacePass(){const replacement=new Input('password','pass','',autocomplete);replacement.form=f;pass.isConnected=false;fields[1]=replacement;if(f)f.elements[1]=replacement;return replacement;},fill:(v={username:'alice',password:'dummy'})=>run(origin,v,{auto:true})};
}
test('form helper preserves entered values, emits events and prevents refill after clearing',()=>{
  const a=dom();assert.equal(a.fill(),true);assert.equal(a.name.value,'alice');assert.equal(a.pass.value,'dummy');assert.deepEqual(a.events,['input','change','input','change']);a.pass.value='';assert.equal(a.fill(),null);
  for(const opts of [{password:'typed'},{username:'bob'}]){const b=dom(opts);assert.equal(b.fill(),null);assert.equal(b.pass.value,opts.password||'');}
});
test('form helper rejects foreign destinations, registration, new passwords, hidden and ambiguous forms',()=>{
  for(const opts of [{action:'https://other.test/'},{buttonText:'Sign up'},{autocomplete:'new-password'},{hidden:true},{extraPassword:true}])assert.equal(dom(opts).fill(),null,JSON.stringify(opts));
  const f=dom();assert.equal(f.run('https://other.test',{username:'a',password:'b'}),null);
});
test('JS-driven login controls are recognized but unrelated buttons are ignored',()=>{
  const a=dom({form:false,password:'typed',username:'alice',buttonText:'Anmelden'});assert.equal(a.run(a.origin,null,{kind:'click',target:a.btn,submitter:a.btn}).username,'alice');
  const b=dom({form:false,password:'typed',buttonText:'Help'});assert.equal(b.run(b.origin,null,{kind:'click',target:b.btn,submitter:b.btn}),null);
});


test('username event clears or replaces the password field before password autofill',()=>{
  const a=dom();a.name.onEvent=()=>{a.pass.value='';};assert.equal(a.fill(),true);assert.equal(a.pass.value,'dummy');
  const b=dom();let replacement;b.name.onEvent=e=>{if(e.type==='input')replacement=b.replacePass();};assert.equal(b.fill(),true);assert.equal(replacement.value,'dummy');assert.equal(b.pass.value,'');
});
test('username event changes the account or form destination: password is withheld',()=>{
  const a=dom();a.name.onEvent=()=>{a.name.value='bob';};assert.equal(a.fill(),null);assert.equal(a.pass.value,'');
  const b=dom();b.name.onEvent=()=>{b.f.action='https://foreign.test/';};assert.equal(b.fill(),null);assert.equal(b.pass.value,'');
});
test('failed password write is not marked as success and retries are bounded',()=>{
  const a=dom();a.pass.onEvent=()=>{a.pass.value='';};assert.equal(a.fill(),null);assert.equal(a.pass.value,'');a.pass.onEvent=null;assert.equal(a.fill(),true);assert.equal(a.pass.value,'dummy');a.pass.value='';assert.equal(a.fill(),null);
  const b=dom();b.pass.onEvent=()=>{b.pass.value='';};assert.equal(b.fill(),null);assert.equal(b.fill(),null);b.pass.onEvent=null;assert.equal(b.fill(),null);
});
test('two-phase readback detects a reset and never overwrites an intervening password',()=>{
  const a=dom();const secret={username:'alice',password:'dummy'};
  assert.equal(a.run(a.origin,{...secret,password:''},{auto:true,prepare:true,deferPassword:true}),'username-ready');assert.equal(a.pass.value,'');
  assert.equal(a.run(a.origin,secret,{auto:true,passwordPhase:true,deferCommit:true}),'password-written');a.pass.value='';
  assert.equal(a.run(a.origin,secret,{auto:true,verify:true}),'password-rejected');assert.equal(a.run(a.origin,secret,{auto:true,passwordPhase:true,deferCommit:true,retry:true}),'password-written');assert.equal(a.run(a.origin,secret,{auto:true,verify:true}),true);a.pass.value='';assert.equal(a.fill(),null);
  const b=dom({username:'alice'});b.pass.value='typed';assert.equal(b.run(b.origin,secret,{auto:true,passwordPhase:true,deferCommit:true,retry:true}),null);assert.equal(b.pass.value,'typed');
});
test('navigation or locked vault between stages never sends the saved password',async()=>{
  for(const invalidate of [f=>f.tools.lock(),f=>{f.frame.url='https://foreign.test/';},f=>{f.tab.scrapeEpoch++;},f=>f.select(null)]){
    const f=fixture();f.tab.contents.executeJavaScriptInIsolatedWorld=async(world,code)=>{f.calls.push([world,code]);invalidate(f);return 'username-ready';};await f.tools.autoFill(f.event);assert.equal(f.calls.filter(c=>c[0]===1004).length,1);assert.ok(!f.calls[0][1][0].code.includes('fixture-pass'));
  }
});

test('certificate exceptions block saved-password autofill and candidate capture',async()=>{
 const f=fixture();f.tab.certWarning=f.origin;await f.tools.autoFill(f.event);assert.equal(f.calls.filter(c=>c[0]===1004).length,0);
 f.tools.candidate(f.event,{origin:f.origin,username:'alice',password:'new'});assert.equal(f.tools.summary().prompt,null);
 assert.equal((await f.tools.command('tool.saveLogin',{origin:f.origin,username:'alice',password:'new'})).ok,false);
});

test('multi-step username is transient, exact-origin and deduplicates click plus submit',async()=>{
  const f=fixture(),first={origin:f.origin,stage:'username',username:'alice'},second={origin:f.origin,stage:'password',username:'',password:'new-secret',needsUsername:false};
  f.tools.candidate(f.event,first);assert.equal(f.tools.summary().prompt,null);assert.equal(f.tools.loginSteps.get(1).username,'alice');
  f.frame.url=f.origin+'/password';f.tools.navigation(f.tab,f.frame.url);
  f.tools.candidate(f.event,second);const p=f.tools.summary().prompt;assert.equal(p.username,'alice');assert.equal(p.update,true);
  f.tools.candidate(f.event,second);assert.equal(f.tools.summary().prompt.token,p.token);assert.equal(f.data.logins[0].password,'fixture-pass');
  await f.tools.command('tool.confirmLogin',p.token);assert.equal(f.data.logins[0].password,'new-secret');
});
test('multi-step identifier cannot cross tabs, origins, locks, disabled saving or expiry',async()=>{
  for(const invalidate of [f=>{f.tools.navigation(f.tab,'https://foreign.test');},f=>{f.select(null);f.tools.selection();f.select(f.tab);},f=>{f.tools.lock();},f=>{f.tools.loginSteps.get(1).until=Date.now()-1;},f=>{f.data.savePrompts=false;f.tools.setCapture();},f=>{f.tools.clearLoginStep(f.tab);},f=>{f.tab.certWarning=f.origin;f.tools.configureTab(f.tab);}] ){
    const f=fixture();f.tools.candidate(f.event,{origin:f.origin,stage:'username',username:'alice'});invalidate(f);
    f.tools.candidate(f.event,{origin:f.origin,stage:'password',username:'',password:'test-only',needsUsername:true});assert.equal(f.tools.summary().prompt,null);
  }
});
test('opaque password-only form needs prior identifier, explicit password-only login may be proposed',()=>{
  const f=fixture(),p={origin:f.origin,stage:'password',username:'',password:'test-only',needsUsername:true};
  f.tools.candidate(f.event,p);assert.equal(f.tools.summary().prompt,null);
  f.tools.candidate(f.event,{...p,needsUsername:false});assert.equal(f.tools.summary().prompt.username,'');
});

const {captureLogin}=require('../engines/chromium/forms.cjs');
function captureDOM({username='alice',password='secret',userType='text',userName='accountId',userAuto='',userLabel='',passName='secret',passAuto='',action='/login',form=true,btnText='Anmelden',extra=[],hiddenPass=false,omitUser=false,omitPass=false,page='/login',readOnly=false,origin='https://local.test'}={}){
  class Input{
    constructor(type,name,value,auto='',label=''){Object.assign(this,{type,name,id:name,value,autocomplete:auto,placeholder:label,disabled:false,readOnly:false,isConnected:true});}
    getClientRects(){return this.hidden?[]:[{}];} checkVisibility(){return !this.hidden;} closest(){return null;} compareDocumentPosition(){return 4;} hasAttribute(){return false;} getAttribute(){return '';}
  }
  class Form{constructor(){this.id='';this.action=new URL(action,origin).href;}getAttribute(){return '';}querySelectorAll(s){return s.startsWith('button')?[btn]:fields;}}
  const u=new Input(userType,userName,username,userAuto,userLabel),p=new Input('password',passName,password,passAuto),f=form?new Form():null;
  u.readOnly=readOnly;p.hidden=hiddenPass;
  const btn={type:form?'submit':'button',textContent:btnText,id:'',name:'',value:'',form:f,disabled:false,hasAttribute(){return false;},getAttribute(){return '';},closest(){return f;}};
  const fields=[...(omitUser?[]:[u]),...(omitPass?[]:[p]),...extra.map(x=>new Input(x.type,x.name,x.value||'',x.auto||''))];for(const e of fields)e.form=f;if(f)f.elements=[...fields,btn];
  const win={},ctx={location:{origin,protocol:'https:',href:origin+page,pathname:page},window:win,top:win,HTMLInputElement:Input,HTMLFormElement:Form,URL,Node:{DOCUMENT_POSITION_FOLLOWING:4},getComputedStyle:()=>({visibility:'visible',display:'block'}),document:{querySelectorAll:s=>s.startsWith('button')?[btn]:fields}};
  const run=vm.runInNewContext('('+captureLogin.toString()+')',ctx);
  return {u,p,f,btn,origin,ctx,run,click:()=>run(origin,{target:btn,submitter:btn,kind:'click'}),enter:()=>run(origin,{target:omitPass?u:p,kind:'enter'})};
}
test('capture recognizes account ID, telephone, placeholder, readonly account and Enter',()=>{
  for(const opts of [{userName:'customer',userLabel:'Kundennummer',userType:'number'},{userName:'x',userType:'tel'},{userName:'x',userLabel:'E-Mail-Adresse'},{readOnly:true},{form:false,userName:'accountId',btnText:'Log in'}]){
    const d=captureDOM(opts);assert.equal(d.click()?.username,'alice',JSON.stringify(opts));assert.equal(d.enter()?.password,'secret');
  }
});
test('capture recognizes username-first and password-only stages',()=>{
  const d=captureDOM({omitPass:true,userAuto:'username',btnText:'Weiter'});assert.equal(d.click()?.stage,'username');assert.equal(d.enter()?.username,'alice');
  const p=captureDOM({omitUser:true,btnText:'Weiter',passAuto:'current-password'});assert.equal(p.click()?.stage,'password');assert.equal(p.click()?.needsUsername,false);
  const opaque=captureDOM({omitUser:true,btnText:'Weiter',action:'/step2',page:'/step2'});assert.equal(opaque.click()?.needsUsername,true);
});
test('capture rejects signup, change, OTP/PIN, other origin, hidden and ambiguous forms',()=>{
  for(const opts of [{btnText:'Sign up'},{action:'/change-password'},{passAuto:'new-password'},{passName:'otp'},{passName:'pin'},{action:'https://foreign.test'},{hiddenPass:true},{extra:[{type:'password',name:'confirm_password'}]},{extra:[{type:'text',name:'user_id'}]},{form:false,btnText:'Help'},{btnText:'Show password'}]){
    assert.equal(captureDOM(opts).click(),null,JSON.stringify(opts));
  }
  const d=captureDOM();assert.equal(d.run('https://other.test',{kind:'manual'}),null);
});

test('capture handles unfamiliar custom submit labels and image submit buttons',()=>{
  const d=captureDOM({btnText:'OK',userName:'x',userAuto:'email'});d.btn.type='button';assert.equal(d.click()?.username,'alice');
  const e=captureDOM({btnText:'',userName:'x',userAuto:'username'});e.btn.type='image';assert.equal(e.click()?.password,'secret');
  const h=captureDOM({btnText:'Help'});h.btn.type='button';assert.equal(h.click(),null);
});
test('capture uses explicit hidden username on password step but ignores unmarked hidden identifiers',()=>{
  const d=captureDOM({omitUser:true,passAuto:'current-password',extra:[{type:'hidden',name:'account',value:'alice',auto:'username'}]});assert.equal(d.click()?.username,'alice');
  const e=captureDOM({omitUser:true,passAuto:'current-password',extra:[{type:'hidden',name:'account',value:'alice'}]});assert.equal(e.click()?.username,'');
});
test('manual capture can identify unlabelled form-free credentials without changing automatic capture rules',()=>{
  const d=captureDOM({form:false,userName:'x',btnText:'Go',page:'/other'});assert.equal(d.click(),null);assert.equal(d.run(d.origin,{kind:'manual'})?.username,'alice');
});
test('a previously offered login survives an authentication redirect, without changing its origin',async()=>{
  const f=fixture();f.tools.candidate(f.event,{origin:f.origin,username:'alice',password:'new-secret'});const prompt=f.tools.summary().prompt;
  f.frame.url='https://mail.example.test/inbox';f.tools.navigation(f.tab,f.frame.url);assert.equal(f.tools.summary().prompt.origin,f.origin);
  assert.equal((await f.tools.command('tool.confirmLogin',prompt.token)).ok,true);assert.equal(f.data.logins[0].origin,f.origin);assert.equal(f.data.logins[0].password,'new-secret');
});
test('manual capture offers confirmation and never stores immediately',async()=>{
  const f=fixture();f.tab.contents.executeJavaScriptInIsolatedWorld=async()=>({origin:f.origin,username:'alice',password:'manual-test'});
  assert.equal((await f.tools.command('tool.capture')).ok,true);assert.equal(f.data.logins[0].password,'fixture-pass');const p=f.tools.summary().prompt;assert.equal(p.update,true);await f.tools.command('tool.confirmLogin',p.token);assert.equal(f.data.logins[0].password,'manual-test');
});

 test('external labelled login button resolves a unique nearby password form only',()=>{
  const d=captureDOM({btnText:'Anmelden'});d.btn.form=null;d.btn.closest=()=>null;
  d.btn.parentElement={querySelectorAll:s=>s==='input'?[d.u,d.p]:[d.btn],parentElement:null};
  assert.equal(d.click()?.username,'alice');
  d.btn.textContent='Help';assert.equal(d.click(),null);
 });
 test('trusted delayed submit works only after same-form intent; synthetic events and disabled capture fail',()=>{
  const d=captureDOM({username:'alice',password:'',btnText:'Login'}),handlers={},messages=[],config={};
  Object.assign(d.ctx,{process:{type:'renderer',isMainFrame:true,argv:[]},navigator:{userActivation:{isActive:true}},setTimeout,clearTimeout,require:()=>({contextBridge:{executeInMainWorld(){}},ipcRenderer:{on:(k,fn)=>config[k]=fn,send:(...x)=>messages.push(x)}})});
  d.ctx.window.addEventListener=(k,fn)=>handlers[k]=fn;d.ctx.document.addEventListener=()=>{};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../engines/chromium/surface.cjs'),'utf8'),d.ctx);
  config['profile-active'](null,{save:true,fill:false});
  const submit=()=>handlers.submit({isTrusted:true,target:d.f,submitter:d.btn});
  d.ctx.navigator.userActivation.isActive=false;d.p.value='test-only';submit();assert.equal(messages.length,0);
  d.p.value='';d.ctx.navigator.userActivation.isActive=true;d.btn.matches=()=>true;handlers.click({isTrusted:true,composedPath:()=>[d.btn]});
  d.p.value='test-only';d.ctx.navigator.userActivation.isActive=false;submit();assert.equal(messages.length,1);assert.equal(messages[0][1].username,'alice');
  submit();assert.equal(messages.length,1);
  d.ctx.navigator.userActivation.isActive=true;handlers.click({isTrusted:false,composedPath:()=>[d.btn]});assert.equal(messages.length,1);
  config['profile-active'](null,{save:false,fill:false});submit();assert.equal(messages.length,1);
 });

test('lifecycle recognizes unfamiliar form controls only after trusted edits and a removal/navigation signal',()=>{
  const d=captureDOM({btnText:'OK',page:'/other',action:'/other'});d.btn.type='button';
  assert.equal(d.click(),null);
  const {loginLifecycle}=require('../engines/chromium/surface.cjs'),messages=[];
  const old=global.document;global.document={querySelectorAll:()=>[]};
  try{
    const state=loginLifecycle((target,submitter)=>d.run(d.origin,{kind:'observe',target,submitter}),(...args)=>messages.push(args));
    state.configure(true);state.input({isTrusted:false},d.p);assert.equal(state.attempt({isTrusted:true},d.btn,'click'),false);
    state.input({isTrusted:true},d.p);assert.equal(messages.length,0);assert.equal(state.attempt({isTrusted:true},d.btn,'click'),true);
    assert.equal(messages[0][0],'arm');assert.equal(messages[0][1].password,'secret');assert.equal(state.complete('mutation'),false);
    d.p.isConnected=false;assert.equal(state.complete('mutation'),true);assert.equal(messages[1][0],'complete');assert.equal(state.complete('navigation'),false);
  }finally{global.document=old;}
});
test('lifecycle cancels on clearing, disabling, expiry, and rejects unrelated controls',()=>{
  const d=captureDOM(),{loginLifecycle}=require('../engines/chromium/surface.cjs'),messages=[];let time=1000;
  const state=loginLifecycle((target,submitter)=>d.run(d.origin,{kind:'observe',target,submitter}),(...args)=>messages.push(args),()=>time);
  state.configure(true);state.input({isTrusted:true},d.p);assert.equal(state.attempt({isTrusted:true},{type:'button'},'click'),false);
  assert.equal(state.attempt({isTrusted:true},d.btn,'click'),true);d.p.value='';state.input({isTrusted:true},d.p);assert.equal(messages.at(-1)[0],'cancel');assert.equal(state.complete('navigation'),false);
  d.p.value='secret';state.input({isTrusted:true},d.p);state.attempt({isTrusted:true},d.btn,'click');time+=16000;assert.equal(state.complete('navigation'),false);assert.equal(messages.at(-1)[0],'cancel');
  state.input({isTrusted:true},d.p);state.attempt({isTrusted:true},d.btn,'click');state.configure(false);assert.equal(messages.at(-1)[0],'cancel');
});
test('browser provisional login is not a prompt until navigation and stays bound to source origin',async()=>{
  const f=fixture(),p={origin:f.origin,username:'alice',password:'new-test'};
  f.tools.observation(f.event,{action:'arm',p});assert.equal(f.tools.summary().prompt,null);assert.equal(f.data.logins[0].password,'fixture-pass');
  f.tools.loginNavigation(f.tab);f.frame.url='https://mail.example.test/inbox';f.tools.navigation(f.tab,f.frame.url);
  const prompt=f.tools.summary().prompt;assert.equal(prompt.origin,f.origin);assert.equal(prompt.update,true);assert.ok(!JSON.stringify(prompt).includes('new-test'));
  await f.tools.command('tool.confirmLogin',prompt.token);assert.equal(f.data.logins[0].password,'new-test');
});
test('provisional logins reject mismatched origins and frames and clear on lock, opt-out and explicit navigation',async()=>{
  for(const cancel of [f=>f.tools.cancelLoginObservation(f.tab),f=>f.tools.lock(),f=>{f.data.savePrompts=false;f.tools.setCapture();},f=>{f.select(null);f.tools.selection();f.select(f.tab);},f=>{f.tools.loginObservations.get(1).until=Date.now()-1;},f=>{f.tab.certWarning=f.origin;f.tools.configureTab(f.tab);},f=>f.tools.observation(f.event,{action:'cancel'})]){
    const f=fixture();f.tools.observation(f.event,{action:'arm',p:{origin:f.origin,username:'alice',password:'new-test'}});assert.ok(f.tools.loginObservations.has(1));cancel(f);f.tools.loginNavigation(f.tab);assert.equal(f.tools.summary().prompt,null);
  }
  const f=fixture();f.tools.observation(f.event,{action:'arm',p:{origin:'https://evil.test',username:'alice',password:'new-test'}});f.tools.observation({...f.event,senderFrame:{url:f.frame.url}},{action:'arm',p:{origin:f.origin,username:'alice',password:'new-test'}});assert.equal(f.tools.loginObservations.size,0);
});
test('observation never relaxes unsafe destinations or new-password and OTP exclusions',()=>{
  for(const options of [{action:'https://other.test'},{passAuto:'new-password'},{passName:'otp'},{btnText:'Register',page:'/register'},{extra:[{type:'password',name:'confirm_password'}]}]){
    const d=captureDOM(options);assert.equal(d.run(d.origin,{kind:'observe',target:d.p,submitter:d.btn}),null);
  }
});
test('login diagnostics report counts only, not field values, names, or URL query strings',()=>{
  const {loginDiagnostics}=require('../engines/chromium/login-diagnostics.cjs');const origin='https://login.test',win={};
  const el={tagName:'INPUT',type:'password',name:'SECRET-NAME',value:'SECRET-VALUE',autocomplete:'current-password',getClientRects:()=>[{}]};
  const form={tagName:'FORM',action:origin+'/auth?token=SECRET-TOKEN'};
  const result=vm.runInNewContext('('+loginDiagnostics.toString()+')('+JSON.stringify(origin)+')',{location:{origin,protocol:'https:',href:origin+'/login?state=SECRET-STATE'},top:win,window:win,URL,document:{querySelectorAll:()=>[form,el]},getComputedStyle:()=>({visibility:'visible'})});
  assert.equal(result.passwords.visible,1);assert.equal(result.formActions.sameOrigin,1);assert.ok(!JSON.stringify(result).includes('SECRET'));
});


test('autofill recognizes labels and read-only account hints, ignoring unrelated hidden password traps',()=>{
  const a=dom();a.name.name=a.name.id='opaque';a.name.autocomplete='';a.name.placeholder='Kundennummer';a.name.type='number';a.add('password','honeypot','','',true);assert.equal(a.fill({username:'123456',password:'dummy'}),true);assert.equal(a.name.value,'123456');assert.equal(a.pass.value,'dummy');
  const b=dom({username:'alice'});b.name.readOnly=true;assert.equal(b.fill(),true);assert.equal(b.pass.value,'dummy');
  const c=dom({username:'bob'});c.name.readOnly=true;assert.equal(c.fill(),null);assert.equal(c.pass.value,'');
  const d=dom();d.add('password','new-password','','new-password',true);assert.equal(d.fill(),null);
});
test('username-only steps fill no password and do not overwrite entered accounts',async()=>{
  const a=dom();a.fields.splice(1,1);a.f.elements.splice(1,1);a.btn.textContent='Weiter';assert.equal(a.run(a.origin,{}, {probe:true}),true);
  assert.equal(a.run(a.origin,{username:'alice',password:''},{auto:true,prepare:true}),'identifier-filled');assert.equal(a.name.value,'alice');assert.equal(a.pass.value,'');
  a.name.value='';assert.equal(a.run(a.origin,{username:'alice',password:''},{auto:true,prepare:true}),null);
  const f=fixture();f.tab.contents.executeJavaScriptInIsolatedWorld=async(world,code)=>{f.calls.push([world,code]);return 'identifier-filled';};await f.tools.autoFill(f.event);assert.equal(f.calls.length,1);assert.doesNotMatch(f.calls[0][1][0].code,/fixture-pass/);
});
test('hidden explicit account is matched before filling a password-only form',()=>{
  const a=dom();a.fields.shift();a.f.elements.shift();a.pass.autocomplete='';a.add('hidden','uid','alice','username',true);assert.equal(a.fill(),true);
  const b=dom();b.fields.shift();b.f.elements.shift();b.add('hidden','uid','bob','username',true);assert.equal(b.fill(),null);assert.equal(b.pass.value,'');
});
test('multiple saved accounts require a unique prefilled identifier, and send only matching password',async()=>{
  const f=fixture();f.data.logins.push({id:'b',origin:f.origin,username:'bob',password:'other-secret'});await f.tools.autoFill(f.event);assert.equal(f.calls.length,1);assert.doesNotMatch(f.calls[0][1][0].code,/fixture-pass|other-secret/);
  const g=fixture();g.data.logins.push({id:'b',origin:g.origin,username:'bob',password:'other-secret'});g.tab.contents.executeJavaScriptInIsolatedWorld=async(world,code)=>{g.calls.push([world,code]);const opts=JSON.parse(code[0].code.match(/,(\{"auto":.*\})\)$/)[1]);return opts.accountProbe?'bob':opts.prepare?'password-ready':opts.deferCommit?'password-written':true;};await g.tools.autoFill(g.event);assert.equal(g.calls.length,4);assert.doesNotMatch(JSON.stringify(g.calls),/fixture-pass/);assert.match(g.calls[2][1][0].code,/other-secret/);
  const d=dom({username:'bob'});assert.equal(d.run(d.origin,{}, {accountProbe:true}),'bob');assert.equal(d.run(d.origin,{username:'alice',password:'dummy'},{auto:true,requireAccount:true}),null);
});


// Synthetic local form fixtures only: no real bank requests or credentials.
function bankFixture(d,account='fixture-account'){
  const p=d.pass||d.p,f=d.f,b=d.btn,u=d.name||d.u;
  p.name=p.id='pin';p.placeholder='Online-Banking-PIN';p.autocomplete='';
  b.textContent='Anmelden';b.getClientRects=()=>[{}];b.checkVisibility=()=>true;b.closest=sel=>sel==='form'?f:null;
  const live={getClientRects:()=>[{}],checkVisibility:()=>true,closest:()=>null};
  const value={...live,textContent:account,innerText:account};
  const tag={...live,textContent:'Anmeldename',nextElementSibling:value};
  const fields=(f.elements||[]).filter(x=>x!==u&&x!==b);
  f.elements=[...fields,b];
  f.querySelectorAll=sel=>sel==='input'?fields:sel.startsWith('button')?[b]:sel.startsWith('label,dt')?[tag]:[];
  p.parentElement=f;f.parentElement=null;
  d.ctx.document.querySelectorAll=sel=>sel==='input'||sel==='input[type=password]'?fields:sel==='*'?fields:[];
  if(d.fields)d.fields.splice(0,d.fields.length,...fields);
  return {p,f,b,tag,value,fields};
}
test('displayed account and login PIN: capture and exact-account autofill across HTTPS providers',()=>{
  for(const origin of ['https://www.spk-hef.de','https://bank.example','https://login.bank.example']){
  const d=dom({origin,buttonText:'Anmelden',autocomplete:''}),b=bankFixture(d);
  assert.equal(d.run(origin,{}, {accountProbe:true}),'fixture-account','account probe');
  assert.equal(d.fill({username:'wrong-account',password:'fake-password'}),null,'wrong account');
  assert.equal(b.p.value,'');
  assert.equal(d.fill({username:'fixture-account',password:'fake-password'}),true,'matching account');
  assert.equal(b.p.value,'fake-password');
  const c=captureDOM({origin,passName:'pin',password:'fake-password',omitUser:true}),q=bankFixture(c);
  assert.equal(c.click()?.username,'fixture-account','click capture');
  assert.equal(c.click()?.password,'fake-password');
  assert.equal(c.enter()?.username,'fixture-account','enter capture');
  assert.equal(c.run(origin,{kind:'observe',target:q.p})?.username,'fixture-account','observation');
  }
});
test('bank PIN recognition rejects unknown accounts, TAN, PIN change, new-password and foreign destinations',()=>{
  const origin='https://www.spk-hef.de';
  for(const opts of [{origin,action:'/payment/authorize'},{origin,action:'/pin-aendern'},{origin,action:'https://elsewhere.test/'}]){
    const d=dom({...opts,autocomplete:''}),b=bankFixture(d);assert.equal(d.fill({username:'fixture-account',password:'fake-password'}),null,JSON.stringify(opts));assert.equal(b.p.value,'');
    const c=captureDOM({...opts,omitUser:true,passName:'pin'});bankFixture(c);assert.equal(c.click(),null,JSON.stringify(opts));
  }
  for(const [name,modify] of [['one-time',b=>{b.p.autocomplete='one-time-code';}],['new password',b=>{b.p.autocomplete='new-password';}],['TAN',b=>{b.p.name=b.p.id='tan';b.p.placeholder='TAN';}],['new PIN',b=>{b.p.name=b.p.id='newPin';b.p.placeholder='Neue PIN';}],['approval',b=>{b.b.textContent='Freigeben';}],['missing account',b=>{b.tag.nextElementSibling=null;}],['bare PIN',b=>{b.p.placeholder='PIN';}],['card PIN',b=>{b.p.placeholder='Online-Banking-PIN Karten-PIN';}],['temporary PIN',b=>{b.p.placeholder='Online-Banking-PIN temporary PIN';}]]) {
    const d=dom({origin,autocomplete:''}),b=bankFixture(d);modify(b);
    assert.equal(d.fill({username:'fixture-account',password:'fake-password'}),null,name);assert.equal(b.p.value,'');
    const c=captureDOM({origin,omitUser:true,passName:'pin'}),q=bankFixture(c);modify(q);assert.equal(c.click(),null,name);
  }
  const x=captureDOM({origin,omitUser:true,passName:'pin',extra:[{type:'text',name:'tan',auto:'one-time-code'}]});bankFixture(x);assert.equal(x.click(),null);
});
test('changed banking account cannot receive the PIN in the second autofill phase',()=>{
  const origin='https://www.spk-hef.de',d=dom({origin,autocomplete:''}),b=bankFixture(d);
  const login={username:'fixture-account',password:'fake-password'};
  assert.equal(d.run(origin,{...login,password:''},{auto:true,prepare:true,deferPassword:true}),'password-ready');
  b.value.textContent=b.value.innerText='other-account';
  assert.equal(d.run(origin,login,{auto:true,passwordPhase:true,deferCommit:true}),null);
  assert.equal(b.p.value,'');
});

test('generic current-password PIN supports matching account, never cross-origin or unlabeled transient PIN',()=>{
  const origin='https://accounts.example.test',d=dom({origin,autocomplete:''}),b=bankFixture(d);
  b.p.placeholder='PIN';b.p.autocomplete='current-password';
  assert.equal(d.run('https://foreign.test',{username:'fixture-account',password:'fake-password'},{auto:true}),null);
  assert.equal(d.fill({username:'fixture-account',password:'fake-password'}),true);
  const c=captureDOM({origin,omitUser:true,passName:'pin'}),q=bankFixture(c);
  q.p.placeholder='PIN';q.p.autocomplete='current-password';assert.equal(c.click()?.username,'fixture-account');
});

test('nested JavaScript login card binds login_name to its password rather than saving an empty account',()=>{
  const d=captureDOM({form:false,userName:'login_name',userType:'number',passName:'passwd',page:'/panel'});
  const inner={parentElement:null,querySelectorAll:s=>s==='input'?[d.p]:[d.btn]};
  const card={parentElement:null,matches:s=>s.includes('[role=form]'),querySelectorAll:s=>s==='input'?[d.u,d.p]:[d.btn]};
  inner.parentElement=card;d.p.parentElement=inner;d.btn.parentElement=inner;d.u.parentElement=card;
  assert.equal(d.click()?.username,'alice');
  assert.equal(d.enter()?.username,'alice');
  assert.equal(d.run(d.origin,{kind:'observe',target:d.p,submitter:d.btn})?.username,'alice');
  d.btn.textContent='Show password';assert.equal(d.click(),null);
});
test('new document in the same tab is not throttled by the preceding autofill request',async()=>{
  const f=fixture();
  await f.tools.autoFill(f.event);
  assert.equal(f.calls.length,3);
  f.tab.scrapeEpoch++;
  await f.tools.autoFill(f.event);
  assert.equal(f.calls.length,6);
  await f.tools.autoFill(f.event);
  assert.equal(f.calls.length,6);
});

test('bursts of SPA visits are immediately visible but use one encrypted history transaction',async()=>{
  const f=fixture();f.data.history=[];f.data.saveHistory=true;f.tools.saveHistory=true;
  let writes=0;f.tools.profile.change=fn=>{writes++;return fn(f.data);};
  f.tab.contents.getTitle=()=> 'Last SPA route';
  for(let i=0;i<12;i++)f.tools.visit(f.tab,f.origin+'/route/'+i);
  f.tools.title(f.tab);
  assert.equal(writes,0,'navigation callbacks do not synchronously write SQLite');
  assert.equal((await f.tools.list('history',f.tab)).length,12,'in-memory visits are immediate');
  f.tools.flushHistory();
  assert.equal(writes,1);
  assert.equal(f.data.history.length,12);
  assert.equal(f.data.history[0].url,f.origin+'/route/11');
  assert.equal(f.data.history[0].title,'Last SPA route');
  f.tools.visit(f.tab,f.origin+'/last');
  f.tools.lock();
  assert.equal(f.data.history[0].url,f.origin+'/last','graceful lock flushes pending visits');
  assert.equal(f.tools.historyWrites.length,0);
});
test('pending history cannot reappear after explicit clearing or disabling history',async()=>{
  const f=fixture();f.data.history=[];f.data.saveHistory=true;f.tools.saveHistory=true;
  f.tools.visit(f.tab,f.origin+'/remove');
  assert.equal((await f.tools.command('tool.historyClear')).ok,true);
  f.tools.flushHistory();assert.deepEqual(f.data.history,[]);assert.deepEqual(f.tools.history,[]);
  f.tools.visit(f.tab,f.origin+'/before-opt-out');
  assert.equal((await f.tools.command('tool.rememberHistory',false)).ok,true);
  f.tools.visit(f.tab,f.origin+'/not-persisted');f.tools.flushHistory();
  assert.deepEqual(f.data.history.map(x=>x.url),[f.origin+'/before-opt-out']);
});


test('external Next resolves a unique local identifier or password form on staged sign-in',()=>{
  function external(d,fields){
    d.btn.form=null;d.btn.closest=()=>null;d.btn.type='button';
    d.btn.parentElement={querySelectorAll:s=>s==='input'?fields:[d.btn],parentElement:null};
    return d;
  }
  const u=captureDOM({omitPass:true,userName:'identifier',userAuto:'username',btnText:'Weiter',page:'/v3/signin/identifier'});
  assert.equal(external(u,[u.u]).click()?.stage,'username');
  const p=captureDOM({omitUser:true,passAuto:'current-password',btnText:'Next',page:'/v3/signin/challenge/pwd'});
  assert.equal(external(p,[p.p]).click()?.stage,'password');
  const unrelated=captureDOM({omitUser:true,btnText:'Next',page:'/other',action:'/other'});
  assert.equal(external(unrelated,[unrelated.p]).click(),null);
  const a=captureDOM({omitPass:true,userAuto:'username',btnText:'Weiter'});
  // Both forms belong to the same document/DOM realm, as in a real page.
  const b=new a.u.constructor('text','identifier','bob','username');
  b.form=new a.f.constructor();b.form.elements=[b];
  assert.equal(external(a,[a.u,b]).click(),null);
  const f=captureDOM({omitPass:true,userAuto:'username',btnText:'Next',action:'https://other.test/'});
  assert.equal(external(f,[f.u]).click(),null);
});
test('CSS-hidden explicit account hints are not overwritten or confused with another account',()=>{
  const a=dom();a.fields.shift();a.f.elements.shift();a.add('email','identifier','alice','username',true);
  assert.equal(a.fill(),true);assert.equal(a.pass.value,'dummy');
  const b=dom();b.fields.shift();b.f.elements.shift();b.add('email','identifier','bob','username',true);
  assert.equal(b.fill(),null);assert.equal(b.pass.value,'');
  const c=captureDOM({omitUser:true,passAuto:'current-password',extra:[{type:'email',name:'identifier',value:'alice',auto:'username'}]});
  c.f.elements.find(e=>e.name==='identifier').hidden=true;
  assert.equal(c.click()?.username,'alice');
  const d=captureDOM({userAuto:'username',extra:[{type:'email',name:'identifier',value:'bob',auto:'username'}]});
  d.f.elements.find(e=>e.name==='identifier').hidden=true;
  assert.equal(d.click(),null);
});
test('same-origin API login action and local login-card markers recognize simple JS submit',()=>{
  const api=captureDOM({page:'/',action:'/api/auth/login',btnText:'OK'});
  api.btn.type='button';assert.equal(api.click()?.username,'alice');
  const card=captureDOM({form:false,page:'/',btnText:'OK'});
  card.btn.parentElement={id:'login-card',contains:e=>e===card.btn,querySelectorAll:s=>s==='input'?[card.u,card.p]:[card.btn],parentElement:null};
  assert.equal(card.click()?.username,'alice');
  card.btn.textContent='Show password';assert.equal(card.click(),null);
});
