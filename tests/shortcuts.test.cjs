'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {shortcut,tabTarget,shortcutRows}=require('../engines/chromium/shortcuts.cjs');
const {PageFind}=require('../engines/chromium/find-page.cjs');
const key=(key,extra={},platform='linux',state={})=>shortcut({type:'keyDown',key,...extra},platform,state);
test('standard browser keyboard commands including hard reload and tab selection',()=>{
  for(const [k,m,a,arg=null] of [
    ['F5',{},'reload'],['F5',{control:true},'hardReload'],['F5',{shift:true},'hardReload'],['r',{control:true,shift:true},'hardReload'],
    ['ArrowLeft',{alt:true},'back'],['ArrowRight',{alt:true},'next'],['F6',{},'addressFocus'],
    ['Tab',{control:true},'tabCycle',1],['Tab',{control:true,shift:true},'tabCycle',-1],['PageUp',{control:true},'tabCycle',-1],
    ['9',{control:true},'tabNumber',9],['T',{control:true,shift:true},'reopenTab'],['f',{control:true},'findOpen'],
    ['F3',{shift:true},'findStep',-1],['s',{control:true},'savePage'],['j',{control:true},'tool.open','downloads'],
    ['b',{control:true,shift:true},'toggleBookmarks'],['F11',{},'fullScreen'],['F12',{},'devtools'],['i',{control:true,shift:true},'devtools']
  ])assert.deepEqual(key(k,m),{action:a,arg,execute:true},k);
  assert.equal(key('Escape',{},'linux',{busy:true}).action,'stop');
  assert.equal(key('Escape',{},'linux',{busy:true,findOpen:true}).action,'findClose');
  assert.equal(key('Escape'),null);
});
test('macOS uses Command while preserving Ctrl+Tab, IME, AltGr and native editing',()=>{
  assert.equal(key('r',{meta:true},'darwin').action,'reload');
  assert.equal(key('h',{meta:true},'darwin'),null);
  assert.equal(key('ArrowLeft',{meta:true},'darwin'),null,'preserve native text caret movement');
  assert.equal(key('h',{meta:true,shift:true},'darwin').arg,'history');
  assert.equal(key('ArrowRight',{meta:true,alt:true},'darwin').arg,1);
  assert.equal(key('Tab',{control:true},'darwin').action,'tabCycle');
  for(const [k,m] of [['w',{}],['r',{control:true,alt:true}],['a',{control:true}],['c',{control:true}],['v',{control:true}],['F5',{isComposing:true}],['F5',{type:'keyUp'}],['F12',{alt:true}],['F5',{alt:true}],[ 't',{control:true,meta:true}]])assert.equal(key(k,m),null,k);
  assert.equal(key('F12',{},'darwin').action,'devtools');
  assert.equal(key('i',{meta:true,alt:true},'darwin').action,'devtools');
  assert.equal(key('F12',{isAutoRepeat:true}).execute,false);
  assert.equal(key('t',{control:true,isAutoRepeat:true}).execute,false);
  assert.equal(key('+',{control:true,isAutoRepeat:true}).execute,true);
  assert.ok(shortcutRows(true,'linux').some(r=>r[1].includes('F5')));
});
test('tab navigation wraps, number nine selects last, missing index is ignored',()=>{
  const ids=[8,17,42];
  assert.equal(tabTarget(ids,42,'tabCycle',1),8);assert.equal(tabTarget(ids,8,'tabCycle',-1),42);
  assert.equal(tabTarget(ids,8,'tabNumber',2),17);assert.equal(tabTarget(ids,8,'tabNumber',9),42);
  assert.equal(tabTarget(ids,8,'tabNumber',4),null);assert.equal(tabTarget([],8,'tabCycle',1),null);
});
test('find session isolates current tab and epoch, filters stale results, clears on close',async()=>{
  let id=0;const calls=[];
  const t={url:'https://example.test/',scrapeEpoch:1,contents:{isDestroyed:()=>false,findInPage:(q,opt)=>{calls.push([q,opt]);return ++id;},stopFindInPage:a=>calls.push(a)}};
  const f=new PageFind();assert.equal(f.open(t),true);
  assert.equal(await f.search(t,'fixture'),true);
  assert.deepEqual(calls[0],['fixture',{forward:true,findNext:true,matchCase:false}]);
  assert.equal(f.result(t,{requestId:1,finalUpdate:true,matches:3,activeMatchOrdinal:1}),true);
  assert.deepEqual(f.state(t),{open:true,matches:3,ordinal:1,pending:false});
  assert.equal(await f.step(t,-1),true);
  assert.equal(calls[1][1].findNext,false);assert.equal(calls[1][1].forward,false);
  assert.equal(f.result(t,{requestId:1,finalUpdate:true,matches:99,activeMatchOrdinal:99}),false);
  assert.equal(f.result(t,{requestId:2,finalUpdate:true,matches:3,activeMatchOrdinal:3}),true);
  t.scrapeEpoch++;assert.equal(f.valid(t),false);assert.equal(await f.search(t,'other'),false);
  f.close();assert.equal(calls.at(-1),'clearSelection');assert.equal(f.state(t).open,false);
});

test('native final result delivered before the asynchronous request ID is not lost',async()=>{
  let resolve;const f=new PageFind(),calls=[];
  const t={url:'https://example.test/',scrapeEpoch:1,contents:{isDestroyed:()=>false,findInPage:()=>new Promise(r=>resolve=r),stopFindInPage:()=>calls.push('stop')}};
  f.open(t);const running=f.search(t,'fixture');
  assert.equal(f.result(t,{requestId:11,finalUpdate:true,matches:2,activeMatchOrdinal:1}),false);
  resolve(11);assert.equal(await running,true);
  assert.deepEqual(f.state(t),{open:true,matches:2,ordinal:1,pending:false});
  f.close();assert.equal(f.state(t).open,false);assert.deepEqual(calls,['stop']);
});
