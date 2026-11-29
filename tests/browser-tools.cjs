const origin=FIXTURE_ORIGIN,out=OUTPUT_DIR,stage=TEST_STAGE;
const fs=require('node:fs'),path=require('node:path'),electron=require('electron');
async function page(url){
  assert.equal(await cmd('go',url),true);
  return until(async()=>{const w=webContents.getAllWebContents().find(x=>x.getURL()===url&&!x.isLoading());
    return w&&(await w.executeJavaScript('document.title'))==='Fixture title'?w:null;},'load '+url);
}
async function tool(k,arg){const r=await cmd('tool.'+k,arg);assert.equal(r.ok,true,'tool '+k+' '+JSON.stringify(r));return r.value;}
const master='Local-only test master',password='Test-Only-Password',username='person-for-test';
if(stage===1){
  const guest=await page(origin+'/');
  assert.equal((await cmd('snapshot')).tools.profile,'none');
  assert.ok((await tool('list','history')).some(r=>r.url===origin+'/'));
  await tool('create',master);await tool('rememberHistory',true);
  await tool('bookmark');let b=(await tool('list','bookmarks'))[0];assert.equal(b.url,origin+'/');
  await tool('renameBookmark',{id:b.id,title:'Saved test bookmark'});
  await tool('saveLogin',{origin,username,password});let {logins}=await tool('list','passwords');
  assert.equal('password' in logins[0],false);
  await tool('fill',logins[0].id);
  assert.equal(await guest.executeJavaScript("document.querySelector('input[type=password]').value"),password);
  // Dispatch real Chromium input to the guest, not a synthetic DOM submit.
  // Native keyboard routing in a WebContentsView varies with CI window focus.
  // The browser's isTrusted/userActivation gates remain active throughout.
  assert.equal((await cmd('snapshot')).panel,false);
  win.show();win.focus();guest.focus();
  const click=async selector=>{
    const point=await guest.executeJavaScript("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,visible:e.contains(document.elementFromPoint(x,y))}})()");
    assert.ok(point.visible,'Login fixture control is visible: '+selector);
    const {x,y}=point;
    await guest.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
    await guest.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});
  };
  await click('input[type=password]');
  await guest.executeJavaScript("document.querySelector('input[type=password]').select()");
  await guest.debugger.sendCommand('Input.insertText',{text:'Test-Only-Changed-Password'});
  assert.equal(await guest.executeJavaScript("document.querySelector('input[type=password]').value"),'Test-Only-Changed-Password');
  await click('form button');
  await until(()=>guest.getURL()===origin+'/account'&&!guest.isLoading(),'login submit (trusted Chromium click)');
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
  const foreign=await page(origin.replace('127.0.0.1','localhost')+'/');
  assert.equal((await cmd('tool.fill',logins[0].id)).ok,false);
  assert.equal(await foreign.executeJavaScript("document.querySelector('input[type=password]').value"),'');
  await tool('lock');assert.equal((await cmd('tool.unlock','wrong master password')).ok,false);
  await cmd('rotate');assert.deepEqual(await tool('list','history'),[]);
}else{
  assert.equal((await cmd('snapshot')).tools.profile,'locked');
  assert.deepEqual(await tool('list','history'),[]);await tool('unlock',master);
  assert.ok((await tool('list','history')).some(x=>x.url.endsWith('/account')));
  const bookmarks=await tool('list','bookmarks');assert.equal(bookmarks[0].title,'Saved test bookmark');
  const {logins}=await tool('list','passwords');assert.equal(logins[0].username,username);
  await tool('removeLogin',logins[0].id);await tool('removeBookmark',bookmarks[0].id);await tool('historyClear');
  assert.deepEqual(await tool('list','history'),[]);assert.deepEqual(await tool('list','bookmarks'),[]);
  console.log('PASS encrypted profile reopen, lock and deletion');
}
