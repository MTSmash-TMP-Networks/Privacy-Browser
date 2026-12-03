#!/usr/bin/env python3
"""Fast, read-only syntax gate for first-party tracked sources; not a release test."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SKIP = {'vendor', 'node_modules', 'third_party', 'third-party'}
# Non-test CJS files under tests are injected into an async test harness.
# Validate those as async script fragments, not standalone CommonJS modules.
def main():
    tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT)
    failures = []
    count = 0
    for raw in tracked.split(b'\0'):
        if not raw:
            continue
        rel = Path(os.fsdecode(raw))
        if SKIP.intersection(rel.parts):
            continue
        path = ROOT / rel
        if path.is_symlink() or not path.is_file():
            continue
        suffix = path.suffix.lower()
        if suffix not in {'.py', '.json', '.js', '.cjs', '.mjs'}:
            continue
        count += 1
        try:
            if suffix == '.py':
                compile(path.read_bytes(), str(rel), 'exec')
            elif suffix == '.json':
                json.loads(path.read_text(encoding='utf-8-sig'))
            else:
                cmd = ['node', '--check', str(path)]
                kwargs = {}
                if rel.parts[0] == 'tests' and suffix == '.cjs' and not path.name.endswith('.test.cjs'):
                    cmd = ['node', '--check', '--input-type=commonjs']
                    kwargs['input'] = '(async function(){\n' + path.read_text(encoding='utf-8') + '\n});'
                    kwargs['text'] = True
                subprocess.run(cmd, cwd=ROOT, check=True, **kwargs)
        except (OSError, ValueError, SyntaxError, subprocess.CalledProcessError) as exc:
            print(f'FAIL {rel}: {exc}', file=sys.stderr, flush=True)
            failures.append(str(rel))
    if not count:
        raise SystemExit('No first-party source files checked')
    print(f'Syntax: {count} files checked, {len(failures)} failures (JS, Python, JSON).', flush=True)
    return int(bool(failures))

if __name__ == '__main__':
    sys.exit(main())
