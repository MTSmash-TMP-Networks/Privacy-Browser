// SPDX-License-Identifier: MIT
'use strict';
// Gecko supplies the actual request context. The prototype intentionally only
// calls an exact origin first-party, even for sibling subdomains and other ports.
globalThis.makePrivacyAdapter = function makePrivacyAdapter(tables) {
  const standardTrackers = ['doubleclick.net','google-analytics.com','googletagmanager.com',
    'connect.facebook.net','analytics.google.com','bat.bing.com','clarity.ms',
    'hotjar.com','hotjar.io','scorecardresearch.com','segment.io','mouseflow.com'];
  standardTrackers.push(...(globalThis.reviewedRulePack?.domains ?? []));
  const siteAgents = new Map();
  let sessionAgent;
  function pickAgent(header) {
    if (!/Firefox\/|Chrome\//.test(header)) return header;
    const platforms = /Firefox\//.test(header)
      ? ['Windows NT 10.0; Win64; x64', 'X11; Linux x86_64', 'Macintosh; Intel Mac OS X 10.15']
      : ['Windows NT 10.0; Win64; x64', 'X11; Linux x86_64', 'Macintosh; Intel Mac OS X 10_15_7'];
    const chosen = platforms[crypto.getRandomValues(new Uint32Array(1))[0] % platforms.length];
    const rv = header.match(/; rv:[^)]*/)?.[0] || '';
    return header.replace(/\([^)]*\)/, '('+chosen+rv+')');
  }
  function identity(header, mode, origin) {
    if (mode === 'session') return sessionAgent ??= pickAgent(header);
    if (mode !== 'site') return header;
    if (!siteAgents.has(origin)) {
      if (siteAgents.size >= 1024) siteAgents.delete(siteAgents.keys().next().value);
      siteAgents.set(origin, pickAgent(header));
    }
    return siteAgents.get(origin);
  }
  const kinds = ['navigation', 'document', 'script', 'image', 'ping', 'media', 'other', 'unknown'];
  const types = new Map(Object.entries({main_frame:'navigation', sub_frame:'document', script:'script',
    image:'image', imageset:'image', ping:'ping', beacon:'ping', csp_report:'ping', media:'media',
    stylesheet:'other', font:'other', xmlhttprequest:'other', web_manifest:'other', xslt:'other', websocket:'other', other:'other', object:'other', speculative:'ping'}));
  function webURL(value) {
    if (typeof value !== 'string') return null;
    try {
      const u = new URL(value);
      if (u.protocol === 'ws:') u.protocol = 'http:';
      if (u.protocol === 'wss:') u.protocol = 'https:';
      return ['http:', 'https:'].includes(u.protocol) ? u : null;
    } catch { return null; }
  }
  const host = u => u.hostname.toLowerCase().replace(/\.$/, '');
  function context(d) {
    const target = webURL(d.url);
    if (!target || !Number.isInteger(d.tabId) || d.tabId < 0) return {target, top:null, party:2};
    if (d.type === 'main_frame' && d.frameId === 0) return {target, top:target, party:0};
    const document = webURL(d.documentUrl);
    if (!document || !Number.isInteger(d.frameId) || d.frameId < 0) return {target, top:null, party:2};
    let top = document;
    const chain = [document];
    if (d.frameId !== 0) {
      const ancestors = d.frameAncestors;
      if (!Array.isArray(ancestors) || !ancestors.length || ancestors.at(-1)?.frameId !== 0)
        return {target, top:null, party:2};
      const urls = ancestors.map(a => webURL(a?.url));
      if (urls.some(u => !u)) return {target, top:null, party:2};
      top = urls.at(-1);
      chain.push(...urls);
    }
    const same = top.origin === target.origin && chain.every(u => u.origin === top.origin);
    return {target, top, party:same ? 0 : 1};
  }
  function lines(value, canonical) {
    if (typeof value !== 'string' || value.length > 16384) throw new Error('rules');
    const rows = value.split(/\r?\n/).map(row => row.trim()).filter(Boolean);
    if (rows.length > 128) throw new Error('rules');
    return new Set(rows.map(canonical));
  }
  function hostname(input) {
    if (/[\s/?#@:*%\\]/u.test(input)) throw new Error('host');
    const u = webURL('https://' + input);
    if (!u || !/^[a-z0-9.-]+$/.test(host(u)) || host(u).length > 253 ||
        !host(u).split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) throw new Error('host');
    return host(u);
  }
  function originPair(row) {
    const pair = row.split(/\s+/);
    if (pair.length !== 2) throw new Error('origins');
    return pair.map(value => {
      const u = webURL(value);
      if (!u || value.includes('\\') || u.hostname.includes('*') || u.username || u.password ||
          u.pathname !== '/' || u.search || u.hash) throw new Error('origins');
      return u.origin;
    }).join(' ');
  }
  function parseConfig(input) {
    if (!['balanced','strict','isolated'].includes(input.mode)) throw new Error('mode');
    const identity = input.identity ?? 'uniform';
    if (!['uniform','session','site'].includes(identity)) throw new Error('identity');
    const active = lines(input.active ?? '', value => {
      const url = webURL(value);
      if (!url || url.protocol !== 'https:' || url.username || url.password || value.includes('\\') ||
          url.pathname !== '/' || url.search || url.hash || url.hostname.includes('*')) throw new Error('active');
      return url.origin;
    });
    return {mode:input.mode, identity, active, blocked:lines(input.blocked, hostname), trackers:lines(input.trackers, hostname),
      isolated:lines(input.isolated, hostname), pairs:lines(input.pairs, originPair)};
  }
  function isIsolated(cfg, top) { return !top || cfg.isolated.has(host(top)) || (cfg.mode === 'isolated' && !cfg.active.has(top.origin)); }
  function decide(d, cfg) {
    const c = context(d);
    const name = c.target ? host(c.target) : '';
    const kind = kinds.indexOf(types.get(d.type) || 'unknown');
    const scoped = c.top && c.target && d.frameId === 0 && cfg.pairs.has(c.top.origin + ' ' + c.target.origin);
    const builtIn = standardTrackers.some(s => name === s || name.endsWith('.'+s));
    const acceptedSDK = scoped && d.type === 'script' && cfg.mode === 'balanced' && !isIsolated(cfg,c.top) &&
      c.top.protocol === 'https:' && c.target.protocol === 'https:';
    const tracker = cfg.trackers.has(name) || (builtIn && !acceptedSDK);
    const flags = (tracker ? 4 : 0) + (cfg.blocked.has(name) ? 2 : 0) + (scoped ? 1 : 0);
    if (!tracker && !cfg.blocked.has(name) && c.target && ['image','imageset'].includes(d.type) &&
        /(?:^|\/)(?:tracking[-_]?pixel|web[-_]?bug|beacon|1x1)(?:\.(?:gif|png|webp))?$/i.test(c.target.pathname))
      return 'tracker';
    const mode = isIsolated(cfg,c.top) ? 1 : cfg.mode === 'balanced' ? 2 : 0;
    const decision = tables.requests[(c.party * kinds.length + kind) * 3 + mode][flags];
    if (mode === 2) return decision;
    if (decision === 'allow' && c.party === 1 && !scoped) return 'context';
    if (decision === 'allow' && c.party === 1 && d.type !== 'script') return 'context';
    return decision;
  }
  function revise(d, direction, cfg, options={}) {
    const response = direction === 'response';
    const key = response ? 'responseHeaders' : 'requestHeaders';
    const c = context(d);
    if (c.party === 2 || !Array.isArray(d[key])) return {cancel:true, events:['context']};
    const read = d.method === 'GET' || d.method === 'HEAD';
    const index = (Number(response) * 3 + c.party) * 2 + Number(read);
    const headers = [], events = [];
    for (const item of d[key]) {
      if (!item || typeof item.name !== 'string' || !item.name.length) return {cancel:true, events:['context']};
      const name = item.name.toLowerCase();
      const lookup = name.startsWith('sec-ch-') ? 'sec-ch-*' : name;
      let action = Object.hasOwn(tables.headers, lookup) ? tables.headers[lookup][index] : 'keep';
      // The engine enforces its native third-party cookie rules, including partition keys.
      if (cfg.mode === 'balanced' && !isIsolated(cfg,c.top)) {
        if (['cookie','cookie2','set-cookie','set-cookie2'].includes(name)) action = 'keep';
        if (c.party === 0 || !read) {
          if (['etag','last-modified','if-match','if-unmodified-since','if-none-match','if-modified-since','if-range'].includes(name)) action = 'keep';
        }
        // Preserve the origin-limited referrer produced by the document policy.
        if (name === 'referer') action = 'keep';
      }
      if (action === 'reject') return {cancel:true, events:['conditional']};
      if (action === 'keep' && !response && name === 'user-agent' && cfg.identity !== 'uniform' && isIsolated(cfg,c.top) && c.top) {
        headers.push({name:item.name,value:identity(item.value,cfg.identity,c.top.origin)});
        events.push('header');
      } else if (action === 'keep') headers.push(item);
      else if (['set-cookie','set-cookie2','cookie','cookie2'].includes(name)) events.push('cookie');
      else if (name === 'etag' || name.startsWith('if-') || name === 'last-modified') events.push('validator');
      else events.push('header');
    }
    const isolateDocument = isIsolated(cfg, c.top) || (d.type === 'sub_frame' && c.party !== 0);
    if (response && ['main_frame','sub_frame'].includes(d.type)) {
      const scopes = c.top ? [...cfg.pairs].filter(pair => pair.startsWith(c.top.origin+' ')).map(pair => pair.split(' ')[1]) : [];
      const scripts = isolateDocument ? "'none'" : ["'self'", "'unsafe-inline'", ...scopes].join(' ');
      // Only the Chromium host supplies this flag, after verifying the
      // actual HTTP response is an inline PDF. Website HTML retains the
      // original policy; the server's CSP is never removed.
      const pdfFrame = options.nativePDF===true ? " chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai" : "";
      const value = ["script-src "+scripts, "worker-src 'none'", "object-src 'none'", "media-src 'none'", "font-src 'none'",
        "frame-src 'self'"+pdfFrame, "connect-src 'self'", "img-src 'self' data:", "frame-ancestors 'self'", "form-action 'self'"].join('; ');
      if (cfg.mode !== 'balanced' || isIsolated(cfg,c.top)) headers.push({name:'Content-Security-Policy',value});
      else headers.push({name:'Content-Security-Policy',value:"object-src 'none'"});
      headers.push({name:'Permissions-Policy',value:'microphone=(), camera=(), display-capture=(), geolocation=(), midi=(), usb=(), serial=(), local-fonts=(), speaker-selection=()'});
      if (cfg.mode !== 'balanced' || !headers.some(h => h.name.toLowerCase() === 'referrer-policy'))
        headers.push({name:'Referrer-Policy',value:cfg.mode === 'balanced' ? 'strict-origin-when-cross-origin' : 'no-referrer'});
      events.push('csp');
    }
    return {headers, events};
  }
  return {parseConfig, decide, revise};
};
