'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {checkSelector,analyzeDOM}=require('../engines/chromium/html-analysis.cjs');
test('selector input is a bounded CSS subset, never JavaScript or value queries',()=>{
  for(const s of ['','h1','main > article, h1','.article #content','a + b','ul ~ p','*'])assert.equal(checkSelector(s),s);
  for(const s of [null,42,':has(*)','input[value="secret"]','a:nth-child(2)','alert(1)','a; fetch("x")','\\61','x'.repeat(129)])assert.throws(()=>checkSelector(s),/invalid/);
  assert.equal(checkSelector('  main  '),'main');
  assert.ok(!/\b(fetch|eval|XMLHttpRequest|localStorage|innerHTML)\s*\(/.test(analyzeDOM.toString()));
});
