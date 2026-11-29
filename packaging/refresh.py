#!/usr/bin/env python3
"""Build 0.5.1 without downloading tools, from the four authenticated 0.5.0 installers."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/"tools"))
from build import stage_chromium
from local_asar import archive,inspect,sha
from refresh_windows import refresh as windows
from refresh_apple import refresh as mac
from release import dates,EPOCH

OLD_ASAR="da599e02aa4929be923c7bfbac90237bb8ee4216b0bb66d738efa355ee6a04c7"
OLD_HEADER="a5c2825bc7aeb42f66f33d2734031ddf39c21983e7105b34b0d0368c32a3d766"
INPUTS={
    "Linux-amd64.deb":"5e0cab2fbb91a655e4d4fb83415ea3c044779aa462b64d36920b0fd892076736",
    "Windows-x64-Setup.exe":"2b834cb6f74595c1f3b7d06189e807fcba83c9509708e8fb2add4d8a43cfbbbc",
    "macOS-Apple-Silicon.pkg":"1770eef71465a52dc02e2348c9343d6e9d98c781b6433b60a75bc479df52774f",
    "macOS-Intel.pkg":"43cd48ae60cfa55bb0afce519a93687316837a2f46d22b6bc6e068d1262c0604"}
def filehash(path):
    with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()

def linux(source,out,asar,work):
    tree=work/"deb"
    subprocess.run(["dpkg-deb","-R",source,tree],check=True)
    dest=tree/"opt/privacy-browser/resources/app.asar"
    if filehash(dest)!=OLD_ASAR:raise ValueError("Prior Linux ASAR")
    dest.write_bytes(asar)
    control=tree/"DEBIAN/control";raw=control.read_text()
    if raw.count("Version: 0.5.0\n")!=1:raise ValueError("Prior Debian version")
    control.write_text(raw.replace("Version: 0.5.0\n","Version: 0.5.1\n"))
    (tree/"opt/privacy-browser/chrome-sandbox").chmod(0o4755)
    dates(tree)
    subprocess.run(["dpkg-deb","--root-owner-group","-Zxz","-z3","--threads-max=2","--build",tree,out],env={**os.environ,"SOURCE_DATE_EPOCH":str(EPOCH)},check=True)

def build(inputs,output,jobs=1):
    import json
    if json.loads((HERE.parent/"engines/chromium/package.json").read_text())["version"]!="0.5.1":
        raise ValueError("Historical 0.5.1 refresh requires the original 0.5.1 source tree. Use packaging/release.py for current releases.")
    output.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=output) as temporary:
        work=Path(temporary);directory=stage_chromium(work/"app");asar=archive(directory)
        header,files=inspect(asar)
        if files!={p.relative_to(directory).as_posix():p.read_bytes() for p in directory.rglob("*") if p.is_file()}:raise ValueError("Staged tree and application archive differ")
        def one(name):
            src=inputs/("Privacy-Browser-0.5.0-"+name);out=work/("Privacy-Browser-0.5.1-"+name)
            if filehash(src)!=INPUTS[name]:raise ValueError("Input checksum mismatch: "+name)
            if name.endswith(".deb"):linux(src,out,asar,work)
            elif name.endswith(".exe"):windows(src,out,asar,OLD_ASAR,OLD_HEADER,header)
            else:mac(src,out,asar,OLD_ASAR,0x0100000c if "Silicon" in name else 0x01000007)
            print(out.name,filehash(out),flush=True);return out
        with ThreadPoolExecutor(max_workers=jobs) as pool: built=list(pool.map(one,INPUTS))
        for path in built:os.replace(path,output/path.name)
        print("ASAR",sha(asar),"header",header,flush=True)
if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__);cli.add_argument("inputs",type=Path);cli.add_argument("output",type=Path);cli.add_argument("--jobs",type=int,choices=(1,2,3,4),default=1)
    args=cli.parse_args();build(args.inputs.resolve(),args.output.resolve(),args.jobs)
