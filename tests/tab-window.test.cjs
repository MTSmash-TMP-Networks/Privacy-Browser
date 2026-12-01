'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {moveView,mainEntries}=require('../engines/chromium/tab-window.cjs');
function owner(children=[],fail=false){return {isDestroyed:()=>false,contentView:{children,removeChildView(v){const i=children.indexOf(v);if(i<0)throw Error('not owned');children.splice(i,1);},addChildView(v){if(fail)throw Error('attach');children.push(v);}}};}
test('transfer moves the same native view and restores it if attachment fails',()=>{
  const view={webContents:{id:42}},a=owner([view]),b=owner(),bad=owner([],true);
  assert.equal(moveView(view,a,b),true);assert.deepEqual(a.contentView.children,[]);assert.equal(b.contentView.children[0],view);
  assert.equal(moveView(view,b,bad),false);assert.equal(b.contentView.children[0],view);
  assert.equal(moveView(view,b,a),true);assert.equal(a.contentView.children[0],view);
});
test('detached tabs stay in the shared network group but are excluded from main tab selection',()=>{
  const tabs=new Map([[1,{}],[2,{detached:{}}],[3,{}]]);
  assert.deepEqual(mainEntries({tabs}).map(([id])=>id),[1,3]);assert.equal(tabs.size,3);assert.deepEqual(mainEntries(null),[]);
});
