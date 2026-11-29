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
    identity=os.environ.get('PB_MAC_APP_IDENTITY')
    if identity:
        subprocess.run(['codesign','--force','--options','runtime','--timestamp','--sign',identity,str(bundle)],check=True)
        subprocess.run(['codesign','--verify','--deep','--strict',str(bundle)],check=True)

def mac_finish(package):
    profile=os.environ.get('PB_NOTARY_PROFILE')
    if profile:
        if not os.environ.get('PB_MAC_INSTALLER_IDENTITY') or not os.environ.get('PB_MAC_APP_IDENTITY'):
            raise ValueError('Both Developer ID identities are required for notarization')
        subprocess.run(['xcrun','notarytool','submit',str(package),'--keychain-profile',profile,'--wait'],check=True)
        subprocess.run(['xcrun','stapler','staple',str(package)],check=True)
        subprocess.run(['xcrun','stapler','validate',str(package)],check=True)
        subprocess.run(['spctl','--assess','--type','install','--verbose=2',str(package)],check=True)
