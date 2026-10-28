#!/usr/bin/env python3
"""Check the Git index for local-only files and high-confidence sensitive data.

This is a publication guard, not a complete secret or personal-data detector.
Human review of changes and first-publication history is still required.
"""
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PRIVATE_PARTS = {'.runtime', '.venv', 'node_modules', '.skill-router', 'backups', 'exports'}
SECRET = re.compile(
    r'xox[baprs]-[A-Za-z0-9-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}'
    r'|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{25,}'
    r'|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'
)
PHONE = re.compile(r'(?<!\w)(?:\+1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b')


def main():
    paths = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
    problems = []
    for filename in filter(None, paths):
        path = Path(filename)
        if (PRIVATE_PARTS.intersection(path.parts)
                or path.name.startswith('.env') and path.name != '.env.example'
                or path.suffix in {'.log', '.pem', '.key', '.png', '.jpg', '.jpeg'}
                or re.search(r'(?:credentials|token).*\.json$', path.name, re.I)):
            problems.append((filename, 'local-only file in Git index'))
        # Check staged content, including any new file intended for publication.
        raw = subprocess.check_output(['git', 'show', ':' + filename], cwd=ROOT)
        try:
            content = raw.decode('utf-8')
        except UnicodeDecodeError:
            problems.append((filename, 'unexpected binary; review before publishing'))
            continue
        if SECRET.search(content):
            problems.append((filename, 'possible credential'))
        for match in PHONE.finditer(content):
            digits = re.sub(r'\D', '', match.group())[-10:]
            if digits[3:6] != '555':
                problems.append((filename, 'non-fictional phone fixture'))
                break
        if filename == 'tests/observed_cases.json':
            try:
                if json.loads(content) != []:
                    problems.append((filename, 'observed cases must remain local'))
            except ValueError:
                problems.append((filename, 'invalid observed-case placeholder'))
    for filename, reason in problems:
        print(f'FAIL {filename}: {reason}')
    if problems:
        return 1
    print('Publication guard passed for indexed files; manual review still required.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
