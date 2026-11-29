'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {Documents}=require('../engines/chromium/documents.cjs');
const reel='https://www.facebook.com/reel/2454558938681514',frame={id:'frame',url:reel};
const url='https://video.xx.fbcdn.net/v/movie.mp4?sig=fixture';
function fixture(){
  const dbg=new EventEmitter();let players=[],payload={};
  dbg.sendCommand=async (method,params)=>{
    if(method==='Page.getFrameTree')return {frameTree:{frame}};
    if(method==='Page.createIsolatedWorld')return {executionContextId:1};
    if(method==='Runtime.evaluate')return {result:{value:params.expression.includes('__pbVideoElements')?players:{chunks:[]}}};
    if(method==='Network.getResponseBody')return {body:JSON.stringify(payload)};
    throw Error(method);
  };
  const docs=new Documents({debugger:dbg,getURL:()=>reel,getTitle:()=> 'Fixture'});
  const emit=(method,params)=>dbg.emit('message',null,method,params,undefined);
  return {docs,emit,setPlayers:v=>players=v,setPayload:v=>payload=v};
}
test('late Facebook response without response frame ID remains scoped to current reel',async()=>{
  const f=fixture();assert.deepEqual(await f.docs.scan(),[]);
  f.setPayload({data:{video:{id:'2454558938681514',videoDeliveryResponseFragment:{videoDeliveryResponseResult:{browser_native_hd_url:url}}}}});
  f.emit('Network.requestWillBeSent',{requestId:'req',frameId:'frame'});
  f.emit('Network.responseReceived',{requestId:'req',type:'Fetch',response:{status:200,url:'https://www.facebook.com/api/graphql/',mimeType:'application/json'}});
  f.emit('Network.loadingFinished',{requestId:'req',encodedDataLength:100});
  await new Promise(r=>setImmediate(r));
  const [item,...rest]=await f.docs.scan();assert.equal(rest.length,0);assert.equal(item.kind,'meta');assert.equal(f.docs.item(item.id).sources[0].url,url);
});
test('opaque playing video is offered only when ready, and stale player is removed',async()=>{
  const f=fixture(),p={id:'player',sources:['blob:https://www.facebook.com/test'],recordable:true,visible:true,protected:false,duration:4};
  f.setPlayers([{...p,ready:false,playing:false}]);assert.deepEqual(await f.docs.scan(),[]);
  f.setPlayers([{...p,ready:true,playing:true}]);
  const [item,...rest]=await f.docs.scan();assert.equal(rest.length,0);assert.equal(item.kind,'record');assert.equal(item.whole,true);
  f.setPlayers([]);assert.deepEqual(await f.docs.scan(),[]);assert.equal(f.docs.item(item.id),undefined);
});
