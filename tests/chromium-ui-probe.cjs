// Test entry injected only in an unsealed temporary development copy.
'use strict';
const {app,BrowserWindow,webContents,clipboard}=require('electron');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
// Native QA must never use the operator's installed vault or local search DB.
const qaData=path.join(__dirname,'qa-app-data');fs.mkdirSync(qaData,{recursive:true,mode:0o700});app.setPath('appData',qaData);
const url=FIXTURE_URL, sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const log=path.join(__dirname,'qa-probe.log');
function report(...args){try{fs.appendFileSync(log,args.map(x=>x instanceof Error?x.stack||x.message:String(x)).join(' ')+'\n','utf8');}catch{}}
const originalLog=console.log.bind(console);
console.log=(...args)=>{report(...args);originalLog(...args);};
const originalError=console.error.bind(console);
console.error=(...args)=>{report(...args);originalError(...args);};
process.on('uncaughtExceptionMonitor',e=>report('Uncaught:',e));
process.on('unhandledRejection',e=>{report('Unhandled rejection:',e);app.exit(1);});
report('Chromium probe entry',process.platform,process.versions.electron);
try{require('./main.cjs');}catch(e){report('Main load failed:',e);app.exit(1);throw e;}
report('Main module loaded');
async function assertDevToolsDisabled(wc,label){
  assert.equal(wc.isDevToolsOpened(),false,label);
  let opened=false;
  const onOpened=()=>{opened=true;};
  wc.on('devtools-opened',onOpened);
  try{
    // getLastWebPreferences does not expose every construction option on
    // every native platform. Test the actual restriction instead.
    try{wc.openDevTools({mode:'detach',activate:false});}catch(error){report('Disabled DevTools request rejected:',label,error.message);}
    await sleep(200);
    assert.equal(opened,false,label+' emitted devtools-opened');
    assert.equal(wc.isDevToolsOpened(),false,label+' opened DevTools');
    assert.ok(!wc.devToolsWebContents,label+' created a developer frontend');
  }finally{
    wc.removeListener('devtools-opened',onOpened);
    if(wc.isDevToolsOpened())wc.closeDevTools();
  }
}
async function until(fn,label){for(let i=0;i<350;i++){const v=await fn();if(v)return v;await sleep(100);}throw Error('Timeout: '+label);}
(async()=>{
  await app.whenReady();report('Electron ready');
  const win=await until(()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html')&&!w.webContents.isLoading()),'shell');
  report('Browser shell ready');
  // Fail immediately if a required internal UI script is absent or blocked.
  assert.equal(await win.webContents.executeJavaScript("typeof window.pbAddress?.init"),'function','Internal address.js must load through the sealed UI protocol');
  const cmd=(a,x=null)=>win.webContents.executeJavaScript('window.browserUI.run('+JSON.stringify(a)+','+JSON.stringify(x)+')');
  await until(async()=>(await cmd('snapshot')).tabs.length,'first tab');
  await until(()=>win.webContents.executeJavaScript("(()=>{const img=document.querySelector('.tmp-home-wordmark'),hero=document.querySelector('.tmp-home-hero'),root=getComputedStyle(document.documentElement);return img?.naturalWidth===1024&&img.naturalHeight===98&&hero.getBoundingClientRect().width>0&&getComputedStyle(hero).backgroundImage.includes('linear-gradient')&&root.getPropertyValue('--bg').trim()===root.getPropertyValue('--tmp-bg').trim()&&getComputedStyle(document.getElementById('caption')).backgroundColor==='rgb(16, 28, 43)'})()"),'TMP shared theme and original home wordmark');
  console.log('PASS TMP Networks unified browser chrome and home theme');
  fs.writeFileSync(path.join(__dirname,'qa-session.txt'),app.getPath('sessionData'));
  assert.equal(await cmd('about'),true);
  const about=await until(()=>BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&/privacy-ui:\/\/shell\/about-(de|en)\.html$/.test(w.webContents.getURL())&&!w.webContents.isLoading()),'branded about dialog');
  const prefs=about.webContents.getLastWebPreferences();
  assert.equal(prefs.sandbox,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.contextIsolation,true);assert.ok(!prefs.preload);
  await assertDevToolsDisabled(about.webContents,'About window');
  assert.equal(await about.webContents.executeJavaScript("document.body.innerText.includes('TMP-SYSTEM-SERVICE GmbH') && document.body.innerText.includes('Marek Templin') && document.body.innerText.includes("+JSON.stringify(app.getVersion())+")"),true);
  await until(()=>about.webContents.executeJavaScript("document.querySelector('#brand-icon').naturalWidth===512 && document.querySelector('.tmp-about-logo').naturalWidth===1024 && !!getComputedStyle(document.documentElement).getPropertyValue('--tmp-bg').trim()"),'local branding icon and shared TMP theme');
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
  const inputPrefix=url+'fr';
  const hints=await cmd('address.suggest',inputPrefix);
  assert.ok(hints.rows.some(r=>r.url===url+'fresh'));
  // A snapshot is authoritative immediately, while chrome rendering is
  // intentionally coalesced. Wait for the real address field and native
  // focus before entering the prefix; a manual click can still interrupt
  // this interactive regression test.
  // Wait for the shell to observe the current history revision before
  // injecting a single edit. No repeated input or skipped assertions.
  const addressState=()=>win.webContents.executeJavaScript("(()=>{const e=document.getElementById('address'),l=document.getElementById('addressSuggestions');return {value:e.value,start:e.selectionStart,end:e.selectionEnd,focus:document.hasFocus()&&document.activeElement===e,hidden:l.hidden,options:l.children.length,panel:!document.getElementById('toolbox').hidden,revision:e.dataset.revision}})()");
  win.focus();win.webContents.focus();
  await win.webContents.executeJavaScript("document.getElementById('address').focus();true");
  await until(async()=>{
    const s=await cmd('snapshot'),a=await addressState();
    if(s.panel||s.busy||a.panel||a.value!==url+'fresh'||a.revision!==String(s.addressRevision))return false;
    if(!win.isFocused()||!win.webContents.isFocused()||!a.focus){win.focus();win.webContents.focus();await win.webContents.executeJavaScript("document.getElementById('address').focus();true");return false;}
    return true;
  },'address shell focused, panel closed and history revision current');
  await win.webContents.executeJavaScript("(()=>{const e=document.getElementById('address');e.focus();e.value="+JSON.stringify(inputPrefix)+";e.setSelectionRange(e.value.length,e.value.length);e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));})()");
  try{
    await until(async()=>{const a=await addressState();return !a.hidden&&a.value===url+'fresh';},'local autocomplete');
  }catch(error){
    const s=await cmd('snapshot'),a=await addressState(),h=await cmd('address.suggest',inputPrefix);
    report('Autocomplete diagnostic:',JSON.stringify({input:a,nativeFocus:win.isFocused(),shellFocus:win.webContents.isFocused(),revision:s.addressRevision,panel:s.panel,busy:s.busy,suggestions:h}));
    throw error;
  }
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('address').selectionStart"),inputPrefix.length);
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('addressSuggestions').querySelectorAll('[role=option]').length>0"),true);
  await win.webContents.executeJavaScript("document.getElementById('address').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))");
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('address').getAttribute('aria-activedescendant')"),'addressOption0');
  await win.webContents.executeJavaScript("document.getElementById('address').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('addressSuggestions').hidden"),true);
  await win.webContents.executeJavaScript("document.getElementById('address').value="+JSON.stringify(url+'fresh'));
  first.focus();
  console.log('PASS history-based address completion, selection and dismissal');
  // The local fixture must be inspectable without any external WHOIS traffic.
  const connection=await cmd('tool.list','whois');
  assert.equal(connection.ok,true);assert.equal(connection.value.local,true);assert.equal(connection.value.ip,'127.0.0.1');
  assert.equal(connection.value.domain,'');assert.equal(connection.value.queryIP,'');
  assert.equal((await cmd('tool.open','whois')).ok,true);
  await until(()=>win.webContents.executeJavaScript("document.getElementById('toolTitle').textContent==='WHOIS / IP' && document.getElementById('toolContent').textContent.includes('127.0.0.1')"),'local WHOIS panel');
  assert.equal((await cmd('tool.whois')).ok,false);
  assert.equal((await cmd('tool.close')).ok,true);
  await until(async()=>!(await cmd('snapshot')).panel&&await win.webContents.executeJavaScript("document.getElementById('toolbox').hidden && !document.body.classList.contains('tmp-tools-open')"),'WHOIS panel closed and rendered');
  console.log('PASS local WHOIS/IP panel without external lookups');
  // Exercise native key events in the guest and the browser shell. Sending a
  // DOM KeyboardEvent alone would not exercise the before-input-event handler.
  {
    const mod=process.platform==='darwin'?'meta':'control';
    async function press(target,keyCode,modifiers=[]){
      await target.sendInputEvent({type:'keyDown',keyCode,modifiers});
      if(!target.isDestroyed())await target.sendInputEvent({type:'keyUp',keyCode,modifiers});
    }
    win.focus();first.focus();
    await until(()=>win.isFocused()&&first.isFocused(),'shortcut guest focus');
    for(const modifiers of [[],['control']]){
      const epoch=(await cmd('snapshot')).analysisEpoch;
      await press(first,'F5',modifiers);
      await until(async()=>{const s=await cmd('snapshot');return s.analysisEpoch>epoch&&s.url===url+'fresh'&&!s.busy&&first.getURL()===s.url&&!first.isLoading();},modifiers.length?'Ctrl+F5 hard reload':'F5 reload');
    }
    await first.executeJavaScript("(()=>{const e=document.createElement('p');e.id='qa-find-text';e.textContent='fixturekeyword first fixturekeyword second';document.body.append(e);return true})()");
    first.focus();await press(first,'F',[mod]);
    await until(async()=>{const s=await cmd('snapshot');return s.find?.open&&!s.panel&&await win.webContents.executeJavaScript("!document.getElementById('findBar').hidden&&document.activeElement?.id==='pageFindInput'");},'Ctrl/Cmd+F visible search bar');
    await win.webContents.executeJavaScript("(()=>{const e=document.getElementById('pageFindInput');e.value='fixturekeyword';e.dispatchEvent(new Event('input',{bubbles:true}));})()");
    const match=await until(async()=>{const s=await cmd('snapshot');return s.find?.matches===2&&!s.find.pending&&s.find.ordinal>0?s.find:false;},'native find results');
    await until(()=>win.webContents.executeJavaScript("document.getElementById('pageFindCount').textContent.endsWith(' / 2')"),'search count visible');
    await press(win.webContents,'F3');
    await until(async()=>{const s=await cmd('snapshot');return s.find?.matches===2&&!s.find.pending&&s.find.ordinal>0&&s.find.ordinal!==match.ordinal;},'F3 next match');
    await press(win.webContents,'Escape');
    await until(async()=>!(await cmd('snapshot')).find?.open&&await win.webContents.executeJavaScript("document.getElementById('findBar').hidden"),'Escape closes find bar');
    await first.executeJavaScript("document.getElementById('qa-find-text')?.remove()");
    // Use an ordinary existing tab for Ctrl+Tab, and return without creating
    // extra tabs before the subsequent original regression tests.
    const original=(await cmd('snapshot')).selected;
    first.focus();await press(first,'Tab',['control']);
    const next=await until(async()=>{const s=await cmd('snapshot');return s.selected!==original?s.selected:false;},'Ctrl+Tab selects next tab');
    const other=webContents.fromId(next);assert.ok(other&&!other.isDestroyed());
    other.focus();await press(other,'Tab',['control','shift']);
    await until(async()=>(await cmd('snapshot')).selected===original,'Ctrl+Shift+Tab selects previous tab');
    const count=(await cmd('snapshot')).tabs.length;
    first.focus();await press(first,'T',[mod]);
    const newId=await until(async()=>{const s=await cmd('snapshot');return s.tabs.length===count+1&&s.selected!==original?s.selected:false;},'Ctrl/Cmd+T new tab');
    const reopenURL=url+'fresh?shortcut=restore';
    assert.equal(await cmd('go',reopenURL),true);
    const extra=webContents.fromId(newId);
    await until(async()=>{const s=await cmd('snapshot');return s.url===reopenURL&&!s.busy&&extra.getURL()===reopenURL&&!extra.isLoading();},'temporary tab for reopen');
    extra.focus();await press(extra,'W',[mod]);
    await until(async()=>{const s=await cmd('snapshot');return s.tabs.length===count&&s.selected===original&&s.canReopen;},'Ctrl/Cmd+W closes tab');
    first.focus();await press(first,'T',[mod,'shift']);
    const restored=await until(async()=>{const s=await cmd('snapshot');return s.tabs.length===count+1&&s.selected!==newId&&s.url===reopenURL&&!s.busy?s.selected:false;},'Ctrl/Cmd+Shift+T reopens tab');
    await cmd('close',restored);await cmd('select',original);
    assert.equal((await cmd('snapshot')).tabs.length,count);
    console.log('PASS native F5 and Ctrl+F5, page find, F3, Escape, tab cycling, new/close/reopen shortcuts');
  }
  {
    const id=first.id,oldSession=first.session,oldURL=first.getURL(),epoch=(await cmd('snapshot')).analysisEpoch;
    const count=(await cmd('snapshot')).tabs.length;
    await first.executeJavaScript("window.qaDetachedMarker='same-live-page';true");
    // Send a real mouse gesture from the selected tab to a point below
    // the tab strip, in the trusted chrome. No renderer-synthetic click.
    win.focus();win.webContents.focus();
    // Closing/reopening tabs changes the authoritative selection before
    // the next coalesced chrome update. Never grab coordinates from a stale
    // active tab (or from a label outside the visible hit-test area).
    const drag=await until(async()=>{
      if(!win.isFocused()||!win.webContents.isFocused()||(await cmd('snapshot')).selected!==id)return false;
      return win.webContents.executeJavaScript("(()=>{const row=document.querySelector('#tabs .tab.active'),label=row?.querySelector('.tabLabel');if(row?.dataset.tabId!=="+JSON.stringify(String(id))+"||!label||document.getElementById('tabs').children.length!=="+JSON.stringify(count)+")return null;const t=label.getBoundingClientRect(),b=document.getElementById('tabbar').getBoundingClientRect(),x=Math.round(t.left+t.width/2),y=Math.round(t.top+t.height/2);if(t.width<=0||t.height<=0||document.elementFromPoint(x,y)?.closest('.tabLabel')!==label)return null;return {x,y,dropY:Math.round(b.bottom+26)}})()");
    },'selected tab shell painted, focused and hit-testable');
    // Capture only gesture metadata, without changing browser behavior.
    await win.webContents.executeJavaScript("(()=>{const events=['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'];const trace=[];const record=e=>{if(trace.length<24)trace.push({type:e.type,button:e.button,buttons:e.buttons,x:e.clientX,y:e.clientY,tab:e.target?.closest?.('.tab')?.dataset.tabId||null})};for(const event of events)document.addEventListener(event,record,true);window.qaEndDrag=()=>{for(const event of events)document.removeEventListener(event,record,true);delete window.qaEndDrag;return trace};return true})()");

    await win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:drag.x,y:drag.y});
    await win.webContents.sendInputEvent({type:'mouseMove',modifiers:['leftButtonDown'],x:drag.x,y:drag.dropY});
    await win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:drag.x,y:drag.dropY});
    let child;
    try{child=await until(()=>BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&w.webContents.getURL()==='privacy-ui://shell/detached.html'),'detached native window');}
    catch(error){console.error('Native tab drag diagnostics:',JSON.stringify(await win.webContents.executeJavaScript("window.qaEndDrag?.()||[]")));throw error;}
    await win.webContents.executeJavaScript("window.qaEndDrag?.();true");
    const dc=(a,x=null)=>child.webContents.executeJavaScript('window.detachedUI.run('+JSON.stringify(a)+','+JSON.stringify(x)+')');
    assert.equal((await dc('snapshot')).url,oldURL);
    await until(()=>child.webContents.executeJavaScript("document.querySelector('.tmp-detached-brand img').naturalWidth===1024 && !!getComputedStyle(document.documentElement).getPropertyValue('--tmp-accent').trim()"),'detached TMP theme and local wordmark');
    assert.equal((await cmd('snapshot')).tabs.length,count-1);
    assert.equal(first.session,oldSession);assert.equal(first.getURL(),oldURL);assert.equal(await first.executeJavaScript('window.qaDetachedMarker'),'same-live-page');
    assert.ok(child.contentView.children.some(v=>v.webContents?.id===id));
    assert.equal(child.webContents.getLastWebPreferences().sandbox,true);
    assert.equal(await dc('tab.detach',id),false,'detached shell has a limited command set');
    // Reattach by the real trusted UI button; the same renderer must survive.
    await child.webContents.executeJavaScript("document.getElementById('reattach').click();true").catch(e=>{if(!child.isDestroyed())throw e;});
    await until(async()=>child.isDestroyed()&&(await cmd('snapshot')).selected===id,'return detached tab');
    assert.equal((await cmd('snapshot')).analysisEpoch,epoch);
    assert.equal((await cmd('snapshot')).tabs.length,count);
    assert.equal(await first.executeJavaScript('window.qaDetachedMarker'),'same-live-page');
    await first.executeJavaScript('delete window.qaDetachedMarker');
    // Also cover direct menu action and closing a secondary window.
    assert.equal(await cmd('new'),true);
    const disposable=(await cmd('snapshot')).selected;
    assert.equal(await cmd('go',url+'fresh?detached=close'),true);
    const dw=webContents.fromId(disposable);
    await until(()=>dw.getURL()===url+'fresh?detached=close'&&!dw.isLoading(),'disposable tab');
    assert.equal(await cmd('tab.detach',disposable),true);
    const closingChild=await until(()=>BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&w.webContents.getURL()==='privacy-ui://shell/detached.html'),'second detached window');
    closingChild.close();
    await until(()=>closingChild.isDestroyed()&&dw.isDestroyed(),'close only detached tab');
    assert.ok(!win.isDestroyed()&&!first.isDestroyed());
    await cmd('select',id);assert.equal((await cmd('snapshot')).tabs.length,count);
    first.focus();
    console.log('PASS native detached window preserves live WebContents, session and navigation on return');
  }
  {
    const id=first.id,session=first.session;
    const initial=url+'spa-reload',route=url+'spa-route?view=login#account';
    assert.equal(await cmd('go',initial),true);
    async function spaState(){
      if(first.isDestroyed())return null;
      try{return await first.executeJavaScript("(()=>{try{return JSON.parse(document.getElementById('state')?.textContent||'')}catch{return null}})()");}catch{return null;}
    }
    const loaded=await until(async()=>{const s=await spaState();return s?.ready&&s.route==='/spa-reload'?s:null;},'initial JavaScript SPA data');
    await win.webContents.executeJavaScript("window.qaTabNode=document.querySelector('.tab.active .tabLabel');true");
    await first.executeJavaScript("history.pushState({},'', '/spa-route?view=login#account');for(let i=0;i<12;i++)history.replaceState({},'', '/spa-route?view=login&step='+i+'#account');history.replaceState({},'', '/spa-route?view=login#account');true");
    await until(async()=>{const s=await cmd('snapshot');return s.url===route&&first.getURL()===route&&!s.busy&&await win.webContents.executeJavaScript("document.getElementById('address').value==="+JSON.stringify(route));},'same-document SPA route in chrome');
    assert.equal(await win.webContents.executeJavaScript("window.qaTabNode===document.querySelector('.tab.active .tabLabel')&&window.qaTabNode.getAttribute('aria-busy')==='false'"),true,'SPA bursts preserve tab nodes and do not invent a navigation spinner');
    await win.webContents.executeJavaScript('delete window.qaTabNode');
    let loads=loaded.n;
    for(const modifiers of [[],['control']]){
      win.focus();first.focus();
      await until(()=>win.isFocused()&&first.isFocused(),'SPA reload guest focus');
      const epoch=(await cmd('snapshot')).analysisEpoch;
      await first.sendInputEvent({type:'keyDown',keyCode:'F5',modifiers});
      await first.sendInputEvent({type:'keyUp',keyCode:'F5',modifiers});
      const rebuilt=await until(async()=>{
        const s=await cmd('snapshot'),page=await spaState();
        return s.analysisEpoch>epoch&&s.url===route&&!s.busy&&first.getURL()===route&&!first.isLoading()&&
          page?.ready&&page.route==='/spa-route?view=login#account'&&page.n>loads?page:null;
      },modifiers.length?'SPA hard reload rebuilds script and XHR':'SPA F5 rebuilds script and XHR');
      assert.equal(first.id,id);assert.equal(first.session,session);loads=rebuilt.n;
    }
    assert.equal(await cmd('go',url+'fresh'),true);
    await until(()=>first.getURL()===url+'fresh'&&!first.isLoading(),'return after SPA fixture');
    console.log('PASS native SPA route, F5 and hard reload rebuild application data without losing session');
  }
  {
    const id=first.id,session=first.session;
    for(const [label,script,target] of [
      ['location.assign',"setTimeout(()=>location.assign('/fresh?js=assign'),50);true",url+'fresh?js=assign'],
      ['location.replace',"setTimeout(()=>location.replace('/fresh?js=replace'),50);true",url+'fresh?js=replace'],
      ['location.href',"Promise.resolve().then(()=>{location.href='/fresh?js=href'});true",url+'fresh?js=href'],
      ['iframe navigation',"(()=>{const f=document.createElement('iframe');f.src='/fresh?js=frame';document.body.append(f);return true})()",url+'fresh?js=href']
    ]){
      await first.executeJavaScript(script);
      if(label==='iframe navigation'){
        await until(()=>first.executeJavaScript("document.querySelector('iframe')?.contentDocument?.readyState==='complete'&&document.querySelector('iframe')?.contentWindow?.location.search==='?js=frame'"),label);
      }
      await until(async()=>{const s=await cmd('snapshot');return s.url===target&&first.getURL()===target&&!s.busy&&!first.isLoading();},label);
      assert.equal(first.id,id);assert.equal(first.session,session);
    }
    assert.equal(await cmd('go',url+'fresh'),true);
    await until(()=>first.getURL()===url+'fresh'&&!first.isLoading(),'return after JS navigation');
    console.log('PASS delayed JavaScript assign, replace, href and child-frame navigation');
  }
  const ua=await first.executeJavaScript('navigator.userAgent');
  assert.match(ua,/Chrome\//);assert.ok(ua.endsWith(' PrivacyBrowser/'+app.getVersion()));assert.doesNotMatch(ua,/Electron\//i);
  assert.equal(ua,first.session.getUserAgent());
  await until(async()=>{const s=await cmd('snapshot');return s.tabs.find(t=>t.id===first.id)?.icon?.startsWith('data:image/');},'site favicon from protected guest');
  await until(()=>win.webContents.executeJavaScript("!!document.querySelector('.tab.active .siteIcon')?.naturalWidth"),'site favicon visible on tab');
  console.log('PASS favicon loaded in guest and displayed in tab');
  {
    // A real slow subresource holds Chromium's native loading state until the
    // loopback fixture is released. No fake UI busy flag or external network.
    const original=first.id,count=(await cmd('snapshot')).tabs.length;
    const release=async key=>{const r=await fetch(url+'loading-release?'+key,{signal:AbortSignal.timeout(3000)});assert.equal(r.status,204);};
    let temp,child,extra;
    try{
      assert.equal(await cmd('new'),true);
      temp=(await cmd('snapshot')).selected;extra=webContents.fromId(temp);
      assert.equal(await cmd('go',url+'loading-fixture?tab'),true);
      const mark='.tab[data-tab-id="'+temp+'"]';
      const busyMark=()=>win.webContents.executeJavaScript("(()=>{const t=document.querySelector("+JSON.stringify(mark)+"),s=t?.querySelector('.tabSpinner');return !!s&&!s.hidden&&s.getBoundingClientRect().width>0&&getComputedStyle(s).animationName===(matchMedia('(prefers-reduced-motion: reduce)').matches?'none':'pb-tab-loading')&&t.querySelector('.tabLabel').getAttribute('aria-busy')==='true'&&t.querySelector('.tabSiteIcon').hidden})()");
      await until(async()=>{const s=await cmd('snapshot');return s.tabs.find(t=>t.id===temp)?.busy&&extra.getURL()===url+'loading-fixture?tab'&&await busyMark();},'visible native foreground loading indicator');
      await win.webContents.executeJavaScript("window.qaLoadingTab=document.querySelector("+JSON.stringify(mark+" .tabLabel")+");true");
      assert.equal(await cmd('select',original),true);
      await until(async()=>{const s=await cmd('snapshot');return s.selected===original&&!s.busy&&s.tabs.find(t=>t.id===temp)?.busy&&await busyMark();},'background tab retains independent loading indicator');
      await release('tab');
      await until(async()=>{const s=await cmd('snapshot');return s.tabs.find(t=>t.id===temp)?.busy===false&&await win.webContents.executeJavaScript("(()=>{const t=document.querySelector("+JSON.stringify(mark)+");return !!t&&t.querySelector('.tabSpinner').hidden&&!t.querySelector('.tabSiteIcon').hidden&&!!t.querySelector('.siteIcon')?.naturalWidth&&t.querySelector('.tabLabel')===window.qaLoadingTab})()");},'favicon returns after real load; same tab node');
      await win.webContents.executeJavaScript('delete window.qaLoadingTab');
      assert.equal(await cmd('tab.detach',temp),true);
      child=await until(()=>BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&w.webContents.getURL()==='privacy-ui://shell/detached.html'),'loading indicator detached window');
      const dc=(a,x=null)=>child.webContents.executeJavaScript('window.detachedUI.run('+JSON.stringify(a)+','+JSON.stringify(x)+')');
      assert.equal(await dc('go',url+'loading-fixture?detached'),true);
      await until(async()=>{const s=await dc('snapshot');return s.busy&&extra.getURL()===url+'loading-fixture?detached'&&await child.webContents.executeJavaScript("(()=>{const e=document.getElementById('loadSpinner');return !e.hidden&&e.getBoundingClientRect().width>0})()");},'detached native loading indicator');
      assert.equal(await dc('stop'),true);
      await release('detached');
      await until(async()=>!(await dc('snapshot')).busy&&await child.webContents.executeJavaScript("document.getElementById('loadSpinner').hidden"),'detached indicator clears on stop');
      child.close();await until(()=>child.isDestroyed()&&extra.isDestroyed(),'close loading fixture window');
      await cmd('select',original);
      assert.equal((await cmd('snapshot')).tabs.length,count);
      console.log('PASS real foreground/background tab loading indicators, favicon restore, stable nodes, detached stop');
    }finally{
      for(const key of ['tab','detached'])await release(key).catch(()=>{});
      if(child&&!child.isDestroyed())child.close();
      else if(temp&&extra&&!extra.isDestroyed())await cmd('close',temp).catch(()=>{});
    }
  }
  // A loopback fixture is a secure context. Use native mouse events, not
  // a synthetic DOM click or a privileged JS gesture bypass.
  win.focus();first.focus();
  await until(()=>win.isFocused()&&first.isFocused(),'clipboard foreground focus');
  const clickPoint=await first.executeJavaScript("(()=>{const b=document.createElement('button');b.id='qa-copy';b.textContent='Copy fixture';b.style.cssText='position:fixed;left:16px;top:16px;z-index:2147483647;width:160px;height:40px';b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText('Privacy Browser clipboard fixture');b.dataset.result='ok'}catch(e){b.dataset.result=e.name}});document.body.append(b);const r=b.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
  const previousClipboard=await clipboard.readText();
  try{
    await clipboard.writeText('fixture sentinel');
    assert.equal(await first.executeJavaScript("navigator.clipboard.readText().then(()=>false,()=>true)"),true);
    assert.equal(await first.executeJavaScript("navigator.clipboard.writeText('not authorized').then(()=>false,()=>true)"),true);
    first.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...clickPoint});
    first.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...clickPoint});
    await until(()=>first.executeJavaScript("document.querySelector('#qa-copy').dataset.result"),'native copy button');
    assert.equal(await first.executeJavaScript("document.querySelector('#qa-copy').dataset.result"),'ok');
    assert.equal(await clipboard.readText(),'Privacy Browser clipboard fixture');
    assert.equal(await first.executeJavaScript("navigator.clipboard.readText().then(()=>false,()=>true)"),true);
    await sleep(2600);
    assert.equal(await first.executeJavaScript("navigator.clipboard.writeText('late overwrite').then(()=>false,()=>true)"),true);
    assert.equal(await clipboard.readText(),'Privacy Browser clipboard fixture');
  }finally{
    await clipboard.writeText(previousClipboard);
    await first.executeJavaScript("document.querySelector('#qa-copy')?.remove()");
  }
  console.log('PASS native copy button writes system clipboard; programmatic read and unattended write denied');
  // Exercise an actual Chromium pointer lock, not a simulated DOM flag.
  // The same HTML API is used by FPS games and interactive 3D canvases.
  win.focus();first.focus();
  await until(()=>win.isFocused()&&first.isFocused(),'pointer lock foreground focus');
  const lockPoint=await first.executeJavaScript("(()=>{const c=document.createElement('canvas');c.id='qa-game';c.width=180;c.height=100;c.style.cssText='position:fixed;left:16px;top:16px;z-index:2147483647;width:180px;height:100px;background:#224';document.body.append(c);c.addEventListener('click',()=>{c.dataset.result='pending';try{Promise.resolve(c.requestPointerLock()).catch(e=>{c.dataset.result=e.name})}catch(e){c.dataset.result=e.name}});document.addEventListener('pointerlockchange',()=>{c.dataset.result=document.pointerLockElement===c?'locked':'unlocked'});document.addEventListener('pointerlockerror',()=>{c.dataset.result='error'});const r=c.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
  try{
    // Do not request pointer lock using the privileged userGesture argument.
    first.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...lockPoint});
    first.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...lockPoint});
    const result=await until(()=>first.executeJavaScript("(()=>{const r=document.querySelector('#qa-game').dataset.result;return r&&r!=='pending'?r:''})()"),'game pointer lock');
    assert.equal(result,'locked');
    assert.equal(await first.executeJavaScript("document.pointerLockElement===document.querySelector('#qa-game')"),true);
    first.sendInputEvent({type:'keyDown',keyCode:'Escape'});
    first.sendInputEvent({type:'keyUp',keyCode:'Escape'});
    await until(()=>first.executeJavaScript('document.pointerLockElement===null'),'Escape releases pointer lock');
  }finally{
    await first.executeJavaScript("if(document.pointerLockElement)document.exitPointerLock();document.querySelector('#qa-game')?.remove()");
  }
  console.log('PASS native game canvas pointer lock and Escape release');
  // Save actual embedded/visible graphics without reading or changing the
  // system clipboard. Only the dialog path is supplied by the test.
  {
    const {inspectVisual,saveImage,kind}=require('./image-save.cjs');
    const temp=fs.mkdtempSync(path.join(app.getPath('temp'),'pb-images-'));
    const imagePage=first.getURL();
    const active=()=>!first.isDestroyed()&&first.getURL()===imagePage;
    try{
      const fixture=await first.executeJavaScript("(async()=>{const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d'),img=ctx.createImageData(128,128);let n=123456;for(let i=0;i<img.data.length;i+=4){n=(Math.imul(n,1664525)+1013904223)|0;img.data[i]=n>>>24;img.data[i+1]=n>>>16;img.data[i+2]=n>>>8;img.data[i+3]=255}ctx.putImageData(img,0,0);const data=c.toDataURL('image/png'),e=new Image();e.id='qa-save-image';e.style.cssText='position:fixed;left:16px;top:16px;width:128px;height:128px;z-index:2147483647';document.body.append(e);e.src=data;await e.decode();const r=e.getBoundingClientRect();return {data,x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
      assert.ok(fixture.data.length>8192,'large inline image fixture');
      const params={mediaType:'image',srcURL:fixture.data,pageURL:imagePage,frameURL:imagePage,x:fixture.x,y:fixture.y,hasImageContents:true};
      const visual=await inspectVisual(first,params,active);
      assert.equal(visual?.type,'image');
      const file=path.join(temp,'original.png'),dialog={showSaveDialog:async()=>({filePath:file,canceled:false}),showMessageBox:async()=>({response:1})};
      // Electron's clipboard API can be asynchronous. Compare resolved text.
      const oldClipboard=await clipboard.readText();
      assert.equal(await saveImage({wc:first,params,visual,dialog,current:active,de:true}),true);
      assert.deepEqual(fs.readFileSync(file),Buffer.from(fixture.data.split(',')[1],'base64'));
      assert.equal(await clipboard.readText(),oldClipboard,'image export must not change clipboard text');
      const blob=await first.executeJavaScript("(async()=>{const e=document.getElementById('qa-save-image'),binary=atob(e.src.split(',')[1]),bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0)),u=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));e.src=u;await e.decode();return u})()");
      const blobParams={...params,srcURL:blob};
      const blobVisual=await inspectVisual(first,blobParams,active);
      assert.equal(blobVisual?.type,'image');
      const blobFile=path.join(temp,'blob.png');dialog.showSaveDialog=async()=>({filePath:blobFile,canceled:false});
      assert.equal(await saveImage({wc:first,params:blobParams,visual:blobVisual,dialog,current:active,de:true,originalURL:blob}),true);
      assert.deepEqual(fs.readFileSync(blobFile),Buffer.from(fixture.data.split(',')[1],'base64'));
      assert.equal(await clipboard.readText(),oldClipboard,'blob export must not change clipboard text');
      await first.executeJavaScript("URL.revokeObjectURL("+JSON.stringify(blob)+")");
      await first.executeJavaScript("document.getElementById('qa-save-image').remove();const qaCanvas=document.createElement('canvas');qaCanvas.id='qa-save-canvas';qaCanvas.width=128;qaCanvas.height=96;qaCanvas.style.cssText='position:fixed;left:16px;top:16px;width:128px;height:96px;z-index:2147483647';qaCanvas.getContext('2d').fillStyle='#37a6c8';qaCanvas.getContext('2d').fillRect(0,0,128,96);document.body.append(qaCanvas);true");
      const canvasParams={mediaType:'canvas',pageURL:imagePage,frameURL:imagePage,x:64,y:64};
      const canvas=await inspectVisual(first,canvasParams,active);
      assert.equal(canvas?.type,'canvas');
      const visibleFile=path.join(temp,'canvas.png');dialog.showSaveDialog=async()=>({filePath:visibleFile,canceled:false});
      assert.equal(await saveImage({wc:first,params:canvasParams,visual:canvas,dialog,current:active,de:true,visibleOnly:true}),true);
      assert.equal(kind(fs.readFileSync(visibleFile)),'png');
      assert.ok(fs.statSync(visibleFile).size>24);
      assert.equal(await clipboard.readText(),oldClipboard,'visible PNG export must not change clipboard text');
    }finally{
      if(active())await first.executeJavaScript("document.querySelector('#qa-save-image')?.remove();document.querySelector('#qa-save-canvas')?.remove()");
      fs.rmSync(temp,{recursive:true,force:true});
    }
    console.log('PASS original large embedded image and rendered canvas PNG save');
  }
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
  const styled=await win.webContents.executeJavaScript("(()=>{const r=document.querySelector('.download-row');return !!r && r.dataset.status==='saved' && !!r.querySelector('.tmp-file-icon svg') && !!r.querySelector('.tmp-file-state svg') && !!document.querySelector('.tmp-toolbrand') && document.body.classList.contains('tmp-tools-open') && getComputedStyle(r).display==='grid' && parseFloat(getComputedStyle(r).borderTopLeftRadius)>=10 && [...document.querySelectorAll('.toolnav button')].every(n=>!!n.querySelector('svg'));})()");
  assert.equal(styled,true,'TMP branded download cards and navigation');
  await until(()=>win.webContents.executeJavaScript("(()=>{const img=document.querySelector('.tmp-toolbrand img.tmp-brand-logo');if(!img||!img.complete||img.naturalWidth!==1024||img.naturalHeight!==98||img.src!=='privacy-ui://shell/tmp-networks-logo.png')return false;const rect=img.getBoundingClientRect();return rect.width>0&&rect.height>0&&Math.abs(rect.width/rect.height-1024/98)<0.05&&!document.querySelector('.tmp-brandname,.tmp-brand-o');})()"),'local original TMP Networks logo visible with correct aspect ratio');
  console.log('PASS TMP branded library, original local wordmark, SVG icons and download card styles');
  assert.equal((await cmd('tool.close')).ok,true);
  assert.equal((await cmd('tool.fileControl',{id:file.id,action:'remove'})).ok,true);
  assert.ok(fs.existsSync(dest),'Removing the list entry must not delete the saved file');
  console.log('PASS native file download, cross-origin redirects, download manager and safe list removal');
  // Reproduce the previously untested combination: native popup followed
  // by multi-host redirect and attachment, without committing a document.
  const popupDest=path.join(__dirname,'qa-popup-download.txt');
  const onFixturePopup=(_event,contents)=>{
    if(contents.id===win.webContents.id)return;
    report('Fixture new webContents',contents.id,contents.getType());
    contents.on('did-start-loading',()=>report('Fixture popup loading',contents.id));
    contents.on('did-stop-loading',()=>report('Fixture popup stopped',contents.id));
    contents.on('did-fail-load',(_e,code,_description,_url,mainFrame)=>{if(mainFrame)report('Fixture popup main-frame error',contents.id,code);});
    contents.once('destroyed',()=>report('Fixture popup destroyed'));
  };
  app.on('web-contents-created',onFixturePopup);
  let popupOwner=0;
  first.session.once('will-download',(_event,item,owner)=>{
    popupOwner=owner?.id||0;item.setSavePath(popupDest);
  });
  await first.executeJavaScript("(()=>{window.open("+JSON.stringify(url+'download-redirect')+",'_blank');return true})()",true);
  let popupFile;
  try{
    popupFile=await until(async()=>{const r=await cmd('tool.fileJobs');return r.value?.files.find(f=>f.status==='saved');},'popup attachment');
  }catch(e){
    const snap=await cmd('snapshot'),jobs=await cmd('tool.fileJobs');
    report('Popup timeout diagnostic',JSON.stringify({tabCount:snap.tabs.length,busy:snap.busy,status:snap.status,issue:snap.downloadIssue,downloadStates:jobs.value?.files.map(f=>({status:f.status,bytes:f.bytes,total:f.total}))}));
    throw e;
  }finally{app.removeListener('web-contents-created',onFixturePopup);}
  assert.ok(popupOwner&&popupOwner!==first.id);
  assert.equal(fs.readFileSync(popupDest,'utf8'),'Privacy Browser download fixture\n');
  assert.equal(popupFile.name,'pb-fixture.txt');
  assert.equal((await cmd('snapshot')).tabs.length,3);
  assert.equal((await cmd('tool.fileControl',{id:popupFile.id,action:'remove'})).ok,true);
  assert.equal(await cmd('close',popupOwner),true);
  assert.equal((await cmd('snapshot')).selected,first.id);
  console.log('PASS native popup, multi-host redirect, attachment download and tab ownership');
  // First navigation only: no reload, cached visit or provider-specific rule.
  assert.equal(await cmd('go',url+'verify-start'),true);
  await until(async()=>first.getURL()===url+'verify-start'&&!first.isLoading()&&await first.executeJavaScript("!!document.querySelector('#verify')"),'verify source');
  await first.executeJavaScript("document.querySelector('#verify').click()",true);
  const verifyURL=url.replace('127.0.0.1','localhost')+'verify-doc';
  let verify;
  try{
    verify=await until(async()=>{
      const tab=webContents.getAllWebContents().find(x=>x.getURL()===verifyURL&&!x.isLoading());
      return tab&&await tab.executeJavaScript("document.title==='Verify guide'&&document.documentElement.dataset.ready==='yes'&&!!document.querySelector('h1')&&getComputedStyle(document.querySelector('h1')).getPropertyValue('--verify-loaded').trim()==='yes'")?tab:null;
    },'first external Verify navigation with noopener and COOP');
  }catch(e){
    const snap=await cmd('snapshot');
    const views=webContents.getAllWebContents().filter(x=>x.id!==win.webContents.id).map(x=>({id:x.id,url:x.getURL(),loading:x.isLoading()}));
    report('Verify timeout diagnostic',JSON.stringify({selected:snap.selected,status:snap.status,busy:snap.busy,issue:snap.downloadIssue,phase:snap.protectionPhase,networkGate:snap.networkGate,tabs:snap.tabs.map(t=>({id:t.id,url:t.url})),views}));
    throw e;
  }
  assert.equal((await cmd('snapshot')).selected,verify.id);
  await until(async()=>{const s=await cmd('snapshot');return s.protectionPhase==='ready'&&s.networkGate;},'Verify tab privacy setup finished');
  assert.equal((await cmd('snapshot')).tabs.length,3);
  assert.equal(verify.getLastWebPreferences().sandbox,true);
  assert.equal(verify.session,first.session);
  assert.equal(await verify.executeJavaScript("window.opener===null"),true);
  assert.equal(await verify.executeJavaScript("navigator.hardwareConcurrency"),await first.executeJavaScript("navigator.hardwareConcurrency"));
  assert.equal(await cmd('close',verify.id),true);
  assert.equal((await cmd('snapshot')).selected,first.id);
  console.log('PASS first external Verify link, noopener, redirect, COOP, CSS and privacy settings');
  // Native independent attachment link, with no opener or referrer.
  const independentDest=path.join(__dirname,'qa-independent-download.txt');
  let independentOwner=0;
  first.session.once('will-download',(_event,item,owner)=>{
    independentOwner=owner?.id||0;item.setSavePath(independentDest);
  });
  await first.executeJavaScript("document.querySelector('#verify-download').click()",true);
  const independentFile=await until(async()=>{const r=await cmd('tool.fileJobs');return r.value?.files.find(f=>f.status==='saved');},'independent noopener attachment');
  assert.ok(independentOwner&&independentOwner!==first.id);
  assert.equal(fs.readFileSync(independentDest,'utf8'),'Privacy Browser download fixture\n');
  assert.equal(independentFile.name,'pb-fixture.txt');
  assert.equal((await cmd('snapshot')).tabs.length,3);
  assert.equal((await cmd('tool.fileControl',{id:independentFile.id,action:'remove'})).ok,true);
  assert.equal(await cmd('close',independentOwner),true);
  assert.equal((await cmd('snapshot')).selected,first.id);
  console.log('PASS independent noopener/noreferrer link and attachment');
  assert.equal(await cmd('go',url+'html-analysis'),true);
  await until(async()=>{const s=await cmd('snapshot');return s.url===url+'html-analysis'&&!s.busy&&first.getURL()===s.url&&!first.isLoading();},'HTML fixture');
  assert.equal((await cmd('tool.open','analysis')).ok,true);
  const analysis=(await cmd('tool.analyze','main > .match')).value;
  assert.equal(analysis.title,'HTML fixture');assert.equal(analysis.lang,'de');
  assert.equal(analysis.matchCount,1);assert.equal(analysis.counts.passwords,1);
  assert.equal(analysis.counts.missingAlt,1);assert.equal(analysis.headings[0].text,'Fixture heading');
  assert.ok(analysis.links.includes(url+'link'));
  assert.ok(!JSON.stringify(analysis).includes('omit-me'));
  assert.equal((await cmd('tool.analyze','a:has(*)')).ok,false);
  await until(()=>win.webContents.executeJavaScript("document.querySelector('.analysis-report')?.textContent.includes('Fixture heading')"),'HTML inspector UI');
  assert.equal((await cmd('tool.close')).ok,true);
  assert.equal(await cmd('go',url+'fresh'),true);
  await until(()=>first.getURL()===url+'fresh'&&!first.isLoading(),'restore shop tab');
  console.log('PASS local HTML analysis, selector, form count, secret omission and UI');
  // Exercise an actual PDF response (no .pdf suffix), using the packaged
  // Chromium PDF viewer rather than treating successful HTTP as rendering.
  {
    const {PDF_INDEX}=require('./pdf-viewer.cjs');
    const pdfURL=url+'pdf-document';
    const frames=()=>first.mainFrame.framesInSubtree;
    const diagnostics=[];
    const onMessage=(_event,method,d)=>{
      if(diagnostics.length>=80)return;
      if(method==='Page.frameNavigated')diagnostics.push({method,url:d.frame?.url});
      if(method==='Network.loadingFailed')diagnostics.push({method,error:d.errorText,blocked:d.blockedReason});
      if(method==='Target.attachedToTarget')diagnostics.push({method,type:d.targetInfo?.type,url:d.targetInfo?.url});
    };
    first.debugger.on('message',onMessage);
    try{
      assert.equal(await cmd('go',pdfURL),true);
      const viewer=await until(()=>{try{return frames().find(f=>f.url===PDF_INDEX);}catch{return null;}},'native PDF viewer frame');
      const loaded=await until(async()=>{
        try{return await viewer.executeJavaScript("(()=>{const v=document.querySelector('pdf-viewer');if(!v)return false;return typeof v.getLoadSucceededForTesting==='function'?v.getLoadSucceededForTesting()===true:v.loadState_==='success'})()");}catch{return false;}
      },'native PDF document rendered');
      assert.equal(loaded,true);
      assert.equal(first.getURL(),pdfURL,'PDF retains original address');
      assert.equal((await cmd('snapshot')).url,pdfURL);
      assert.equal(await cmd('go',url+'fresh'),true);
      await until(()=>first.getURL()===url+'fresh'&&!first.isLoading(),'return after PDF');
      assert.ok(!frames().some(f=>f.url===PDF_INDEX));
      // Content-Disposition: attachment still uses the normal save flow.
      const attachmentURL=url+'pdf-attachment',dest=path.join(__dirname,'qa-fixture-attachment.pdf');
      const onDownload=(_e,item,owner)=>{
        if(item.getURL()===attachmentURL&&owner?.id===first.id)item.setSavePath(dest);
      };
      first.session.on('will-download',onDownload);
      try{
        assert.equal(await cmd('go',attachmentURL),true);
        const saved=await until(async()=>{
          const r=await cmd('tool.fileJobs');return r.value?.files.find(f=>f.name==='fixture.pdf'&&f.status==='saved')||false;
        },'explicit PDF attachment download');
        assert.equal(fs.readFileSync(dest).subarray(0,8).toString('ascii'),'%PDF-1.4');
        assert.ok(!frames().some(f=>f.url===PDF_INDEX));
        assert.equal((await cmd('tool.fileControl',{id:saved.id,action:'remove'})).ok,true);
      }finally{first.session.off('will-download',onDownload);fs.rmSync(dest,{force:true});}
      assert.equal(await cmd('go',url+'fresh'),true);
      await until(async()=>{const s=await cmd('snapshot');return s.url===url+'fresh'&&!s.busy&&first.getURL()===s.url&&!first.isLoading();},'return after PDF attachment');
    }catch(e){console.error('PDF viewer diagnostics:',JSON.stringify(diagnostics));throw e;}
    finally{first.debugger.off('message',onMessage);}
    console.log('PASS built-in PDF viewer renders inline PDF and retains original address');
  }
  // Exercise the real isolated-world collector and sender against a local
  // gallery with replaced DOM nodes. The receiver is a test-only in-memory
  // transport; no request is sent to the real TMP indexer.
  await cmd('go',url+'scraper-collection');
  await until(async()=>first.getURL()===url+'scraper-collection'&&!first.isLoading()&&await first.executeJavaScript("!!document.querySelector('#photo')"),'gallery fixture');
  const {Scraper}=require('./integrations/tmp-scraper/sender.cjs'), galleryTab={contents:first,busy:false,scrapeEpoch:0}, galleryGroup={live:true}, payloads=[];
  const gallery=new Scraper({current:()=>galleryTab,group:()=>galleryGroup,send:()=>{}},{probe:async()=>true,available:()=>true,post:async body=>{payloads.push(JSON.parse(body));return 201;},reset:()=>{}});
  try{
    assert.equal(gallery.startCollection(galleryTab),true);
    await until(()=>gallery.summary().collected===1,'initial gallery image');
    // Several images appear and disappear within a single observation window.
    // Schedule changes before starting the isolated-world observation, so the
    // real renderer, not a mock collector, exercises the mutation path.
    clearTimeout(gallery.collectionTimer);
    await first.executeJavaScript(`setTimeout(()=>{document.querySelector('#photo').outerHTML='<img id=photo src=/photo-b.gif><div id=bg style="background-image:url(/photo-bg.gif)"></div>'},120);
      setTimeout(()=>{document.querySelector('#bg').remove();document.querySelector('#photo').outerHTML='<img id=photo src=/photo-c-small.gif srcset="/photo-c-small.gif 1x, /photo-c-large.gif 2x">'},250);
      setTimeout(()=>{document.querySelector('#photo').outerHTML='<img id=photo src=/photo-d.gif>'},380);true`);
    await gallery.captureCollection(galleryTab);
    await until(()=>gallery.summary().collected>=5,'rapid gallery images and CSS background');
    assert.equal(payloads.length,0);
    assert.equal(await gallery.send(galleryTab,false,true,true),true);
    assert.equal(gallery.summary().visual,true);
    assert.deepEqual(Object.keys(payloads[0]).sort(),['html_content','image_urls','text_content','url','video_urls']);
    assert.deepEqual(payloads[0].image_urls.slice().sort(),['photo-a.gif','photo-b.gif','photo-bg.gif','photo-c-large.gif','photo-d.gif'].map(p=>url+p).sort());
    assert.ok(!JSON.stringify(payloads[0]).includes('omit-secret'));
    assert.ok(!payloads[0].html_content.includes('photo-a.gif'));
    const {LocalSearch}=require('./integrations/tmp-scraper/local-search.cjs');
    const localDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pb-local-search-probe-'));
    const local=new LocalSearch(localDir);
    try{
      gallery.host.local=local;
      const before=payloads.length;
      assert.equal(await gallery.send(galleryTab,false,false,false,'local'),true);
      assert.equal(payloads.length,before,'local index must never send to server');
      assert.equal(gallery.summary().destination,'local');
      const result=await local.request('search',{query:'',kind:'web'});
      assert.equal(result.rows.length,1);assert.equal(result.rows[0].url,url+'scraper-collection');
      assert.ok((await local.request('stats')).images>0);
      assert.equal((await local.request('stats')).published,0);
      console.log('PASS native local scraper capture, SQLite FTS5 worker and no server transfer');
      const {OfflineViewer}=require('./integrations/tmp-scraper/offline-viewer.cjs');
      const viewer=new OfflineViewer();
      let networkHits=0;
      const probeServer=require('node:http').createServer((_req,res)=>{networkHits++;res.end('unexpected network request');});
      await new Promise((resolve,reject)=>{probeServer.once('error',reject);probeServer.listen(0,'127.0.0.1',resolve);});
      const probeURL='http://127.0.0.1:'+probeServer.address().port+'/offline-probe';
      try{
        // Re-open the actual stored snapshot, without handing HTML to the
        // trusted shell, and use CDP only in this test to inspect its DOM.
        assert.equal(await gallery.send(galleryTab,false,true,false,'local'),true);
        assert.equal(payloads.length,before,'visual local capture must never send to server');
        assert.equal(gallery.summary().visual,true);
        const html=await local.request('archiveHTML',result.rows[0].id);
        assert.ok(html.includes('<style')&&html.includes('Content-Security-Policy'));
        assert.equal(await viewer.open(html,{parent:win}),true);
        assert.ok(viewer.record.url.startsWith('privacy-archive://snapshot/'));
        assert.notEqual(viewer.record.window.webContents.session,win.webContents.session);
        viewer.close();
        // Adversarial stored fixture: styles and embedded pixels must render,
        // but no script, external image, nested page or privileged IPC.
        const hostile='<html><head><style>#offline-title{color:rgb(8,112,166)} #offline-title{background-image:url('+probeURL+')}</style></head><body><h1 id="offline-title">Offline fixture</h1><img id="embedded" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"><img src="'+probeURL+'"><iframe src="'+probeURL+'"></iframe><script>document.body.id="script-executed";fetch("'+probeURL+'")</script></body></html>';
        const saved=await local.request('ingest',{payload:{url:'https://public.example.org/offline-test',html_content:hostile,text_content:'Offline fixture',image_urls:[],video_urls:[]},title:'Offline fixture'});
        assert.equal(await viewer.open(await local.request('archiveHTML',saved.id),{parent:win}),true);
        const offline=viewer.record.window.webContents,prefs=offline.getLastWebPreferences();
        assert.equal(prefs.sandbox,true);assert.equal(prefs.contextIsolation,true);assert.equal(prefs.nodeIntegration,false);assert.ok(!prefs.preload);
        offline.debugger.attach('1.3');
        try{
          await offline.debugger.sendCommand('DOM.enable');
          await offline.debugger.sendCommand('CSS.enable');
          const {root}=await offline.debugger.sendCommand('DOM.getDocument');
          const find=async selector=>(await offline.debugger.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector})).nodeId;
          const heading=await find('#offline-title'),pixel=await find('#embedded');
          assert.ok(heading&&pixel);
          const {computedStyle}=await offline.debugger.sendCommand('CSS.getComputedStyleForNode',{nodeId:heading});
          assert.equal(computedStyle.find(x=>x.name==='color').value,'rgb(8, 112, 166)');
          const {model}=await offline.debugger.sendCommand('DOM.getBoxModel',{nodeId:pixel});
          assert.equal(model.width,1);assert.equal(model.height,1);
          assert.equal(await find('#script-executed'),0);
          await assert.rejects(offline.session.fetch(probeURL));
          assert.equal(networkHits,0,'offline viewer must not contact a network destination');
        }finally{if(offline.debugger.isAttached())offline.debugger.detach();}
        console.log('PASS offline HTML archive rendering, embedded image, stored CSS and network isolation');
        viewer.close();
        // Exercise the HTTP response in an ordinary script-enabled Chromium
        // window, not the internal offline viewer. Permit the probe URL in
        // this test session so a missing archive CSP would be observable.
        const reviewed=await local.request('detail',saved.id);
        await local.request('publish',{id:saved.id,updated:reviewed.updated});
        await local.request('publishArchive',{id:saved.id,updated:reviewed.updated});
        const externalBase=await local.request('start',{host:'127.0.0.1',port:0});
        const shared=(await local.request('search',{query:'Offline fixture'})).rows.find(x=>x.id===saved.id);
        assert.equal(shared.archivePublished,1);
        const {session}=require('electron'),{partition,seal}=require('./network.cjs');
        const externalSession=session.fromPartition(partition(),{cache:false});
        seal(externalSession);
        await externalSession.setProxy({mode:'direct'});
        const listing=await (await externalSession.fetch(externalBase+'api/search?q=Offline')).json();
        const token=listing.rows.find(x=>x.id===saved.id).offline;
        const externalURL=externalBase+'offline/'+token;
        externalSession.webRequest.onBeforeRequest({urls:['<all_urls>']},(d,cb)=>cb({cancel:!(d.url===externalURL||d.url===probeURL||d.url.startsWith('data:image/'))}));
        const external=new BrowserWindow({show:false,webPreferences:{session:externalSession,sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:true}});
        try{
          await external.loadURL(externalURL);
          const wc=external.webContents;
          wc.debugger.attach('1.3');
          try{
            await wc.debugger.sendCommand('DOM.enable');await wc.debugger.sendCommand('CSS.enable');
            const {root}=await wc.debugger.sendCommand('DOM.getDocument');
            const find=async selector=>(await wc.debugger.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector})).nodeId;
            const heading=await find('#offline-title'),pixel=await find('#embedded');
            assert.ok(heading&&pixel);
            const {computedStyle}=await wc.debugger.sendCommand('CSS.getComputedStyleForNode',{nodeId:heading});
            assert.equal(computedStyle.find(x=>x.name==='color').value,'rgb(8, 112, 166)');
            const {model}=await wc.debugger.sendCommand('DOM.getBoxModel',{nodeId:pixel});
            assert.equal(model.width,1);assert.equal(model.height,1);
            assert.equal(await find('#script-executed'),0);
            assert.equal(networkHits,0,'external archive CSP must block network resources and scripts');
          }finally{if(wc.debugger.isAttached())wc.debugger.detach();}
          console.log('PASS external HTTP offline archive rendering and sandbox CSP');
        }finally{if(!external.isDestroyed())external.destroy();await local.request('stop');}
      }finally{viewer.close();probeServer.closeAllConnections();await new Promise(resolve=>probeServer.close(resolve));}
    }finally{await local.close();fs.rmSync(localDir,{recursive:true,force:true});delete gallery.host.local;}
    // A synthetic Instagram origin tests the actual isolated-world collector
    // without visiting Instagram or forwarding any network requests.
    const source=require('./integrations/tmp-scraper/collect.cjs').toString();
    await first.executeJavaScript(`document.querySelector('#photo').outerHTML='<img id=photo src=/photo-a.gif srcset="/photo-a.gif 1x, /photo-c-large.gif 2x"><div style="display:none"><img src=/photo-b.gif></div><div hidden><img src=/omit-secret.gif></div>'`);
    const result=await first.executeJavaScriptInIsolatedWorld(1624,[{code:'(function(location){return ('+source+')(true)})(new URL("https://www.instagram.com/p/fixture/?img_index=2"))'}]);
    assert.ok(result.payload.image_urls.includes(url+'photo-c-large.gif'));
    assert.ok(result.payload.image_urls.includes(url+'photo-b.gif'));
    assert.ok(!JSON.stringify(result).includes('omit-secret.gif'));
    await first.executeJavaScript("document.body.innerHTML='<main><header>Profile fixture</header><div id=\"grid\" style=\"display:grid;grid-template-columns:repeat(3,100px);gap:3px\">'+['a','b','d'].map(n=>'<a href=\"https://www.instagram.com/p/'+n+'/\"><img style=\"display:block;width:100px;height:125px;object-fit:cover\" src=\"/photo-'+n+'.gif\" alt=\"post '+n+'\"></a>').join('')+'</div><footer>profile end</footer></main>'");
    const profileScan=await first.executeJavaScriptInIsolatedWorld(1624,[{code:'(function(location){return ('+source+')(false,true,0)})(new URL("https://www.instagram.com/fixture/"))'}]);
    assert.equal(profileScan.profile_tiles.length,3);
    assert.equal(profileScan.profile_geometry.columns,3);
    const profileCopy=await first.executeJavaScriptInIsolatedWorld(1624,[{code:'(function(location){return ('+source+')(true,false,0,true)})(new URL("https://www.instagram.com/fixture/"))'}]);
    assert.ok(profileCopy.snapshot.profile);
    assert.equal(profileCopy.snapshot.profile.columns,3);
    assert.ok(profileCopy.payload.html_content.includes('Profile fixture'));
    assert.ok(profileCopy.payload.html_content.includes('profile end'));
    assert.ok(profileCopy.payload.html_content.includes('<div id="'+profileCopy.snapshot.profile.marker+'"></div>'));
    assert.equal(gallery.summary().collecting,false);
  }finally{gallery.reset();}
  await cmd('go',url+'fresh');
  await until(()=>first.getURL()===url+'fresh'&&!first.isLoading(),'restore tab after gallery fixture');
  console.log('PASS local scraper collection captures fast gallery changes, higher-resolution references and CSS images, filters secrets and sends only on explicit action');
  const pop=await first.executeJavaScript("new Promise(resolve=>{const t=setTimeout(()=>resolve(false),4000);addEventListener('message',e=>{if(e.data==='payment-complete'){clearTimeout(t);resolve(true)}},{once:true});window.open("+JSON.stringify(url.replace('127.0.0.1','localhost')+'popup')+",'_blank')})",true);
  assert.ok(pop,'payment popup and opener');assert.equal((await cmd('snapshot')).tabs.length,3);
  console.log('PASS payment popup');
  await cmd('rotate');assert.equal((await cmd('snapshot')).tabs.length,1);assert.equal((await cmd('snapshot')).url,'');assert.equal((await cmd('snapshot')).canReopen,false,'closed tabs must not cross identity rotation');
  await cmd('go',url+'fresh');await until(()=>webContents.getAllWebContents().some(w=>w.getURL()===url+'fresh'&&!w.isLoading()),'new identity');
  const fresh=webContents.getAllWebContents().find(w=>w.getURL()===url+'fresh');
  assert.equal(await fresh.executeJavaScript("localStorage.getItem('cart')"),null);
  assert.equal((await fresh.session.cookies.get({name:'login'})).length,0);
  console.log('PASS tabs, popup, POST redirect, shared cart, new identity and private storage');
  // Exercise the trusted UI command and the native audio constructors. The
  // offline graph checks sample generation even on headless/audio-less CI.
  assert.equal(await fresh.executeJavaScript('typeof AudioContext'),'undefined');
  assert.equal(await fresh.executeJavaScript('typeof OfflineAudioContext'),'undefined');
  const beforeAudio=await cmd('snapshot');
  assert.equal(beforeAudio.audioSite.enabled,false);
  assert.equal(await cmd('audioSite',{...beforeAudio.audioSite,enabled:true}),true);
  const audioTab=await until(async()=>{
    const s=await cmd('snapshot');
    if(s.selected===beforeAudio.selected||s.url!==url+'fresh'||s.busy||!s.audioSite?.enabled)return false;
    const w=webContents.fromId(s.selected);return w&&!w.isLoading()?w:false;
  },'audio-enabled replacement tab');
  assert.equal((await cmd('snapshot')).tabs.length,beforeAudio.tabs.length);
  assert.equal(await audioTab.executeJavaScript('typeof AudioContext'), 'function');
  assert.equal(await audioTab.executeJavaScript('typeof OfflineAudioContext'), 'function');
  const rendered=await audioTab.executeJavaScript("(async()=>{const c=new OfflineAudioContext(1,2048,44100),o=c.createOscillator(),g=c.createGain();g.gain.value=.15;o.connect(g).connect(c.destination);o.start();const b=await c.startRendering();return b.getChannelData(0).some(v=>Math.abs(v)>.01)})()");
  assert.equal(rendered,true,'offline game audio produces nonzero samples');
  assert.equal(await audioTab.executeJavaScript("(()=>{const c=new AudioContext(),o=c.createOscillator(),g=c.createGain();o.connect(g).connect(c.destination);o.start();o.stop();void c.close();return typeof c.resume==='function'})()"),true);
  assert.equal(await audioTab.executeJavaScript("typeof navigator.mediaDevices?.getUserMedia==='undefined'&&typeof navigator.mediaDevices?.getDisplayMedia==='undefined'&&typeof RTCPeerConnection==='undefined'"),true);
  // Opening a different origin in that tab must not inherit the exception.
  const other=url.replace('127.0.0.1','localhost')+'fresh';
  assert.equal(await cmd('go',other),true);
  await until(async()=>{const s=await cmd('snapshot');return s.url===other&&!s.busy&&audioTab.getURL()===other&&!audioTab.isLoading();},'different origin');
  assert.equal(await audioTab.executeJavaScript('typeof AudioContext'),'undefined');
  assert.equal(await cmd('go',url+'fresh'),true);
  const enabledSite=await until(async()=>{const s=await cmd('snapshot');return s.url===url+'fresh'&&!s.busy&&s.audioSite?.enabled?s.audioSite:false;},'return to enabled origin');
  const audioId=audioTab.id;
  assert.equal(await cmd('audioSite',{...enabledSite,enabled:false}),true);
  const blockedTab=await until(async()=>{const s=await cmd('snapshot');if(s.selected===audioId||s.url!==url+'fresh'||s.busy||s.audioSite?.enabled)return false;const w=webContents.fromId(s.selected);return w&&!w.isLoading()?w:false;},'revoked audio tab');
  assert.equal(await blockedTab.executeJavaScript('typeof AudioContext'),'undefined');
  console.log('PASS game audio constructors and rendered samples, per-origin restriction and revocation');
  // Open actual native DevTools on the current live webpage, not a mock
  // or the privileged application shell. Its internal CDP client must survive.
  await assertDevToolsDisabled(win.webContents,'Trusted browser shell');
  // The positive guest test below verifies actual frontend creation.
  assert.equal(blockedTab.getLastWebPreferences().sandbox,true);
  assert.equal(blockedTab.getLastWebPreferences().nodeIntegration,false);
  assert.equal(blockedTab.getLastWebPreferences().contextIsolation,true);
  assert.equal(await cmd('devtools'),true);
  const frontend=await until(()=>{
    if(blockedTab.isDestroyed())throw Error('DevTools detached internal protection');
    const f=blockedTab.devToolsWebContents;
    return blockedTab.isDevToolsOpened()&&f&&!f.isDestroyed()&&!f.isLoading()&&f.getURL().startsWith('devtools://')?f:false;
  },'native DevTools frontend');
  await until(()=>frontend.executeJavaScript("document.readyState==='complete' && document.body.childElementCount>0"),'native developer frontend rendered');
  assert.equal(blockedTab.debugger.isAttached(),true);
  assert.equal((await blockedTab.debugger.sendCommand('Page.getFrameTree')).frameTree.frame.url,url+'fresh');
  assert.equal(await blockedTab.executeJavaScript("typeof require==='undefined'&&typeof window.browserUI==='undefined'"),true);
  assert.equal(await cmd('devtools'),true);
  await until(()=>!blockedTab.isDestroyed()&&!blockedTab.isDevToolsOpened(),'close native DevTools');
  assert.equal(blockedTab.debugger.isAttached(),true);
  const guarded=await cmd('snapshot');assert.equal(guarded.networkGate,true);assert.equal(guarded.protectionPhase,'ready');
  assert.equal(guarded.selected,blockedTab.id);
  console.log('PASS native Chromium developer tools, protected CDP session, sandbox and close');
  assert.equal(await cmd('panel'),true);
  await until(()=>win.webContents.executeJavaScript("(()=>{const d=document.getElementById('dashboard'),m=d.querySelector('.metric'),img=d.querySelector('.tmp-brand-logo');return !d.hidden&&img.naturalWidth===1024&&m&&parseFloat(getComputedStyle(m).borderTopLeftRadius)>=10&&getComputedStyle(d.querySelector('details')).backgroundColor===getComputedStyle(m).backgroundColor})()"),'TMP dashboard settings and metric cards');
  console.log('PASS shared TMP Networks design on dashboard, tools, About and detached windows');
  assert.equal((await cmd('tool.open','search')).ok,true);
  await until(()=>win.webContents.executeJavaScript("document.querySelector('[data-page=search]').getAttribute('aria-current')==='page' && !!document.querySelector('.tmp-search-form input[type=search]') && !!document.querySelector('.tmp-search-form select')"),'personal search UI');
  assert.equal((await cmd('tool.search.stats')).ok,true);
  assert.equal((await cmd('tool.search.view',0)).ok,false,'invalid offline archive ID rejected');
  assert.equal((await cmd('tool.close')).ok,true);
  assert.equal((await cmd('tool.search.stats')).ok,false,'search IPC restricted to open trusted search panel');
  assert.equal((await cmd('tool.search.view',1)).ok,false,'offline archive command restricted to open trusted search panel');
  console.log('PASS native TMP personal search interface and scoped IPC');
  app.quit();
})().catch(e=>{console.error(e);app.exit(1);});

