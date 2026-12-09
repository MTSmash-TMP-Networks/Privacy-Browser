'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {allowedRequest,CSP}=require('../engines/chromium/integrations/tmp-scraper/offline-policy.cjs');
const url='privacy-archive://snapshot/abc/index.html',r={id:17,url,live:true};
const req=(resourceType,target,extra={})=>({resourceType,url:target,method:'GET',webContentsId:17,...extra});
test('offline viewer allows only its current document and embedded raster/font data',()=>{
  assert.equal(allowedRequest(req('mainFrame',url),r),true);
  assert.equal(allowedRequest(req('image','data:image/png;base64,abc='),r),true);
  assert.equal(allowedRequest(req('font','data:font/woff2;base64,abc='),r),true);
  for(const [type,target,extra] of [
    ['mainFrame',url+'?x=1'],['mainFrame','privacy-archive://snapshot/other/index.html'],
    ['mainFrame',url,{webContentsId:18}],['mainFrame',url,{webContents:{id:18}}],
    ['mainFrame',url,{method:'POST'}],['subFrame',url],['script','data:text/javascript,alert(1)'],
    ['image','https://example.org/a.png'],['image','file:///etc/passwd'],['image','data:image/svg+xml,<svg/>'],
    ['stylesheet','https://example.org/a.css'],['font','https://example.org/a.woff2'],
    ['xhr','http://127.0.0.1:8766/'],['other','privacy-ui://shell/index.html'],
    ['mainFrame','data:text/html,test'],['webSocket','ws://example.org/ws']
  ])assert.equal(allowedRequest(req(type,target,extra),r),false,type+' '+target);
  assert.equal(allowedRequest(req('mainFrame',url),null),false);
  assert.equal(allowedRequest(req('mainFrame',url),{...r,live:false}),false);
  assert.match(CSP,/^sandbox;/);assert.match(CSP,/script-src 'none'/);assert.match(CSP,/connect-src 'none'/);assert.match(CSP,/form-action 'none'/);
});
