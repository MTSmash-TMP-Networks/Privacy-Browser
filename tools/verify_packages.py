#!/usr/bin/env python3
"""On Linux, inspect the four known 0.6.2 Chromium packages and their upstream macOS payloads."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
from struct import unpack_from
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile

from apple_bom import paths as bom_paths

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "Privacy-Browser-0.6.2-"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def check_mac(package, upstream, cpu_type, tmp):
    tmp.mkdir()
    run("xar", "-xf", package, cwd=tmp)
    require({p.name for p in tmp.iterdir()} == {"Payload", "PackageInfo", "Bom"}, "Unexpected XAR layout")
    require(ET.parse(tmp/"PackageInfo").getroot().get("install-location") == "/Applications", "Installation path")
    tree = tmp / "tree"
    tree.mkdir()
    with tempfile.TemporaryFile() as uncompressed:
        with gzip.open(tmp/"Payload", "rb") as payload:
            shutil.copyfileobj(payload, uncompressed)
        uncompressed.seek(0)
        run("cpio", "-id", "--no-absolute-filenames", "--quiet", stdin=uncompressed, cwd=tree)
    contents = {".", *(p.relative_to(tree).as_posix() for p in tree.rglob("*"))}
    require(bom_paths((tmp/"Bom").read_bytes()) == contents, "BOM and actual CPIO members differ")
    app = tree / "Privacy Browser.app/Contents"
    info = plistlib.loads((app/"Info.plist").read_bytes())
    launcher = app / "MacOS" / info["CFBundleExecutable"]
    data = launcher.read_bytes()
    require(os.access(launcher, os.X_OK), "Missing execute permission")
    require(unpack_from("<II", data) == (0xFEEDFACF, cpu_type), "Wrong native macOS architecture")
    app_hash = digest(app/"Resources/app.asar")
    require(app_hash.encode("ascii") in data, "Launcher ASAR pin mismatch")
    vendor = app / "Frameworks/Electron.app/Contents"
    prefix = "Electron.app/Contents/"
    with zipfile.ZipFile(upstream) as archive:
        members = [e for e in archive.infolist() if e.filename.startswith(prefix) and not e.is_dir()]
        for e in members:
            target = vendor / e.filename.removeprefix(prefix)
            actual = hashlib.sha256(os.fsencode(os.readlink(target))).hexdigest() if target.is_symlink() else digest(target)
            with archive.open(e) as upstream_file:
                expected = hashlib.file_digest(upstream_file, "sha256").hexdigest()
            require(actual == expected, "Upstream member differs: " + e.filename)
    print(f"{package.name}: native Mach-O, BOM, launcher pin and {len(members)} upstream members verified")
    return app_hash


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packages", type=Path)
    parser.add_argument("upstream", type=Path, help="Directory containing the original Electron macOS archives")
    parser.add_argument("--seven-zip", default="7z")
    args = parser.parse_args()
    packages = args.packages.resolve(strict=True)
    locks = json.loads((ROOT/"packaging/electron-lock.json").read_text())
    # Verify hashes against trusted fixtures before extracting any installer.
    for line in (ROOT/"docs/rebuild-sha256.txt").read_text().splitlines():
        expected, filename = line.split()
        require(digest(packages/filename) == expected, "Unexpected package: " + filename)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        hashes = set()
        for arch, label, cpu in (("arm64", "Apple-Silicon", 0x0100000C), ("x64", "Intel", 0x01000007)):
            name = f"electron-v{locks['version']}-darwin-{arch}.zip"
            upstream = args.upstream / name
            require(digest(upstream) == locks["sha256"][name], "Unexpected Electron archive: " + name)
            hashes.add(check_mac(packages/(PREFIX+f"macOS-{label}.pkg"), upstream, cpu, work/arch))
        deb = packages / (PREFIX+"Linux-amd64.deb")
        run("dpkg-deb", "-x", deb, work/"deb")
        hashes.add(digest(work/"deb/opt/privacy-browser/resources/app.asar"))
        win = work / "win"
        win.mkdir()
        run(args.seven_zip, "x", "-bd", "-y", "-o"+str(win), packages/(PREFIX+"Windows-x64-Setup.exe"), stdout=subprocess.DEVNULL)
        archive, = win.rglob("app.asar")
        hashes.add(digest(archive))
        exe, = win.rglob("PrivacyBrowser.exe")
        data = exe.read_bytes()
        pe = unpack_from("<I", data, 0x3c)[0]
        require(data[:2] == b"MZ" and data[pe:pe+4] == b"PE\0\0" and unpack_from("<H", data, pe+4)[0] == 0x8664, "Wrong Windows executable")
        require(len(hashes) == 1, "Cross-platform application ASAR mismatch")
        print("Four reference digests, Windows x64 PE and identical ASAR on four targets verified:", hashes.pop())


if __name__ == "__main__":
    main()
