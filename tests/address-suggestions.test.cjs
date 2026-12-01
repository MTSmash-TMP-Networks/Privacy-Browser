'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {suggestAddresses}=require('../engines/chromium/address-suggestions.cjs');
const rows=[
  {url:'https://www.example.org/',title:'Example home',at:10},
  {url:'https://www.example.org/Docs',title:'Developer reference',at:20},
  {url:'http://local.test:8765/game',title:'Local game',at:30},
  {url:'https://other.example/',title:'Other reference',at:40}
];
test('prefix completion retains the original protocol and prioritizes known home pages',()=>{
  const a=suggestAddresses('exam',rows);
  assert.equal(a[0].url,rows[0].url);assert.equal(a[0].completion,'example.org/');
  assert.equal(suggestAddresses('local.test:8',rows)[0].url,rows[2].url);
  assert.equal(suggestAddresses('example.org/D',rows)[0].completion,'example.org/Docs');
  assert.equal(suggestAddresses('example.org/d',rows)[0].completion,'');
});
test('titles, bookmarks, duplicate visits, results cap and empty input',()=>{
  const b={url:rows[1].url,title:'Saved developer reference'};
  const a=suggestAddresses('developer reference',[...rows,rows[1]], [b]);
  assert.equal(a.length,1);assert.equal(a[0].bookmark,true);assert.equal(a[0].title,b.title);assert.equal(a[0].completion,'');
  assert.deepEqual(suggestAddresses('',rows),[]);assert.deepEqual(suggestAddresses('no-match',rows),[]);
  assert.equal(suggestAddresses('site',Array.from({length:50},(_,i)=>({url:'https://site'+i+'.test/',at:i}))).length,6);
});
test('never suggest unsafe schemes, userinfo, token URLs or autocomplete query values',()=>{
  const bad=['javascript:alert(1)','file:///tmp/x','https://user:pass@example.org/','https://example.org/?access_token=secret','https://example.org/#password=secret','https://example.org/?code=secret','https://example.org/?api_key=secret'];
  assert.deepEqual(suggestAddresses('example',bad.map(url=>({url,title:'example'}))),[]);
  const a=suggestAddresses('example.org',[{url:'https://example.org/?q=books'}]);assert.equal(a.length,1);assert.equal(a[0].completion,'');
});
