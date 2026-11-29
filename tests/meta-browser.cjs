// Runs against the real trusted UI and its guest WebContents through tools/test_meta_videos.py.
const fs=require('node:fs'),path=require('node:path'),{dialog}=require('electron');
const out=OUTPUT_DIR, ig='https://www.instagram.com', fb='https://www.facebook.com';
const tool=async(a,v)=>{const r=await cmd('tool.'+a,v);assert.equal(r.ok,true,JSON.stringify(r));return r.value;};
async function openPage(url){
  assert.equal(await cmd('go',url),true);
  return await until(async()=>{
    const w=webContents.getAllWebContents().find(x=>x.getURL()===url&&!x.isLoading());
    return w&&await w.executeJavaScript('document.title')==='Reels fixture'?w:null;
  },url);
}
const found=async key=>until(async()=>{
  const items=(await tool('list','videos')).items.filter(i=>i.kind==='meta');
  return items.length===1&&items[0].name.includes(key)?items[0]:null;
},'correct reel '+key);
async function save(item,file,expected){
  const dest=path.join(out,file);
  dialog.showSaveDialog=async(_win,options)=>{assert.ok(options.defaultPath.endsWith(path.extname(file)),options.defaultPath);return {filePath:dest,canceled:false};};
  const id=await tool('download',item.id);
  const j=await until(async()=>(await tool('jobs')).find(j=>j.id===id&&['saved','error','cancelled'].includes(j.status)),file);
  assert.equal(j.status,expected||'saved',JSON.stringify(j));return j;
}
const guest=await openPage(INSTAGRAM_LINK);
await tool('open','videos');
await until(()=>win.webContents.executeJavaScript("document.querySelector('#toolContent')?.textContent.includes('Instagram – Blue clip')"),'IG download in browser UI');
const original=await found('Blue clip');
await save(original,'instagram.mp4');
await guest.executeJavaScript("history.pushState({},'', '/reel/CA/')");
const next=await found('Red clip');
assert.equal((await cmd('tool.download',original.id)).error,'missing');
await save(next,'instagram-next.mp4');
console.log('PASS Instagram inline delivery, highest working source, feed selection, Reel change and stale selection');
const playback=await openPage(ig+'/reel/DA/');
await until(()=>playback.executeJavaScript("document.querySelector('video').readyState>=2"),'ready opaque player');
await playback.executeJavaScript("new Promise(r=>{const v=document.querySelector('video');v.addEventListener('seeked',r,{once:true});v.currentTime=1.5;}).then(()=>true)");
const record=await until(async()=>(await tool('list','videos')).items.find(i=>i.kind==='record'&&i.whole),'whole replay option');
await save(record,'replay.webm');
const state=await playback.executeJavaScript("(()=>{const v=document.querySelector('video');return [v.paused,v.currentTime,v.loop]})()");
assert.ok(state[0]&&state[2]&&Math.abs(state[1]-1.5)<.2,JSON.stringify(state));
console.log('PASS complete WebM replay from a paused, looping, opaque player and restored position');
const facebook=await openPage(fb+'/reel/801/');
assert.equal((await tool('list','videos')).items.some(i=>i.kind==='meta'),false);
await tool('open','videos');
await facebook.executeJavaScript("document.getElementById('play').click()",true);
await until(()=>win.webContents.executeJavaScript("document.querySelector('#toolContent')?.textContent.includes('Facebook – Facebook split tracks')"),'late Facebook source auto-refresh in UI');
const dash=await found('Facebook split tracks');
await save(dash,'facebook.mp4');
await facebook.executeJavaScript("history.pushState({},'', '/watch/?v=802')");
const denied=await found('Expired');
fs.writeFileSync(path.join(out,'existing.mp4'),'previous destination');
const failed=await save(denied,'existing.mp4','error');assert.equal(failed.error,'unavailable');
await facebook.executeJavaScript("history.pushState({},'', '/reel/803/')");
const locked=await found('Protected');assert.equal(locked.protected,true);
assert.equal((await cmd('tool.download',locked.id)).error,'protected');
await cmd('rotate');
assert.equal((await tool('list','videos')).items.length,0);
console.log('PASS Facebook delayed GraphQL, DASH assembly, expired request, DRM and cleared identity');
