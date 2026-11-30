'use strict';
// Rebuild observed post tiles at the original grid position in the frozen
// profile. This is an inert visual reconstruction, not a live Instagram page.
const {previewFor}=require('./archive.cjs');
const escape=value=>String(value).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
function validGeometry(g){
  return !!g&&Number.isInteger(g.columns)&&g.columns>=1&&g.columns<=8&&Number.isInteger(g.width)&&g.width>=48&&g.width<=32768&&[g.gapX,g.gapY].every(x=>Number.isInteger(x)&&x>=0&&x<=64);
}
function insertProfileGrid(html,layout,c,budget){
  if(!layout||typeof layout.marker!=='string'||!/^pbprofile-[a-f0-9]{32}$/.test(layout.marker)||!validGeometry(layout))throw Error('profile layout unavailable');
  const marker='<div id="'+layout.marker+'"></div>';
  if(html.indexOf(marker)<0||html.indexOf(marker)!==html.lastIndexOf(marker))throw Error('profile layout unavailable');
  const g=validGeometry(c.profileGeometry)&&c.profileGeometry.columns>layout.columns?c.profileGeometry:layout;
  const start='<div style="display:grid;grid-template-columns:repeat('+g.columns+',minmax(0,1fr));column-gap:'+g.gapX+'px;row-gap:'+g.gapY+'px;width:100%;max-width:'+g.width+'px;margin:0 auto;align-items:start">';
  const end='</div>';
  let embedded=0,missing=0,bytes=Buffer.byteLength(html)-Buffer.byteLength(marker)+Buffer.byteLength(start+end);
  const parts=[start];
  for(const t of c.profileTiles.values()){
    let data=previewFor(c,t.image)||previewFor(c,t.source);
    if(!/^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[A-Za-z0-9+/]+=*$/.test(data))data='';
    const open='<div style="aspect-ratio:'+t.ratio+';overflow:hidden;border-radius:'+t.radius+'px;min-width:0"><img alt="'+escape(t.alt)+'" style="display:block;width:100%;height:100%;object-fit:'+t.fit+'" src="';
    const close='"></div>';
    const cost=Buffer.byteLength(open+close);
    if(bytes+cost+data.length>budget)data='';
    if(data)embedded++;else{missing++;data='data:,';}
    bytes+=cost+data.length;
    if(bytes>budget)throw Error('profile size');
    parts.push(open,data,close);
  }
  parts.push(end);
  return {html:html.replace(marker,()=>parts.join('')),embedded,missing};
}
module.exports={insertProfileGrid};
