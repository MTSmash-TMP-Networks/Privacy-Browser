// SPDX-License-Identifier: MIT
'use strict';
// Handle only explicitly reserved browser shortcuts from native key events.
// Do not intercept ordinary typing, game controls, editing or AltGr/IME.
function shortcut(input,platform,{busy=false,findOpen=false}={}){
  if(!input||input.type!=='keyDown'||input.isComposing||typeof input.key!=='string')return null;
  const key=input.key.toLowerCase(),ctrl=!!input.control,meta=!!input.meta,alt=!!input.alt,shift=!!input.shift;
  if(ctrl&&meta||key==='altgraph'||ctrl&&alt)return null;
  const mac=platform==='darwin',primary=mac?meta:ctrl,plain=!ctrl&&!meta&&!alt;
  let action='',arg=null;
  if(plain){
    if(key==='f5')action=shift?'hardReload':'reload';
    else if(key==='f6')action='addressFocus';
    else if(key==='f3'){action='findStep';arg=shift?-1:1;}
    else if(!shift&&key==='f10')action='menuFocus';
    else if(!shift&&key==='f11')action='fullScreen';
    else if(!shift&&key==='f12')action='devtools';
    else if(!shift&&key==='escape'&&findOpen)action='findClose';
    else if(!shift&&key==='escape'&&busy)action='stop';
  }
  if(!action&&alt&&!ctrl&&!meta&&!shift){
    if(key==='arrowleft')action='back';
    else if(key==='arrowright')action='next';
    else if(key==='home')action='homeCurrent';
    else if(key==='d'&&!mac)action='addressFocus';
  }
  if(!action&&ctrl&&!meta&&!alt){
    if(key==='tab'){action='tabCycle';arg=shift?-1:1;}
    else if(key==='pageup'||key==='pagedown'){action='tabCycle';arg=key==='pageup'?-1:1;}
    else if(key==='f5')action='hardReload';
  }
  if(!action&&mac&&meta&&alt&&!ctrl&&!shift&&(key==='arrowleft'||key==='arrowright')){
    action='tabCycle';arg=key==='arrowleft'?-1:1;
  }
  if(!action&&mac&&meta&&alt&&!ctrl&&!shift&&key==='i')action='devtools';
  if(!action&&!mac&&ctrl&&!meta&&!alt&&shift&&key==='i')action='devtools';
  if(!action&&primary&&!alt){
    if(key==='r')action=shift?'hardReload':'reload';
    else if(key==='t')action=shift?'reopenTab':'new';
    else if(key==='g'){action='findStep';arg=shift?-1:1;}
    else if(mac&&shift&&(key==='['||key===']'||key==='{'||key==='}')){action='tabCycle';arg=key==='['||key==='{'?-1:1;}
    else if(shift&&['+','='].includes(key))action='zoomIn';
    else if(shift&&key==='b')action='toggleBookmarks';
    else if(shift&&key==='j'){action='tool.open';arg='downloads';}
    else if(shift&&key==='h'){action='tool.open';arg='history';}
    else if(!shift){
      if(/^[1-9]$/.test(key)){action='tabNumber';arg=Number(key);}
      else if(mac&&key==='[')action='back';
      else if(mac&&key===']')action='next';
      else if(mac&&key==='.')action='stop';
      else {
        const actions={w:'close',l:'addressFocus',f:'findOpen',p:'print',s:'savePage',d:'tool.bookmark','+':'zoomIn','=':'zoomIn','-':'zoomOut','0':'zoomReset'};
        const sections={h:'history',j:'downloads',u:'source',b:'bookmarks'};
        // On macOS keep native Command+H (hide application) and support
        // Command+Shift+H for history.
        if(Object.hasOwn(actions,key))action=actions[key];
        else if(Object.hasOwn(sections,key)&&!(mac&&key==='h')){action='tool.open';arg=sections[key];}
      }
    }
  }
  if(!action)return null;
  const repeatable=['tabCycle','findStep','zoomIn','zoomOut','back','next'].includes(action);
  return {action,arg,execute:!input.isAutoRepeat||repeatable};
}
function tabTarget(ids,selected,action,arg){
  if(!Array.isArray(ids)||!ids.length)return null;
  if(action==='tabNumber')return Number.isInteger(arg)&&arg>=1&&arg<=9?(arg===9?ids.at(-1):ids[arg-1]??null):null;
  const i=ids.indexOf(selected);
  return action==='tabCycle'&&i>=0&&(arg===1||arg===-1)?ids[(i+arg+ids.length)%ids.length]:null;
}
function shortcutRows(de,platform){
  const mac=platform==='darwin',mod=mac?'⌘':de?'Strg':'Ctrl',shift=de?'Umschalt':'Shift',k=(x)=>mod+'+'+x;
  return [
    [de?'Neu laden':'Reload','F5 / '+k('R')],
    [de?'Neu laden ohne Cache':'Reload without cache',(de?'Strg':'Ctrl')+'+F5 / '+k(shift+'+R')],
    [de?'Zurück / vor':'Back / forward',mac?'⌘+[ / ⌘+]':'Alt+← / Alt+→'],
    [de?'Adressleiste':'Address bar','F6 / '+k('L')],
    [de?'Ladevorgang stoppen':'Stop loading','Esc'],
    [de?'Neuer Tab / Tab schließen':'New / close tab',k('T')+' / '+k('W')],
    [de?'Geschlossenen Tab öffnen':'Reopen closed tab',k(shift+'+T')],
    [de?'Nächster / vorheriger Tab':'Next / previous tab',(de?'Strg':'Ctrl')+'+Tab / '+(de?'Strg':'Ctrl')+'+'+shift+'+Tab'],
    [de?'Tab auswählen (9 = letzter)':'Select tab (9 = last)',k('1–9')],
    [de?'Auf Seite suchen':'Find in page',k('F')],
    [de?'Nächster / vorheriger Treffer':'Next / previous match','F3 / '+shift+'+F3'],
    [de?'Zoom + / − / zurücksetzen':'Zoom in / out / reset',k('+')+' / '+k('−')+' / '+k('0')],
    [de?'Vollbild / Menü':'Fullscreen / menu','F11 / F10'],
    [de?'Drucken / Seite speichern':'Print / save page',k('P')+' / '+k('S')],
    [de?'Chronik / Downloads':'History / downloads',k(mac?shift+'+H':'H')+' / '+k('J')],
    [de?'Lesezeichen hinzufügen / öffnen':'Add / open bookmarks',k('D')+' / '+k('B')],
    [de?'Lesezeichenleiste':'Bookmarks toolbar',k(shift+'+B')],
    [de?'Quelltext':'Page source',k('U')],
    [de?'Entwicklerwerkzeuge':'Developer tools','F12 / '+(mac?'⌥+⌘+I':mod+'+'+shift+'+I')]
  ];
}
module.exports={shortcut,tabTarget,shortcutRows};
