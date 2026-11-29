#!/usr/bin/env python3
"""Build the offline policy core and the Gecko development package. No downloads."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
GECKO = ROOT / 'engines' / 'gecko'


def compile_cpp(cxx, sources, destination, sanitize):
    msvc = Path(cxx).stem.lower() in {'cl', 'clang-cl'}
    if msvc:
        opts = ['/nologo', '/std:c++17', '/EHsc', '/W4', '/WX', '/O2', '/utf-8', '/Brepro']
        if sanitize:
            raise SystemExit('--sanitize requires GCC or Clang with ASan and UBSan')
        cmd = [cxx, *opts, *map(str, sources), '/Fe:' + str(destination)]
    else:
        opts = ['-std=c++17', '-Wall', '-Wextra', '-Wpedantic', '-Werror', '-O2']
        if sanitize:
            opts.extend(['-O1', '-fsanitize=address,undefined', '-fno-omit-frame-pointer'])
        cmd = [cxx, *opts, *map(str, sources), '-o', str(destination)]
    subprocess.run(cmd, cwd=destination.parent, check=True)


def pack_extension(destination, generated):
    with tempfile.TemporaryDirectory(dir=destination.parent) as stage:
        archive = Path(stage) / 'filter.xpi'
        with ZipFile(archive, 'w', compression=ZIP_STORED) as z:
            ext = GECKO / 'extension'
            for path in sorted(p for p in ext.rglob('*') if p.is_file()):
                info = ZipInfo(path.relative_to(ext).as_posix(), (2020,1,1,0,0,0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                payload = generated if path.name == 'policy-data.js' else path.read_bytes().replace(b'\r\n', b'\n')
                z.writestr(info, payload)
        os.replace(archive, destination)


def stage_chromium(destination, windows=None):
    if destination.exists():
        raise ValueError('Chromium application target must be new.')
    shutil.copytree(ROOT/'engines/chromium',destination)
    shared=destination/'shared'
    shared.mkdir()
    for name in ('policy-data.js','reviewed.js','adapter.js'):
        shutil.copyfile(GECKO/'extension'/name,shared/name)
    shutil.copytree(GECKO/'extension/_locales',shared/'_locales')
    if windows is None:
        windows = os.name == 'nt'
    if windows:
        from windows_cleaner import prepare_windows_cleaner
        prepare_windows_cleaner(destination)
    return destination


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--engine', choices=['gecko','chromium'], default='gecko', help='desktop engine target')
    parser.add_argument('--out', type=Path, default=ROOT/'out')
    parser.add_argument('--cxx', default=os.environ.get('CXX'))
    parser.add_argument('--test', action='store_true')
    parser.add_argument('--sanitize', action='store_true')
    parser.add_argument('--refresh-rules', action='store_true', help='regenerate the checked-in native rule tables')
    args = parser.parse_args()
    out = args.out.resolve()
    if out == ROOT or out in ROOT.parents or (ROOT in out.parents and out.relative_to(ROOT).parts[0] in {'core','engines','tests','tools','docs','.github'}):
        raise SystemExit('Choose a separate output directory.')
    out.mkdir(parents=True, exist_ok=True)
    cxx = args.cxx or next((p for n in ('c++','cl','clang++','g++') if (p := shutil.which(n))), None)
    if not cxx: raise SystemExit('C++17 compiler missing. Set CXX or use --cxx.')
    suffix = '.exe' if os.name == 'nt' else ''
    exporter = out/('policy-export' + suffix)
    compile_cpp(cxx, [ROOT/'core/policy.cpp', ROOT/'core/export.cpp'], exporter, args.sanitize)
    generated = subprocess.check_output([exporter]).replace(b'\r\n', b'\n')
    tracked = GECKO/'extension/policy-data.js'
    if args.refresh_rules: tracked.write_bytes(generated)
    if not tracked.exists() or tracked.read_bytes().replace(b'\r\n', b'\n') != generated:
        raise SystemExit('Policy tables differ. Review core changes and run --refresh-rules.')
    if args.engine=='gecko':
        (out/'distribution').mkdir(exist_ok=True)
        (out/'distribution/policies.json').write_bytes((GECKO/'distribution/policies.json').read_bytes().replace(b'\r\n', b'\n'))
        pack_extension(out/'privacy-filter-dev.xpi', generated)
    else:
        target=out/'app'
        if target.exists():
            if not (target/'package.json').is_file() or (target/'package.json').read_bytes()!=(ROOT/'engines/chromium/package.json').read_bytes():
                raise SystemExit('Refusing to replace an unrelated application directory.')
            shutil.rmtree(target)
        stage_chromium(target)
    if args.test:
        binary = out/('policy-tests' + suffix)
        compile_cpp(cxx, [ROOT/'core/policy.cpp', ROOT/'tests/core_tests.cpp'], binary, args.sanitize)
        subprocess.run([binary], check=True)
        subprocess.run([sys.executable, str(ROOT/'tools/audit.py')], check=True)
        node = shutil.which('node')
        if not node: raise SystemExit('Node.js 20+ required for adapter tests')
        test_command=[node,'--test',*map(str,sorted((ROOT/'tests').glob('*.test.cjs')))]
        if os.name == 'nt':
            # Exercise the exact native helper in a staged app even for the Gecko check.
            with tempfile.TemporaryDirectory(prefix='pb-cleaner-test-app-') as tmp:
                staged=stage_chromium(Path(tmp)/'app')
                subprocess.run(test_command,cwd=ROOT,check=True,
                               env={**os.environ,'PB_TEST_CHROMIUM_APP':str(staged)})
        else:
            subprocess.run(test_command,cwd=ROOT,check=True)
        subprocess.run([sys.executable, '-m', 'unittest', 'discover', '-s', str(ROOT/'tests'), '-p', 'test_*.py'], cwd=ROOT, check=True)
    print(f'{args.engine} build: {out}')

if __name__ == '__main__': main()
