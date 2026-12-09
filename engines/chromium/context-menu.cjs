'use strict';
const {webURL}=require('./network.cjs');
const {safeName}=require('./file-downloads.cjs');
function editingItems(params,wc,current,de){
  if(!params.isEditable&&!params.selectionText)return [];
  const flags=params.editFlags||{};
  const all=[['undo','canUndo','Rückgängig','Undo'],['redo','canRedo','Wiederholen','Redo'],['cut','canCut','Ausschneiden','Cut'],['copy','canCopy','Kopieren','Copy'],['paste','canPaste','Einfügen','Paste'],['delete','canDelete','Löschen','Delete'],['selectAll','canSelectAll','Alles auswählen','Select all']];
  return all.filter(([action])=>params.isEditable||action==='copy'||action==='selectAll').map(([action,flag,ger,eng])=>({
    label:de?ger:eng,enabled:flags[flag]===true,click:()=>{if(current()&&!wc.isDestroyed()){wc.focus();wc[action]();}}
  }));
}
function imageURL(params){
  if(params.mediaType!=='image')return '';
  const raw=params.srcURL;
  if(typeof raw!=='string'||raw.length>8192)return '';
  const u=webURL(raw);if(u)return u.href;
  try{
    const blob=new URL(raw),frame=webURL(params.frameURL||params.pageURL);
    if(blob.protocol==='blob:'&&frame&&blob.origin===frame.origin&&/^https?:\/\//.test(blob.origin))return blob.href;
  }catch{}
  return '';
}
function pageItems(params,{wc,current,de,clipboard,newTab,bookmark,source,videos,savePage,saveImage,visual,inspect}){
  const item=(ger,eng,fn,enabled=true)=>({label:de?ger:eng,enabled,click:()=>{if(current()&&!wc.isDestroyed())fn();}});
  const rows=editingItems(params,wc,current,de),link=webURL(params.linkURL),image=imageURL(params);
  function group(items){if(!items.length)return;if(rows.length)rows.push({type:'separator'});rows.push(...items);}
  if(link)group([item('Link in neuem Tab öffnen','Open link in new tab',()=>newTab(link.href)),item('Link-Adresse kopieren','Copy link address',()=>clipboard.writeText(link.href))]);
  if(params.mediaType==='image'||params.mediaType==='canvas'||visual){
    const images=[];
    // The presence of a decoded image is enough; data URLs and generated
    // graphics need not satisfy the ordinary web navigation URL policy.
    if(saveImage&&(params.mediaType==='image'||visual||params.mediaType==='canvas'))
      images.push(item('Bild speichern unter …','Save image as …',()=>void saveImage(image,false)));
    if(image)images.push(item('Bild-Adresse kopieren','Copy image address',()=>clipboard.writeText(image)));
    if(params.mediaType==='image'&&params.hasImageContents&&Number.isInteger(params.x)&&Number.isInteger(params.y)&&params.x>=0&&params.y>=0)images.push(item('Bild kopieren','Copy image',()=>wc.copyImageAt(params.x,params.y)));
    if(visual&&saveImage)images.push(item('Sichtbaren Bildbereich als PNG speichern …','Save visible image area as PNG …',()=>void saveImage(image,true)));
    group(images);
  }
  group([item('Webseite lokal speichern (MHTML) …','Save page locally (MHTML) …',savePage),
    ...(bookmark?[item('Lesezeichen setzen','Bookmark page',bookmark)]:[]),...(source?[item('Seitenquelltext anzeigen','View page source',source)]:[]),...(videos?[item('Videos herunterladen','Download videos',videos)]:[])]);
  if(inspect)group([item('Element untersuchen','Inspect element',inspect)]);
  return rows;
}
async function saveMhtml({wc,win,dialog,current,de}){
  if(!current()||wc.isDestroyed()||!webURL(wc.getURL()))return false;
  const choice=await dialog.showSaveDialog(win,{title:de?'Webseite lokal speichern':'Save page locally',
    defaultPath:safeName((wc.getTitle()||'webpage').slice(0,140))+'.mhtml',filters:[{name:'MHTML',extensions:['mhtml','mht']}],properties:['showOverwriteConfirmation']});
  if(choice.canceled||!choice.filePath||!current()||wc.isDestroyed())return false;
  try{await wc.savePage(choice.filePath,'MHTML');return true;}catch{
    if(current())await dialog.showMessageBox(win,{type:'error',message:de?'Webseite konnte nicht gespeichert werden.':'Could not save page.'});return false;
  }
}
module.exports={editingItems,imageURL,pageItems,saveMhtml};
