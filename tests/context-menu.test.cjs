'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {editingItems,imageURL,pageItems,saveMhtml}=require('../engines/chromium/context-menu.cjs');
const {embeddedImage,kind,imageName,inspectVisual,saveImage,loadedImage}=require('../engines/chromium/image-save.cjs');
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
  const rows=pageItems({mediaType:'image',srcURL:url,linkURL:link,hasImageContents:true,x:15,y:30},{wc,current:()=>active,de:true,clipboard:{writeText:s=>calls.push(['clipboard',s])},saveImage:u=>wc.downloadURL(u)});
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

const GIF='R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const dataURL='data:image/gif;base64,'+GIF;
test('all native images get a save action including embedded, large and missing source URLs',()=>{
  const calls=[],wc={isDestroyed:()=>false,copyImageAt(){throw Error('clipboard must not be used by save');}};
  for(const srcURL of [dataURL,'data:image/gif;base64,'+GIF.repeat(300),'','blob:https://example.org/id']){
    const params={mediaType:'image',srcURL,frameURL:'https://example.org/',hasImageContents:true,x:10,y:15};
    const menu=pageItems(params,{wc,current:()=>true,de:true,saveImage:(u,visible)=>calls.push([u,visible])});
    menu.find(x=>x.label==='Bild speichern unter …').click();
    assert.ok(menu.some(x=>x.label==='Bild kopieren'));
  }
  assert.equal(calls.length,4);assert.deepEqual(calls[0],['',false]);
  const visual={type:'background',signature:'fixture',rect:{x:1,y:2,width:30,height:40}};
  const menu=pageItems({mediaType:'none'},{wc,current:()=>true,de:true,visual,saveImage:(u,visible)=>calls.push([u,visible])});
  menu.find(x=>x.label==='Sichtbaren Bildbereich als PNG speichern …').click();assert.deepEqual(calls.at(-1),['',true]);
});
test('embedded raster bytes retain the original format; MIME mismatch, HTML and active SVG are refused',()=>{
  assert.equal(embeddedImage(dataURL).ext,'gif');
  assert.equal(embeddedImage(dataURL).bytes.toString('base64'),GIF);
  const raw='data:image/gif,'+[...Buffer.from(GIF,'base64')].map(x=>'%'+x.toString(16).padStart(2,'0')).join('');
  assert.deepEqual(embeddedImage(raw).bytes,Buffer.from(GIF,'base64'));
  for(const bad of ['data:text/html;base64,'+GIF,'data:image/png;base64,'+GIF,'data:image/svg+xml,%3Csvg%3E','data:image/gif;base64,???','data:image/gif,%zz'])assert.equal(embeddedImage(bad),null);
  assert.equal(imageName('https://example.org/photo.jpeg?x=1','jpg'),'photo.jpeg');
  assert.equal(imageName('https://example.org/file.html','png'),'file.png');
  assert.equal(imageName(dataURL,'gif'),'image.gif');
});
test('save embedded image writes only to the selected file and never touches the clipboard or network',async()=>{
  let active=true;const writes=[],saved=[],wc={isDestroyed:()=>false,downloadURL(){throw Error('network');},copyImageAt(){throw Error('clipboard');}};
  const file=require('node:path').resolve('fixture.gif');
  const dialog={showSaveDialog:async(_w,opt)=>{assert.equal(opt.defaultPath,'image.gif');return {filePath:file,canceled:false};}};
  const opts={wc,params:{mediaType:'image',srcURL:dataURL},dialog,current:()=>active,de:true,write:async(...a)=>writes.push(a),onSaved:(...a)=>saved.push(a)};
  assert.equal(await saveImage(opts),true);assert.equal(writes.length,1);assert.deepEqual(writes[0],[file,Buffer.from(GIF,'base64')]);assert.equal(saved.length,1);
  dialog.showSaveDialog=async()=>{active=false;return {filePath:file,canceled:false};};
  assert.equal(await saveImage(opts),false);assert.equal(writes.length,1);
});
test('visible image export is cropped, revalidated and does not capture another page',async()=>{
  const rect={x:10,y:12,width:40,height:30},calls=[],written=[],png=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(png);
  let current=true,changed=false;
  const wc={isDestroyed:()=>false,getURL:()=> 'https://example.org/',getZoomFactor:()=>1,
    async executeJavaScriptInIsolatedWorld(){return {type:'background',signature:changed?'new':'old',left:10,top:12,right:50,bottom:42,viewportWidth:100,viewportHeight:100};},
    async capturePage(r){calls.push(r);return {isEmpty:()=>false,toPNG:()=>png};}};
  const params={mediaType:'none',x:20,y:20,frameURL:'https://example.org/'},visual=await inspectVisual(wc,params,()=>current);
  const file=require('node:path').resolve('visible.png'),dialog={showSaveDialog:async()=>({filePath:file,canceled:false}),showMessageBox:async()=>({response:1})};
  const opts={wc,params,visual,dialog,current:()=>current,de:true,visibleOnly:true,write:async(...a)=>written.push(a)};
  assert.equal(await saveImage(opts),true);assert.deepEqual(calls,[rect]);assert.deepEqual(written,[[file,png]]);
  changed=true;assert.equal(await saveImage(opts),false);assert.equal(calls.length,1);
  current=false;assert.equal(await saveImage(opts),false);assert.equal(calls.length,1);
});
test('cached bytes are read only for the clicked loaded raster resource in the matching frame',async()=>{
  const page='https://example.org/',url='https://cdn.example.org/image.gif',calls=[];
  const wc={getURL:()=>page,debugger:{async sendCommand(name,params){calls.push([name,params]);
    if(name==='Page.getResourceTree')return {frameTree:{frame:{url:page,id:'root'},resources:[{type:'Image',url,mimeType:'image/gif',contentSize:42},{type:'Document',url:page,mimeType:'text/html'}]}};
    return {base64Encoded:true,content:GIF};}}};
  assert.equal((await loadedImage(wc,{frameURL:page},url,()=>true)).ext,'gif');
  assert.deepEqual(calls.at(-1),['Page.getResourceContent',{frameId:'root',url}]);
  assert.equal(await loadedImage(wc,{frameURL:page},page,()=>true),null);
  assert.equal(await loadedImage(wc,{frameURL:page},'https://cdn.example.org/unseen.gif',()=>true),null);
  assert.equal(calls.filter(x=>x[0]==='Page.getResourceContent').length,1);
});

test('inspect element is offered only for the original active webpage',()=>{
  let active=true,calls=0;const wc={isDestroyed:()=>false};
  const menu=pageItems({},{wc,current:()=>active,de:true,inspect:()=>calls++});
  const inspect=menu.find(x=>x.label==='Element untersuchen');assert.ok(inspect);inspect.click();assert.equal(calls,1);
  active=false;inspect.click();assert.equal(calls,1);
  assert.ok(!pageItems({},{wc,current:()=>true,de:true}).some(x=>x.label==='Element untersuchen'));
});
