#!/usr/bin/env python3
"""Review gates for the small bundled extension. These checks are not a code audit."""
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT/'engines/gecko/extension'
M = json.loads((EXT/'manifest.json').read_text(encoding='utf-8'))

def require(condition, message):
    if not condition: raise SystemExit('FAIL: ' + message)

require(set(M['permissions']) == {'webRequest','webRequestBlocking','<all_urls>'}, 'permission set changed')
require(all(k not in M for k in ['update_url','content_scripts','externally_connectable','web_accessible_resources','optional_permissions','devtools_page']), 'new extension entry point')
require(M['background']['scripts'] == ['policy-data.js','reviewed.js','adapter.js','background.js'], 'background entry points changed')
require("default-src 'none'" in M['content_security_policy'] and "script-src 'self'" in M['content_security_policy'], 'unexpected CSP')
root_files = {'reviewed.js','adapter.js','background.js','policy-data.js','popup.js','popup.css','popup.html','manifest.json'}
require({p.name for p in EXT.iterdir() if p.is_file()} == root_files, 'unreviewed file in extension root')
for f in sorted(p for p in EXT.rglob('*') if p.is_file()):
    rel = f.relative_to(EXT)
    require(len(rel.parts)==1 or (len(rel.parts)==3 and rel.parts[0]=='_locales' and f.name=='messages.json'), 'unexpected payload: '+str(rel))
    data=f.read_text(encoding='utf-8')
    if f.name == 'background.js':
        ready = "return fetch(READY, {cache:'no-store', credentials:'omit', redirect:'error'});"
        require(data.count(ready) == 1 and data.count("const READY = 'http://127.0.0.1:49494/.privacy-browser/filters-ready-v2';") == 1, 'local readiness handshake changed')
        data = data.replace(ready,'')
    if f.suffix == '.js':
        require(not re.search(r'\b(eval|Function|fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|sendNativeMessage|connectNative)\s*\(',data), 'review execution or network primitive in '+str(rel))
    if f.suffix == '.html':
        require(not re.search(r'(?:href|src)\s*=\s*[\'"](?:https?:|//|data:)',data,re.I),'external UI asset')
print('PASS: extension manifest, packaged file types, permissions, CSP and selected network/execution primitives.')
