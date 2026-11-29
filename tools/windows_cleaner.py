#!/usr/bin/env python3
"""Compile the native Windows session cleaner; no downloaded executable or shell script."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'desktop/session_cleaner_win.cpp'
NAME = 'session-cleaner.exe'
PIN = 'session-cleaner.sha256'


def prepare_windows_cleaner(destination):
    destination = Path(destination).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='pb-cleaner-build-') as tmp:
        work = Path(tmp)
        exe = work / NAME
        if os.name == 'nt':
            compiler = shutil.which('cl.exe') or shutil.which('clang-cl.exe')
            if not compiler:
                raise ValueError('Windows session cleaner requires MSVC or clang-cl. Open a developer command prompt.')
            cmd = [compiler, '/nologo', '/std:c++17', '/EHsc', '/W4', '/WX', '/O2',
                   '/MT', '/utf-8', '/Brepro', str(SOURCE), '/Fe:' + str(exe)]
        else:
            compiler = shutil.which('x86_64-w64-mingw32-g++')
            if not compiler:
                raise ValueError('Cross-building the Windows cleaner requires x86_64-w64-mingw32-g++.')
            cmd = [compiler, '-std=c++17', '-Wall', '-Wextra', '-Wpedantic', '-Werror',
                   '-O2', '-static', '-municode', str(SOURCE), '-o', str(exe)]
        subprocess.run(cmd, cwd=work, check=True)
        shutil.copyfile(exe, destination / NAME)
    write_pin(destination)


def write_pin(directory):
    directory = Path(directory)
    digest = hashlib.sha256((directory / NAME).read_bytes()).hexdigest()
    (directory / PIN).write_text(digest + '\n', encoding='ascii')
