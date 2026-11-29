// SPDX-License-Identifier: MIT
'use strict';
const adapter = makePrivacyAdapter(policyData);
const empty = {mode:'balanced', blocked:'', trackers:'', isolated:'', pairs:'', active:'', identity:'uniform'};
let source = {...empty};
let config = adapter.parseConfig(source);
const counts = Object.fromEntries(['context','tracker','rule','script','image','ping','media','cookie',
  'validator','header','conditional','csp'].map(k => [k,0]));
function count(key) { counts[key] = Math.min(Number.MAX_SAFE_INTEGER, counts[key] + 1); }
const READY = 'http://127.0.0.1:49494/.privacy-browser/filters-ready-v2';
const all = {urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']};
const topByTab = new Map();
browser.tabs?.onRemoved?.addListener(id=>topByTab.delete(id));
function documentContext(d) {
  if(config.mode !== 'balanced' || typeof d.tabId !== 'number' || d.tabId < 0) return d;
  if(d.type === 'main_frame' && /^https?:\/\//.test(d.url)) {
    topByTab.set(d.tabId,d.url);
    if(topByTab.size>512)topByTab.delete(topByTab.keys().next().value);
    return {...d,frameId:0};
  }
  const top=topByTab.get(d.tabId);
  if(!top)return d;
  // Gecko may not have committed a provisional iframe or populated all ancestors yet.
  // Use the real top navigation of the same native tab. Keep embedded requests scoped as children.
  if(d.frameId===0)return {...d,documentUrl:d.documentUrl||d.originUrl||top};
  return {...d,frameId:d.frameId>0?d.frameId:1,documentUrl:d.documentUrl?.startsWith('http')?d.documentUrl:top,
    frameAncestors:[{frameId:0,url:top}]};
}

function guarded(handler) {
  return details => {
    try { return handler(details); }
    catch { count('context'); return {cancel:true}; }
  };
}
browser.webRequest.onBeforeRequest.addListener(guarded(d => {
  if (d.url === READY && d.tabId === -1) return {};
  const reason = adapter.decide(documentContext(d), config);
  if (reason === 'allow') return {};
  count(reason);
  return {cancel:true};
}), all, ['blocking']);
function filterHeaders(d, direction) {
  if (d.url === READY && d.tabId === -1) return {};
  const result = adapter.revise(documentContext(d), direction, config);
  result.events.forEach(count);
  if (result.cancel) return {cancel:true};
  if (!result.events.length) return {};
  return direction === 'response' ? {responseHeaders:result.headers} : {requestHeaders:result.headers};
}
browser.webRequest.onBeforeSendHeaders.addListener(guarded(d => filterHeaders(d, 'request')), all, ['blocking','requestHeaders']);
browser.webRequest.onHeadersReceived.addListener(guarded(d => filterHeaders(d, 'response')), all, ['blocking','responseHeaders']);
browser.runtime.onMessage.addListener((m, sender) => {
  if (sender.id !== browser.runtime.id || sender.url !== browser.runtime.getURL('popup.html')) return undefined;
  if (m?.type === 'counts') return Promise.resolve({...counts});
  if (m?.type === 'read') return Promise.resolve({...source});
  if (m?.type === 'apply') {
    try {
      const candidate = Object.fromEntries(Object.keys(empty).map(k => [k,m.config[k] ?? empty[k]]));
      const next = adapter.parseConfig(candidate);
      config = next;
      source = candidate;
      return Promise.resolve(true);
    } catch { return Promise.resolve(false); }
  }
  return undefined;
});

// Observed and cancelled locally by the parent before a socket is opened.
if (browser.extension?.isAllowedIncognitoAccess) {
  browser.extension.isAllowedIncognitoAccess().then(allowed => {
    if (allowed) return fetch(READY, {cache:'no-store', credentials:'omit', redirect:'error'});
  }).catch(() => {});
}
