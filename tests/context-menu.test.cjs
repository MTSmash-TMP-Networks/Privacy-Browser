'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {editingItems,imageURL,pageItems,saveMhtml}=require('../engines/chromium/context-menu.cjs');
test('native editable menu targets the original web contents and honors edit flags',()=>{
  const calls=[];let active=true;
  const wc={isDestroyed:()=>false,focus:()=>calls.push('focus'),copy:()=>calls.push('copy'),paste:()=>calls.push('paste')};
  const items=editingItems({isEditable:true,editFlags:{canCopy:true,canPaste:true,canCut:false,canSelectAll:true}},wc,()=>active,true);
  assert.equal(items.find(x=>x.label==='Ausschneiden').enabled,false);
  items.find(x=>x.label==='Kopieren').click();items.find(x=>x.label==='Einfügen').click();
  assert.deepEqual(calls,['focus','copy','focus','paste']);
  active=false;items.find(x=>x.label==='Kopieren').click();assert.equal(calls.length,4);
  assert.deepEqual(editingItems({},wc,()=>true,true),[]);
});
test('image context save uses existing native downloads and copies address only by explicit click',()=>{
  let active=true;const calls=[],url='https://cdn.example/p.png',link='https://example.org/page';
  const wc={isDestroyed:()=>false,downloadURL:u=>calls.push(['download',u]),copyImageAt:(x,y)=>calls.push(['image',x,y])};
  const rows=pageItems({mediaType:'image',srcURL:url,linkURL:link,hasImageContents:true,x:15,y:30},{wc,current:()=>active,de:true,clipboard:{writeText:s=>calls.push(['clipboard',s])}});
  for(const label of ['Bild speichern unter …','Bild-Adresse kopieren','Bild kopieren','Link-Adresse kopieren'])rows.find(x=>x.label===label).click();
  assert.deepEqual(calls,[['download',url],['clipboard',url],['image',15,30],['clipboard',link]]);
  active=false;rows.find(x=>x.label==='Bild speichern unter …').click();assert.equal(calls.length,4);
  for(const u of ['file:///etc/passwd','javascript:alert(1)','https://x:y@site.example/p','blob:https://other.example/id'])assert.equal(imageURL({mediaType:'image',srcURL:u,frameURL:'https://site.example/'}),'');
  assert.equal(imageURL({mediaType:'image',srcURL:'blob:https://site.example/id',frameURL:'https://site.example/'}),'blob:https://site.example/id');
});
test('local MHTML saves only to a user-selected path and refuses stale navigation',async()=>{
  const calls=[];let active=true;
  const wc={getURL:()=> 'https://example.org/',getTitle:()=> 'Example',isDestroyed:()=>false,savePage:async(...args)=>calls.push(args)};
  const dialog={showSaveDialog:async()=>({filePath:'/tmp/example.mhtml',canceled:false})};
  assert.equal(await saveMhtml({wc,dialog,current:()=>active,de:true}),true);
  assert.deepEqual(calls,[['/tmp/example.mhtml','MHTML']]);
  dialog.showSaveDialog=async()=>{active=false;return {filePath:'/tmp/other.mhtml',canceled:false};};
  assert.equal(await saveMhtml({wc,dialog,current:()=>active,de:true}),false);assert.equal(calls.length,1);
});
