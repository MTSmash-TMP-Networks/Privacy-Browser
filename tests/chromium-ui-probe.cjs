// Test entry injected only in an unsealed temporary development copy.
'use strict';
const {app,BrowserWindow,webContents}=require('electron');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const url=FIXTURE_URL, sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const log=path.join(__dirname,'qa-probe.log');
function report(...args){try{fs.appendFileSync(log,args.map(x=>x instanceof Error?x.stack||x.message:String(x)).join(' ')+'\n','utf8');}catch{}}
const originalError=console.error.bind(console);
console.error=(...args)=>{report(...args);originalError(...args);};
process.on('uncaughtExceptionMonitor',e=>report('Uncaught:',e));
process.on('unhandledRejection',e=>{report('Unhandled rejection:',e);app.exit(1);});
report('Chromium probe entry',process.platform,process.versions.electron);
try{require('./main.cjs');}catch(e){report('Main load failed:',e);app.exit(1);throw e;}
report('Main module loaded');
async function until(fn,label){for(let i=0;i<350;i++){const v=await fn();if(v)return v;await sleep(100);}throw Error('Timeout: '+label);}
(async()=>{
  await app.whenReady();report('Electron ready');
  const win=await until(()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html')&&!w.webContents.isLoading()),'shell');
  report('Browser shell ready');
  const cmd=(a,x=null)=>win.webContents.executeJavaScript('window.browserUI.run('+JSON.stringify(a)+','+JSON.stringify(x)+')');
  await until(async()=>(await cmd('snapshot')).tabs.length,'first tab');
  fs.writeFileSync(path.join(__dirname,'qa-session.txt'),app.getPath('sessionData'));
  assert.equal(await cmd('about'),true);
  const about=await until(()=>BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&/privacy-ui:\/\/shell\/about-(de|en)\.html$/.test(w.webContents.getURL())&&!w.webContents.isLoading()),'branded about dialog');
  const prefs=about.webContents.getLastWebPreferences();
  assert.equal(prefs.sandbox,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.contextIsolation,true);assert.ok(!prefs.preload);
  assert.equal(await about.webContents.executeJavaScript("document.body.innerText.includes('TMP-SYSTEM-SERVICE GmbH') && document.body.innerText.includes('Marek Templin') && document.body.innerText.includes("+JSON.stringify(app.getVersion())+")"),true);
  await until(()=>about.webContents.executeJavaScript("document.querySelector('#brand-icon').naturalWidth===512"),'local branding icon');
  assert.equal(await cmd('about'),true);
  assert.equal(BrowserWindow.getAllWindows().filter(w=>/\/about-(de|en)\.html$/.test(w.webContents.getURL())).length,1);
  await about.webContents.executeJavaScript("document.querySelector('#close-about').click()",true).catch(e=>{if(!about.isDestroyed())throw e;});
  await until(()=>about.isDestroyed(),'about closed');
  console.log('PASS local branded about dialog, version, manufacturer, programmer and sandbox');
  assert.equal(await cmd('go',url),true);
  await until(async()=>(await cmd('snapshot')).url.endsWith('/end'),'form redirect');
  const wc=webContents.getAllWebContents().find(w=>w.getURL().endsWith('/end'));
  assert.equal(wc.getLastWebPreferences().sandbox,true);assert.equal(wc.session.isPersistent(),false);
  console.log('PASS cross-site form redirect');
  await cmd('back');await sleep(180);await cmd('new');assert.equal((await cmd('snapshot')).tabs.length,2);
  assert.equal(await cmd('go',url+'fresh'),true);
  await until(async()=>{const s=await cmd('snapshot');return s.url.endsWith('/fresh')&&!s.busy;},'fresh tab');
  const first=webContents.getAllWebContents().find(w=>w.getURL()===url+'fresh');
  assert.equal(await first.executeJavaScript("localStorage.getItem('cart')"),'lamp');
  await first.executeJavaScript("(()=>{for(let i=0;i<8;i++){const w=new Worker('/worker.js');w.terminate()}return true})()");
  await sleep(300);assert.ok(!first.isDestroyed(),'terminating a short-lived worker must not close its tab');
  console.log('PASS new tab, shared cart and short-lived workers');
  const ua=await first.executeJavaScript('navigator.userAgent');
  assert.match(ua,/Chrome\//);assert.doesNotMatch(ua,/Privacy[- ]?Browser\/|Electron\//i);
  assert.equal(ua,first.session.getUserAgent());
  // Test-only save path override, registered after the real download manager.
  const dest=path.join(__dirname,'qa-file-download.txt');
  first.session.once('will-download',(_e,item,owner)=>{
    assert.equal(owner.id,first.id);item.setSavePath(dest);
  });
  await first.executeJavaScript("(()=>{const a=document.createElement('a');a.href="+JSON.stringify(url+'download-redirect')+";a.textContent='Fixture download';document.body.append(a);a.click();return true})()",true);
  const file=await until(async()=>{const r=await cmd('tool.fileJobs');return r.value?.files.find(f=>f.status==='saved');},'redirected file download');
  assert.equal(file.name,'pb-fixture.txt');assert.equal(fs.readFileSync(dest,'utf8'),'Privacy Browser download fixture\n');
  assert.equal(file.bytes,fs.statSync(dest).size);assert.ok(!('path' in file)&&!('url' in file));
  assert.equal((await cmd('tool.open','downloads')).ok,true);
  await until(()=>win.webContents.executeJavaScript("document.querySelector('[data-download-id]')?.textContent.includes('pb-fixture.txt')"),'download manager UI');
  assert.equal((await cmd('tool.close')).ok,true);
  assert.equal((await cmd('tool.fileControl',{id:file.id,action:'remove'})).ok,true);
  assert.ok(fs.existsSync(dest),'Removing the list entry must not delete the saved file');
  console.log('PASS native file download, cross-origin redirects, download manager and safe list removal');
  const pop=await first.executeJavaScript("new Promise(resolve=>{const t=setTimeout(()=>resolve(false),4000);addEventListener('message',e=>{if(e.data==='payment-complete'){clearTimeout(t);resolve(true)}},{once:true});window.open("+JSON.stringify(url.replace('127.0.0.1','localhost')+'popup')+",'_blank')})",true);
  assert.ok(pop,'payment popup and opener');assert.equal((await cmd('snapshot')).tabs.length,3);
  console.log('PASS payment popup');
  await cmd('rotate');assert.equal((await cmd('snapshot')).tabs.length,1);assert.equal((await cmd('snapshot')).url,'');
  await cmd('go',url+'fresh');await until(()=>webContents.getAllWebContents().some(w=>w.getURL()===url+'fresh'&&!w.isLoading()),'new identity');
  const fresh=webContents.getAllWebContents().find(w=>w.getURL()===url+'fresh');
  assert.equal(await fresh.executeJavaScript("localStorage.getItem('cart')"),null);
  assert.equal((await fresh.session.cookies.get({name:'login'})).length,0);
  console.log('PASS tabs, popup, POST redirect, shared cart, new identity and private storage');
  app.quit();
})().catch(e=>{console.error(e);app.exit(1);});

