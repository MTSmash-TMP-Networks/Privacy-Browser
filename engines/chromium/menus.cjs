'use strict';
const {Menu,dialog}=require('electron');
const {ENDPOINT}=require('./integrations/tmp-scraper/sender.cjs');
const menuKeys=['file','edit','view','history','bookmarks','profile','tools','help'];
function showMenu(id,pos,h){
  if(![...menuKeys,'more','scraper','bookmarkMore'].includes(id))return false;
  const {win,words:w,labels:l,tab,tools,scraper}=h;
  const de=h.code==='de', sep={type:'separator'};
  const item=(label,click,enabled=true)=>({label,click,enabled});
  const run=(label,cmd,arg,enabled=true)=>item(label,()=>h.run(cmd,arg),enabled);
  const section=(label,id)=>run(label,'tool.open',id);
  const focusAddress=()=>{win.webContents.focus();win.webContents.send('address-focus');};
  const bm=h.bookmarks,sc=scraper.summary();
  const popup=()=>h.run('menu.scraper');
  const imp=()=>win.webContents.send('bookmark-import');
  const star=()=>win.webContents.send('bookmark-action');
  const current=()=>h.current()===tab && !tab?.contents.isDestroyed();
  const scr=[{label:'TMP Scraper Sender',enabled:false},{label:ENDPOINT,enabled:false},
    {label:de?'Unverschlüsseltes HTTP · HTML, Text und Medien-URLs':'Unencrypted HTTP · HTML, text and media URLs',enabled:false},sep,
    item(de?'Seite als visuelle Kopie senden …':'Send page as visual copy …',async()=>{
      if(!current()||tab.scrapeEpoch!==h.epoch)return;
      const result=await dialog.showMessageBox(win,{type:'warning',title:'TMP Scraper Sender',message:de?'Visuelle Kopie dieser Seite übertragen?':'Send a visual copy of this page?',detail:de?'Nur öffentliche Seiten ohne persönliche oder vertrauliche Inhalte senden. Layout, sichtbare Texte und geladene Bilder werden an '+ENDPOINT+' über unverschlüsseltes HTTP übertragen. Die Kopie enthält keine aktiven Skripte.':'Only send public pages without personal or confidential content. Layout, visible text and loaded images are sent to '+ENDPOINT+' over unencrypted HTTP. The copy contains no active scripts.',buttons:de?['Abbrechen','Kopie senden']:['Cancel','Send copy'],defaultId:0,cancelId:0});
      if(result.response===1&&current()&&tab.scrapeEpoch===h.epoch)void scraper.send(tab,false,true);
    },sc.available&&!sc.busy&&!tab?.busy),
    item(de?'Kompakt senden':'Send compact copy',()=>{if(current()&&tab.scrapeEpoch===h.epoch)void scraper.send(tab);},sc.available&&!sc.busy&&!tab?.busy),
    {label:(de?'Kompakt-Automodus für ':'Compact auto-send for ')+(sc.origin||'…'),type:'checkbox',checked:sc.auto,enabled:sc.available,click:entry=>{if(current())scraper.auto(tab,sc.origin,entry.checked);}}];
  if(sc.message&&l[sc.message])scr.push(sep,{label:l[sc.message]+(sc.http?' ('+sc.http+')':''),enabled:false});
  if(sc.message==='sent')scr.push({label:(de?'Bild-URLs gesendet: ':'Image URLs sent: ')+sc.images,enabled:false});
  if(sc.message==='sent'&&sc.visual)scr.push({label:(de?'Eingebettete Bilder: ':'Embedded images: ')+sc.embedded+(de?' · Nicht verfügbar: ':' · Unavailable: ')+sc.missing,enabled:false});
  const bookmarkItems=bm.slice(0,60).map(b=>run((b.title||b.url).slice(0,95).replaceAll('&','&&'),'go',b.url));
  const groups={
    file:[run(l.newTab,'new'),item(de?'Adresse öffnen…':'Open address…',focusAddress),run(l.closeTab,'close'),sep,run(de?'Drucken…':'Print…','print',null,!!tab?.url),sep,item(w.closeWindow,()=>win.close())],
    edit:['undo','redo','cut','copy','paste','selectAll'].map(k=>item(w[k],()=>{const target=(pos?.editing||h.panel||!tab?.url)?win.webContents:tab.contents;if(!target.isDestroyed())target[k]();})),
    view:[{label:w.bookmarksBar,type:'checkbox',checked:h.bar,click:h.toggleBar},sep,run('Zoom +','zoomIn'),run('Zoom −','zoomOut'),run('100 %','zoomReset'),sep,item(w.fullScreen,()=>win.setFullScreen(!win.isFullScreen()))],
    history:[section(w.history,'history'),...tools.history.slice(0,8).map(b=>run((b.title||b.url).slice(0,85).replaceAll('&','&&'),'go',b.url))],
    bookmarks:[item(w.importBookmarks,imp),item(h.bookmarkLabel,star,!!tab?.url),section(w.bookmarks,'bookmarks'),...(bookmarkItems.length?[sep,...bookmarkItems]:[])],
    profile:[section(w.profile,'profile'),section(h.passwordLabel,'passwords'),run(l.rotate,'confirmRotate')],
    tools:[run(l.title,'panel'),section(h.videosLabel,'videos'),section(w.pageActions,'source'),sep,item('TMP Scraper Sender',popup)],
    help:[item(de?'Nach Updates suchen…':'Check for updates…',()=>void h.updates.check()),item(de?'Update-Schlüssel einrichten…':'Configure update key…',()=>void h.updates.configure()),{label:de?'Automatisch nach Updates suchen':'Automatically check for updates',type:'checkbox',checked:!!h.updates?.auto(),click:()=>void h.updates.toggleAuto().catch(()=>{})},sep,item(w.about,()=>void dialog.showMessageBox(win,{type:'info',title:'Privacy Browser',message:'Privacy Browser '+h.version,detail:'Chromium '+process.versions.chrome+' · Electron '+process.versions.electron,buttons:['OK']}))],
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
