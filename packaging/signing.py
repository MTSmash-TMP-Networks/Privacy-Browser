"""Platform-native operations for explicitly authorized publisher builds. No embedded secrets."""
import os
import plistlib
import subprocess
import tempfile
from pathlib import Path

def windows_sign(path):
    identity=os.environ.get('PB_WINDOWS_CERT_SHA1')
    if not identity:return
    if os.name!='nt':raise ValueError('Use a native Windows signing runner')
    url=os.environ['PB_TIMESTAMP_URL']
    if not url.startswith('https://'):raise ValueError('HTTPS timestamp service required')
    tool=os.environ.get('PB_SIGNTOOL','signtool')
    subprocess.run([tool,'sign','/sha1',identity,'/fd','SHA256','/tr',url,'/td','SHA256',str(path)],check=True)
    subprocess.run([tool,'verify','/pa','/v',str(path)],check=True)

# Mach-O magic values, including universal binaries. Only regular files
# in the already SHA-256-verified runtime are considered; no symlink traversal.
MACHO={bytes.fromhex(x) for x in ('feedface','cefaedfe','feedfacf','cffaedfe','cafebabe','bebafeca','cafebabf','bfbafeca')}

def mac_code_items(vendor):
    bundles={}
    files=[]
    for root,dirs,names in os.walk(vendor,followlinks=False):
        root=Path(root)
        dirs[:]=sorted(d for d in dirs if not (root/d).is_symlink())
        if root.suffix in ('.app','.appex','.xpc','.bundle','.plugin'):
            plist=root/'Contents/Info.plist'
            if plist.is_file():
                info=plistlib.loads(plist.read_bytes())
                exe=info.get('CFBundleExecutable')
                if exe:
                    if Path(exe).name!=exe:
                        raise ValueError('Invalid native bundle executable name')
                    main=root/'Contents/MacOS'/exe
                    if not main.is_file() or main.is_symlink():
                        raise ValueError('Missing native bundle executable: '+str(main))
                    bundles[root]=(main,True)
        if root.suffix=='.framework':
            versions=root/'Versions'
            for version in sorted(versions.iterdir()) if versions.is_dir() else []:
                if version.is_symlink() or not version.is_dir():continue
                info=plistlib.loads((version/'Resources/Info.plist').read_bytes())
                exe=info['CFBundleExecutable']
                if Path(exe).name!=exe:
                    raise ValueError('Invalid framework executable name')
                main=version/exe
                if not main.is_file() or main.is_symlink():
                    raise ValueError('Missing native framework executable: '+str(main))
                bundles[version]=(main,False)
        for name in sorted(names):
            p=root/name
            if p.is_symlink() or not p.is_file():continue
            with p.open('rb') as src:
                if src.read(4) in MACHO:files.append(p)
    if vendor not in bundles:raise ValueError('Missing Electron main application')
    mains={main for main,_ in bundles.values()}
    return [p for p in files if p not in mains],sorted(bundles.items(),key=lambda item:(-len(item[0].parts),str(item[0])))

def mac_sign_app(bundle):
    # The release ZIP is hash-pinned before extraction. It can contain
    # linker-only Mach-O signatures without a sealed resource envelope.
    # Sign the verified native code from the inside out; never deep-sign
    # with a single entitlement set. Keep the original ZIP unchanged.
    bundle=Path(bundle)
    identity=os.environ.get('PB_MAC_APP_IDENTITY')
    vendor=bundle/'Contents/Frameworks/Electron.app'
    options=['--options','runtime','--timestamp'] if identity else ['--timestamp=none']
    base=['codesign','--force',*options,'--sign',identity or '-']
    files,bundles=mac_code_items(vendor)
    for p in files:
        subprocess.run([*base,str(p)],check=True)
    with tempfile.TemporaryDirectory(prefix='pb-mac-entitlements-') as tmp:
        entitlement_file=Path(tmp)/'electron.plist'
        for p,(main,is_app) in bundles:
            extra=[]
            if is_app:
                # Preserve the executable's existing entitlements. A hardened
                # Electron build also requires JIT; do not disable library
                # validation, sandboxing or other security checks.
                if identity:
                    result=subprocess.run(['codesign','-d','--entitlements','-',str(main)],
                                          stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False)
                    entitlements=plistlib.loads(result.stdout) if result.stdout.strip() else {}
                    if not isinstance(entitlements,dict):raise ValueError('Invalid native entitlements')
                    entitlements['com.apple.security.cs.allow-jit']=True
                    entitlement_file.write_bytes(plistlib.dumps(entitlements))
                    extra=['--entitlements',str(entitlement_file)]
                else:
                    extra=['--preserve-metadata=entitlements']
            subprocess.run([*base,*extra,str(p)],check=True)
    subprocess.run(['codesign','--verify','--deep','--strict',str(vendor)],check=True)
    subprocess.run([*base,'--identifier','org.privacybrowser.desktop',str(bundle)],check=True)
    verify_mac_app(bundle)

def verify_mac_app(bundle):
    subprocess.run(['codesign','--verify','--deep','--strict','--verbose=2',str(bundle)],check=True)
    result=subprocess.run(['codesign','-dv','--verbose=4',str(bundle)],check=True,
                          stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    info=result.stdout
    if ('Identifier=org.privacybrowser.desktop' not in info.splitlines() or
        not any(line.startswith('Info.plist entries=') for line in info.splitlines()) or
        'Sealed Resources=none' in info or
        not any(line.startswith('Sealed Resources version=') for line in info.splitlines())):
        raise ValueError('macOS outer app signature does not seal its bundle resources')
    print('PASS macOS outer bundle signature and sealed resources',flush=True)

def mac_finish(package):
    profile=os.environ.get('PB_NOTARY_PROFILE')
    if profile:
        if not os.environ.get('PB_MAC_INSTALLER_IDENTITY') or not os.environ.get('PB_MAC_APP_IDENTITY'):
            raise ValueError('Both Developer ID identities are required for notarization')
        subprocess.run(['xcrun','notarytool','submit',str(package),'--keychain-profile',profile,'--wait'],check=True)
        subprocess.run(['xcrun','stapler','staple',str(package)],check=True)
        subprocess.run(['xcrun','stapler','validate',str(package)],check=True)
        subprocess.run(['spctl','--assess','--type','install','--verbose=2',str(package)],check=True)

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description='Verify a macOS application extracted from a native installer')
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--verify-expanded',type=Path)
    mode.add_argument('--sign-app',type=Path,help='Sign a trusted staged app bundle for local testing')
    args=parser.parse_args()
    if args.sign_app:
        mac_sign_app(args.sign_app.resolve(strict=True))
        raise SystemExit(0)
    bundles=[p for p in args.verify_expanded.rglob('Privacy Browser.app') if p.is_dir() and not p.is_symlink()]
    if len(bundles)!=1:
        raise ValueError('Expected exactly one Privacy Browser.app in expanded installer')
    verify_mac_app(bundles[0])
