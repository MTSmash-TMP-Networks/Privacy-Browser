import {flipFuses,FuseVersion,FuseV1Options as F,getCurrentFuseWire} from '@electron/fuses';
import {NtExecutable,NtExecutableResource,Resource} from 'resedit';
import {readFileSync,writeFileSync} from 'node:fs';
const [, , executable, target, headerHash]=process.argv;
const windows=target==='win32-x64';
if(windows){
  const exe=NtExecutable.from(readFileSync(executable),{ignoreCert:true});
  const resources=NtExecutableResource.from(exe);
  const value=Buffer.from(JSON.stringify([{file:'resources\\app.asar',alg:'sha256',value:headerHash}]));
  resources.replaceResourceEntry({type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:0,bin:Uint8Array.from(value).buffer});
  for(const vi of Resource.VersionInfo.fromEntries(resources.entries)){
    for(const locale of vi.getAvailableLanguages())vi.setStringValues(locale,{ProductName:'Privacy Browser',FileDescription:'Privacy Browser',OriginalFilename:'PrivacyBrowser.exe',ProductVersion:'0.6.2',FileVersion:'0.6.2'});
    vi.outputToResourceEntries(resources.entries);
  }
  resources.outputResource(exe);writeFileSync(executable,Buffer.from(exe.generate()));
}
await flipFuses(executable,{version:FuseVersion.V1,[F.RunAsNode]:false,[F.EnableNodeOptionsEnvironmentVariable]:false,
  [F.EnableNodeCliInspectArguments]:false,[F.EnableCookieEncryption]:true,[F.EnableEmbeddedAsarIntegrityValidation]:windows,
  [F.OnlyLoadAppFromAsar]:true,[F.GrantFileProtocolExtraPrivileges]:false});
const wire=await getCurrentFuseWire(executable);
if(wire[F.RunAsNode]!==48||wire[F.OnlyLoadAppFromAsar]!==49)throw Error('Fuse readback failed: '+JSON.stringify(wire));
