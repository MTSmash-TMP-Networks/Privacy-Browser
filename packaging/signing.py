"""Platform-native operations for explicitly authorized publisher builds. No embedded secrets."""
import os
import subprocess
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

def mac_sign_app(bundle):
    # The upstream signed Electron bundle is a pinned, independently verified
    # dependency. Sign only the completed outer product, not its nested code.
    identity=os.environ.get('PB_MAC_APP_IDENTITY')
    vendor=Path(bundle)/'Contents/Frameworks/Electron.app'
    subprocess.run(['codesign','--verify','--deep','--strict',str(vendor)],check=True)
    options=['--options','runtime','--timestamp'] if identity else ['--timestamp=none']
    subprocess.run(['codesign','--force','--identifier','org.privacybrowser.desktop',
                    *options,'--sign',identity or '-',str(bundle)],check=True)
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
    parser.add_argument('--verify-expanded',type=Path,required=True)
    args=parser.parse_args()
    bundles=[p for p in args.verify_expanded.rglob('Privacy Browser.app') if p.is_dir() and not p.is_symlink()]
    if len(bundles)!=1:
        raise ValueError('Expected exactly one Privacy Browser.app in expanded installer')
    verify_mac_app(bundles[0])
