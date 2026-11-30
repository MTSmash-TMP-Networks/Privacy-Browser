'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chooseDefault,linuxDefault,externalLinks,DESKTOP}=require('../engines/chromium/default-browser.cjs');
const {candidates,safeCandidate}=require('../engines/chromium/favicon.cjs');
test('external launches admit only valid web URLs, never flags or local files',()=>{
  assert.deepEqual(externalLinks(['--no-sandbox','file:///etc/passwd','javascript:alert(1)','https://user:secret@example.test/','https://example.test/','https://example.test/','http://localhost:8080/page']),['https://example.test/','http://localhost:8080/page']);
});
test('default association changes only after explicit confirmation and verifies both schemes',async()=>{
  const calls=[],run=async(cmd,args)=>{calls.push([cmd,args]);return {stdout:DESKTOP+'\n'};};
  const settings=[],shell={openExternal:async uri=>settings.push(uri)};
  const dialog={showMessageBox:async()=>({response:0})};
  assert.equal(await chooseDefault({platform:'linux',dialog,shell,installed:()=>true,run}),false);assert.equal(calls.length,0);
  dialog.showMessageBox=async()=>({response:1});
  assert.equal(await chooseDefault({platform:'linux',dialog,shell,installed:()=>true,run}),true);
  assert.deepEqual(calls,[['xdg-settings',['set','default-web-browser',DESKTOP]],['xdg-mime',['default',DESKTOP,'x-scheme-handler/http','x-scheme-handler/https']],['xdg-settings',['get','default-web-browser']],['xdg-mime',['query','default','x-scheme-handler/http']],['xdg-mime',['query','default','x-scheme-handler/https']]]);
  assert.equal(await linuxDefault(async()=>({stdout:'other.desktop\n'})),false);
  assert.equal(await chooseDefault({platform:'win32',dialog,shell}),true);
  assert.equal(await chooseDefault({platform:'darwin',dialog,shell}),true);
  assert.match(settings[0],/^ms-settings:defaultapps/);assert.match(settings[1],/^x-apple.systempreferences:/);
});
test('icon candidates use declared safe URLs and first party fallback without downgrade',()=>{
  const here=new URL('https://example.test/path');
  assert.equal(safeCandidate('http://example.test/icon.png',here),'');
  assert.equal(safeCandidate('file:///tmp/icon.png',here),'');
  assert.equal(safeCandidate('https://a:b@example.test/icon.png',here),'');
  assert.deepEqual(candidates(['https://cdn.example.test/icon.png','https://cdn.example.test/icon.png'],here,['https://example.test/icon.png']),['https://example.test/icon.png','https://cdn.example.test/icon.png','https://example.test/favicon.ico']);
});
