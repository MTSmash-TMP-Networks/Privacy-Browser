#!/usr/bin/env python3
"""Build a standalone Chromium desktop installer from a SHA-256-locked upstream ZIP."""
import argparse
from contextlib import ExitStack
import gzip
import struct
import zlib
import datetime
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import stat
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
HERE=ROOT/'packaging'
sys.path.insert(0,str(ROOT/'tools'))
from electron_runtime import digest_file, unpack, VERSION
from build import stage_chromium
from signing import windows_sign,mac_sign_app,mac_finish

META=json.loads((ROOT/'engines/chromium/package.json').read_text(encoding='utf-8'))
V=META['version']
COMPANY=META['companyName']
DEVELOPER=META['author']
BRAND=HERE/'branding'
ICON_PNG=ROOT/'engines/chromium/ui/privacy-browser.png'
EPOCH=int(os.environ.get('SOURCE_DATE_EPOCH','1767225600'))


def run(args,**kw):
    kw.setdefault('env',{**os.environ,'SOURCE_DATE_EPOCH':str(EPOCH)})
    return subprocess.run([str(x) for x in args],check=True,**kw)


def dates(root):
    # Python on Windows does not implement utime(follow_symlinks=False).
    # For ordinary files/directories use the portable API; never follow an
    # unexpected link or junction when the no-follow API is unavailable.
    nofollow = os.utime in os.supports_follow_symlinks
    for path in [*root.rglob('*'),root]:
        if nofollow:
            os.utime(path,(EPOCH,EPOCH),follow_symlinks=False)
        else:
            info=path.lstat()
            if stat.S_ISLNK(info.st_mode) or (getattr(info,'st_file_attributes',0) & getattr(stat,'FILE_ATTRIBUTE_REPARSE_POINT',0)):
                raise ValueError('Unexpected link in package tree: '+str(path))
            os.utime(path,(EPOCH,EPOCH))


def windows(root,output):
    installer=root.parent/'setup.nsi'
    files=sorted((p.relative_to(root) for p in root.rglob('*') if p.is_file()),key=str)
    folders=sorted((p.relative_to(root) for p in root.rglob('*') if p.is_dir()),key=lambda p:(-len(p.parts),str(p)))
    def ns(p):return str(p).replace('/','\\').replace('$','$$')
    prefix=r'$LOCALAPPDATA\Programs\Privacy Browser'
    icon=ns(BRAND/'privacy-browser.ico')
    # Per-user capabilities advertise the browser without writing UserChoice.
    register=r'''
  WriteRegStr HKCU "Software\Classes\PrivacyBrowser.URL" "" "Privacy Browser URL"
  WriteRegStr HKCU "Software\Classes\PrivacyBrowser.URL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\PrivacyBrowser.URL\DefaultIcon" "" '"$INSTDIR\PrivacyBrowser.exe",0'
  WriteRegStr HKCU "Software\Classes\PrivacyBrowser.URL\shell\open\command" "" '$\"$INSTDIR\PrivacyBrowser.exe$\" $\"%1$\"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser" "" "Privacy Browser"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser\DefaultIcon" "" '"$INSTDIR\PrivacyBrowser.exe",0'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser\shell\open\command" "" '$\"$INSTDIR\PrivacyBrowser.exe$\"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser\Capabilities" "ApplicationName" "Privacy Browser"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser\Capabilities" "ApplicationDescription" "Privacy-focused web browser"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser\Capabilities" "ApplicationIcon" '"$INSTDIR\PrivacyBrowser.exe",0'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser\Capabilities\URLAssociations" "http" "PrivacyBrowser.URL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser\Capabilities\URLAssociations" "https" "PrivacyBrowser.URL"
  WriteRegStr HKCU "Software\RegisteredApplications" "Privacy Browser" "Software\Clients\StartMenuInternet\PrivacyBrowser\Capabilities"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
'''
    unregister=r'''
  DeleteRegValue HKCU "Software\RegisteredApplications" "Privacy Browser"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\PrivacyBrowser"
  DeleteRegKey HKCU "Software\Classes\PrivacyBrowser.URL"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
'''
    text=f'''Unicode true
Name "Privacy Browser {V}"
OutFile "{output}"
Icon "{icon}"
UninstallIcon "{icon}"
VIProductVersion "{V}.0"
VIAddVersionKey /LANG=1033 "ProductName" "Privacy Browser"
VIAddVersionKey /LANG=1033 "CompanyName" "{COMPANY}"
VIAddVersionKey /LANG=1033 "FileDescription" "Privacy Browser Setup"
VIAddVersionKey /LANG=1033 "FileVersion" "{V}"
VIAddVersionKey /LANG=1033 "ProductVersion" "{V}"
VIAddVersionKey /LANG=1033 "Comments" "Programmer: {DEVELOPER}"
InstallDir "{prefix}"
RequestExecutionLevel user
SetCompressor /FINAL zlib
ShowInstDetails show
ShowUninstDetails show
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
Section
  SetOutPath "$INSTDIR"
  ClearErrors
  File /r "{root}{os.sep}*"
  IfErrors 0 +2
  Abort "Installation incomplete"
  WriteUninstaller "$INSTDIR\\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\\Privacy Browser.lnk" "$INSTDIR\\PrivacyBrowser.exe"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PrivacyBrowser" "DisplayName" "Privacy Browser"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PrivacyBrowser" "DisplayVersion" "{V}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PrivacyBrowser" "Publisher" "{COMPANY}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PrivacyBrowser" "DisplayIcon" "$INSTDIR\\PrivacyBrowser.exe,0"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PrivacyBrowser" "UninstallString" '"$INSTDIR\\Uninstall.exe"'
{register}SectionEnd
Section "Uninstall"
{unregister}  Delete "$SMPROGRAMS\\Privacy Browser.lnk"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PrivacyBrowser"
'''
    text+=''.join(f'  Delete "$INSTDIR\\{ns(p)}"\n' for p in files)
    text+=''.join(f'  RMDir "$INSTDIR\\{ns(p)}"\n' for p in folders)
    text+='  Delete "$INSTDIR\\Uninstall.exe"\n  RMDir "$INSTDIR"\nSectionEnd\n'
    installer.write_text(text,encoding='utf-8')
    run([os.environ.get('MAKENSIS','makensis'),'-V2',installer])


def deb(tree,output):
    control=tree/'DEBIAN';control.mkdir()
    (control/'control').write_text(f'''Package: privacy-browser
Version: {V}
Architecture: amd64
Maintainer: {COMPANY} <maintainer@privacy.invalid>
Section: web
Priority: optional
Recommends: xdg-utils
Depends: libc6 (>= 2.34), libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libatk-bridge2.0-0 | libatk-bridge2.0-0t64, libasound2 | libasound2t64, libgbm1, libx11-xcb1, libxkbcommon0, libdrm2, libxcomposite1, libxdamage1, libxfixes3, libxrandr2, libdbus-1-3, libcups2 | libcups2t64, libglib2.0-0 | libglib2.0-0t64
Description: Privacy Browser with an isolated Chromium renderer
 Private sessions, a local privacy dashboard and a compatible browsing mode and site-isolated cookies.
 Manufacturer: {COMPANY}. Programmer: {DEVELOPER}.
''')
    binary=tree/'usr/bin';binary.mkdir(parents=True)
    (binary/'privacy-browser').symlink_to('/opt/privacy-browser/PrivacyBrowser')
    apps=tree/'usr/share/applications';apps.mkdir(parents=True)
    (apps/'privacy-browser.desktop').write_text('[Desktop Entry]\nType=Application\nName=Privacy Browser\nExec=/opt/privacy-browser/PrivacyBrowser %u\nIcon=privacy-browser\nCategories=Network;WebBrowser;\nTerminal=false\nMimeType=x-scheme-handler/http;x-scheme-handler/https;\n')
    icon_dir=tree/'usr/share/icons/hicolor/512x512/apps'
    icon_dir.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(ICON_PNG,icon_dir/'privacy-browser.png')
    # This is the vendor-supplied Chromium sandbox helper. dpkg assigns root:root.
    (tree/'opt/privacy-browser/chrome-sandbox').chmod(0o4755)
    dates(tree)
    run(['dpkg-deb','--root-owner-group','-Zxz','-z3','--threads-max=2','--build',tree,output],
        env={**os.environ,'SOURCE_DATE_EPOCH':str(EPOCH)})


def mac_launch(dest,arch,archive_hash,zig):
    binary=dest/'Contents/MacOS/PrivacyBrowser';binary.parent.mkdir(parents=True)
    target='aarch64' if arch=='arm64' else 'x86_64'
    compiler=([zig,'cc','-target',target+'-macos.13.0.0'] if zig else ['clang++','-arch','arm64' if arch=='arm64' else 'x86_64','-mmacosx-version-min=13'])
    run([*compiler,'-x','objective-c++','-std=c++17','-fno-exceptions','-fno-rtti','-Os','-Wl,-dead_strip','-DAPP_SHA256="'+archive_hash+'"',ROOT/'desktop/mac_launcher.cpp','-framework','Cocoa','-o',binary])
    inner=dest/'Contents/Frameworks/Electron.app/Contents/Info.plist'
    with inner.open('rb') as f: upstream=plistlib.load(f)
    meta={'CFBundleName':'Privacy Browser','CFBundleDisplayName':'Privacy Browser','CFBundleIdentifier':'org.privacybrowser.desktop',
          'CFBundleExecutable':'PrivacyBrowser','CFBundlePackageType':'APPL','CFBundleShortVersionString':V,'CFBundleVersion':V,
          'LSMinimumSystemVersion':upstream.get('LSMinimumSystemVersion','13.0'),'NSHighResolutionCapable':True,'NSPrincipalClass':'NSApplication',
          'CFBundleURLTypes':[{'CFBundleURLName':'org.privacybrowser.desktop.web','CFBundleTypeRole':'Viewer','LSHandlerRank':'Alternate','CFBundleURLSchemes':['http','https']}],
          'CFBundleIconFile':'PrivacyBrowser.icns','CFBundleGetInfoString':f'Privacy Browser {V} - {COMPANY}',
          'NSHumanReadableCopyright':f'{COMPANY} | Programmer: {DEVELOPER}',
          'NSLocalNetworkUsageDescription':'Privacy Browser needs local network access to open websites and devices you choose on your local network.'}
    with (dest/'Contents/Info.plist').open('wb') as f:plistlib.dump(meta,f)
    # The outer app is launched by LaunchServices; leave the pinned, signed
    # vendor Electron.app and its helpers untouched. Local network access is
    # still subject to the user's macOS privacy decision.
    if sys.platform=='darwin':
        run(['plutil','-lint',dest/'Contents/Info.plist'])


def mac_pkg(tree,output,work):
    if sys.platform=='darwin':
        signer=os.environ.get('PB_MAC_INSTALLER_IDENTITY')
        options=['--sign',signer,'--timestamp'] if signer else []
        run(['pkgbuild','--root',tree,'--identifier','org.privacybrowser.desktop','--version',V,'--install-location','/Applications',*options,output])
        if signer:run(['pkgutil','--check-signature',output])
        return
    # A standard flat component package. cpio preserves executable bits and framework links.
    parts=work/'pkg-parts';parts.mkdir()
    paths=[Path('.'),*sorted((p.relative_to(tree) for p in tree.rglob('*')),key=lambda p:p.as_posix())]
    members=b'\0'.join((b'.' if p==Path('.') else os.fsencode('./'+p.as_posix())) for p in paths)+b'\0'
    dates(tree)
    cpio=work/'archive.cpio'
    with cpio.open('wb') as f: run(['cpio','--null','-o','-H','odc','--owner=0:0','--reproducible','--quiet'],cwd=tree,input=members,stdout=f)
    with cpio.open('rb') as f,(parts/'Payload').open('wb') as out,gzip.GzipFile(filename='',mode='wb',fileobj=out,mtime=0,compresslevel=5) as z:shutil.copyfileobj(f,z)
    run(['mkbom','-u','0','-g','0',tree,parts/'Bom'])
    info=ET.Element('pkg-info',{'format-version':'2','identifier':'org.privacybrowser.desktop','version':V,'install-location':'/Applications','auth':'root','relocatable':'false','overwrite-permissions':'true'})
    total=sum(p.stat().st_size for p in tree.rglob('*') if p.is_file() and not p.is_symlink())
    ET.SubElement(info,'payload',{'installKBytes':str((total+1023)//1024),'numberOfFiles':str(len(paths))})
    (parts/'PackageInfo').write_bytes(ET.tostring(info,encoding='utf-8',xml_declaration=True))
    dates(parts)
    run(['xar','--compression','none','-cf',output,'Bom','PackageInfo','Payload'],cwd=parts)
    # xar records extraction-host metadata in its unsigned table of contents.
    # Normalize only that table. The heap offsets and payload hashes stay intact.
    with output.open('rb') as f:
        header=f.read(28)
        magic,size,version,compressed,plain,algorithm=struct.unpack('>4sHHQQI',header)
        if (magic,size,version,algorithm)!=(b'xar!',28,1,1):raise ValueError('Unexpected XAR header')
        old=f.read(compressed);toc=zlib.decompress(old)
        if len(toc)!=plain:raise ValueError('Invalid XAR TOC size')
        tree_xml=ET.fromstring(toc)
        stamp=datetime.datetime.fromtimestamp(EPOCH,datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        for e in tree_xml.iter():
            if e.tag in ('atime','mtime','ctime','creation-time'):e.text=stamp
            elif e.tag in ('uid','gid'):e.text='0'
            elif e.tag=='user':e.text='root'
            elif e.tag=='group':e.text='wheel'
        for number,entry in enumerate(tree_xml.findall('./toc/file'),1):
            inode=entry.find('inode');device=entry.find('deviceno')
            if inode is not None:inode.text=str(number)
            if device is not None:device.text='0'
        checksum=tree_xml.find('./toc/checksum')
        if checksum is None or checksum.get('style')!='sha1' or checksum.findtext('offset')!='0' or checksum.findtext('size')!='20':
            raise ValueError('Unexpected XAR checksum layout')
        if f.read(20)!=hashlib.sha1(old).digest():raise ValueError('Input XAR table checksum mismatch')
        toc=ET.tostring(tree_xml,encoding='utf-8',xml_declaration=True);new=zlib.compress(toc,9)
        normalized=work/'normalized.pkg'
        with normalized.open('wb') as dst:
            dst.write(struct.pack('>4sHHQQI',magic,size,version,len(new),len(toc),algorithm))
            dst.write(new);dst.write(hashlib.sha1(new).digest());shutil.copyfileobj(f,dst)
    normalized.replace(output)



def build(target,archive,out,zig=None):
    asset=f'electron-v{VERSION}-{target}.zip'
    lock=json.loads((HERE/'electron-lock.json').read_text())
    if digest_file(archive)!=lock['sha256'][asset]:raise ValueError('Runtime archive SHA-256 mismatch')
    out.mkdir(parents=True,exist_ok=True)
    labels={'linux-x64':'Linux-amd64.deb','win32-x64':'Windows-x64-Setup.exe','darwin-arm64':'macOS-Apple-Silicon.pkg','darwin-x64':'macOS-Intel.pkg'}
    with tempfile.TemporaryDirectory(dir=out) as temp:
        work=Path(temp);app=stage_chromium(work/'app',windows=target=='win32-x64');asar=work/'app.asar'
        if target=='win32-x64':
            from windows_cleaner import NAME,write_pin
            windows_sign(app/NAME)
            write_pin(app)
            # Executables are launched from outside ASAR, with their hash sealed inside it.
            (app/NAME).replace(work/NAME)
        header=run(['node',HERE/'archive.mjs',app,asar],capture_output=True,text=True).stdout.strip()
        if len(header)!=64:raise ValueError('ASAR packing failed')
        dest=work/('Privacy-Browser-'+V+'-'+labels[target])
        runtime=work/'engine';runtime.mkdir();unpack(archive,runtime)
        tree=work/'payload';tree.mkdir()
        if target.startswith('darwin-'):
            bundle=tree/'Privacy Browser.app';resources=bundle/'Contents/Resources';resources.mkdir(parents=True)
            framework=bundle/'Contents/Frameworks';framework.mkdir()
            (runtime/'Electron.app').rename(framework/'Electron.app')
            shutil.copy2(asar,resources/'app.asar')
            shutil.copyfile(BRAND/'privacy-browser.icns',resources/'PrivacyBrowser.icns')
            for f in ('LICENSE','LICENSES.chromium.html'):
                if (runtime/f).is_file():shutil.copy2(runtime/f,resources/f)
            shutil.copyfile(ROOT/'LICENSE',resources/'LICENSE-Privacy-Browser')
            mac_launch(bundle,target.split('-')[1],digest_file(asar),zig)
            if sys.platform=='darwin':mac_sign_app(bundle)
            mac_pkg(tree,dest,work)
            if sys.platform=='darwin':mac_finish(dest)
        else:
            directory=tree/'opt/privacy-browser' if target=='linux-x64' else tree/'product'
            directory.parent.mkdir(parents=True,exist_ok=True);runtime.rename(directory)
            (directory/'resources/default_app.asar').unlink(missing_ok=True)
            shutil.copy2(asar,directory/'resources/app.asar')
            if target=='win32-x64':shutil.copy2(work/NAME,directory/'resources'/NAME)
            shutil.copyfile(ROOT/'LICENSE',directory/'LICENSE-Privacy-Browser')
            suffix='.exe' if target=='win32-x64' else ''
            binary=directory/('PrivacyBrowser'+suffix);(directory/('electron'+suffix)).rename(binary)
            if (directory/'electron_wer.dll').exists():(directory/'electron_wer.dll').rename(directory/'PrivacyBrowser_wer.dll')
            run(['node',HERE/'seal.mjs',binary,target,header])
            if target=='linux-x64':deb(tree,dest)
            else:
                windows_sign(binary)
                dates(directory)
                windows(directory,dest)
                windows_sign(dest)
        dest.replace(out/dest.name)
        return out/dest.name


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('target',choices=['linux-x64','win32-x64','darwin-arm64','darwin-x64'])
    p.add_argument('archive',type=Path);p.add_argument('--output',type=Path,default=ROOT/'dist');p.add_argument('--zig')
    a=p.parse_args();print(build(a.target,a.archive.resolve(),a.output.resolve(),a.zig))
