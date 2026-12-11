// SPDX-License-Identifier: MIT
'use strict';
const {app,BrowserWindow,WebContentsView,session,ipcMain,Menu,protocol,dialog,shell,nativeImage,clipboard} = require('electron');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
protocol.registerSchemesAsPrivileged([{scheme:'privacy-ui',privileges:{standard:true,secure:true}},{scheme:'privacy-archive',privileges:{standard:true,secure:true}}]);
const {webURL,address,seal,bindNetwork,partition,publicUserAgent,chipDownloadTarget,chipNavigation,beginChip,clearChip,noteChip} = require('./network.cjs');
const {randomInt}=require('node:crypto');
const {navigationDetails,inPageDetails}=require('./navigation-events.cjs');
const {routes}=require('./network.cjs');
const {protect}=require('./guest.cjs');
const pdf=require('./pdf-viewer.cjs');
const {trustedHost}=require('./site-sessions.cjs');
const {permit}=require('./cert-exceptions.cjs');
const {macLocalNetworkHint}=require('./local-network.cjs');
const {makeLookup,siteInfo}=require('./whois.cjs');
const expected='45.5.0';
if (process.versions.electron !== expected) throw Error('This build requires Electron '+expected);
if (process.argv.some(arg => /^--(?:no-sandbox|disable-(?:sandbox|web-security|site-isolation)|single-process|remote-debugging|inspect|ignore-certificate-errors|disable-features|enable-features|user-data-dir|load-extension|log-net-log|ssl-key-log-file|enable-logging|trace-startup)/.test(arg))) throw Error('Unsupported browser switch');
app.enableSandbox();
for (const arg of ['disable-background-networking','disable-component-update','disable-domain-reliability',
  'disable-breakpad','disable-crash-reporter','disable-sync','no-first-run','disable-audio-input',
  'disable-speech-api','disable-quic','no-pings','site-per-process',
  'dns-prefetch-disable']) app.commandLine.appendSwitch(arg);
app.commandLine.appendSwitch('disable-features','MediaRouter,DialMediaRouteProvider,OptimizationHints,NetworkPrediction,Prerender2,SpeculationRulesPrefetchProxy,DnsOverHttps,WebBluetooth,AutofillServerCommunication,Translate,InterestFeedContentSuggestions');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy','disable_non_proxied_udp');
const profileDirectory=path.join(app.getPath('appData'),'PrivacyBrowser','Vault');
const {Documents}=require('./documents.cjs');
const {BrowserTools,historyURL}=require('./tools.cjs');
const tmpBase=process.platform==='linux' && fs.existsSync('/dev/shm') ? '/dev/shm' : os.tmpdir();
const {createSession,startCleaner}=require('./session-dir.cjs');
const temporary=createSession(tmpBase),work=temporary.dir;
const cleaner=startCleaner(temporary);
for (const name of ['userData','sessionData','crashDumps','logs']) {
  const dir=path.join(work,name); fs.mkdirSync(dir,{mode:0o700}); app.setPath(name,dir);
}
app.setName('Privacy Browser');
require('./shared/policy-data.js'); require('./shared/reviewed.js'); require('./shared/adapter.js');
const adapter=makePrivacyAdapter(policyData);
let source={mode:'balanced',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:'',
  proxies:process.env.PRIVACY_BROWSER_PROXIES||'',minutes:0,audio:''};
let rules=adapter.parseConfig(source),pool=routes(source.proxies),sequence=0;
const counts=Object.fromEntries(['tracker','script','image','cookie','validator','ping','media','context','rule','header','conditional','csp'].map(k=>[k,0]));
const increment=k=>{if(Object.hasOwn(counts,k))counts[k]=Math.min(Number.MAX_SAFE_INTEGER,counts[k]+1);};
const uiURL='privacy-ui://shell/index.html';
let navHeight=130, bookmarkBar=true;
const {Scraper,makeTransport}=require('./integrations/tmp-scraper/sender.cjs');
const {Updater}=require('./updater.cjs');
const updates=new Updater({app,dialog,shell,window:()=>win,dir:path.join(path.dirname(profileDirectory),'Updates'),de:()=>language().code.startsWith('de')});
const {showMenu}=require('./menus.cjs');
const {editingItems,pageItems,saveMhtml}=require('./context-menu.cjs');
const {shortcut,tabTarget,shortcutRows}=require('./shortcuts.cjs');
const {canInspect,toggleDevTools,watchProtection}=require('./devtools.cjs');
const {PageFind}=require('./find-page.cjs');
const {safeURL:restorableURL}=require('./address-suggestions.cjs');
const pageFind=new PageFind();
const {moveView,mainEntries}=require('./tab-window.cjs');
const {coalesceState}=require('./ui-updates.cjs');
const detachedWindows=new Map(),detachedURL='privacy-ui://shell/detached.html';
const {inspectVisual,saveImage}=require('./image-save.cjs');
const {ClipboardWriteGate,mouseActivation,keyActivation}=require('./clipboard-policy.cjs');
const {PointerLockGate,pointerKey,releasePointerLock}=require('./pointer-lock-policy.cjs');
const {audioOrigins,audioSite,audioChange}=require('./audio-policy.cjs');
const {renderAbout,ABOUT_ROUTES,ICON}=require('./brand.cjs');
const {chromeWords}=require('./chrome-words.cjs');
const {nativeTheme}=require('electron');
const {loadIcon}=require('./favicon.cjs');
const {chooseDefault,externalLinks}=require('./default-browser.cjs');
const {LocalSearch}=require('./integrations/tmp-scraper/local-search.cjs');
const {publishURL}=require('./integrations/tmp-scraper/local-index.cjs');
const localSearch=new LocalSearch(path.join(path.dirname(profileDirectory),'Search'));
const {OfflineViewer}=require('./integrations/tmp-scraper/offline-viewer.cjs');
const offlineViewer=new OfflineViewer();
const scraper=new Scraper({current,group:()=>group,send,local:localSearch},makeTransport(session));
const seals={sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,
  webviewTag:false,webSecurity:true,allowRunningInsecureContent:false,devTools:false,spellcheck:false,navigateOnDragDrop:false,safeDialogs:true};
let win,aboutWindow=null,group=null,selected=null,panel=false,timer=null,rotating=false,serial=Promise.resolve();
let shuttingDown=false,shutdownComplete=false;
let linkReady=false;const pendingLinks=externalLinks(process.argv.slice(1));
// macOS can deliver a URL before ready. The installed native launcher also
// forwards its initial Apple Event URLs as ordinary validated arguments.
app.on('open-url',(event,raw)=>{
  event.preventDefault();const url=webURL(raw)?.href;if(!url)return;
  if(!linkReady){if(pendingLinks.length<16&&!pendingLinks.includes(url))pendingLinks.push(url);return;}
  if(!shuttingDown&&group?.live&&win&&!win.isDestroyed())void enqueue(async()=>{if(!group?.live)return false;const ok=await makeTab(url);if(ok){win.show();win.focus();}return ok;});
});
function enqueue(fn) {const result=serial.then(fn); serial=result.catch(()=>{});return result;}
function current(){const t=group?.tabs.get(selected);return t&&!t.detached?t:undefined;}
function mainKeys(grp=group){return mainEntries(grp).map(([id])=>id);}
function tabWindow(t){return t?.detached?.window||win;}
function visibleTab(t){return !!t&&(t.detached?!!t.detached.ready&&!t.detached.window.isDestroyed()&&!t.detached.closing:current()===t&&!panel);}
const whois=makeLookup(session);
const tools=new BrowserTools(profileDirectory,{current,group:()=>group,window:()=>win,send,whois,visible:()=>!panel,
  lockSession:()=>reset(true),activateHome(settings){
    const t=current();if(!t||t.url||webURL(t.contents.getURL()))return;
    if(settings.auto&&settings.url)go(t,settings.url);
    else {tools.hide();panel=false;layout();win.webContents.focus();send();}
  },show(){pageFind.close();panel=true;layout();win.webContents.focus();send();},close(){panel=false;layout();current()?.contents.focus();tools.configureTab(current());send();}});
function state(){
  const t=current(), wc=t?.contents, hist=wc?.navigationHistory;
  const bookmarkURL=historyURL(t?.url);
  return {url:t?.url||'',back:hist?.canGoBack()||false,next:hist?.canGoForward()||false,busy:t?.busy||false,analysisEpoch:t?.scrapeEpoch||0,protectionPhase:t?.protectionPhase||'',networkGate:!!t?.networkGate,status:t?.status||'',downloadIssue:t?.downloadIssue||null,chipTrace:t?.chipTrace||[],chipCanRetry:!!(t?.chipWrapper&&group?.live&&!t.chipTrace?.some(x=>x.stage==='download')&&!t.busy&&chipNavigation(t.chipWrapper,adapter,rules,t.contents.id)),certWarning:t?.certWarning||'',sessionError:tools.sessionError||false,
    panel,find:pageFind.state(t),canReopen:!!group?.closedTabs.length,addressRevision:tools.addressRevision,source:{...source},counts:{...counts},selected,tabs:mainEntries(group).map(([,x])=>({id:x.contents.id,title:x.title,url:x.url,icon:x.icon,busy:!!x.busy})),
    route:group?.route||'',siteInfo:siteInfo(t,group),rotating,tools:tools.summary(),bookmarkBar,bookmarks:tools.bar.slice(0,60),bookmarked:!!bookmarkURL&&tools.bar.some(b=>b.url===bookmarkURL),platform:process.platform,audioSite:audioSite(t),scraper:scraper.summary()};
}
const queueState=coalesceState(()=>{if(win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('state',state());for(const entry of detachedWindows.values())sendDetached(entry);});
function send(){queueState();}
function layout(){
  if(!win||win.isDestroyed())return;
  const [w,h]=win.getContentSize();
  for(const [id,t] of mainEntries(group)){
    const visible=id===selected && !panel && !!t.url && t.protectionPhase!=='detached';
    if(!visible)releasePointerLock(t);
    t.view.setBounds({x:0,y:navHeight,width:w,height:Math.max(0,h-navHeight)});
    t.view.setVisible(visible);
  }
}
function select(id){
  if(!group?.tabs.has(id)||group.tabs.get(id).detached)return false;
  if(selected!==id){pageFind.close();releasePointerLock(current());current()?.clipboardGate.clear();scraper.cancel();}
  selected=id;panel=false;tools.hide();layout();tools.selection();send();scraper.schedule(current());
  const t=current();if(t.url)t.contents.focus();else {win.webContents.focus();win.webContents.send('address-focus');}return true;
}
function openAbout(){
  if(!win||win.isDestroyed())return false;
  if(aboutWindow&&!aboutWindow.isDestroyed()){aboutWindow.focus();return true;}
  const de=language().code==='de';
  const icon=nativeImage.createFromPath(ICON);
  const w=new BrowserWindow({parent:win,modal:true,show:false,title:de?'Über Privacy Browser':'About Privacy Browser',
    width:650,height:535,minWidth:450,minHeight:400,backgroundColor:nativeTheme.shouldUseDarkColors?'#0b111c':'#f3f7fc',autoHideMenuBar:true,icon,
    webPreferences:{...seals,session:win.webContents.session}});
  aboutWindow=w;if(process.platform!=='darwin')w.setMenu(null);
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  w.webContents.on('will-navigate',e=>e.preventDefault());
  w.webContents.on('will-frame-navigate',e=>e.preventDefault());
  w.webContents.on('will-attach-webview',e=>e.preventDefault());
  w.webContents.on('before-input-event',(e,input)=>{if(input.type==='keyDown'&&input.key==='Escape'){e.preventDefault();w.close();}});
  w.once('closed',()=>{if(aboutWindow===w)aboutWindow=null;});
  void w.loadURL('privacy-ui://shell/'+(de?'about-de.html':'about-en.html')).then(()=>{if(!w.isDestroyed())w.show();}).catch(()=>{if(!w.isDestroyed())w.destroy();});
  return true;
}

function detachedState(e){
  const t=e.tab,wc=t.contents,hist=wc.isDestroyed()?null:wc.navigationHistory;
  return {ready:e.ready,url:t.url||'',title:t.title||'',busy:!!t.busy,back:hist?.canGoBack()||false,next:hist?.canGoForward()||false,warning:t.certWarning||'',failed:t.status==='failed',localNetworkHint:!!t.downloadIssue?.localNetworkHint,canInspect:canInspect(t,e.group),devtools:!wc.isDestroyed()&&wc.isDevToolsOpened(),find:e.find.state(t),de:language().code==='de',platform:process.platform};
}
function sendDetached(e){
  if(e.closing||e.window.isDestroyed()||e.window.webContents.isDestroyed()||e.tab.contents.isDestroyed())return;
  const next=detachedState(e),key=JSON.stringify(next);
  if(e.lastStateKey===key)return;e.lastStateKey=key;
  const title=(e.tab.title||'Privacy Browser').slice(0,180)+' — Privacy Browser';
  if(e.window.getTitle()!==title)e.window.setTitle(title);
  e.window.webContents.send('detached-state',next);
}
function layoutDetached(e){
  if(e.window.isDestroyed()||!e.ready||e.closing)return;
  const [w,h]=e.window.getContentSize();
  e.tab.view.setBounds({x:0,y:e.height,width:w,height:Math.max(0,h-e.height)});
  e.tab.view.setVisible(e.tab.protectionPhase!=='detached');
}
function disposeDetached(e,keepView=false){
  e.closing=true;e.find.close();
  detachedWindows.delete(e.shellId);
  if(e.tab.detached===e)e.tab.detached=null;
  if(!e.window.isDestroyed()){
    if(!keepView)try{e.window.contentView.removeChildView(e.tab.view);}catch{}
    e.window.destroy();
  }
}
function validDetached(e){
  return !!e&&e.ready&&!e.closing&&group===e.group&&group?.live&&!rotating&&!e.window.isDestroyed()&&e.tab.detached===e&&!e.tab.contents.isDestroyed()&&group.tabs.get(e.tab.contents.id)===e.tab;
}
async function openDetached(id){
  const grp=group,t=grp?.tabs.get(id);
  if(!Number.isSafeInteger(id)||!grp?.live||rotating||!t||t.detached||t.setupFailed||!t.networkGate||t.contents.isDestroyed()||!webURL(t.contents.getURL())||detachedWindows.size>=8)return false;
  if(mainKeys(grp).length===1&&!await makeTab())return false;
  if(grp!==group||!grp.live||t.contents.isDestroyed()||t.detached||!grp.tabs.has(id))return false;
  const w=new BrowserWindow({title:'Privacy Browser',width:1000,height:740,minWidth:480,minHeight:320,show:false,autoHideMenuBar:true,icon:nativeImage.createFromPath(ICON),webPreferences:{...seals,session:win.webContents.session,preload:path.join(__dirname,'detached-preload.cjs')}});
  const e={window:w,shellId:w.webContents.id,tab:t,group:grp,ready:false,closing:false,height:78,find:new PageFind()};
  detachedWindows.set(e.shellId,e);
  w.setMenu(null);
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  for(const event of ['will-navigate','will-frame-navigate','will-attach-webview'])w.webContents.on(event,event=>event.preventDefault());
  w.webContents.on('before-input-event',(event,input)=>detachedKey(e,event,input));
  w.webContents.on('context-menu',(_event,params)=>{
    const active=()=>validDetached(e)&&w.webContents.getURL()===detachedURL;
    if(!active())return;const items=editingItems(params,w.webContents,active,language().code==='de');
    if(items.length)Menu.buildFromTemplate(items).popup({window:w});
  });
  w.on('resize',()=>layoutDetached(e));w.on('blur',()=>{releasePointerLock(t);t.clipboardGate.clear();});
  w.on('close',event=>{if(e.closing)return;event.preventDefault();void enqueue(()=>detachedCommand(e,'close'));});
  w.once('closed',()=>{
    detachedWindows.delete(e.shellId);
    if(t.detached===e){t.detached=null;e.find.close();if(!t.contents.isDestroyed()){grp.tabs.delete(id);t.contents.close({waitForBeforeUnload:false});}send();}
  });
  try{
    await w.loadURL(detachedURL);
    if(grp!==group||!grp.live||rotating||w.isDestroyed()||t.contents.isDestroyed()||t.detached||grp.tabs.get(id)!==t)throw Error('stale tab');
    releasePointerLock(t);t.clipboardGate.clear();tools.clearLoginStep(t);
    if(current()===t){pageFind.close();scraper.cancel();}
    if(!moveView(t.view,win,w))throw Error('transfer failed');
    t.detached=e;e.ready=true;
    if(selected===id){selected=mainKeys(grp).at(-1);select(selected);}else {tools.selection();layout();send();}
    layoutDetached(e);sendDetached(e);w.show();w.focus();t.contents.focus();return true;
  }catch{
    if(t.detached===e){if(moveView(t.view,w,win)){disposeDetached(e,true);select(id);}else{disposeDetached(e);grp.tabs.delete(id);if(!t.contents.isDestroyed())t.contents.close({waitForBeforeUnload:false});}}
    else disposeDetached(e);
    layout();send();return false;
  }
}
function detachedKey(e,event,input){
  if(!validDetached(e)||!e.window.isFocused())return;
  const binding=shortcut(input,process.platform,{busy:e.tab.busy,findOpen:e.find.valid(e.tab)});
  if(!binding||!['addressFocus','back','next','reload','hardReload','stop','close','zoomIn','zoomOut','zoomReset','fullScreen','print','savePage','homeCurrent','findOpen','findStep','findClose','devtools'].includes(binding.action))return;
  event.preventDefault();if(binding.execute)void enqueue(()=>detachedCommand(e,binding.action,binding.arg)).catch(()=>{});
}
async function detachedCommand(e,action,arg){
  if(action==='height'&&!e.closing&&Number.isInteger(arg)&&arg>=38&&arg<=200){e.height=arg;layoutDetached(e);return true;}
  if(!validDetached(e))return false;
  const t=e.tab,wc=t.contents,w=e.window,hist=wc.navigationHistory;
  if(action==='devtools')return pageDevTools(t);
  if(action==='reattach'){
    releasePointerLock(t);t.clipboardGate.clear();e.find.close();
    if(!moveView(t.view,w,win))return false;
    disposeDetached(e,true);select(wc.id);win.show();win.focus();wc.focus();return true;
  }
  if(action==='close'){
    releasePointerLock(t);t.clipboardGate.clear();group.tabs.delete(wc.id);detach(t);send();return true;
  }
  if(action==='go'){const u=address(arg);return !!u&&go(t,u.href);}
  if(action==='homeCurrent')return tools.homepage.url?go(t,tools.homepage.url):false;
  if(action==='addressFocus'){w.webContents.focus();w.webContents.send('detached-address');return true;}
  if(action==='findOpen'||action==='findStep'){
    if(action==='findStep'&&e.find.valid(t)&&e.find.session.query){const ok=await e.find.step(t,arg===-1?-1:1);sendDetached(e);return ok;}
    if(!e.find.open(t))return false;sendDetached(e);w.webContents.focus();w.webContents.send('detached-find');return true;
  }
  if(action==='findClose'){e.find.close();sendDetached(e);wc.focus();return true;}
  if(action==='findQuery'){
    if(!arg||typeof arg!=='object')return false;
    const ok=await e.find.search(t,arg.query,arg.matchCase===true,arg.direction===-1?-1:1);sendDetached(e);return ok;
  }
  if(action==='savePage'){const epoch=t.scrapeEpoch,url=wc.getURL();return saveMhtml({wc,win:w,dialog,de:language().code==='de',current:()=>validDetached(e)&&t.scrapeEpoch===epoch&&wc.getURL()===url});}
  if(action==='back'&&hist.canGoBack())hist.goBack();
  else if(action==='next'&&hist.canGoForward())hist.goForward();
  else if(action==='reload'||action==='hardReload')return reloadTab(t,action==='hardReload');
  else if(action==='stop')wc.stop();
  else if(action==='zoomIn')wc.setZoomLevel(Math.min(5,wc.getZoomLevel()+.5));
  else if(action==='zoomOut')wc.setZoomLevel(Math.max(-4,wc.getZoomLevel()-.5));
  else if(action==='zoomReset')wc.setZoomLevel(0);
  else if(action==='fullScreen')w.setFullScreen(!w.isFullScreen());
  else if(action==='print')wc.print({silent:false});
  else return false;
  sendDetached(e);return true;
}

function toolbarKeys(wc){
  wc.on('before-input-event',(event,input)=>{
    const entry=group?.tabs.get(wc.id)?.detached;if(entry){detachedKey(entry,event,input);return;}
    if(!win||win.isDestroyed()||!group?.live||rotating)return;
    const tab=current(),owner=group;
    if(wc!==win.webContents&&(wc!==tab?.contents||panel))return;
    const binding=shortcut(input,process.platform,{busy:wc!==win.webContents&&!!tab?.busy,findOpen:pageFind.valid(tab)});
    if(!binding)return;
    event.preventDefault();
    if(!binding.execute)return;
    void enqueue(async()=>{
      if(group!==owner||!owner.live||current()!==tab||wc.isDestroyed())return false;
      return command(binding.action,binding.arg);
    }).catch(()=>{});
  });
}
async function startGroup(){
  const ses=session.fromPartition(partition(),{cache:false});
  const route=pool.length?pool[sequence%pool.length]:'';
  const grp={ses,tabs:new Map(),closedTabs:[],origins:new Set(),trustedHosts:new Set(),unsafeHosts:new Set(),live:true,route,cores:[4,8][randomInt(2)],
    clipboardActive:tab=>group===grp&&visibleTab(tab)&&!!tabWindow(tab)&&!tabWindow(tab).isDestroyed()&&tabWindow(tab).isFocused()&&tab.contents.isFocused(),
    pointerActive:tab=>grp.clipboardActive(tab)};
  await ses.setProxy(route?{mode:'fixed_servers',proxyRules:route,proxyBypassRules:'<-loopback>'}:{mode:'system'});
  const ua=publicUserAgent(ses.getUserAgent(),app.getVersion());
  app.userAgentFallback=ua;
  ses.setUserAgent(ua,'en-US,en');bindNetwork(ses,grp,adapter,()=>rules,increment,(item,wc)=>{
    const accepted=tools.files.track(item,grp,wc),t=grp.tabs.get(wc.id);
    if(accepted&&t?.chipWrapper){
      noteChip(t,'download',item.getURL());t.downloadIssue=null;t.status='';t.busy=false;send();
      // The native save prompt is still mandatory. Show the manager after it
      // starts, rather than leaving a blank download-only popup behind.
      setImmediate(()=>{if(group===grp&&grp.live&&current()===t)tools.show('downloads');});
    }
    return accepted;
  },send);group=grp;ses.cookies.on('changed',()=>tools.siteSessions.schedule(grp));return grp;
}
function detach(t){
  if(!t)return;
  t.closing=true;
  clearTimeout(t.devtoolsTimer);
  if(!t.contents.isDestroyed()&&(t.contents.isDevToolsOpened()||t.devtoolsPending))t.contents.closeDevTools();
  t.devtoolsPending=false;
  if(t.detached)disposeDetached(t.detached);else if(win&&!win.isDestroyed())win.contentView.removeChildView(t.view);
  if(!t.contents.isDestroyed())t.contents.close({waitForBeforeUnload:false});
}
function armRotation(){clearTimeout(timer);if(!shuttingDown&&source.minutes)timer=setTimeout(()=>void enqueue(()=>reset()),source.minutes*60000);}
async function reset(preserve=false){
  if(rotating)return false;rotating=true;offlineViewer.close();pageFind.close();for(const e of detachedWindows.values()){e.find.close();e.window.hide();}scraper.reset();whois.reset();const previous=group;group=null;selected=null;panel=false;send();
  try{
    await tools.rotate(previous,{forget:!preserve});
    if(previous){
      previous.live=false;previous.closedTabs.length=0;for(const t of previous.tabs.values())detach(t);previous.tabs.clear();previous.origins.clear();
      await Promise.all([previous.ses.closeAllConnections(),previous.ses.clearStorageData(),previous.ses.clearCache(),previous.ses.clearAuthCache(),previous.ses.clearHostResolverCache()]);
      sequence++;
    }
    for(const k of Object.keys(counts))counts[k]=0;
    await startGroup();await makeTab();armRotation();return true;
  }finally{rotating=false;layout();send();}
}
function tabPrefs(grp,approved=audioOrigins(source.audio)){
  const disabled=['WebBluetooth','WebUSB','WebSerial','WebHID','WebGPU'];
  if(!approved.length)disabled.push('WebAudio');
  return {...seals,devTools:true,preload:path.join(__dirname,'surface.cjs'),additionalArguments:['--pb-surface='+encodeURIComponent(JSON.stringify({approved,cores:grp.cores}))],session:grp.ses,javascript:true,webgl:true,plugins:true,autoplayPolicy:'document-user-activation-required',
    disableBlinkFeatures:disabled.join(',')};
}
function pageDevTools(t,inspect=null){
  if(rotating||!canInspect(t,group))return false;
  if(t.detached&&!validDetached(t.detached)||!t.detached&&current()!==t)return false;
  if(!t.detached&&panel){pageFind.close();panel=false;tools.hide();layout();}
  releasePointerLock(t);t.clipboardGate.clear();
  const ok=toggleDevTools(t,group,{inspect,notify:send});
  clearTimeout(t.devtoolsTimer);
  if(t.devtoolsPending){
    t.devtoolsTimer=setTimeout(()=>{
      if(!t.devtoolsPending||t.contents.isDestroyed())return;
      t.devtoolsPending=false;t.contents.closeDevTools();send();
      console.error('Privacy Browser: local DevTools frontend failed to finish loading');
    },15000);t.devtoolsTimer.unref?.();
  }
  return ok;
}
function protectionLost(t,grp){
  const wc=t.contents;
  // Stop the guest and deny its future requests immediately. Destroy it
  // outside the native debugger event stack; do not silently downgrade.
  t.status='failed';t.downloadIssue={reason:'context'};t.busy=false;
  // Electron also emits detach during native teardown (including app.exit).
  // The fail-closed flags are already set; defer recovery and its warning
  // until the target is confirmed to still be a live browsing tab.
  try{t.view.setVisible(false);wc.stop();send();}catch{}
  setImmediate(()=>void enqueue(async()=>{
    if(grp!==group||!grp.live||t.closing||wc.isDestroyed()||grp.tabs.get(wc.id)!==t||!win||win.isDestroyed())return;
    console.error('Privacy Browser: internal protection debugger detached; closing affected tab');
    const owner=tabWindow(t);
    if(wc.isDevToolsOpened()||t.devtoolsPending)wc.closeDevTools();
    if(!t.detached&&mainKeys(grp).length===1)await makeTab();
    if(grp!==group||wc.isDestroyed())return;
    detach(t);
    const parent=owner&&!owner.isDestroyed()?owner:win;
    if(parent&&!parent.isDestroyed())void dialog.showMessageBox(parent,{type:'warning',title:'Privacy Browser',
      message:language().code==='de'?'Der Tab wurde aus Sicherheitsgründen geschlossen.':'The tab was closed for security.',
      detail:language().code==='de'?'Die interne Chromium-Schutzverbindung wurde getrennt. Bitte öffne die Seite erneut.':'The internal Chromium protection connection was disconnected. Please reopen the page.'}).catch(()=>{});
  }).catch(()=>{if(!wc.isDestroyed())detach(t);}));
}
function register(view,grp,pending='',prime=false,approved=audioOrigins(source.audio)){
  const wc=view.webContents;
  const t={view,contents:wc,pending,url:pending,title:'',busy:false,status:'',scrapeEpoch:0,documentEpoch:0,protectionPhase:'register',networkGate:false,setupFailed:false,clipboardGate:new ClipboardWriteGate(),pointerGate:new PointerLockGate(),audioApproved:[...approved]};
  const armClipboard=()=>{if(grp.clipboardActive(t))t.clipboardGate.arm(wc.getURL(),t.scrapeEpoch);};
  const armPointer=()=>{if(grp.pointerActive(t))t.pointerGate.arm(wc.getURL(),t.scrapeEpoch);};
  wc.on('before-mouse-event',(_event,input)=>{if(mouseActivation(input)){armClipboard();armPointer();}});
  wc.on('before-input-event',(_event,input)=>{
    if(input.type==='keyDown'&&input.key==='Escape'){releasePointerLock(t);return;}
    if(keyActivation(input))armClipboard();
    if(pointerKey(input))armPointer();
  });
  wc.on('blur',()=>{t.clipboardGate.clear();releasePointerLock(t);});
  let allowNetwork,refuseNetwork;
  t.networkReady=new Promise((yes,no)=>{allowNetwork=yes;refuseNetwork=no;});
  t.networkReady.catch(()=>{});
  const nativeId=wc.id;t.docs=new Documents(wc,()=>tools.downloads.cancelTab(t));
  watchProtection(t,grp,()=>protectionLost(t,grp));
  for(const name of ['devtools-opened','devtools-closed'])wc.on(name,()=>{t.devtoolsPending=false;clearTimeout(t.devtoolsTimer);if(grp===group&&grp.live&&!wc.isDestroyed())send();});
  wc.once('destroyed',()=>{t.devtoolsPending=false;clearTimeout(t.devtoolsTimer);});
  wc.on('dom-ready',()=>tools.configureTab(t));
  wc.on('found-in-page',(_event,result)=>{if(t.detached){if(t.detached.find.result(t,result))sendDetached(t.detached);}else if(current()===t&&pageFind.result(t,result))send();});
  grp.tabs.set(wc.id,t);win.contentView.addChildView(view);wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  let iconCandidates=[],iconJob=null,iconAttempts=0;
  function refreshIcon(){
    if(wc.isDestroyed()||t.busy||t.icon||iconJob||iconAttempts>=2||!webURL(wc.getURL())||grp!==group||!grp.live)return;
    const epoch=t.scrapeEpoch,url=wc.getURL(),valid=()=>grp===group&&grp.live&&!wc.isDestroyed()&&t.scrapeEpoch===epoch&&wc.getURL()===url;
    iconAttempts++;
    const job=loadIcon(wc,iconCandidates,valid).then(icon=>{if(icon&&valid()){t.icon=icon;send();}}).catch(()=>{});
    iconJob=job;void job.finally(()=>{if(iconJob===job){iconJob=null;if(valid()&&!t.icon&&iconAttempts<2&&iconCandidates.length)refreshIcon();}});
  }
  wc.on('page-favicon-updated',(_event,list)=>{if(Array.isArray(list))iconCandidates=list.slice(0,12);refreshIcon();});
  function changed(url,sameDocument=false){
    if(grp!==group||wc.isDestroyed())return;
    tools.navigation(t,url);
    const previous=t.committedURL;
    if(webURL(url)){
      t.url=url;t.pending=url;t.committedURL=url;
      // replaceState with an unchanged URL is not a new visit. The document
      // remains in the same native view: don't resize every open tab on
      // same-document route changes. Security/navigation hooks still run.
      if(!sameDocument||previous!==url)tools.visit(t,url);
      grp.origins.add(new URL(url).origin);
      const host=trustedHost(url);if(host&&!grp.unsafeHosts.has(host)){grp.trustedHosts.add(host);if(grp.trustedHosts.size>2000)grp.trustedHosts.delete(grp.trustedHosts.values().next().value);}
      t.certWarning=grp.unsafeHosts.has(host)?new URL(url).origin:'';tools.siteSessions.schedule(grp);
    }
    if(!sameDocument||!previous)layout();
    send();
  }
  wc.on('did-start-navigation',(_e,details,_same,mainFrame)=>{
    const {url:target,isMainFrame:main,isSameDocument:same}=navigationDetails(_e,details,_same,mainFrame);
    if(main&&target){t.detached?.find.close();if(pageFind.session?.tab===t)pageFind.close();if(!same){t.inlinePdf=false;t.documentEpoch++;}releasePointerLock(t);t.clipboardGate.clear();t.downloadIssue=null;tools.loginNavigation(t);t.scrapeEpoch++;if(chipDownloadTarget(target))beginChip(t,target,'wrapper');else if(t.chipWrapper&&chipDownloadTarget(t.chipWrapper)!==target)clearChip(t);tools.navigation(t,target);t.pending=webURL(target)?.href||t.pending;if(!same){t.icon='';iconCandidates=[];iconAttempts=0;iconJob=null;}if(current()===t)scraper.navigation(t,target,same);}
  });
  wc.on('did-redirect-navigation',(event,details,same,mainFrame)=>{
    const d=navigationDetails(event,details,same,mainFrame);
    if(d.isMainFrame&&webURL(d.url)){tools.navigation(t,d.url);t.pending=webURL(d.url).href;if(current()===t&&scraper.collection)scraper.navigation(t,d.url,false);}
  });
  wc.on('did-navigate',(_e,url)=>{changed(url);if(current()===t)scraper.navigationCommitted(t,url);});
  wc.on('did-navigate-in-page',(event,details,main)=>{
    const d=inPageDetails(event,details,main);
    if(d.isMainFrame&&webURL(d.url)){changed(d.url,true);tools.configureTab(t);if(current()===t)scraper.navigationCommitted(t,d.url);scraper.schedule(t);}
  });
  wc.on('did-finish-load',()=>{if(grp===group&&grp.live&&!wc.isDestroyed())tools.configureTab(t);});
  wc.on('page-title-updated',(_e,title)=>{t.title=title.slice(0,180);if(!t.busy)tools.title(t);send();});
  wc.on('did-start-loading',()=>{t.busy=true;t.status='';send();});wc.on('did-stop-loading',()=>{t.busy=false;tools.title(t);send();if(current()===t)scraper.schedule(t);refreshIcon();});
  wc.on('did-fail-load',(_e,code,_desc,_url,main)=>{if(main&&code!==-3){if(current()===t&&scraper.collection)scraper.cancel();t.downloadIssue={...(t.downloadIssue||{}),code,localNetworkHint:macLocalNetworkHint(process.platform,_url,code)};t.status='failed';t.busy=false;send();}});
  wc.on('render-process-gone',()=>{t.detached?.find.close();if(pageFind.session?.tab===t)pageFind.close();t.inlinePdf=false;t.pointerGate.clear();t.clipboardGate.clear();if(current()===t)scraper.cancel();tools.clearLoginStep(t);t.status='failed';t.busy=false;send();});
  wc.on('will-attach-webview',e=>e.preventDefault());
  wc.on('will-frame-navigate',(e,info)=>{
    const d=navigationDetails(e,info),u=d.url;if(webURL(u)||u==='about:blank'||pdf.frameNavigation(t,u,d.isMainFrame)||(d.isMainFrame===false&&/^(?:data:|blob:|about:srcdoc)/.test(u)))return;e.preventDefault();
  });
  wc.setWindowOpenHandler(details=>{
    if(grp!==group||!grp.live||grp.tabs.size>=64||!(webURL(details.url)||details.url==='about:blank'))return {action:'deny'};
    // Preserve Chromium's native popup/opener, referrer and server navigation.
    return {action:'allow',overrideBrowserWindowOptions:{webPreferences:tabPrefs(grp)},createWindow:options=>{
      // Electron 45.5.0 supplies a native guest for both window.open and
      // OpenURLFromTab. Its controller loads the original navigation with
      // the native initiator, referrer and any POST data. Never replay it.
      if(!options.webContents)throw Error('Missing native popup WebContents');
      const child=new WebContentsView({webContents:options.webContents,webPreferences:{...options.webPreferences,...tabPrefs(grp)}});
      const entry=register(child,grp,webURL(details.url)?.href||'');
      if(beginChip(entry,details.url,'wrapper'))noteChip(entry,'original',details.url);
      select(entry.contents.id);return entry.contents;
    }};
  });
  wc.once('destroyed',()=>{if(t.detached)disposeDetached(t.detached);if(pageFind.session?.tab===t)pageFind.close();if(current()===t)scraper.cancel();tools.forget(t,nativeId);const id=[...grp.tabs].find(([,v])=>v===t)?.[0];grp.tabs.delete(id);
    if(group!==grp)return;if(selected===id)selected=mainKeys(grp).at(-1)??null;
    if(selected===null&&!rotating&&!win.isDestroyed())win.close();else{layout();send();}
  });
  wc.on('context-menu',async(_event,params)=>{
    const epoch=t.scrapeEpoch, url=wc.getURL(),sequence=t.contextMenuSequence=(t.contextMenuSequence||0)+1,targetWindow=tabWindow(t);
    const currentPage=()=>grp===group&&grp.live&&visibleTab(t)&&tabWindow(t)===targetWindow&&!targetWindow.isDestroyed()&&!wc.isDestroyed()&&t.scrapeEpoch===epoch&&wc.getURL()===url&&t.contextMenuSequence===sequence;
    if(!currentPage()||!webURL(url))return;
    const de=app.getLocale().startsWith('de');
    let visual=null;
    if(!params.isEditable&&!params.selectionText&&['image','canvas','none'].includes(params.mediaType)){
      // A busy renderer must not keep the context menu waiting indefinitely.
      let timer;try{visual=await Promise.race([inspectVisual(wc,params,currentPage),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),350);})]);}finally{clearTimeout(timer);}
    }
    if(!currentPage()||t.contextMenuSequence!==sequence)return;
    const items=pageItems(params,{wc,current:currentPage,de,clipboard,visual,
      saveImage:(originalURL,visibleOnly)=>saveImage({wc,win:targetWindow,dialog,params,visual,current:currentPage,de,originalURL,visibleOnly,onSaved:(file,bytes)=>tools.files.recordSaved(grp,wc,file,bytes)}),
      newTab:link=>void enqueue(async()=>{if(!currentPage())return;await makeTab(link);win.show();win.focus();}),
      bookmark:t.detached?null:()=>void enqueue(()=>currentPage()&&tools.command('tool.bookmark')),
      source:t.detached?null:()=>tools.show('source'),videos:t.detached?null:()=>tools.show('videos'),
      inspect:()=>void enqueue(()=>currentPage()&&pageDevTools(t,{x:params.x,y:params.y})),
      savePage:()=>void saveMhtml({wc,win:targetWindow,dialog,current:currentPage,de})});
    Menu.buildFromTemplate(items).popup({window:targetWindow});
  });
  toolbarKeys(wc);
  async function initialize(){
    if(prime){t.protectionPhase='blank';await wc.loadURL('about:blank');}
    await protect(wc,grp,t.audioApproved,increment,()=>{
      if(t.setupFailed||wc.isDestroyed()||!grp.live||grp.tabs.get(nativeId)!==t)return;
      t.networkGate=true;allowNetwork();
    },stage=>{if(!t.setupFailed)t.protectionPhase=stage;});
  }
  // A broken engine must report a failure rather than hold a request forever.
  // The timer NEVER opens the gate. Pending requests are rejected, and any
  // later requests for this failed view are denied until a new tab is created.
  let deadline;
  const timeout=new Promise((_,no)=>{deadline=setTimeout(()=>no(Error('Privacy setup timeout')),20000);deadline.unref?.();});
  wc.once('destroyed',()=>{refuseNetwork(Error('Tab closed'));clearTimeout(deadline);});
  t.ready=Promise.race([initialize(),timeout]).catch(e=>{t.setupFailed=true;t.networkGate=false;refuseNetwork(e);throw e;}).finally(()=>clearTimeout(deadline));
  t.ready.catch(()=>{t.downloadIssue={reason:'context'};t.status='failed';t.busy=false;if(!wc.isDestroyed())wc.stop();send();});return t;
}
async function makeTab(url=''){
  const grp=group;if(!grp||!grp.live||grp.tabs.size>=64)return false;
  const approved=audioOrigins(source.audio);
  const view=new WebContentsView({webPreferences:tabPrefs(grp,approved)}), t=register(view,grp,url,true,approved);
  await t.ready;select(t.contents.id);if(url)go(t,url);return true;
}
// The immutable Blink/preload configuration requires a fresh WebContents.
// Recreate only the requested tab, preserving its session and tab position.
// This is an explicit user action; other tabs must not be reloaded.
async function changeSiteAudio(old,arg){
  const grp=group,approved=audioChange(old,arg);
  if(!approved||!grp?.live||current()!==old||grp.tabs.get(old.contents.id)!==old)return false;
  const url=old.contents.getURL(),oldId=old.contents.id,epoch=old.scrapeEpoch;
  let next;
  const valid=()=>group===grp&&grp.live&&current()===old&&grp.tabs.get(oldId)===old&&!old.contents.isDestroyed()&&old.scrapeEpoch===epoch&&old.contents.getURL()===url;
  try{
    const view=new WebContentsView({webPreferences:tabPrefs(grp,approved)});
    next=register(view,grp,url,true,approved);layout();
    await next.ready;
    if(!valid())throw Error('changed page');
    const id=next.contents.id;
    const entries=[...grp.tabs].filter(([key])=>key!==id).map(([key,tab])=>key===oldId?[id,next]:[key,tab]);
    releasePointerLock(old);
    old.clipboardGate.clear();
    grp.tabs.clear();for(const [key,tab] of entries)grp.tabs.set(key,tab);
    select(id);detach(old);
    return go(next,url);
  }catch{
    if(next&&grp.tabs.get(next.contents.id)===next&&current()!==next){grp.tabs.delete(next.contents.id);detach(next);}
    layout();send();return false;
  }
}
function reloadTab(t,hard=false){
  const grp=group,wc=t?.contents;
  if(!grp?.live||rotating||!wc||wc.isDestroyed()||grp.tabs.get(wc.id)!==t||t.setupFailed||!t.networkGate||
     !webURL(wc.getURL()))return false;
  // Do not reload the old document during an explicit pending address-bar
  // navigation. Chromium owns the actual history entry, including SPA routes
  // and POST semantics; never reconstruct it with loadURL or replay requests.
  if(t.pending&&t.pending!==wc.getURL()&&t.url===t.pending&&wc.isLoadingMainFrame())return false;
  if(pageFind.session?.tab===t)pageFind.close();
  t.detached?.find.close();
  tools.clearLoginStep(t);
  t.status='';t.downloadIssue=null;t.scrapeEpoch++;
  if(!t.detached){panel=false;tools.hide();layout();}
  releasePointerLock(t);t.clipboardGate.clear();
  if(hard)wc.reloadIgnoringCache();else wc.reload();
  send();return true;
}
function go(t,url,directChoice=false){
  if(!t||!webURL(url)||t.contents.isDestroyed()||!group?.live||group.tabs.get(t.contents.id)!==t)return false;
  // Default to the server's own flow, preserving any required intermediate
  // cookies and navigation. Direct signed target is an explicit fallback only.
  const direct=directChoice?chipNavigation(url,adapter,rules,t.contents.id):null;
  if(directChoice&&!direct)return false;
  clearChip(t);
  if(beginChip(t,url,'wrapper')){
    if(direct){noteChip(t,'direct',direct);url=direct;}
    else noteChip(t,'original',url);
  }
  if(pageFind.session?.tab===t)pageFind.close();t.detached?.find.close();tools.cancelLoginObservation(t);t.url=url;t.pending=url;t.status='';t.downloadIssue=null;if(!t.detached){panel=false;tools.hide();}layout();send();
  t.ready.then(()=>t.contents.loadURL(url)).catch(error=>{if(!t.contents.isDestroyed()&&error.code!=='ERR_ABORTED'&&t.pending===url&&!t.contents.isLoading()){t.busy=false;t.status='failed';send();}});
  return true;
}
async function command(action,arg){
  if(shuttingDown)return false;
  const t=current(), wc=t?.contents, hist=wc?.navigationHistory;
  if(action==='tool.list'&&arg==='search'||typeof action==='string'&&action.startsWith('tool.search.')){
    if(tools.section!=='search'||!panel)return {ok:false,error:'unavailable'};
    const de=language().code==='de',op=action==='tool.list'?'stats':action.slice('tool.search.'.length);
    try{
      if(['stats','search'].includes(op))return {ok:true,value:await localSearch.request(op,arg)};
      if(op==='stop')return {ok:true,value:await localSearch.request('stop')};
      if(op==='start'){
        const config=await localSearch.request('stats');
        const host=arg?.host,port=arg?.port;
        if(!config.interfaces.includes(host)||!Number.isInteger(port)||port<1024||port>65535)return {ok:false,error:'invalid'};
        const answer=await dialog.showMessageBox(win,{type:'warning',message:de?'Freigegebene Suche starten?':'Start shared search?',detail: (de?'Nur ausdrücklich veröffentlichte Titel, URLs, Textauszüge und separat freigegebene Offline-Webseiten. Dienst läuft nur während der Browser geöffnet ist. Unverschlüsseltes HTTP: LAN nur in vertrauenswürdigen Netzen; im Internet ausschließlich über einen eigenen HTTPS-Reverse-Proxy.':'Only explicitly published titles, URLs, snippets and separately approved offline pages. The service runs only while the browser is open. Unencrypted HTTP: use LAN only on trusted networks; use your own HTTPS reverse proxy for internet access.')+'\n\n'+host+':'+port,buttons:de?['Abbrechen','Starten']:['Cancel','Start'],defaultId:0,cancelId:0});
        if(answer.response!==1||tools.section!=='search')return {ok:false,error:'unavailable'};
        return {ok:true,value:await localSearch.request('start',{host,port})};
      }
      if(!Number.isSafeInteger(arg)||arg<1)return {ok:false,error:'invalid'};
      if(['detail','unpublish','unpublishArchive'].includes(op))return {ok:true,value:await localSearch.request(op,arg)};
      if(op==='view'){
        const html=await localSearch.request('archiveHTML',arg);
        if(tools.section!=='search'||!panel||rotating||!win||win.isDestroyed())return {ok:false,error:'unavailable'};
        const ok=await offlineViewer.open(html,{parent:win,icon:nativeImage.createFromPath(ICON),de});
        return ok?{ok:true}:{ok:false,error:'storage'};
      }
      if(op==='publishArchive'){
        const row=await localSearch.request('detail',arg);
        if(!row||!row.archived||!publishURL(row.url)||tools.section!=='search'||!panel)return {ok:false,error:'publication'};
        const answer=await dialog.showMessageBox(win,{type:'warning',title:'TMP Networks Search',
          message:de?'Vollständige Offline-Webseite extern freigeben?':'Share the full offline page externally?',
          detail:[row.title,row.url,de?'Jeder mit dem Freigabelink kann die gespeicherte HTML-Kopie einschließlich eingebetteter Bilder und sämtlicher darin enthaltener Texte herunterladen oder kopieren. Prüfe die Offline-Ansicht vorher. Keine privaten oder vertraulichen Inhalte freigeben. Die Freigabe gilt nur für diese archivierte Version.':'Anyone with the share link can download or copy the stored HTML, including embedded images and all contained text. Review the offline page first. Do not share private or confidential content. Approval applies only to this archived version.'].join('\n\n'),
          buttons:de?['Abbrechen','Offline-Webseite freigeben']:['Cancel','Share offline page'],defaultId:0,cancelId:0});
        if(answer.response!==1||tools.section!=='search'||!panel||rotating)return {ok:false,error:'unavailable'};
        return {ok:true,value:await localSearch.request('publishArchive',{id:arg,updated:row.updated})};
      }
      if(op==='publish'||op==='remove'||op==='archive'){
        const row=await localSearch.request('detail',arg);
        if(!row||tools.section!=='search')return {ok:false,error:'missing'};
        if(op==='archive'){
          const choice=await dialog.showSaveDialog(win,{title:de?'Offline-Kopie speichern':'Save offline copy',defaultPath:'TMP-Snapshot.html',filters:[{name:'HTML',extensions:['html']}],properties:['showOverwriteConfirmation']});
          if(choice.canceled||!choice.filePath||tools.section!=='search')return {ok:false,error:'unavailable'};
          return {ok:true,value:await localSearch.request('archive',{id:arg,file:choice.filePath})};
        }
        if(op==='publish'&&!publishURL(row.url))return {ok:false,error:'publication'};
        const answer=await dialog.showMessageBox(win,{type:'warning',title:'TMP Networks Search',message:op==='publish'?(de?'Diesen Eintrag freigeben?':'Publish this entry?'):(de?'Eintrag und Archiv löschen?':'Delete entry and archive?'),
          detail:op==='publish'?[row.title,row.url,row.summary,de?'Nur veröffentlichen, wenn diese Angaben öffentlich sein dürfen. Keine HTML-Kopie oder Medien werden freigegeben.':'Publish only if these details may be public. No HTML archive or media is shared.'].join('\n\n'):row.url,
          buttons:de?['Abbrechen',op==='publish'?'Freigeben':'Löschen']:['Cancel',op==='publish'?'Publish':'Delete'],defaultId:0,cancelId:0});
        if(answer.response!==1||tools.section!=='search')return {ok:false,error:'unavailable'};
        if(op==='remove')offlineViewer.close();
        return {ok:true,value:await localSearch.request(op,op==='publish'?{id:arg,updated:row.updated}:arg)};
      }
      return {ok:false,error:'invalid'};
    }catch(error){return {ok:false,error:error.message==='publication'?'publication':error.message==='missing'?'missing':'storage'};}
  }
  if(typeof action==='string'&&action.startsWith('tool.')){
    if(['tool.historyClear','tool.historyDelete'].includes(action)&&group)group.closedTabs.length=0;
    const result=await tools.command(action,arg);
    if(['tool.historyClear','tool.historyDelete'].includes(action))send();
    return result;
  }
  if(action==='devtools')return pageDevTools(t);
  if(action==='tab.detach')return openDetached(arg);
  if(action==='tab.menu'){
    const id=arg?.id,tab=group?.tabs.get(id);if(!tab||tab.detached||!win||win.isDestroyed())return false;
    const de=language().code==='de';
    Menu.buildFromTemplate([{label:de?'Tab in neues Fenster verschieben':'Move tab to new window',enabled:!!webURL(tab.contents.getURL()),click:()=>void enqueue(()=>openDetached(id))},{label:de?'Tab schließen':'Close tab',click:()=>void enqueue(()=>command('close',id))}]).popup({window:win});return true;
  }
  if(action==='addressFocus'){win.webContents.focus();win.webContents.send('address-focus');return true;}
  if(action==='menuFocus'){win.webContents.focus();win.webContents.send('menu-focus');return true;}
  if(action==='fullScreen'){win.setFullScreen(!win.isFullScreen());return true;}
  if(action==='toggleBookmarks'){bookmarkBar=!bookmarkBar;send();return true;}
  if(action==='shortcutHelp'){
    const de=language().code==='de';
    await dialog.showMessageBox(win,{type:'info',title:de?'Tastenkürzel':'Keyboard shortcuts',message:de?'Tastenkürzel im Privacy Browser':'Privacy Browser keyboard shortcuts',detail:shortcutRows(de,process.platform).map(([name,key])=>name+' — '+key).join('\n')});return true;
  }
  if(action==='tabCycle'||action==='tabNumber'){
    const id=tabTarget(mainKeys(),selected,action,arg);return id!==null&&select(id);
  }
  if(action==='reopenTab'){
    const grp=group;if(!grp?.live||!grp.closedTabs.length||grp.tabs.size>=64)return false;
    const entry=grp.closedTabs.pop();
    try{
      if(!await makeTab(entry.url)){grp.closedTabs.push(entry);return false;}
      const id=selected,rest=mainEntries(grp).filter(([key])=>key!==id);
      rest.splice(Math.min(entry.index,rest.length),0,[id,grp.tabs.get(id)]);rest.push(...[...grp.tabs].filter(([,tab])=>tab.detached));
      grp.tabs.clear();for(const [key,value] of rest)grp.tabs.set(key,value);
      send();return true;
    }catch{if(grp===group&&grp.live)grp.closedTabs.push(entry);return false;}
  }
  if(action==='homeCurrent')return tools.homepage.url?go(t,tools.homepage.url):makeTab();
  if(action==='findOpen'||action==='findStep'){
    if(action==='findStep'&&pageFind.valid(t)&&pageFind.session.query){
      const ok=await pageFind.step(t,arg===-1?-1:1);send();return ok;
    }
    if(!pageFind.open(t))return false;
    panel=false;tools.hide();layout();win.webContents.focus();send();win.webContents.send('find-focus');return true;
  }
  if(action==='findClose'){pageFind.close();send();if(!panel&&t?.url)wc.focus();return true;}
  if(action==='findQuery'){
    if(!pageFind.valid(t)||panel||!arg||typeof arg!=='object')return false;
    const ok=await pageFind.search(t,arg.query,arg.matchCase===true,arg.direction===-1?-1:1);send();return ok;
  }
  if(action==='savePage'){
    if(!t?.url||panel||wc.isDestroyed())return false;
    const owner=group,epoch=t.scrapeEpoch,url=wc.getURL();
    return saveMhtml({wc,win,dialog,de:language().code==='de',current:()=>group===owner&&owner.live&&current()===t&&!panel&&!wc.isDestroyed()&&t.scrapeEpoch===epoch&&wc.getURL()===url});
  }
  if(action==='toolbar.height'){
    if(!Number.isInteger(arg)||arg<84||arg>480)return false;
    if(navHeight!==arg){navHeight=arg;layout();}return true;
  }
  if(action==='about')return openAbout();
  if(action==='defaultBrowser')return chooseDefault({dialog,shell,win,de:language().code.startsWith('de')});
  if(action==='audioSite')return changeSiteAudio(t,arg);
  if(action==='confirmRotate'){win.webContents.send('rotate-confirm');return true;}
  if(typeof action==='string'&&action.startsWith('menu.')){
    const owner=group;
    // Do not probe the internal service at startup, during browsing or on
    // opening ordinary menus. Only an explicit archive-menu request checks it.
    if(action==='menu.scraper'){
      await scraper.checkServer();
      if(shuttingDown||owner!==group||current()!==t||!win||win.isDestroyed())return false;
    }
    const lang=language(), words=chromeWords(lang.code), extra=lang.labels;
    return showMenu(action.slice(5),arg,{win,platform:process.platform,code:lang.code,words,labels:extra,tools,tab:t,current,
      epoch:t?.scrapeEpoch,canInspect:canInspect(t,group),devtools:!!t&&!t.contents.isDestroyed()&&t.contents.isDevToolsOpened(),canReopen:!!group?.closedTabs.length,audioSite:audioSite(t),scraper,updates,about:openAbout,version:app.getVersion(),bar:bookmarkBar,bookmarks:tools.bar,panel,
      bookmarkLabel:extra.bookmarkMenu||words.bookmarks,passwordLabel:extra.passwordMenu||words.profile,videosLabel:extra.videoMenu||'Videos',
      toggleBar(){bookmarkBar=!bookmarkBar;send();},run:(a,b)=>void enqueue(()=>command(a,b))});
  }
  if(action==='stop'){if(t?.busy)wc.stop();return true;}

  if(action==='new')return makeTab(tools.homepage.auto?tools.homepage.url:'');
  if(action==='home')return makeTab(tools.homepage.url);
  if(action==='chipRetry'){
    const raw=t?.chipWrapper;
    if(!raw||t.busy||t.chipTrace?.some(x=>x.stage==='download')||!['direct','original'].includes(arg)||
       !chipNavigation(raw,adapter,rules,t.contents.id))return false;
    return go(t,raw,arg==='direct');
  }
  if(action==='chipCopyTrace'){
    if(!t?.chipTrace?.length)return false;
    // Only the already-redacted local diagnostic, no signed URLs or headers.
    clipboard.writeText(JSON.stringify({version:app.getVersion(),platform:process.platform,
      mode:source.mode,proxy:!!group?.route,issue:t.downloadIssue||null,events:t.chipTrace},null,2));
    return true;
  }
  if(action==='select')return select(arg);
  if(action==='close'){
    const close=arg?group?.tabs.get(arg):t;if(!close||close.detached)return false;
    if(mainKeys().length===1){if(!detachedWindows.size){win.close();return true;}if(!await makeTab())return false;}
    const id=close.contents.id,keys=mainKeys(),index=keys.indexOf(id);
    const original=restorableURL(close.contents.getURL());
    if(original){group.closedTabs.push({url:original.href,index});if(group.closedTabs.length>20)group.closedTabs.shift();}
    if(pageFind.session?.tab===close)pageFind.close();
    group.tabs.delete(id);detach(close);
    const remaining=mainKeys();return select(remaining.includes(selected)?selected:remaining[Math.min(index,remaining.length-1)]);
  }
  if(action==='go'){const u=address(arg);return !!u&&go(t,u.href);}
  if(action==='back'&&hist?.canGoBack()){tools.cancelLoginObservation(t);hist.goBack();}
  if(action==='next'&&hist?.canGoForward()){tools.cancelLoginObservation(t);hist.goForward();}
  if(action==='reload'||action==='hardReload')return reloadTab(t,action==='hardReload');
  if(action==='panel'){pageFind.close();panel=tools.section?true:!panel;tools.hide();layout();}
  if(action==='rotate')return reset();
  if(action==='find'&&typeof arg==='string'&&arg.trim()&&wc){if(!pageFind.open(t))return false;panel=false;tools.hide();layout();const ok=await pageFind.search(t,arg.slice(0,512));send();return ok;}
  if(action==='print'&&t?.url)wc.print({silent:false});
  if(action==='zoomIn'&&wc)wc.setZoomLevel(Math.min(5,wc.getZoomLevel()+.5));
  if(action==='zoomOut'&&wc)wc.setZoomLevel(Math.max(-4,wc.getZoomLevel()-.5));
  if(action==='zoomReset'&&wc)wc.setZoomLevel(0);
  if(action==='save'){
    try{
      if(!arg||typeof arg!=='object')return false;
      const next={...source};for(const k of Object.keys(source))if(Object.hasOwn(arg,k))next[k]=arg[k];
      const cfg=adapter.parseConfig(next), exits=routes(next.proxies);
      audioOrigins(next.audio);if(![0,15,30,60].includes(next.minutes))return false;
      const changeRoute=next.proxies!==source.proxies,changeAudio=next.audio!==source.audio;
      if(changeAudio&&detachedWindows.size&&!changeRoute){await dialog.showMessageBox(win,{type:'info',message:language().code==='de'?'Bitte verschobene Tabs zuerst ins Hauptfenster zurückholen, bevor die globale Audio-Einstellung geändert wird.':'Return detached tabs to the main window before changing the global audio setting.'});return false;}
      source=next;rules=cfg;pool=exits;
      if(changeRoute){sequence=-1;return reset();}
      armRotation();
      if(changeAudio){
        const pages=[...group.tabs.values()].map(t=>t.url), old=[...group.tabs.values()],prev=[...group.tabs.keys()].indexOf(selected);
        for(const t of old)group.tabs.delete(t.contents.id);
        for(const url of pages)await makeTab(url);
        const keys=[...group.tabs.keys()];if(keys[prev])select(keys[prev]);
        for(const t of old)detach(t);
      }else for(const t of group.tabs.values())if(t.url)t.contents.reload();
    }catch{return false;}
  }
  send();return true;
}

let cachedLanguage;
function language() {
  if(cachedLanguage)return cachedLanguage;
  const locale=app.getLocale().replaceAll('-','_'), base=path.join(__dirname,'shared','_locales');
  const names=fs.readdirSync(base);
  const chosen=names.find(n=>n.toLowerCase()===locale.toLowerCase())||
    names.find(n=>n.toLowerCase().split('_')[0]===locale.toLowerCase().split('_')[0])||'en';
  const messages=JSON.parse(fs.readFileSync(path.join(base,chosen,'messages.json'),'utf8'));
  const labels=Object.fromEntries(Object.entries(messages).map(([k,v])=>[k,v.message]));
  const terms=require('./chrome-words.cjs').extraWords(chosen);
  Object.assign(labels,terms);
  // Chromium supports explicitly approved HTTP origins for local games too.
  if(chosen==='de')labels.audio='WebAudio-Wiedergabe für diese HTTP-/HTTPS-Ursprünge erlauben';
  else if(chosen==='en')labels.audio='Allow Web Audio playback for these HTTP/HTTPS origins';
  return cachedLanguage={code:chosen,labels,chrome:chromeWords(chosen)};
}
Promise.all([app.whenReady(),cleaner]).then(async()=>{
  Menu.setApplicationMenu(null);
  const ui=session.fromPartition(partition(),{cache:false});seal(ui);seal(session.defaultSession);
  session.defaultSession.webRequest.onBeforeRequest({urls:['<all_urls>']},(_d,cb)=>cb({cancel:true}));
  const assets=new Map([['detached.html','text/html; charset=utf-8'],['detached.js','text/javascript; charset=utf-8'],['detached.css','text/css; charset=utf-8'],['index.html','text/html; charset=utf-8'],['ui.js','text/javascript; charset=utf-8'],['address.js','text/javascript; charset=utf-8'],['ui.css','text/css; charset=utf-8'],['tmp-theme.css','text/css; charset=utf-8'],['library.js','text/javascript; charset=utf-8'],['words.js','text/javascript; charset=utf-8'],['chrome.js','text/javascript; charset=utf-8'],['chrome.css','text/css; charset=utf-8'],['tmp-scraper.png','image/png'],['privacy-browser.png','image/png'],['tmp-networks-logo.png','image/png'],['about.css','text/css; charset=utf-8'],['about.js','text/javascript; charset=utf-8'],...ABOUT_ROUTES.map(n=>[n,'text/html; charset=utf-8'])]);
  const allowed=new Set([...assets.keys()].map(n=>'privacy-ui://shell/'+n));
  ui.protocol.handle('privacy-ui',async req=>{
    if(req.method!=='GET'||!allowed.has(req.url))return new Response(null,{status:404});
    const name=new URL(req.url).pathname.slice(1);
    const body=ABOUT_ROUTES.includes(name)?renderAbout({de:name==='about-de.html',version:app.getVersion(),chrome:process.versions.chrome,electron:process.versions.electron}):await fs.promises.readFile(path.join(__dirname,'ui',name));
    return new Response(body,{headers:{'Content-Type':assets.get(name),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  });
  ui.webRequest.onBeforeRequest({urls:['<all_urls>']},(d,cb)=>cb({cancel:!allowed.has(d.url)&&!(d.resourceType==='image'&&d.url.length<=32800&&/^data:image\/(?:gif|png|x-icon);base64,[A-Za-z0-9+/]+=*$/.test(d.url))}));
  const overlay=()=>({color:'#101c2b',symbolColor:'#f1f5fc',height:27});
  const icon=nativeImage.createFromPath(ICON);
  if(icon.isEmpty())throw Error('Missing Privacy Browser icon');
  if(process.platform==='darwin')app.dock?.setIcon(icon);
  win=new BrowserWindow({title:'Privacy Browser',icon,width:1120,height:780,minWidth:560,minHeight:380,backgroundColor:nativeTheme.shouldUseDarkColors?'#0b111c':'#f3f7fc',titleBarStyle:'hidden',
    ...(process.platform==='darwin'?{trafficLightPosition:{x:12,y:8}}:{titleBarOverlay:overlay()}),
    webPreferences:{...seals,session:ui,preload:path.join(__dirname,'preload.cjs')}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.on('will-attach-webview',e=>e.preventDefault());
nativeTheme.on('updated',()=>{if(win&&!win.isDestroyed()&&process.platform!=='darwin')win.setTitleBarOverlay(overlay());});
  win.webContents.on('context-menu',(_event,params)=>{
    const wc=win.webContents;
    const active=()=>!win.isDestroyed()&&!wc.isDestroyed()&&wc.getURL()===uiURL;
    if(!active())return;
    const items=editingItems(params,wc,active,app.getLocale().startsWith('de'));
    if(items.length)Menu.buildFromTemplate(items).popup({window:win});
  });
  toolbarKeys(win.webContents);win.on('resize',layout);
  win.on('blur',()=>releasePointerLock(current()));
  // On macOS Cmd+Q/application termination starts before individual window
  // close events. Hold that entire native shutdown until the vault commit
  // completes. Repeated close/quit requests must not bypass the barrier.
  const beginShutdown=()=>{
    if(shuttingDown)return;
    shuttingDown=true;clearTimeout(timer);pageFind.close();scraper.reset();updates.cancel();offlineViewer.close();
    void enqueue(async()=>{
      const old=group;if(old)old.live=false;
      let ready=false;
      try{await tools.rotate(old,{forget:false});ready=!tools.sessionError;}
      catch{console.error('Privacy Browser: session shutdown failed');}
      try{
        group=null;if(old)for(const t of old.tabs.values())detach(t);
        await localSearch.close();
        if(ready)await updates.launchPending();
        else{
          const file=updates.pending?.file;updates.pending=null;
          const de=language().code==='de';
          console.error('Privacy Browser: website session checkpoint failed; previous encrypted snapshot retained');
          if(!win.isDestroyed())await dialog.showMessageBox(win,{type:'warning',title:'Privacy Browser',
            message:de?'Website-Anmeldungen konnten nicht vollständig gespeichert werden.':'Website sessions could not be fully saved.',
            detail:(de?'Der zuletzt erfolgreich gespeicherte verschlüsselte Stand bleibt erhalten.':'The last successfully saved encrypted snapshot is retained.')+(file?(de?' Update abgebrochen.':' Update cancelled.'):'')});
        }
      }finally{shutdownComplete=true;app.quit();}
    }).catch(()=>{console.error('Privacy Browser: shutdown cleanup failed');shutdownComplete=true;app.quit();});
  };
  app.on('before-quit',event=>{
    if(shutdownComplete)return;
    event.preventDefault();beginShutdown();
  });
  win.on('close',event=>{
    if(shutdownComplete)return;
    event.preventDefault();beginShutdown();
  });
  ipcMain.on('login-candidate',(event,value)=>tools.candidate(event,value));
  ipcMain.on('login-observation',(event,value)=>tools.observation(event,value));
  ipcMain.on('login-form-ready',event=>{void enqueue(()=>tools.autoFill(event));});
  ipcMain.handle('detached-command',(event,action,arg)=>{
    const e=detachedWindows.get(event.sender.id);
    if(!e||e.window.isDestroyed()||event.sender!==e.window.webContents||event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==detachedURL)throw Error('Invalid detached sender');
    if(action==='snapshot')return detachedState(e);
    if(shuttingDown)return false;
    return enqueue(()=>detachedCommand(e,action,arg));
  });
  ipcMain.handle('command',(event,action,arg)=>{
    if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==uiURL)throw Error('Invalid sender');
    if(action==='snapshot')return state();
    if(shuttingDown)return false;
    if(action==='address.suggest'){
      if(rotating||!group?.live||typeof arg!=='string'||arg.length>512)return {revision:tools.addressRevision,rows:[]};
      try{return {revision:tools.addressRevision,rows:tools.addressSuggestions(arg)};}catch{return {revision:tools.addressRevision,rows:[]};}
    }
    if(action==='init')return {...state(),language:language()};
    if(action==='tool.whois')return tools.command(action,arg);
    return enqueue(()=>command(action,arg));
  });
  await startGroup();
  await makeTab(pendingLinks.shift()||'');await win.loadURL(uiURL);
  for(const url of pendingLinks.splice(0))await makeTab(url);
  linkReady=true;armRotation();updates.arm();
}).catch(error=>{console.error('Privacy Browser startup:',error.message);app.exit(1);});
app.on('window-all-closed',()=>app.quit());
app.on('certificate-error',(e,wc,url,error,cert,reply,isMainFrame)=>{
  e.preventDefault();const grp=group,tab=grp?.tabs.get(wc?.id);
  permit({grp,tab,url,error,cert,reply,isMainFrame,dialog,win:tabWindow(tab),de:app.getLocale().startsWith('de'),send:()=>{tools.configureTab(tab);tools.siteSessions.schedule(grp);send();}});
});


