import {flipFuses,FuseVersion,FuseV1Options as F,getCurrentFuseWire} from '@electron/fuses';
import {NtExecutable,NtExecutableResource,Resource,Data} from 'resedit';
import {readFileSync,writeFileSync} from 'node:fs';
const [, , executable, target, headerHash]=process.argv;
const windows=target==='win32-x64';
const meta=JSON.parse(readFileSync(new URL('../engines/chromium/package.json',import.meta.url),'utf8'));
const [major,minor,patch]=meta.version.split('.').map(Number);
if(windows){
  const exe=NtExecutable.from(readFileSync(executable),{ignoreCert:true});
  const resources=NtExecutableResource.from(exe);
  const value=Buffer.from(JSON.stringify([{file:'resources\\app.asar',alg:'sha256',value:headerHash}]));
  resources.replaceResourceEntry({type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:0,bin:Uint8Array.from(value).buffer});
  const ico=Data.IconFile.from(readFileSync(new URL('./branding/privacy-browser.ico',import.meta.url)));
  const groups=Resource.IconGroupEntry.fromEntries(resources.entries);
  if(!groups.length||ico.icons.length<4)throw Error('Missing Windows icon group or icon sizes');
  for(const group of groups)Resource.IconGroupEntry.replaceIconsForResource(resources.entries,group.id,group.lang,ico.icons.map(x=>x.data));
  for(const vi of Resource.VersionInfo.fromEntries(resources.entries)){
    for(const locale of vi.getAvailableLanguages()){
      vi.setProductVersion(major,minor,patch,0,locale.lang);
      vi.setFileVersion(major,minor,patch,0,locale.lang);
      vi.setStringValues(locale,{ProductName:'Privacy Browser',FileDescription:'Privacy Browser',OriginalFilename:'PrivacyBrowser.exe',ProductVersion:meta.version,FileVersion:meta.version,CompanyName:meta.companyName,Comments:'Programmer: '+meta.author});
    }
    vi.outputToResourceEntries(resources.entries);
  }
  resources.outputResource(exe);writeFileSync(executable,Buffer.from(exe.generate()));
}
await flipFuses(executable,{version:FuseVersion.V1,[F.RunAsNode]:false,[F.EnableNodeOptionsEnvironmentVariable]:false,
  [F.EnableNodeCliInspectArguments]:false,[F.EnableCookieEncryption]:true,[F.EnableEmbeddedAsarIntegrityValidation]:windows,
  [F.OnlyLoadAppFromAsar]:true,[F.GrantFileProtocolExtraPrivileges]:false});
const wire=await getCurrentFuseWire(executable);
if(wire[F.RunAsNode]!==48||wire[F.OnlyLoadAppFromAsar]!==49)throw Error('Fuse readback failed: '+JSON.stringify(wire));
