#!/usr/bin/env python3
"""Import a reviewed MV3 static blocklist. Never load or execute extension code."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import zipfile

HOST=re.compile(r'(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$')


def review(path, digest):
    if path.stat().st_size>4_000_000 or hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
        raise ValueError('Size or SHA-256 does not match the reviewed package')
    with zipfile.ZipFile(path) as z:
        names=z.namelist()
        if len(names)!=len(set(names)) or len(names)>64 or sum(i.file_size for i in z.infolist())>8_000_000:raise ValueError('Ambiguous or oversized archive')
        m=json.loads(z.read('manifest.json'))
        allowed={'manifest_version','name','version','description','permissions','declarative_net_request','author','homepage_url','license'}
        if m.get('manifest_version')!=3 or set(m)-allowed or set(m.get('permissions',[]))!={'declarativeNetRequest'}:raise ValueError('Only a static declarativeNetRequest package is accepted')
        resources=m['declarative_net_request']['rule_resources']
        if not isinstance(resources,list) or not resources:raise ValueError('Missing rules')
        files={'manifest.json'};hosts=set()
        for r in resources:
            name=r['path']
            if r.get('enabled') is not True or not re.fullmatch(r'[\w./-]+\.json',name) or name.startswith('/') or '..' in name.split('/') or name in files:raise ValueError('Invalid ruleset path')
            files.add(name)
            for rule in json.loads(z.read(name)):
                if set(rule)-{'id','priority','action','condition'} or rule.get('action')!={'type':'block'} or set(rule.get('condition',{}))!={'requestDomains'}:raise ValueError('Only domain-wide block actions are supported')
                domains=rule['condition']['requestDomains']
                if not isinstance(domains,list) or not domains:raise ValueError('Empty domain set')
                for host in domains:
                    if not isinstance(host,str) or not HOST.fullmatch(host):raise ValueError('Invalid domain')
                    hosts.add(host)
        if set(names)!=files:raise ValueError('Executable or unreviewed payload')
        if len(hosts)>10000:raise ValueError('Too many domains')
        return sorted(hosts)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('archive',type=Path);p.add_argument('--sha256',required=True);p.add_argument('--reviewer',required=True)
    p.add_argument('--apply',action='store_true',help='Embed these reviewed domains in future builds');p.add_argument('--license');p.add_argument('--source');a=p.parse_args()
    if not a.reviewer.strip():p.error('Reviewer required')
    try:
        result={'reviewer':a.reviewer,'sha256':a.sha256,'domains':review(a.archive,a.sha256),'license':a.license,'source':a.source}
        if a.apply:
            if not a.license or not a.source or not a.source.startswith('https://'):p.error('Supply the source URL and redistribution license')
            dest=Path(__file__).resolve().parents[1]/'engines/gecko/extension/reviewed.js'
            temp=dest.with_suffix('.tmp')
            temp.write_text('// Reviewed static data. No executable third-party code.\n'+'globalThis.reviewedRulePack = '+json.dumps(result,sort_keys=True,ensure_ascii=True)+';\n',encoding='utf-8')
            temp.replace(dest)
        print(json.dumps(result,ensure_ascii=True,indent=2))
    except (OSError,ValueError,KeyError,zipfile.BadZipFile) as e:p.exit(1,str(e)+'\n')
