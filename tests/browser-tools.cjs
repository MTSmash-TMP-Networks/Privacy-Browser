const origin=FIXTURE_ORIGIN,out=OUTPUT_DIR,stage=TEST_STAGE;
const fs=require('node:fs'),path=require('node:path'),electron=require('electron');
async function page(url){
  assert.equal(await cmd('go',url),true);
  return until(async()=>{const selected=(await cmd('snapshot')).selected,w=webContents.getAllWebContents().find(x=>x.id===selected&&x.getURL()===url&&!x.isLoading());
    return w&&(await w.executeJavaScript('document.title'))==='Fixture title'?w:null;},'load '+url);
}
async function tool(k,arg){const r=await cmd('tool.'+k,arg);assert.equal(r.ok,true,'tool '+k+' '+JSON.stringify(r));return r.value;}
const master='Local-only test master',password='Test-Only-Password',changedPassword='Test-Only-Changed-Password',username='person-for-test';
if(stage===1){
  const guest=await page(origin+'/');
  assert.equal((await cmd('snapshot')).tools.profile,'none');
  assert.ok((await tool('list','history')).some(r=>r.url===origin+'/'));
  await tool('create',master);await tool('rememberHistory',true);
  await tool('bookmark');let b=(await tool('list','bookmarks'))[0];assert.equal(b.url,origin+'/');
  await tool('renameBookmark',{id:b.id,title:'Saved test bookmark'});
  await tool('homepage',{url:origin+'/fresh',auto:true});
  assert.deepEqual((await tool('list','profile')).homepage,{url:origin+'/fresh',auto:true});
  await tool('saveLogin',{origin,username,password});let {logins}=await tool('list','passwords');
  assert.equal('password' in logins[0],false);
  await tool('fill',logins[0].id);
  assert.equal(await guest.executeJavaScript("document.querySelector('input[type=password]').value"),password);
  // Exercise a native form submission in the actual renderer, independently
  // of window-manager mouse routing. requestSubmit runs validation, dispatches
  // the browser's trusted submit event, and performs the original form POST.
  // A CDP user gesture is allowed only in this local, unpacked test entry.
  // No production security setting, IPC sender check, or save gate is changed.
  const fixture=origin+'/account',trace=[];
  const dbg=guest.debugger;
  const record=(event,extra={})=>{if(trace.length<64)trace.push({event,...extra});};
  const onMessage=(_event,method,d)=>{
    if(method==='Network.requestWillBeSent'&&d.request?.url===fixture)
      record('request',{method:d.request.method});
    if(method==='Network.responseReceived'&&d.response?.url===fixture)
      record('response',{status:d.response.status});
    if(method==='Page.frameNavigated'&&d.frame?.url===fixture)
      record('navigation');
    if(method==='Runtime.consoleAPICalled'){
      const value=d.args?.[0]?.value;
      if(typeof value==='string'&&value.startsWith('PB_LOGIN_FIXTURE ')){
        try{record('fixture',JSON.parse(value.slice('PB_LOGIN_FIXTURE '.length)));}catch{}
      }
    }
  };
  dbg.on('message',onMessage);
  const onFailure=(_e,code,_description,url,main)=>{if(main&&url===fixture)record('load-failed',{code});};
  guest.on('did-fail-load',onFailure);
  try{
    await dbg.sendCommand('Runtime.enable');
    assert.equal((await cmd('snapshot')).panel,false);
    win.show();win.focus();guest.focus();
    assert.equal(await guest.executeJavaScript("(()=>{const e=document.querySelector('input[type=password]');e.focus();e.select();return document.activeElement===e})()"),true);
    await dbg.sendCommand('Input.insertText',{text:changedPassword});
    assert.equal(await guest.executeJavaScript("document.querySelector('input[type=password]').value"),changedPassword);
    assert.equal(await guest.executeJavaScript("document.querySelector('input[autocomplete=username]').value"),username);
    const result=await dbg.sendCommand('Runtime.evaluate',{
      userGesture:true,returnByValue:true,
      expression:"(()=>{const f=document.querySelector('form'),b=f.querySelector('button');if(!navigator.userActivation.isActive||f.action!==location.origin+'/account'||f.method!=='post'||!f.checkValidity()||b.type!=='submit')return false;f.addEventListener('submit',e=>{console.log('PB_LOGIN_FIXTURE '+JSON.stringify({trusted:e.isTrusted,activated:navigator.userActivation.isActive,submitter:e.submitter===b}));},{capture:true,once:true});f.requestSubmit(b);return true;})()"
    });
    assert.equal(result.exceptionDetails,undefined,'Fixture submission threw');
    assert.equal(result.result?.value,true,'Native form preconditions and user activation');
    await until(()=>guest.getURL()===fixture&&!guest.isLoading(),'login POST navigation');
    await until(()=>trace.some(x=>x.event==='fixture'),'trusted submit event');
    assert.ok(trace.some(x=>x.event==='fixture'&&x.trusted&&x.activated&&x.submitter),'Browser must dispatch a trusted, activated submit event');
    assert.ok(trace.some(x=>x.event==='request'&&x.method==='POST'),'Original form must issue POST');
    assert.ok(trace.some(x=>x.event==='response'&&x.status===200),'Original POST response must succeed');
  }catch(e){
    console.error('Login fixture trace:',JSON.stringify(trace));
    const state=await cmd('snapshot').catch(()=>null);
    console.error('Login navigation state:',JSON.stringify({atAccount:guest.getURL()===fixture,loading:guest.isLoading(),status:state?.status,prompt:!!state?.tools?.prompt,counts:state?.counts}));
    throw e;
  }finally{
    dbg.off('message',onMessage);guest.off('did-fail-load',onFailure);
  }
  console.log('PASS native trusted form submit, activation and original POST response');
  await until(async()=>(await cmd('snapshot')).tools.prompt,'save prompt');
  const prompt=(await cmd('snapshot')).tools.prompt;assert.equal(prompt.update,true);await tool('confirmLogin',prompt.token);await tool('open','source');
  await until(()=>win.webContents.executeJavaScript("document.querySelector('#toolContent pre')?.textContent.includes('ORIGINAL-POST-RESPONSE')"),'original source in UI');
  const original=await tool('list','source');assert.ok(original.text.includes('>ORIGINAL-POST-RESPONSE</p>'));assert.equal(await guest.executeJavaScript("document.getElementById('marker').textContent"),'DOM-CHANGED');
  console.log('PASS history, bookmark rename, origin-bound fill, submitted-login prompt, original POST source as inert text');
  const media=await tool('list','videos');console.log('Detected media:',media.items.map(x=>[x.kind,x.name]));
  for(const [kind,filename] of [['file','movie.mp4'],['range','partial.mp4'],['hls','movie.m3u8'],['dash','movie.mpd'],['protected','locked.mpd'],['encrypted','encrypted.m3u8'],['live','live.m3u8']]){
    const item=media.items.find(x=>x.name===filename);assert.ok(item,filename);
    electron.dialog.showSaveDialog=async()=>({canceled:false,filePath:path.join(out,kind+'.mp4')});
    const id=await tool('download',item.id);
    if(kind==='live'){
      await until(async()=>(await tool('jobs')).some(j=>j.id===id&&j.done>=4),'live segments');
      await tool('finish',id);
    }
    const job=await until(async()=>{const jobs=await tool('jobs');const j=jobs.find(x=>x.id===id);return j&&['error','cancelled','saved'].includes(j.status)?j:null;},'media finish '+kind);
    if(kind==='protected'){assert.equal(job.error,'protected');assert.equal(fs.existsSync(path.join(out,kind+'.mp4')),false);}
    else assert.equal(job.status,'saved',JSON.stringify(job));
    console.log('PASS video',kind,job.bytes,job.status);
  }
  const live=media.items.find(i=>i.name==='live.m3u8');
  const sentinel=path.join(out,'cancel.mp4');fs.writeFileSync(sentinel,'existing destination');
  electron.dialog.showSaveDialog=async()=>({canceled:false,filePath:sentinel});
  const cancel=await tool('download',live.id);
  await until(async()=>(await tool('jobs')).some(j=>j.id===cancel&&j.done>=1),'active cancellable job');
  await tool('cancel',cancel);await until(async()=>(await tool('jobs')).some(j=>j.id===cancel&&j.status==='cancelled'),'cancelled');
  console.log('PASS cancel during a live download');
  await page(origin+'/embed-player');
  const embedded=await until(async()=>(await tool('list','videos')).items.find(i=>i.name==='play.webm'&&i.kind==='file'),'embedded video');
  electron.dialog.showSaveDialog=async()=>({canceled:false,filePath:path.join(out,'embed.webm')});
  const eid=await tool('download',embedded.id);
  const ej=await until(async()=>(await tool('jobs')).find(j=>j.id===eid&&['error','saved'].includes(j.status)),'save embedded video');
  assert.equal(ej.status,'saved',JSON.stringify(ej));console.log('PASS media inside a cross-origin frame');
  for(const kind of ['blob','record']){
    const guest=await page(origin+(kind==='blob'?'/blob':'/player'));
    if(kind==='blob')await until(()=>guest.executeJavaScript("document.querySelector('video').src.startsWith('blob:')"),'create controlled blob');
    if(kind==='record')await guest.executeJavaScript("document.querySelector('video').play().then(()=>true)",true);
    const found=(await tool('list','videos')).items;
    const item=found.find(i=>kind==='blob'?i.kind==='file'&&i.name==='Video':i.kind==='record');assert.ok(item,JSON.stringify(found));
    electron.dialog.showSaveDialog=async()=>({canceled:false,filePath:path.join(out,kind+(kind==='record'?'.webm':'.mp4'))});
    const id=await tool('download',item.id);
    const job=await until(async()=>{const j=(await tool('jobs')).find(v=>v.id===id);return j&&['error','cancelled','saved'].includes(j.status)?j:null;},kind+' completion');
    assert.equal(job.status,'saved',JSON.stringify(job));console.log('PASS video',kind,job.bytes);
  }
  {
    // The form is absent at DOMContentLoaded; a framework-style component
    // mounts it later and replaces the password input on username change.
    const dynamic=await page(origin+'/dynamic-login');
    await until(()=>dynamic.executeJavaScript("document.getElementById('login_name')?.value==="+JSON.stringify(username)+"&&document.getElementById('passwd')?.value==="+JSON.stringify(changedPassword)+"&&document.body.dataset.remounted==='yes'"),'auto-fill delayed nested JS login with remounted password field');
    win.show();win.focus();dynamic.focus();
    await until(()=>win.isFocused()&&dynamic.isFocused(),'dynamic login guest focus');
    assert.equal(await dynamic.executeJavaScript("(()=>{const e=document.getElementById('passwd');e.focus();e.select();return document.activeElement===e})()"),true);
    const temporaryPassword='Synthetic-Dynamic-Password';
    await dynamic.debugger.sendCommand('Input.insertText',{text:temporaryPassword});
    assert.equal(await dynamic.executeJavaScript("document.getElementById('passwd').value"),temporaryPassword);
    const box=await dynamic.executeJavaScript("(()=>{const r=document.getElementById('submit-login').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()");
    await dynamic.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...box});
    await dynamic.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...box});
    await until(()=>dynamic.getURL()===origin+'/dynamic-account','JS login navigates without a form POST');
    const proposed=await until(async()=>(await cmd('snapshot')).tools.prompt,'dynamic login save prompt');
    assert.equal(proposed.origin,origin);assert.equal(proposed.username,username);assert.equal(proposed.update,true);
    await tool('dismissLogin',proposed.token);
    console.log('PASS delayed JavaScript login autofill, remount, trusted click and account-bound save proposal');
  }
  {
    // All values are synthetic. Disable filling only for these capture cases,
    // leaving the real save prompt and native input event checks in place.
    await tool('passwordOption',{key:'autoFill',value:false});
    const account='staged-fixture@example.test',secret='Synthetic-Staged-Password';
    async function typeField(w,id,value){
      win.show();win.focus();w.focus();
      await until(()=>win.isFocused()&&w.isFocused(),'login guest focused');
      assert.equal(await w.executeJavaScript("(()=>{const e=document.getElementById("+JSON.stringify(id)+");e.focus();e.select();return document.activeElement===e})()"),true);
      await w.debugger.sendCommand('Input.insertText',{text:value});
      assert.equal(await w.executeJavaScript("document.getElementById("+JSON.stringify(id)+").value"),value);
    }
    async function next(w){
      const box=await w.executeJavaScript("(()=>{const r=document.getElementById('next').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()");
      await w.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...box});
      await w.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...box});
    }
    const staged=await page(origin+'/staged-signin/identifier');
    await typeField(staged,'identifier',account);await next(staged);
    await until(()=>staged.getURL()===origin+'/staged-signin/password'&&!staged.isLoading(),'staged identifier advances');
    assert.equal((await cmd('snapshot')).tools.prompt,null,'identifier alone is not a credential');
    await typeField(staged,'passwd',secret);await next(staged);
    await until(()=>staged.getURL()===origin+'/staged-signin/done','staged password advances');
    const proposed=await until(async()=>(await cmd('snapshot')).tools.prompt,'staged login save proposal');
    assert.equal(proposed.origin,origin);assert.equal(proposed.username,account);assert.equal(proposed.update,false);
    await tool('dismissLogin',proposed.token);
    const simple=await page(origin+'/simple-card');
    await typeField(simple,'username','simple-fixture');await typeField(simple,'password','Synthetic-Simple-Password');await next(simple);
    await until(()=>simple.getURL()===origin+'/simple-card/done','simple card advances');
    const card=await until(async()=>(await cmd('snapshot')).tools.prompt,'simple card save proposal');
    assert.equal(card.origin,origin);assert.equal(card.username,'simple-fixture');assert.equal(card.update,false);
    await tool('dismissLogin',card.token);
    await tool('passwordOption',{key:'autoFill',value:true});
    console.log('PASS staged sign-in with external Next, account continuity and simple form-free login card');
  }
  const foreign=await page(origin.replace('127.0.0.1','localhost')+'/');
  assert.equal((await cmd('tool.fill',logins[0].id)).ok,false);
  assert.equal(await foreign.executeJavaScript("document.querySelector('input[type=password]').value"),'');
  await tool('lock');assert.equal((await cmd('tool.unlock','wrong master password')).ok,false);
  await cmd('rotate');assert.deepEqual(await tool('list','history'),[]);
}else{
  assert.equal((await cmd('snapshot')).tools.profile,'locked');
  assert.deepEqual((await cmd('snapshot')).tools.homepage,{url:'',auto:false});
  assert.deepEqual(await tool('list','history'),[]);assert.deepEqual((await cmd('address.suggest','Saved test bookmark')).rows,[]);await tool('unlock',master);
  assert.deepEqual((await tool('list','profile')).homepage,{url:origin+'/fresh',auto:true});
  await until(async()=>{const s=await cmd('snapshot');return s.url===origin+'/fresh'&&!s.busy&&webContents.getAllWebContents().some(w=>w.id===s.selected&&w.getURL()===s.url&&!w.isLoading());},'automatic home after unlock');
  assert.equal(await cmd('new'),true);
  await until(async()=>{const s=await cmd('snapshot');return s.url===origin+'/fresh'&&!s.busy&&webContents.getAllWebContents().some(w=>w.id===s.selected&&w.getURL()===s.url&&!w.isLoading());},'automatic new-tab homepage');
  await tool('homepage',{url:'',auto:false});
  assert.equal(await cmd('home'),true);
  await until(()=>win.webContents.executeJavaScript("!document.getElementById('home').hidden && !document.getElementById('personalHome').hidden && document.getElementById('homeFavorites').textContent.includes('Saved test bookmark')"),'local personal home and favorites');
  console.log('PASS encrypted homepage across restart, new tabs and local favorites');
  assert.ok((await tool('list','history')).some(x=>x.url.endsWith('/account')));
  const bookmarks=await tool('list','bookmarks');assert.equal(bookmarks[0].title,'Saved test bookmark');
  assert.ok((await cmd('address.suggest','Saved test bookmark')).rows.some(x=>x.url===origin+'/'&&x.bookmark));
  assert.ok((await cmd('address.suggest',origin+'/account')).rows.some(x=>x.url===origin+'/account'));
  const {logins}=await tool('list','passwords');assert.equal(logins[0].username,username);
  const reopened=await page(origin+'/fresh');
  // A second browser process must be able to fill the newly confirmed password.
  await tool('fill',logins[0].id);
  assert.equal(await reopened.executeJavaScript("document.querySelector('input[type=password]').value"),changedPassword);
  console.log('PASS changed password persisted and fills after browser restart');
  await tool('removeLogin',logins[0].id);await tool('removeBookmark',bookmarks[0].id);await tool('historyClear');
  assert.deepEqual(await tool('list','history'),[]);assert.deepEqual(await tool('list','bookmarks'),[]);
  assert.deepEqual((await cmd('address.suggest',origin)).rows,[]);
  console.log('PASS encrypted profile reopen, lock and deletion');
}
