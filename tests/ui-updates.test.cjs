'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {coalesceState}=require('../engines/chromium/ui-updates.cjs');
test('state publication is coalesced into fixed frame windows, retaining latest state',()=>{
  const timers=[],published=[];let current=0;
  const request=coalesceState(()=>published.push(current),fn=>timers.push(fn));
  for(let i=0;i<100;i++){current=i;request();}
  assert.equal(timers.length,1);assert.deepEqual(published,[]);
  timers.shift()();assert.deepEqual(published,[99]);
  current=100;request();current=101;request();
  assert.equal(timers.length,1);timers.shift()();
  assert.deepEqual(published,[99,101]);
});
test('an update requested during publication receives its own next window',()=>{
  const timers=[];let count=0,request;
  request=coalesceState(()=>{if(++count===1)request();},fn=>timers.push(fn));
  request();timers.shift()();assert.equal(timers.length,1);
  timers.shift()();assert.equal(count,2);assert.equal(timers.length,0);
});
