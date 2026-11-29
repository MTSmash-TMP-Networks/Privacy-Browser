"""Build and verify the deterministic, uncompressed Electron application archive."""
import hashlib
import json
import struct

BLOCK = 4194304

def sha(data):
    return hashlib.sha256(data).hexdigest()

def archive(directory):
    body = bytearray()
    def visit(folder):
        files = {}
        for path in sorted(folder.iterdir(), key=lambda p: p.name):
            if path.is_symlink():
                raise ValueError(f"Unexpected link in application: {path}")
            if path.is_dir():
                files[path.name] = {"files": visit(path)}
                continue
            data = path.read_bytes()
            chunks = [sha(data[i:i+BLOCK]) for i in range(0, len(data), BLOCK)] or [sha(b"")]
            files[path.name] = {"size": len(data), "offset": str(len(body)), "integrity": {
                "algorithm": "SHA256", "hash": sha(data), "blockSize": BLOCK, "blocks": chunks}}
            body.extend(data)
        return files
    header = json.dumps({"files": visit(directory)}, separators=(",", ":"), ensure_ascii=False).encode()
    aligned = (len(header) + 7) & ~3
    return struct.pack("<4I", 4, aligned + 4, aligned, len(header)) + header + bytes(aligned-4-len(header)) + body

def inspect(data):
    a, outer, inner, n = struct.unpack_from("<4I", data)
    if (a, outer, inner) != (4, ((n+7)&~3)+4, ((n+7)&~3)):
        raise ValueError("Invalid Pickle header")
    header = data[16:16+n]
    start = 8 + outer
    content = {}
    def visit(group, prefix=""):
        for key, item in group.items():
            name = prefix + key
            if "files" in item:
                visit(item["files"], name + "/")
            else:
                pos = start + int(item["offset"])
                body = data[pos:pos+item["size"]]
                if len(body)!=item["size"] or sha(body)!=item["integrity"]["hash"]:
                    raise ValueError("ASAR file hash mismatch: "+name)
                content[name] = body
    visit(json.loads(header)["files"])
    return sha(header), content
