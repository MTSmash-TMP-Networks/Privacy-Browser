"""Update the two project-owned files in the hash-pinned, unsigned NSIS installer.

The previous envelope supplies the already packaged Electron files and uninstall
instructions. Refresh their offsets, version labels and all three integrity layers.
"""
import struct
import zlib
from local_asar import sha

MARK = b"\xef\xbe\xad\xdeNullsoftInst"
U32 = struct.Struct("<I")
OLD = "0.5.0".encode("utf-16le")
NEW = "0.5.1".encode("utf-16le")

def require(ok, message):
    if not ok:
        raise ValueError(message)

def block(data, pos):
    value, = U32.unpack_from(data, pos)
    end = pos + 4 + (value & 0x7fffffff)
    require(end <= len(data), "Incomplete NSIS block")
    return data[pos:end], end

def decode(raw):
    value, = U32.unpack_from(raw)
    return zlib.decompress(raw[4:], -15) if value >> 31 else raw[4:]

def encode(data, compress=True):
    if not compress:
        return U32.pack(len(data)) + data
    compressor = zlib.compressobj(6, zlib.DEFLATED, -15)
    stored = compressor.compress(data) + compressor.flush()
    return U32.pack(len(stored) | 0x80000000) + stored

def envelope(prefix, first, header, body):
    zipped = encode(header)
    length = 28 + len(zipped) + len(body) + 4
    intro = first[:20] + struct.pack("<II", len(header), length)
    crc = zlib.crc32(prefix[512:])
    for part in (intro, zipped, body):
        crc = zlib.crc32(part, crc)
    return intro + zipped + body + U32.pack(crc)

def layout(data):
    offset = data.find(MARK)-4
    require(offset>0 and data[:2]==b"MZ", "Unexpected installer")
    require(zlib.crc32(memoryview(data)[512:-4]) == U32.unpack_from(data, len(data)-4)[0], "Installer CRC")
    crcpos = len(data)-4
    first = data[offset:offset+28]
    head, base = block(data, offset+28)
    h = bytearray(decode(head))
    size, total = struct.unpack_from("<II", first, 20)
    require(size==len(h) and total==len(data)-offset, "Installer length")
    entry, count = struct.unpack_from("<II",h,20)
    strings, = U32.unpack_from(h,28)
    refs = {}
    uninstaller = None
    for i in range(count):
        pos = entry + i*28
        op, a, b, c, *rest = struct.unpack_from("<7i", h, pos)
        if op==20:
            start = strings+b*2
            end = start
            while h[end:end+2] != b"\0\0":
                end += 2
                require(end<len(h), "Unterminated installer filename")
            refs[c] = (h[start:end].decode("utf-16le"),pos+12)
        elif op==62:
            uninstaller = b
            refs[b] = ("@uninstall-icon",pos+8)
    require(uninstaller is not None, "Missing uninstaller")
    return data[:offset], first, h, base, crcpos, refs, uninstaller

def update_nested(stub, patch, nested):
    before = bytearray(stub)
    idx = 0
    while idx<len(patch):
        n, = U32.unpack_from(patch,idx); idx += 4
        if not n:
            break
        offset, = U32.unpack_from(patch,idx); idx += 4
        require(offset+n<=len(before) and idx+n<=len(patch), "Uninstaller icon extent")
        before[offset:offset+n] = patch[idx:idx+n]; idx += n
    require(nested[4:20]==MARK and len(nested)==U32.unpack_from(nested,24)[0], "Uninstaller layout")
    require(zlib.crc32(nested[:-4],zlib.crc32(before[512:]))==U32.unpack_from(nested,len(nested)-4)[0],"Uninstaller CRC")
    raw, end = block(nested,28)
    head = decode(raw)
    require(head.count(OLD)==1 and end==len(nested)-4,"Unexpected uninstaller header")
    return envelope(before,nested[:28],head.replace(OLD,NEW),b"")

def seal_executable(exe, old_header, new_header):
    pe, = U32.unpack_from(exe,0x3c)
    require(exe[pe:pe+4]==b"PE\0\0" and struct.unpack_from("<H",exe,pe+4)[0]==0x8664,"Expected PE x64")
    opt=pe+24
    require(struct.unpack_from("<H",exe,opt)[0]==0x20b and exe[opt+144:opt+152]==bytes(8),"Expected unsigned project executable")
    old = b'"alg":"sha256","value":"'+old_header.encode()+b'"'
    new = b'"alg":"sha256","value":"'+new_header.encode()+b'"'
    require(exe.count(old)==1 and exe.count(OLD)==2,"Expected embedded ASAR resource and file versions")
    out = bytearray(exe.replace(old,new).replace(OLD,NEW))
    # PE checksum is optional for this GUI program. Preserve the original convention.
    if U32.unpack_from(out,opt+64)[0]:
        U32.pack_into(out,opt+64,0)
        import array,sys
        words=array.array("H");words.frombytes(out if len(out)%2==0 else out+b"\0")
        if sys.byteorder!="little":words.byteswap()
        s=sum(words)
        while s>>16:s=(s&0xffff)+(s>>16)
        U32.pack_into(out,opt+64,(s+len(out)) & 0xffffffff)
    return out

def refresh(source, target, asar, old_asar, old_head, new_head):
    data = source.read_bytes()
    stub,first,h,base,end,refs,uninst = layout(data)
    h[:] = h.replace(OLD,NEW)
    pos=base; body=bytearray(); changes=set()
    while pos<end:
        old_pos=pos-base
        raw,pos=block(data,pos)
        ref=refs.pop(old_pos,None)
        if ref:
            name,field=ref
            U32.pack_into(h,field,len(body))
            if name=="PrivacyBrowser.exe":
                raw=encode(seal_executable(decode(raw),old_head,new_head)); changes.add(name)
            elif name=="app.asar":
                require(sha(decode(raw))==old_asar,"Unexpected prior Windows app");raw=encode(asar);changes.add(name)
            elif name=="@uninstall-icon":
                patch=decode(raw);body.extend(raw)
                nested,pos=block(data,pos)
                raw=encode(update_nested(stub,patch,decode(nested)),False);changes.add("uninstaller")
        body.extend(raw)
    require(not refs and changes=={"PrivacyBrowser.exe","app.asar","uninstaller"} and pos==end,"Unmatched NSIS references")
    del data
    target.write_bytes(stub+envelope(stub,first,h,body))
