'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('../engines/chromium/brand.cjs'),meta=require('../engines/chromium/package.json');
test('local branded dialog includes product, exact credits, version and runtime',()=>{
  for(const de of [true,false]){
    const page=B.renderAbout({de,version:meta.version,chrome:'156.1',electron:'45.5.0'});
    assert.match(page,/TMP-SYSTEM-SERVICE GmbH/);assert.match(page,/Marek Templin/);
    assert.ok(page.includes(meta.version));assert.ok(page.includes('Chromium 156.1'));assert.ok(page.includes('Electron 45.5.0'));
    assert.ok(page.includes(de?'Hersteller':'Manufacturer'));assert.ok(page.includes(de?'Programmierer':'Programmer'));
    assert.ok(page.includes("default-src 'none'"));assert.ok(page.includes("connect-src 'none'"));
    assert.ok(!/(?:src|href)=["'](?:https?:|\/\/|data:)/i.test(page));
    assert.ok(page.includes('id="close-about"'));
  }
  assert.ok(B.renderAbout({version:'<script>alert(1)</script>'}).includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});
test('brand asset formats contain real platform icon members',()=>{
  const png=fs.readFileSync(B.ICON);assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);
  const base=path.resolve(__dirname,'../packaging/branding');
  const ico=fs.readFileSync(path.join(base,'privacy-browser.ico'));
  assert.equal(ico.readUInt16LE(0),0);assert.equal(ico.readUInt16LE(2),1);
  const sizes=[];
  for(let i=0;i<ico.readUInt16LE(4);i++){
    const at=6+i*16;const w=ico[at]||256;assert.equal(ico[at+1]||256,w);sizes.push(w);
    assert.ok(ico.readUInt32LE(at+12)+ico.readUInt32LE(at+8)<=ico.length);
  }
  assert.deepEqual(sizes,[16,24,32,48,64,128,256]);
  const icns=fs.readFileSync(path.join(base,'privacy-browser.icns'));
  assert.equal(icns.subarray(0,4).toString(),'icns');assert.equal(icns.readUInt32BE(4),icns.length);
  let at=8;const types=[];while(at<icns.length){types.push(icns.subarray(at,at+4).toString());const n=icns.readUInt32BE(at+4);assert.ok(n>8&&at+n<=icns.length);at+=n;}
  assert.deepEqual(types,['icp4','icp5','icp6','ic07','ic08','ic09','ic10']);assert.equal(at,icns.length);
});

test('shared tools header uses the byte-exact supplied TMP Networks logo offline',()=>{
  const ui=path.resolve(__dirname,'../engines/chromium/ui');
  const asset=fs.readFileSync(path.join(ui,'tmp-networks-logo.png'));
  assert.equal(asset.length,6806);
  assert.equal(asset.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(asset.readUInt32BE(16),1024);assert.equal(asset.readUInt32BE(20),98);
  assert.equal(require('node:crypto').createHash('sha256').update(asset).digest('hex'),'2f5a8146654f812ff73ca25c8bc223fb72a50f8c8a8aabace636b743868db77c');
  const html=fs.readFileSync(path.join(ui,'index.html'),'utf8');
  assert.match(html,/<img class="tmp-brand-logo" src="tmp-networks-logo\.png" alt="TMP Networks" width="1024" height="98"/);
  assert.doesNotMatch(html,/tmp-brandname|tmp-brand-o/);
  const css=fs.readFileSync(path.join(ui,'ui.css'),'utf8');
  assert.doesNotMatch(css,/\.tmp-brandname|\.tmp-brand-o\b/);
  const main=fs.readFileSync(path.join(ui,'../main.cjs'),'utf8');
  assert.ok(main.includes("['tmp-networks-logo.png','image/png']"));
});
