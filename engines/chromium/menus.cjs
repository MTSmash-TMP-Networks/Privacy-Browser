'use strict';
const {Menu,dialog}=require('electron');
const fs=require('node:fs');
const {ENDPOINT}=require('./integrations/tmp-scraper/sender.cjs');
const menuKeys=['file','edit','view','history','bookmarks','profile','tools','help'];
function showMenu(id,pos,h){
  if(![...menuKeys,'more','scraper','bookmarkMore'].includes(id))return false;
  const {win,words:w,labels:l,tab,tools,scraper}=h;
  const de=h.code==='de', sep={type:'separator'};
  const item=(label,click,enabled=true)=>({label,click,enabled});
  const run=(label,cmd,arg,enabled=true)=>item(label,()=>h.run(cmd,arg),enabled);
  const section=(label,id)=>run(label,'tool.open',id);
  const mod=h.platform==='darwin'?'⌘':de?'Strg':'Ctrl',shift=de?'Umschalt':'Shift';
  const key=(label,keys)=>label+' ('+keys+')',modKey=(label,k)=>key(label,mod+'+'+k);
  const focusAddress=()=>{win.webContents.focus();win.webContents.send('address-focus');};
  const bm=h.bookmarks,sc=scraper.summary();
  const visibleResult=sc.destination==='local'||sc.serverAvailable||sc.collecting;
  const popup=()=>h.run('menu.scraper');
  const imp=()=>win.webContents.send('bookmark-import');
  const star=()=>win.webContents.send('bookmark-action');
  const current=()=>h.current()===tab && !tab?.contents.isDestroyed();
  const diagnostics={
    scan:['Die letzte Bilderfassung ist fehlgeschlagen.','The last image scan failed.'],
    'scan-size':['Die aktuelle Seite ist zu groß für die Erfassung.','The current page is too large to scan.'],
    'snapshot-size':['Das Seitenlayout überschreitet die Archivgrenze.','The page layout exceeds the archive limit.'],
    snapshot:['Die Offline-Kopie konnte nicht erstellt werden.','Could not create the offline copy.'],
    layout:['Das ursprüngliche Profilraster wurde nicht erkannt. Scrolle zum Profilanfang zurück und versuche es erneut.','The original profile grid was not detected. Return to the top of the profile and retry.'],
    changed:['Die Seite hat sich während der Vorbereitung geändert. Bitte erneut senden.','The page changed during preparation. Retry sending.'],
    'payload-size':['Das Archiv überschreitet 128 MiB.','The archive exceeds 128 MiB.'],
    'server-size':['Der Server lehnt die Größe ab (HTTP 413).','The server rejected the size (HTTP 413).'],
    server:['Der Server hat die Übertragung abgelehnt.','The server rejected the transfer.'],
    network:['Die Verbindung zum TMP-Indexer ist fehlgeschlagen.','The connection to the TMP indexer failed.'],
    timeout:['Die Übertragung hat das Zeitlimit überschritten.','The transfer exceeded its time limit.'],
    'local-quota':['Das lokale Archivlimit ist erreicht.','Local archive quota reached.'],
    'local-storage':['Die lokale Suchdatenbank konnte nicht speichern.','Local search database could not save.']
  };
  const reason=s=>diagnostics[s.detail]?.[de?0:1]||l[s.message]||l.failed;
  const manualSend=async (collected,target='server')=>{
    const ok=await scraper.send(tab,false,true,collected,target);
    if(ok||!current()||tab.scrapeEpoch!==h.epoch)return;
    const s=scraper.summary();
    const info=[reason(s),s.http?'HTTP '+s.http:'',s.payloadBytes?((s.payloadBytes/1048576).toFixed(2)+' MiB'):'',s.collecting?(de?'Die Sammlung bleibt erhalten.':'The collection is retained.'):'',scraper.exportHTML(tab)?(de?'Die erstellte HTML-Kopie kann im Sammler-Menü lokal gespeichert werden.':'Save the generated HTML copy from the scraper menu.'):''].filter(Boolean).join('\n');
    await dialog.showMessageBox(win,{type:'warning',title:de?'Webseitenarchiv':'Web archive',message:target==='local'?(de?'Lokale Speicherung nicht abgeschlossen':'Local capture not completed'):(de?'Übertragung nicht abgeschlossen':'Transfer not completed'),detail:info});
  };
  const scr=sc.serverAvailable?[{label:de?'Interner TMP-Indexer':'Internal TMP indexer',enabled:false},{label:ENDPOINT,enabled:false},
    {label:de?'Unverschlüsseltes HTTP · direkte lokale Verbindung · HTML, Text und Medien-URLs':'Unencrypted HTTP · direct local connection · HTML, text and media URLs',enabled:false},sep,
    item(de?'Seite jetzt senden …':'Send page now …',async()=>{
      if(!current()||tab.scrapeEpoch!==h.epoch)return;
      const result=await dialog.showMessageBox(win,{type:'warning',title:'TMP Scraper Sender',message:de?'Visuelle Kopie dieser Seite übertragen?':'Send a visual copy of this page?',detail:de?'Nur öffentliche Seiten ohne persönliche oder vertrauliche Inhalte senden. Layout, sichtbare Texte und geladene Bilder (soweit verfügbar; bei Größenlimit kompakte Kopie) werden an '+ENDPOINT+' über unverschlüsseltes HTTP übertragen. Die Kopie enthält keine aktiven Skripte.':'Only send public pages without personal or confidential content. Layout, visible text and loaded images (where available; compact copy on size limit) are sent to '+ENDPOINT+' over unencrypted HTTP. The copy contains no active scripts.',buttons:de?['Abbrechen','Kopie senden']:['Cancel','Send copy'],defaultId:0,cancelId:0});
      if(result.response===1&&current()&&tab.scrapeEpoch===h.epoch)void manualSend(false);
    },sc.available&&!sc.busy&&!tab?.busy&&!sc.collecting),
    {label:(de?'Kompakt-Automodus für ':'Compact auto-send for ')+(sc.origin||'…'),type:'checkbox',checked:sc.auto,enabled:sc.available&&!sc.collecting,click:async entry=>{if(!current())return;if(!entry.checked){scraper.auto(tab,sc.origin,false);return;}const decision=await dialog.showMessageBox(win,{type:'warning',title:de?'Interner TMP-Indexer':'Internal TMP indexer',message:de?'Interne automatische Übertragung aktivieren?':'Enable internal automatic transfer?',detail:de?'Besuchte öffentliche Seiten dieser Origin werden bis zum Identitätswechsel in kompakter Form über unverschlüsseltes HTTP an den internen Indexer gesendet. Keine vertraulichen Inhalte erfassen.':'Visited public pages on this origin are sent in compact form over unencrypted HTTP to the internal indexer until identity rotation. Do not capture confidential content.',buttons:de?['Abbrechen','Aktivieren']:['Cancel','Enable'],defaultId:0,cancelId:0});if(decision.response===1&&current()&&tab.scrapeEpoch===h.epoch&&await scraper.checkServer()&&current()&&tab.scrapeEpoch===h.epoch)scraper.auto(tab,sc.origin,true);}}]:[];
  scr.unshift({label:de?'Webseitenarchiv':'Web archive',enabled:false},item(de?'Eigene Suchmaschine öffnen':'Open personal search',()=>h.run('tool.open','search')),sep);
  const localSave=async collected=>{
    if(!current()||tab.scrapeEpoch!==h.epoch)return;
    const c=scraper.collection;
    const result=await dialog.showMessageBox(win,{type:'warning',title:'TMP Networks Search',message:de?'Seite lokal indexieren?':'Index page locally?',detail:de?'HTML-Kopie, Text und Medien-URLs bleiben auf diesem Gerät und werden dauerhaft unverschlüsselt im lokalen Sucharchiv gespeichert. Nur Inhalte erfassen, die du speichern darfst. Keine Übertragung an den Server.':'HTML copy, text and media URLs remain on this device in a persistent unencrypted local search archive. Only capture content you may store. No server transfer.',buttons:de?['Abbrechen','Lokal speichern']:['Cancel','Save locally'],defaultId:0,cancelId:0});
    if(result.response===1&&current()&&tab.scrapeEpoch===h.epoch&&scraper.collection===c)void manualSend(collected,'local');
  };
  if(!sc.collecting){
    scr.push(item(de?'Seite lokal indexieren …':'Index page locally …',()=>localSave(false),sc.available&&!sc.busy&&!tab?.busy));
    scr.push({label:(de?'Lokal-Automodus für ':'Local auto-index for ')+(sc.origin||'…'),type:'checkbox',checked:sc.localAuto,enabled:sc.available&&!sc.busy,click:async entry=>{
      if(!current())return;
      if(!entry.checked){scraper.auto(tab,sc.origin,false,'local');return;}
      const answer=await dialog.showMessageBox(win,{type:'warning',message:de?'Lokalen Automodus für diese Website aktivieren?':'Enable local auto-index for this site?',detail:de?'Besuchte Seiten dieser Origin werden bis zum Identitätswechsel lokal und dauerhaft gespeichert. Keine Serverübertragung. Nur für geeignete Inhalte aktivieren.':'Visited pages of this origin are saved locally until identity rotation. No server transfer. Enable only for appropriate content.',buttons:de?['Abbrechen','Aktivieren']:['Cancel','Enable'],defaultId:0,cancelId:0});
      if(answer.response===1&&current()&&tab.scrapeEpoch===h.epoch)scraper.auto(tab,sc.origin,true,'local');
    }});
  }else scr.push(item(de?'Sammlung lokal indexieren …':'Index collection locally …',()=>localSave(true),sc.collectionReady));
  scr.push(sep);
  if(!sc.collecting){
    scr.push(item(de?'Bilder sammeln (Scrollen/Galerien) …':'Collect images (scroll/gallery) …',async()=>{
      if(!current()||tab.scrapeEpoch!==h.epoch)return;
      const result=await dialog.showMessageBox(win,{type:'info',title:de?'Webseitenarchiv':'Web archive',
        message:de?'Bilder lokal sammeln?':'Collect images locally?',
        detail:de?'Nur öffentliche Inhalte verwenden. Scrolle durch das Profil und öffne Galeriebilder selbst. Beginne oben im Profil. Der Sammler merkt sich die sichtbaren Profilbeiträge, ihre Reihenfolge und bereits geladene Bildressourcen für bis zu 20 Minuten. Nur bereits geladene Bilddaten werden ohne zusätzliche Seitenabrufe gespeichert. Keine automatischen Seitenaufrufe oder Übertragungen; der Automodus für diese Website wird ausgeschaltet. Bereits erkannte Instagram-Beiträge des Ausgangsprofils bleiben auch beim vollständigen Öffnen in der Sammlung. Zum Senden zum Ausgangsprofil zurückkehren. Andere Seiten, Tabwechsel oder Identitätswechsel verwerfen die Sammlung.':'Use public content only. Scroll through the profile and open gallery images yourself. Start at the top of the profile. Observed posts, their order and loaded image resources stay in memory for up to 20 minutes. Only already loaded images are stored without additional requests. No automatic page visits or transfers; auto-send for this site is turned off. Previously observed linked Instagram posts remain in the collection even after full navigation. Return to the starting profile to send. Other pages, tab or identity changes discard the collection.',
        buttons:de?['Abbrechen','Sammeln starten']:['Cancel','Start collecting'],defaultId:0,cancelId:0});
      if(result.response===1&&current()&&tab.scrapeEpoch===h.epoch)scraper.startCollection(tab);
    },sc.available&&!sc.busy&&!tab?.busy));
  }else{
    scr.push({label:(de?'Gesammelte Bild-URLs: ':'Collected image URLs: ')+sc.collected+(sc.collectionLimited?(de?' (Limit erreicht)':' (limit reached)'):''),enabled:false});
    scr.push({label:(de?'Bildressourcen gespeichert: ':'Image resources cached: ')+sc.cached+(sc.previewLimited?(de?' (Speicherlimit)':' (cache limit)'):''),enabled:false});
    if(sc.profilePosts)scr.push({label:(de?'Profilbeiträge erkannt: ':'Profile posts observed: ')+sc.profilePosts,enabled:false});
    if(sc.profileTemplate)scr.push({label:de?'Profilgerüst lokal gesichert':'Profile layout cached locally',enabled:false});
    if(sc.collectionReturn)scr.push({label:de?'Zum Ausgangsprofil zurückkehren, um zu senden':'Return to the starting page to send',enabled:false});
    if(sc.serverAvailable)scr.push(item(de?'Sammlung an TMP Scraper senden …':'Send collection to TMP Scraper …',async()=>{
      const collection=scraper.collection;
      if(!current()||tab.scrapeEpoch!==h.epoch||!collection)return;
      const result=await dialog.showMessageBox(win,{type:'warning',title:'TMP Scraper Sender',
        message:de?'Gesammelte Bilder und Ausgangsseite übertragen?':'Send collected images and starting page?',
        detail:(de?'Bisher gesammelte Bild-URLs: ':'Image URLs collected so far: ')+collection.images.size+(de?' · Lokal gespeicherte Bildressourcen: ':' · Cached image resources: ')+collection.previews.size+
          (de?'. Die Bild-URLs und die visuelle Kopie der Ausgangsseite mit den Beiträgen im ursprünglichen Profilraster (soweit erkannt und geladen) werden über unverschlüsseltes HTTP an ':'. Image URLs and the visual copy of the starting page with the observed posts in the original profile grid (where detected and loaded) will be sent over unencrypted HTTP to ')+ENDPOINT+(de?'. Nur öffentliche Inhalte ohne vertrauliche Daten senden.':'. Send only public content without confidential data.'),
        buttons:de?['Abbrechen','Sammlung senden']:['Cancel','Send collection'],defaultId:0,cancelId:0});
      if(result.response===1&&current()&&tab.scrapeEpoch===h.epoch&&scraper.collection===collection)void manualSend(true);
    },sc.collectionReady));
    scr.push(item(de?'Sammlung verwerfen':'Discard collection',()=>{if(current())scraper.discardCollection(tab);},!sc.busy));
  }
  if(visibleResult&&sc.message&&l[sc.message])scr.push(sep,{label:(sc.detail?reason(sc):l[sc.message])+(sc.http?' ('+sc.http+')':''),enabled:false});
  if(visibleResult&&sc.payloadBytes)scr.push({label:(de?'Archivgröße: ':'Archive size: ')+(sc.payloadBytes/1048576).toFixed(2)+' MiB',enabled:false});
  if(visibleResult&&sc.busy&&sc.stage)scr.push({label:(de?'Phase: ':'Phase: ')+({scan:de?'Bilder erfassen':'Scan images',snapshot:de?'Offline-Kopie erstellen':'Create offline copy',layout:de?'Profilraster aufbauen':'Build profile grid',serialize:de?'Archiv vorbereiten':'Prepare archive',upload:de?'Übertragen':'Upload',index:de?'Lokal indexieren':'Index locally'}[sc.stage]||sc.stage),enabled:false});
  if(visibleResult&&sc.message==='sent')scr.push({label:(sc.destination==='local'?(de?'Bild-URLs lokal indexiert: ':'Image URLs indexed locally: '):(de?'Bild-URLs gesendet: ':'Image URLs sent: '))+sc.images+(sc.limited?(de?' (Limit erreicht)':' (limit reached)'):''),enabled:false});
  if(sc.serverAvailable&&sc.http===413)scr.push({label:de?'Server lehnt die Archivgröße ab (HTTP 413) – Kopie lokal speichern':'Server rejects archive size (HTTP 413) – save copy locally',enabled:false});
  if(visibleResult&&sc.message==='sent'&&sc.snapshotFallback)scr.push({label:de?'Visuelle Kopie zu groß – kompakte Kopie gesendet':'Visual copy too large – compact copy sent',enabled:false});
  if(visibleResult&&sc.message==='sent'&&(sc.archiveEmbedded||sc.archiveMissing))scr.push({label:(de?'Profilraster: ':'Profile grid: ')+sc.archiveEmbedded+'/'+(sc.archiveEmbedded+sc.archiveMissing)+(de?' eingebettet · Nicht verfügbar: ':' embedded · Unavailable: ')+sc.archiveMissing,enabled:false});
  if(visibleResult&&sc.message==='sent'&&sc.visual)scr.push({label:(de?'Eingebettete Bilder: ':'Embedded images: ')+sc.embedded+(de?' · Nicht verfügbar: ':' · Unavailable: ')+sc.missing,enabled:false});
  if(scraper.exportHTML(tab))scr.push(item(de?'Erstellte HTML-Kopie lokal speichern …':'Save generated HTML copy locally …',async()=>{
    if(!current()||tab.scrapeEpoch!==h.epoch)return;
    const html=scraper.exportHTML(tab);if(!html)return;
    const choice=await dialog.showSaveDialog(win,{title:de?'Gesendete Offline-Kopie speichern':'Save sent offline copy',defaultPath:'TMP-Snapshot.html',filters:[{name:'HTML',extensions:['html']}],properties:['showOverwriteConfirmation']});
    if(choice.canceled||!choice.filePath||!current()||tab.scrapeEpoch!==h.epoch||scraper.exportHTML(tab)!==html)return;
    try{await fs.promises.writeFile(choice.filePath,html,'utf8');}catch{await dialog.showMessageBox(win,{type:'error',message:de?'HTML-Kopie konnte nicht gespeichert werden.':'Could not save HTML copy.'});}
  }));
  const bookmarkItems=bm.slice(0,60).map(b=>run((b.title||b.url).slice(0,95).replaceAll('&','&&'),'go',b.url));
  const audio=h.audioSite;
  const audioEntry=item(audio?.enabled?(de?'Spielton (WebAudio) sperren …':'Block game audio (Web Audio) …'):(de?'Spielton (WebAudio) erlauben …':'Allow game audio (Web Audio) …'),async()=>{
    if(!audio||!current()||tab.scrapeEpoch!==audio.epoch)return;
    const result=await dialog.showMessageBox(win,{type:'question',title:'Privacy Browser',
      message:audio.enabled?(de?'WebAudio für diese Website wieder sperren?':'Block Web Audio for this website again?'):(de?'WebAudio für diese Website erlauben?':'Allow Web Audio for this website?'),
      detail:audio.origin+'\n\n'+(de?'Nur dieser Tab wird neu geladen; ungespeicherter Spielfortschritt kann verloren gehen. Die Freigabe gilt für diese Origin in diesem Tab. WebAudio kann Fingerprinting ermöglichen. Mikrofon und Kamera bleiben gesperrt.':'Only this tab is reloaded; unsaved game progress may be lost. Approval applies to this origin in this tab. Web Audio can enable fingerprinting. Microphone and camera remain blocked.'),
      buttons:de?['Abbrechen',audio.enabled?'Sperren und neu laden':'Erlauben und neu laden']:['Cancel',audio.enabled?'Block and reload':'Allow and reload'],defaultId:0,cancelId:0});
    if(result.response===1&&current()&&tab.scrapeEpoch===audio.epoch)h.run('audioSite',{...audio,enabled:!audio.enabled});
  },!!audio);
  const groups={
    file:[run(modKey(l.newTab,'T'),'new'),run(de?'Startseite':'Home page','home'),item(modKey(de?'Adresse öffnen…':'Open address…','L'),focusAddress),run(modKey(l.closeTab,'W'),'close'),run(modKey(de?'Geschlossenen Tab wieder öffnen':'Reopen closed tab',shift+'+T'),'reopenTab',null,!!h.canReopen),sep,run(modKey(de?'Webseite speichern …':'Save page …','S'),'savePage',null,!!tab?.url&&!h.panel),run(modKey(de?'Drucken…':'Print…','P'),'print',null,!!tab?.url),sep,item(w.closeWindow,()=>win.close())],
    edit:[...['undo','redo','cut','copy','paste','selectAll'].map(k=>item(w[k],()=>{const target=(pos?.editing||h.panel||!tab?.url)?win.webContents:tab.contents;if(!target.isDestroyed())target[k]();})),sep,run(modKey(de?'Auf Seite suchen':'Find in page','F'),'findOpen',null,!!tab?.url),run(key(de?'Nächster Treffer':'Find next','F3'),'findStep',1,!!tab?.url),run(key(de?'Vorheriger Treffer':'Find previous',shift+'+F3'),'findStep',-1,!!tab?.url)],
    view:[run(key(de?'Neu laden':'Reload','F5'),'reload',null,!!tab?.url),run(modKey(de?'Ohne Cache neu laden':'Reload without cache',shift+'+R'),'hardReload',null,!!tab?.url),run(key(de?'Ladevorgang stoppen':'Stop loading','Esc'),'stop',null,!!tab?.busy),sep,{label:modKey(w.bookmarksBar,shift+'+B'),type:'checkbox',checked:h.bar,click:h.toggleBar},sep,run(modKey('Zoom +','+'),'zoomIn'),run(modKey('Zoom −','−'),'zoomOut'),run(modKey('100 %','0'),'zoomReset'),sep,item(key(w.fullScreen,'F11'),()=>win.setFullScreen(!win.isFullScreen()))],
    history:[section(w.history,'history'),...tools.history.slice(0,8).map(b=>run((b.title||b.url).slice(0,85).replaceAll('&','&&'),'go',b.url))],
    bookmarks:[item(w.importBookmarks,imp),item(h.bookmarkLabel,star,!!tab?.url),section(w.bookmarks,'bookmarks'),...(bookmarkItems.length?[sep,...bookmarkItems]:[])],
    profile:[section(w.profile,'profile'),section(h.passwordLabel,'passwords'),run(l.rotate,'confirmRotate')],
    tools:[run(l.title,'panel'),section('Downloads','downloads'),section(h.videosLabel,'videos'),section(w.pageActions,'source'),section(de?'HTML-Analyse':'HTML analysis','analysis'),section('WHOIS / IP','whois'),section(de?'Eigene Suchmaschine':'Personal search','search'),run(key(h.devtools?(de?'Entwicklerwerkzeuge schließen':'Close developer tools'):(de?'Entwicklerwerkzeuge':'Developer tools'),'F12 / '+(h.platform==='darwin'?'⌥+⌘+I':mod+'+'+shift+'+I')),'devtools',null,!!h.canInspect),audioEntry,sep,item(de?'Webseitenarchiv':'Web archive',popup),run(de?'Als Standardbrowser festlegen…':'Set as default browser…','defaultBrowser')],
    help:[run(de?'Tastenkürzel …':'Keyboard shortcuts …','shortcutHelp'),sep,item(de?'Nach Updates suchen…':'Check for updates…',()=>void h.updates.check()),item(de?'Update-Schlüssel einrichten…':'Configure update key…',()=>void h.updates.configure()),{label:de?'Automatisch nach Updates suchen':'Automatically check for updates',type:'checkbox',checked:!!h.updates?.auto(),click:()=>void h.updates.toggleAuto().catch(()=>{})},sep,item(w.about,()=>h.about())],
    scraper:scr, bookmarkMore:[section(w.bookmarks,'bookmarks'),...(bookmarkItems.length?[sep,...bookmarkItems]:[])]
  };
  groups.more=menuKeys.map(k=>({label:w[k],submenu:groups[k]}));
  const m=Menu.buildFromTemplate(groups[id]), [width,height]=win.getContentSize();
  const opts={window:win};if(Number.isFinite(pos?.x)&&Number.isFinite(pos?.y)){
    opts.x=Math.min(width-1,Math.max(0,Math.floor(pos.x)));opts.y=Math.min(height-1,Math.max(0,Math.floor(pos.y)));
  }
  m.popup(opts);return true;
}
module.exports={showMenu};
