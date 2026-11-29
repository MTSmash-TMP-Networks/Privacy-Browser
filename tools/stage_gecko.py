#!/usr/bin/env python3
"""Assemble the Gecko product in a new tree. Never write into the source installation."""
import argparse
import json
import os
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
GECKO = ROOT / 'engines' / 'gecko'


def layout(source):
    if (source / 'Contents/MacOS/firefox').is_file():
        return Path('Contents/Resources'), Path('Contents/MacOS/firefox')
    for name in ('firefox', 'firefox-esr', 'firefox.exe'):
        if (source / name).is_file():
            return Path('.'), Path(name)
    raise ValueError('Kein entpackter Firefox-Desktop im angegebenen Verzeichnis.')


def stage(source, destination):
    src = source.resolve(strict=True)
    dest = destination.absolute()
    if dest.exists() or dest.is_symlink() or src in dest.resolve().parents or dest.resolve() in src.parents:
        raise ValueError('Das Ziel muss ein neues, getrenntes Verzeichnis sein.')
    rel, _ = layout(src)
    resources = src / rel
    if resources.resolve()!=resources:
        raise ValueError('Verknüpfter Anwendungspfad in der Quelle.')
    if not (resources / 'application.ini').is_file():
        raise ValueError('application.ini fehlt.')
    dist = resources / 'distribution'
    if dist.is_symlink() or (dist / 'policies.json').exists() or (dist / 'policies.json').is_symlink():
        raise ValueError('Diese Installation ist bereits verwaltet. Bitte eine saubere, separate Engine verwenden.')
    for name in ('privacy-browser.cfg', 'privacy-filter', 'defaults/pref/zz-privacy.js'):
        if os.path.lexists(resources / name):
            raise ValueError('Es gibt bereits eine Produktkonfiguration in der Quelle.')
    dest.mkdir(mode=0o700)
    try:
        # Local program files may themselves be symlinks. All overlay parent directories
        # are replaced by real directories in the COPY before any file is opened for writing.
        shutil.copytree(src, dest, dirs_exist_ok=True, symlinks=True)
        dst = dest / rel
        for folder in (dst, dst/'distribution', dst/'defaults', dst/'defaults/pref'):
            if folder.is_symlink():
                original = folder.resolve(strict=True)
                if not original.is_dir():
                    raise ValueError('Ungültiges Engine-Verzeichnis.')
                folder.unlink()
                shutil.copytree(original, folder, symlinks=True)
            folder.mkdir(exist_ok=True)
        policies = json.loads((GECKO/'distribution/policies.json').read_text(encoding='utf-8'))
        with (dst/'distribution/policies.json').open('x', encoding='utf-8', newline='\n') as f:
            json.dump(policies, f, ensure_ascii=False, indent=2)
        # Separate product files, never extensions added under the user's Firefox profile.
        shutil.copytree(GECKO/'extension', dst/'privacy-filter')
        shutil.copyfile(GECKO/'bootstrap/privacy-browser.cfg', dst/'privacy-browser.cfg')
        with (dst/'defaults/pref/zz-privacy.js').open('x',encoding='utf-8',newline='\n') as f:
            f.write((GECKO/'bootstrap/zz-privacy.js').read_text(encoding='utf-8'))
            for name, setting in sorted(policies['policies']['Preferences'].items()):
                f.write('pref(%s, %s);\n' % (json.dumps(name),json.dumps(setting['Value'])))
    except BaseException:
        shutil.rmtree(dest)
        raise
    return dest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    print(stage(args.source, args.destination))
