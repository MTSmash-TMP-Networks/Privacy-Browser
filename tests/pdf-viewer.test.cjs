'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {PDF_ORIGIN,PDF_INDEX,PDF_STYLE,inlinePdf,notePdf,frameNavigation,allowResource,pdfBlob}=require('../engines/chromium/pdf-viewer.cjs');
const url='https://docs.example/document';
const request={url,resourceType:'mainFrame',statusCode:200,responseHeaders:{'Content-Type':['application/pdf'],'Content-Disposition':['inline; filename="test.pdf"']}};
const tab=()=>({pending:url,contents:{getURL:()=>url}});
test('recognize actual inline PDF MIME, not a file extension, redirect, error or attachment',()=>{
  const t=tab();assert.equal(inlinePdf(request),true);assert.equal(notePdf(t,request),true);assert.equal(t.inlinePdf,true);
  for(const d of [
    {...request,statusCode:302},{...request,statusCode:404},{...request,resourceType:'xhr'},
    {...request,responseHeaders:{'content-type':['text/html']}},
    {...request,responseHeaders:{'content-type':['application/pdf','text/html']}},
    {...request,responseHeaders:{'content-type':['application/pdf'],'content-disposition':['attachment; filename="test.pdf"']}}
  ])assert.equal(inlinePdf(d),false);
  assert.equal(notePdf({...tab(),pending:'https://elsewhere.test/',contents:{getURL:()=> 'https://elsewhere.test/'}},request),false);
  assert.equal(notePdf({...tab(),pending:'https://elsewhere.test/'},request),false,'stale response from previous document');
  assert.equal(notePdf({...tab(),pending:'https://elsewhere.test/'},{...request,resourceType:'subFrame'}),false,'stale embedded response');
});
test('PDF component resources are scoped to a verified PDF tab and not usable as arbitrary internal navigation',()=>{
  const t=tab(),index={url:PDF_INDEX,method:'GET',resourceType:'subFrame'},css={url:PDF_STYLE,method:'GET',resourceType:'stylesheet'};
  assert.equal(allowResource(t,index),false);assert.equal(notePdf(t,request),true);
  assert.equal(allowResource(t,index),true);assert.equal(allowResource(t,css),true);
  assert.equal(frameNavigation(t,PDF_INDEX,false),true);assert.equal(frameNavigation(t,PDF_INDEX,true),false);
  assert.equal(frameNavigation(t,PDF_INDEX,undefined),false);
  for(const d of [
    {...index,resourceType:'mainFrame'}, {...index,method:'POST'},
    {...index,url:PDF_ORIGIN+'.evil.test/index.html'},
    {...index,url:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/index.html'},
    {...index,url:'chrome://settings/'},{...index,url:'file:///tmp/test.pdf'},
    {...index,url:PDF_ORIGIN+'/unrelated.html'},
    {...css,url:'chrome://resources/js/util.js',referrer:PDF_INDEX}
  ])assert.equal(allowResource(t,d),false,d.url);
  assert.equal(allowResource(t,{...css,url:'chrome://resources/js/util.js',resourceType:'script',frame:{url:PDF_INDEX}}),true);
  t.inlinePdf=false;assert.equal(allowResource(t,index),false);
});
test('PDF viewer blob downloads do not grant other extension blobs or non-PDF files',()=>{
  const t=tab(),uuid='aabbccdd-1234-5678-9876-123456abcdef';
  const item=(url,type)=>({getURL:()=>url,getMimeType:()=>type});
  const valid=item('blob:'+PDF_ORIGIN+'/'+uuid,'application/pdf');
  assert.equal(pdfBlob(t,valid),false);notePdf(t,request);assert.equal(pdfBlob(t,valid),true);
  assert.equal(pdfBlob(t,item('blob:'+PDF_ORIGIN+'/'+uuid,'text/html')),false);
  assert.equal(pdfBlob(t,item('blob:chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/'+uuid,'application/pdf')),false);
  assert.equal(pdfBlob(t,item('blob:'+PDF_ORIGIN+'/unrelated','application/pdf')),false);
});

test('native PDF response integrates with normal filtering and preserves server CSP',async()=>{
  const {EventEmitter}=require('node:events');
  const {bindNetwork}=require('../engines/chromium/network.cjs');
  require('../engines/gecko/extension/policy-data.js');require('../engines/gecko/extension/reviewed.js');require('../engines/gecko/extension/adapter.js');
  const adapter=makePrivacyAdapter(policyData);
  const s=new EventEmitter();
  for(const name of ['setSpellCheckerEnabled','setSpellCheckerLanguages','setPermissionCheckHandler','setPermissionRequestHandler','setDevicePermissionHandler','setDisplayMediaRequestHandler'])s[name]=()=>{};
  s.webRequest={onBeforeRequest(_f,fn){s.before=fn;},onBeforeSendHeaders(_f,fn){s.request=fn;},onHeadersReceived(_f,fn){s.response=fn;}};
  const t={...tab(),contents:{id:1,getURL:()=>url}},owner={live:true,tabs:new Map([[1,t]]),origins:new Set()};
  const cfg=adapter.parseConfig({mode:'strict',identity:'uniform',blocked:'',trackers:'',pairs:'',isolated:'',active:''});
  bindNetwork(s,owner,adapter,()=>cfg,()=>{});
  const run=(method,d)=>new Promise(resolve=>s[method](d,resolve));
  const d={...request,id:1,method:'GET',webContentsId:1,responseHeaders:{...request.responseHeaders,'Content-Security-Policy':["default-src 'self'"]}};
  const viewer={url:PDF_INDEX,method:'GET',resourceType:'subFrame',webContentsId:1};
  assert.deepEqual(await run('before',viewer),{cancel:true});
  assert.deepEqual(await run('before',d),{cancel:false});
  const result=await run('response',d);
  assert.ok(result.responseHeaders['content-security-policy'].includes("default-src 'self'"));
  assert.ok(result.responseHeaders['content-security-policy'].some(v=>v.includes("frame-src 'self' "+PDF_ORIGIN)));
  assert.equal(t.inlinePdf,true);
  assert.deepEqual(await run('before',viewer),{});
  assert.deepEqual(await run('request',viewer),{});
  assert.deepEqual(await run('response',viewer),{});
  t.inlinePdf=false;
  const html=await run('response',{...d,responseHeaders:{'content-type':['text/html']}});
  assert.ok(html.responseHeaders['content-security-policy'].every(v=>!v.includes(PDF_ORIGIN)));
  assert.equal(t.inlinePdf,false);
  assert.deepEqual(await run('before',viewer),{cancel:true});
});
