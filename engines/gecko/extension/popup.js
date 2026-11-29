// SPDX-License-Identifier: MIT
'use strict';
const tr = key => browser.i18n.getMessage(key);
document.title = tr('title');
document.documentElement.lang = browser.i18n.getUILanguage();
document.documentElement.dir = document.documentElement.lang.startsWith('ar') ? 'rtl' : 'ltr';
for (const el of document.querySelectorAll('[data-msg]')) el.textContent = tr(el.dataset.msg);
const metrics = ['tracker','script','image','cookie','validator','ping'];
const numbers = new Map();
for (const key of metrics) {
  const cell = document.createElement('div'), label = document.createElement('span'), value = document.createElement('strong');
  cell.className = 'metric'; label.textContent = tr('count_' + key); value.textContent = '0';
  cell.append(value,label); document.querySelector('#metrics').append(cell); numbers.set(key,value);
}
const ids = ['mode','blocked','trackers','isolated','pairs','active','identity'];
const form = document.querySelector('form');
const submit = form.querySelector('button');
submit.disabled = true;
async function refresh() {
  const counts = await browser.runtime.sendMessage({type:'counts'});
  if (counts) for (const [key,node] of numbers) node.textContent = String(counts[key]);
}
async function start() {
  const cfg = await browser.runtime.sendMessage({type:'read'});
  if (!cfg) throw new Error('unavailable');
  for (const id of ids) document.getElementById(id).value = cfg[id];
  await refresh(); submit.disabled = false;
  const timer = setInterval(() => refresh().catch(() => clearInterval(timer)), 1000);
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  const config = Object.fromEntries(ids.map(id => [id, document.getElementById(id).value]));
  const ok = await browser.runtime.sendMessage({type:'apply',config}).catch(() => false);
  document.querySelector('#feedback').textContent = tr(ok ? 'saved' : 'invalid');
});
start().catch(() => { document.querySelector('#feedback').textContent = tr('invalid'); });
