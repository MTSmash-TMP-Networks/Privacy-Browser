'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../engines/chromium');
test('every shell HTML script, stylesheet and image is explicitly allowed with the correct MIME type',()=>{
  const html=['index.html','detached.html'].map(name=>fs.readFileSync(path.join(root,'ui',name),'utf8')).join('\n');
  const main=fs.readFileSync(path.join(root,'main.cjs'),'utf8');
  const declaration=main.match(/const assets=new Map\(\[(.*?)\]\);/s);
  assert.ok(declaration,'explicit sealed UI asset list');
  const allowed=new Map([...declaration[1].matchAll(/\['([^']+)','([^']+)'\]/g)].map(m=>[m[1],m[2]]));
  const types={script:'text/javascript',link:'text/css',img:'image/png'};
  const refs=[...html.matchAll(/<(script|link|img)\b[^>]*?\b(?:src|href)="([^"]+)"[^>]*>/gi)];
  assert.ok(refs.some(m=>m[2]==='address.js'),'address completion script must remain in the shell');
  for(const [,tag,name] of refs){
    assert.match(name,/^[a-zA-Z0-9._-]+$/,'only packaged local UI resources');
    assert.ok(allowed.get(name)?.startsWith(types[tag]),name+' is missing from the sealed UI asset list or has the wrong type');
    assert.ok(fs.statSync(path.join(root,'ui',name)).isFile(),name+' must be packaged');
  }
});
