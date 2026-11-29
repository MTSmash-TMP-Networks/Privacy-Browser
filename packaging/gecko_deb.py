#!/usr/bin/env python3
"""Package the Gecko integration. Uses the installed maintained Firefox and a separate program tree."""
from pathlib import Path
import argparse, os, shutil, subprocess, tempfile
ROOT=Path(__file__).resolve().parents[1]
def build(out):
    out.mkdir(parents=True,exist_ok=True)
    result=out/'Privacy-Browser-0.4.0-Gecko-Linux.deb'
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        tree=Path(tmp)/'pkg';base=tree/'usr/lib/privacy-browser-gecko'
        for rel in ('desktop/start.py','tools/stage_gecko.py','LICENSE'):
            dest=base/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/rel,dest)
        shutil.copytree(ROOT/'engines/gecko',base/'engines/gecko',ignore=shutil.ignore_patterns('__pycache__'))
        binary=tree/'usr/bin/privacy-browser-gecko';binary.parent.mkdir(parents=True)
        binary.write_text('#!/bin/sh\nexec /usr/bin/python3 /usr/lib/privacy-browser-gecko/desktop/start.py "$@"\n');binary.chmod(0o755)
        app=tree/'usr/share/applications/privacy-browser-gecko.desktop';app.parent.mkdir(parents=True)
        app.write_text('[Desktop Entry]\nType=Application\nName=Privacy Browser (Gecko)\nExec=privacy-browser-gecko %u\nIcon=web-browser\nTerminal=false\nCategories=Network;WebBrowser;\n')
        ctrl=tree/'DEBIAN/control';ctrl.parent.mkdir()
        ctrl.write_text('Package: privacy-browser-gecko\nVersion: 0.4.0\nArchitecture: all\nMaintainer: Privacy Browser project <maintainer@privacy.invalid>\nSection: web\nPriority: optional\nDepends: python3 (>= 3.10)\nRecommends: firefox | firefox-esr, python3-tk\nDescription: Private Gecko desktop integration with an in-process network filter\n Requires an up-to-date native Firefox installation or an unpacked vendor build.\n')
        epoch=int(os.environ.get('SOURCE_DATE_EPOCH','1767225600'))
        for p in [*tree.rglob('*'),tree]:os.utime(p,(epoch,epoch),follow_symlinks=False)
        built=Path(tmp)/result.name
        subprocess.run(['dpkg-deb','--root-owner-group','-Zxz','-z3','--build',tree,built],check=True,env={**os.environ,'SOURCE_DATE_EPOCH':str(epoch)})
        built.replace(result)
    return result
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,default=ROOT/'dist')
    print(build(parser.parse_args().output.resolve()))
