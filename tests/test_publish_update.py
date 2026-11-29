import json, pathlib, tempfile, subprocess, shutil, sys, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
import publish_update as p
@unittest.skipUnless(shutil.which('openssl') and shutil.which('node'),'OpenSSL and Node required')
class PublisherTests(unittest.TestCase):
    def test_openssl_signer_node_verifier_interoperability(self):
        with tempfile.TemporaryDirectory() as td:
            root=pathlib.Path(td);private=root/'private.pem';public=root/'public.pem'
            subprocess.run(['openssl','genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:3072','-out',str(private)],check=True,capture_output=True)
            subprocess.run(['openssl','pkey','-in',str(private),'-pubout','-out',str(public)],check=True,capture_output=True)
            installer=root/'Privacy-Browser-0.6.2-macOS-Apple-Silicon.pkg';installer.write_bytes(b'fixture, not a real installer')
            data=p.manifest('0.6.2',[installer],private);m=root/'manifest.json';m.write_bytes(data)
            script="const fs=require('fs'),u=require(process.argv[1]);const k=u.publicKey(fs.readFileSync(process.argv[2],'utf8'));console.log(JSON.stringify(u.verifyManifest(fs.readFileSync(process.argv[3]),k,'0.6.1','darwin-arm64')));"
            out=subprocess.check_output(['node','-e',script,str(ROOT/'engines/chromium/updater.cjs'),str(public),str(m)])
            self.assertEqual(json.loads(out)['name'],installer.name)
            with self.assertRaises(ValueError):p.manifest('0.6.2',[installer,installer],private)
            with self.assertRaises(ValueError):p.manifest('0.6.3',[installer],private)
            with self.assertRaises(ValueError):p.manifest('0.6.2',[],private)
