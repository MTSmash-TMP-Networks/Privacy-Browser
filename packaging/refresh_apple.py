"""Rebuild flat Apple component packages with a locally pinned Electron runtime."""
import gzip
import hashlib
import io
import plistlib
import stat
import struct
import subprocess
import xml.etree.ElementTree as ET
import zlib
from apple_bom import path_info

PLIST = "Privacy Browser.app/Contents/Info.plist"
LAUNCH = "Privacy Browser.app/Contents/MacOS/PrivacyBrowser"
ASAR = "Privacy Browser.app/Contents/Resources/app.asar"

def require(test, reason):
    if not test:
        raise ValueError(reason)

def xar_parts(package):
    data = package.read_bytes()
    magic, size, version, packed, plain, algo = struct.unpack_from(">4sHHQQI",data)
    require((magic,size,version,algo)==(b"xar!",28,1,1),"Unexpected component package")
    zipped = data[size:size+packed]
    xml=zlib.decompress(zipped)
    root=ET.fromstring(xml)
    require(len(xml)==plain and root.findtext("./toc/checksum/offset")=="0" and root.findtext("./toc/checksum/size")=="20","XAR table")
    heap=size+packed
    require(data[heap:heap+20]==hashlib.sha1(zipped).digest(),"XAR TOC checksum")
    parts={}
    for node in root.findall("./toc/file"):
        name=node.findtext("name");desc=node.find("data")
        off=int(desc.findtext("offset"));length=int(desc.findtext("length"))
        require(name not in parts and int(desc.findtext("size"))==length and desc.find("encoding").get("style")=="application/octet-stream","Unexpected XAR entry")
        part=data[heap+off:heap+off+length];digest=hashlib.sha1(part).hexdigest()
        require(len(part)==length and all(desc.findtext(k)==digest for k in ("archived-checksum","extracted-checksum")),"XAR member hash")
        parts[name]=part
    require(set(parts)=={"Payload","Bom","PackageInfo"},"Unexpected XAR members")
    return root,parts

def write_xar(target,root,parts):
    offset=20;ordered=[]
    for node in root.findall("./toc/file"):
        data=parts[node.findtext("name")];desc=node.find("data")
        for key,val in (("offset",offset),("length",len(data)),("size",len(data))):
            desc.find(key).text=str(val)
        digest=hashlib.sha1(data).hexdigest()
        for key in ("extracted-checksum","archived-checksum"):desc.find(key).text=digest
        ordered.append(data);offset+=len(data)
    xml=ET.tostring(root,encoding="utf-8",xml_declaration=True)
    zipped=zlib.compress(xml,9)
    with target.open("wb") as out:
        out.write(struct.pack(">4sHHQQI",b"xar!",28,1,len(zipped),len(xml),1))
        out.write(zipped);out.write(hashlib.sha1(zipped).digest())
        for part in ordered:out.write(part)

def adhoc_slots(data):
    magic,cpu=struct.unpack_from("<II",data)
    require(magic==0xfeedfacf and cpu in (0x01000007,0x0100000c),"Expected native macOS launcher")
    commands=struct.unpack_from("<I",data,16)[0]
    offset=32
    for _ in range(commands):
        kind,size=struct.unpack_from("<II",data,offset)
        require(size>=8 and offset+size<=len(data),"Mach-O command length")
        if kind==29:
            sig,length=struct.unpack_from("<II",data,offset+8)
            require(sig+length<=len(data),"Mach-O signature extent")
            head,total,count=struct.unpack_from(">III",data,sig)
            require(head==0xfade0cc0 and total<=length and count==1,"Only project ad-hoc signatures are supported")
            slot,cd=struct.unpack_from(">II",data,sig+12);cd+=sig
            magic,clen,version,flags,hashoff,ident,special,ncode,limit=struct.unpack_from(">9I",data,cd)
            width,algo,_,power=struct.unpack_from("4B",data,cd+36)
            require(slot==0 and magic==0xfade0c02 and flags&2 and special==0 and (width,algo)==(32,2) and limit==sig and cd+clen<=sig+total,"Unexpected CodeDirectory")
            page=1<<power
            require(ncode==(limit+page-1)//page and hashoff+ncode*width<=clen,"CodeDirectory slots")
            return [(cd+hashoff+i*width,i*page,min((i+1)*page,limit)) for i in range(ncode)]
        offset+=size
    require(cpu==0x01000007,"Apple Silicon launcher missing ad-hoc signature")
    return []

def launcher(data,old,new):
    require(data.count(old.encode())==1,"Outer launcher digest")
    slots=adhoc_slots(data)
    out=bytearray(data.replace(old.encode(),new.encode()))
    for off,start,end in slots:
        require(data[off:off+32]==hashlib.sha256(data[start:end]).digest(),"Existing launcher page hash")
        out[off:off+32]=hashlib.sha256(out[start:end]).digest()
    return bytes(out)

def posix_sum(data):
    return int(subprocess.run(["cksum"],input=data,capture_output=True,check=True).stdout.split()[0])

def headers(stream):
    while True:
        h=stream.read(76)
        require(len(h)==76 and h.startswith(b"070707"),"Invalid ODC header")
        size=int(h[65:76],8)
        n=int(h[59:65],8)
        raw_path=stream.read(n)
        require(len(raw_path)==n and raw_path.endswith(b"\0"),"Invalid ODC pathname")
        name=raw_path[:-1].decode().removeprefix("./")
        yield h,raw_path,name,size
        if name=="TRAILER!!!":break

def refresh(source,target,asar,old_asar,expected_cpu):
    root,parts=xar_parts(source)
    bom=bytearray(parts["Bom"]);metadata=path_info(bytes(bom))
    info=ET.fromstring(parts["PackageInfo"])
    require(info.get("version")=="0.5.0" and info.get("install-location")=="/Applications","Unexpected package version")
    output=io.BytesIO();total=0;count=0;seen=set()
    with gzip.GzipFile(fileobj=io.BytesIO(parts.pop("Payload"))) as inp, gzip.GzipFile(filename="",mode="wb",fileobj=output,compresslevel=5,mtime=0) as dst:
        for header,raw_path,name,size in headers(inp):
            if name in (ASAR,LAUNCH,PLIST):
                old=inp.read(size)
                if name==ASAR:
                    require(hashlib.sha256(old).hexdigest()==old_asar,"Prior macOS ASAR");new=asar
                elif name==LAUNCH:
                    require(struct.unpack_from("<I",old,4)[0]==expected_cpu,"macOS CPU")
                    new=launcher(old,old_asar,hashlib.sha256(asar).hexdigest())
                else:
                    meta=plistlib.loads(old)
                    for key in ("CFBundleShortVersionString","CFBundleVersion"):
                        require(meta[key]=="0.5.0","macOS bundle version")
                        meta[key]="0.5.1"
                    new=plistlib.dumps(meta)
                offset,length=metadata[name]
                require(length>=27 and struct.unpack_from(">I",bom,offset+18)[0]==len(old) and struct.unpack_from(">I",bom,offset+23)[0]==posix_sum(old),"Prior BOM metadata: "+name)
                size=len(new)
                struct.pack_into(">I",bom,offset+18,size);struct.pack_into(">I",bom,offset+23,posix_sum(new))
                header=header[:65]+f"{size:011o}".encode()
                dst.write(header);dst.write(raw_path);dst.write(new);seen.add(name)
            else:
                dst.write(header);dst.write(raw_path)
                remaining=size
                while remaining:
                    chunk=inp.read(min(remaining,1<<20))
                    require(bool(chunk),"Truncated CPIO payload")
                    dst.write(chunk);remaining-=len(chunk)
            if stat.S_ISREG(int(header[18:24],8)):total+=size
            if name!="TRAILER!!!":count+=1
        require(not any(inp.read()),"Unexpected CPIO trailer")
        dst.write(bytes(-dst.tell()%512))
    require(seen=={PLIST,ASAR,LAUNCH} and int(info.find("payload").get("numberOfFiles"))==count,"Incomplete Apple payload")
    info.set("version","0.5.1");info.find("payload").set("installKBytes",str((total+1023)//1024))
    parts.update(Bom=bytes(bom),PackageInfo=ET.tostring(info,encoding="utf-8",xml_declaration=True),Payload=output.getvalue())
    write_xar(target,root,parts)
