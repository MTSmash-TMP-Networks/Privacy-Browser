// Injected only into the unsealed temporary native test application.
'use strict';
const {app,BrowserWindow,webContents}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const directory=path.join(__dirname,'qa-restart-app-data');
fs.mkdirSync(directory,{recursive:true,mode:0o700});
app.setPath('appData',directory);
const phase=Number(fs.readFileSync(path.join(__dirname,'qa-restart-phase.txt'),'utf8'));
const log=path.join(__dirname,'qa-restart.log');
const report=s=>fs.appendFileSync(log,s+'\n','utf8');
const phrase='QA isolated restart passphrase',host='session.example.test',url='https://'+host+'/';
const base={name:'pb_fixture_session',value:'before-quit',domain:host,path:'/',secure:true,httpOnly:true,session:true,expires:-1,sameSite:'Lax',priority:'Medium',sourceScheme:'Secure',sourcePort:443};
process.on('unhandledRejection',e=>{report(String(e.stack||e));app.exit(1);});
require('./main.cjs');
async function until(fn){for(let i=0;i<200;i++){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,100));}throw Error('Restart probe: shell not ready');}
(async()=>{
  await app.whenReady();
  const win=await until(()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()==='privacy-ui://shell/index.html'&&!w.webContents.isLoading()));
  const cmd=(a,x=null)=>win.webContents.executeJavaScript('window.browserUI.run('+JSON.stringify(a)+','+JSON.stringify(x)+')');
  await until(async()=>{const s=await cmd('snapshot');return s.networkGate&&s.protectionPhase==='ready';});
  fs.writeFileSync(path.join(__dirname,'qa-restart-session.txt'),app.getPath('sessionData'));
  const {Profile}=require('./profile.cjs');
  if(phase===0){
    // Seed one eligible trusted HTTPS host without making a network request.
    // The test uses real CDP cookies and the actual production vault/quit code.
    const p=new Profile(path.join(directory,'PrivacyBrowser','Vault'));
    await p.access(phrase,true);
    try{p.change(d=>{d.rememberSessions=true;d.websiteSessions={hosts:[host],cookies:[base]};});}finally{p.lock();}
  }
  assert.equal((await cmd('tool.unlock',phrase)).ok,true);
  const state=await cmd('snapshot');assert.equal(state.tools.profile,'open');assert.equal(state.sessionError,false);
  const wc=webContents.fromId(state.selected);assert.ok(wc.debugger.isAttached());
  const read=async()=>{const {cookies}=await wc.debugger.sendCommand('Network.getAllCookies');return cookies.find(c=>c.name===base.name&&c.domain===host);};
  const expected=['before-quit','after-app-quit','after-window-close'][phase];
  const restored=await read();assert.equal(restored?.value,expected);assert.equal(restored?.session,true);assert.equal(restored?.httpOnly,true);assert.equal(restored?.secure,true);
  if(phase<2){
    const value=phase===0?'after-app-quit':'after-window-close';
    const result=await wc.debugger.sendCommand('Network.setCookie',{url,name:base.name,value,path:'/',secure:true,httpOnly:true,sameSite:'Lax'});
    assert.notEqual(result?.success,false);assert.equal((await read())?.value,value);
    report('PASS restart phase '+phase+': restored real HTTPS cookie, updated immediately before closing');
    // Do not wait for the periodic checkpoint. Multiple native close/quit
    // events must be held until the final encrypted database transaction.
    if(phase===0){app.quit();if(!win.isDestroyed())win.close();app.quit();}
    else{win.close();if(!win.isDestroyed())win.close();app.quit();}
  }else{
    report('PASS native process restart after application quit and window close: encrypted website session restored');
    app.quit();
  }
})().catch(e=>{report(String(e.stack||e));app.exit(1);});
