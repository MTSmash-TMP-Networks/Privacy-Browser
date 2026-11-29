#!/usr/bin/env python3
"""Inspect distributed installer contents against the staged sources and pinned prior runtime."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import plistlib
import stat
import struct
import subprocess
import sys
import tarfile
import tempfile
import xml.etree.ElementTree as ET
import zlib
from apple_bom import path_info
from build import ROOT,stage_chromium
sys.path.insert(0,str(ROOT/"packaging"))
from refresh import INPUTS,filehash
from local_asar import inspect,sha
from refresh_apple import xar_parts,headers,adhoc_slots,posix_sum,ASAR,LAUNCH,PLIST
from refresh_windows import layout,block,decode

def check(ok,reason):
    if not ok:raise ValueError(reason)

def cpio_members(package):
    _,parts=xar_parts(package)
    rows={};kept={};regular=0
    with gzip.GzipFile(fileobj=io.BytesIO(parts["Payload"])) as inp:
        for h,raw,name,size in headers(inp):
            digest=hashlib.sha256();rest=size
            if name in (ASAR,LAUNCH,PLIST):
                data=inp.read(size);check(len(data)==size,name);kept[name]=data;digest.update(data);rest=0
            while rest:
                chunk=inp.read(min(rest,1<<20));check(len(chunk)>0,name);digest.update(chunk);rest-=len(chunk)
            if name!="TRAILER!!!":
                check(name not in rows,"Duplicate payload member")
                rows[name]=(h[:65],size,digest.hexdigest())
                if stat.S_ISREG(int(h[18:24],8)):regular+=size
        check(not any(inp.read()),"Bad padding")
    check(set(rows)==set(path_info(parts["Bom"])),"BOM differs from file tree")
    return parts["PackageInfo"],parts["Bom"],rows,kept,regular

def apple(prior,published):
    _,_,a,_,_=cpio_members(prior)
    xml,bom,b,app,total=cpio_members(published)
    check(a.keys()==b.keys(),"Apple membership")
    changed={k for k in a if a[k]!=b[k]}
    check(changed=={ASAR,LAUNCH,PLIST},"Unexpected Apple runtime differences")
    node=ET.fromstring(xml)
    check(node.get("version")=="0.5.1" and node.get("install-location")=="/Applications" and int(node.find("payload").get("installKBytes"))==(total+1023)//1024,"PackageInfo metadata")
    info=plistlib.loads(app[PLIST]);check(info["CFBundleVersion"]==info["CFBundleShortVersionString"]=="0.5.1","Application version")
    offsets=path_info(bom)
    for name,data in app.items():
        pos=offsets[name][0]
        check(struct.unpack_from(">I",bom,pos+18)[0]==len(data) and struct.unpack_from(">I",bom,pos+23)[0]==posix_sum(data),"BOM file information: "+name)
    launch=app[LAUNCH]
    check(stat.S_IMODE(int(b[LAUNCH][0][18:24],8))&0o111 and sha(app[ASAR]).encode() in launch,"Native launcher integrity pin")
    expected=0x0100000c if "Apple-Silicon" in published.name else 0x01000007
    check(struct.unpack_from("<II",launch)==(0xfeedfacf,expected),"macOS CPU")
    for pos,left,right in adhoc_slots(launch):check(launch[pos:pos+32]==hashlib.sha256(launch[left:right]).digest(),"Launcher page signature")
    return app[ASAR],len(a)-3

def deb_members(package):
    process=subprocess.Popen(["dpkg-deb","--fsys-tarfile",package],stdout=subprocess.PIPE)
    rows={};app=None
    with process.stdout as pipe,tarfile.open(fileobj=pipe,mode="r|") as tar:
        for m in tar:
            name=m.name.removeprefix("./")
            if m.isfile():
                with tar.extractfile(m) as f:
                    if name=="opt/privacy-browser/resources/app.asar":
                        app=f.read();digest=sha(app)
                    else:digest=hashlib.file_digest(f,"sha256").hexdigest()
            else:digest=m.linkname
            rows[name]=(m.type,m.mode,m.uid,m.gid,digest)
    check(process.wait()==0 and app is not None,"Debian data archive")
    return rows,app

def linux(prior,published):
    a,_=deb_members(prior);b,app=deb_members(published)
    check(a.keys()==b.keys(),"Debian file list")
    check({k for k in a if a[k]!=b[k]}=={"opt/privacy-browser/resources/app.asar"},"Unexpected Linux runtime differences")
    check(b["opt/privacy-browser/chrome-sandbox"][1:4]==(0o4755,0,0),"Linux helper mode and ownership")
    for key,val in [("Version","0.5.1"),("Architecture","amd64")]:
        check(subprocess.check_output(["dpkg-deb","-f",published,key],text=True).strip()==val,"Debian "+key)
    return app,len(a)-1

def nsis(package):
    data=package.read_bytes();stub,_,header,base,end,refs,offset=layout(data)
    raw={};exe=None;asar=None
    for addr,(name,_) in sorted(refs.items()):
        obj,following=block(data,base+addr)
        if name=="PrivacyBrowser.exe":exe=decode(obj)
        elif name=="app.asar":asar=decode(obj)
        elif name=="@uninstall-icon":
            patch=decode(obj);adjusted=bytearray(stub);i=0
            while i<len(patch):
                n,=struct.unpack_from("<I",patch,i);i+=4
                if not n:break
                off,=struct.unpack_from("<I",patch,i);i+=4;adjusted[off:off+n]=patch[i:i+n];i+=n
            nobj,following=block(data,following)
            un=decode(nobj);unhdr,_=block(un,28)
            check(struct.unpack_from("<I",un,24)[0]==len(un) and zlib.crc32(un[:-4],zlib.crc32(adjusted[512:]))==int.from_bytes(un[-4:],"little"),"Uninstaller CRC")
            check(following==end,"Uninstaller not last");unversion=decode(unhdr)
        else:
            # Files in different subdirectories may share a basename. Preserve order.
            raw.setdefault(name,[]).append(sha(obj))
    return raw,exe,asar,header,unversion,sha(stub)

def windows(prior,published):
    a,_,_,_,_,stub=nsis(prior)
    b,exe,app,header,unh,current_stub=nsis(published)
    check(a==b and stub==current_stub,"Windows runtime files differ")
    head,_=inspect(app);pe=struct.unpack_from("<I",exe,0x3c)[0]
    check(exe[pe:pe+4]==b"PE\0\0" and struct.unpack_from("<H",exe,pe+4)[0]==0x8664,"PE architecture")
    check(exe.count(('{"file":"resources\\\\app.asar","alg":"sha256","value":"'+head+'"}').encode())==1,"Windows ASAR integrity resource")
    for name,d in (("installer",header),("uninstaller",unh),("PE",exe)):
        check("0.5.1".encode("utf-16le") in d and "0.5.0".encode("utf-16le") not in d,"Windows "+name+" version")
    return app,sum(map(len,b.values()))

def verify(inputs,dist):
    with tempfile.TemporaryDirectory() as tmp:
        dir=stage_chromium(Path(tmp)/"src")
        staged={p.relative_to(dir).as_posix():p.read_bytes() for p in dir.rglob("*") if p.is_file()}
    hashes=set()
    for name,pin in INPUTS.items():
        old=inputs/("Privacy-Browser-0.5.0-"+name);new=dist/("Privacy-Browser-0.5.1-"+name)
        check(filehash(old)==pin,"Baseline checksum: "+name)
        app,n=(windows if name.endswith("exe") else linux if name.endswith("deb") else apple)(old,new)
        _,contents=inspect(app);check(contents==staged,"Archive differs from source: "+name)
        check(json.loads(contents["package.json"])["version"]=="0.5.1" and {"ui/tmp-scraper.png","meta-media.cjs"}.issubset(contents),"Integration missing")
        hashes.add(sha(app));print(f"{name}: {n} preserved runtime members, {len(contents)} verified application files",flush=True)
    check(len(hashes)==1,"Applications differ across platforms");print("Shared application SHA-256",hashes.pop())
if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__);cli.add_argument("baseline",type=Path);cli.add_argument("packages",type=Path);args=cli.parse_args()
    verify(args.baseline,args.packages)
