#!/usr/bin/env python3
"""Check the Git index for local-only files and high-confidence sensitive data.

This is a publication guard, not a complete secret or personal-data detector.
Human review of changes and first-publication history is still required.
"""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PRIVATE_PARTS = {'.runtime', '.venv', 'node_modules', '.skill-router', 'backups', 'exports'}
PRESENTATION_PARTS = {'presentations', 'meeting-materials', 'meeting materials'}
SECRET = re.compile(
    r'xox[baprs]-[A-Za-z0-9-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}'
    r'|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{25,}'
    r'|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'
)
PHONE = re.compile(r'(?<!\w)(?:\+1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b')
# This is a prohibited vendor-referral contact in one reviewed source excerpt,
# not a supported caller number or a general exception for business contacts.
REVIEWED_REFERENCE_NUMBER = '8336596597'
REFERENCE_WARNING = re.compile(
    r'\*\*Never send a vendor to partnerships@opendoor\.com, (?:1-)?(?P<phone>' + PHONE.pattern
    + r'),\nsupport@opendoor\.com, the customer service line, or the executive experience\ninbox\.\*\*'
)


def reviewed_support_spans(filename, content):
    """Only the two published referral fields of the reviewed Notes template."""
    if filename != 'call-wording.json':
        return set()
    try:
        data = json.loads(content)
        if data.get('format') != 1 or data['source']['route'] != 'xa-notes':
            return set()
        entry, = (e for e in data['entries'] if e.get('id') == 'd5401f2c9dd4d10d')
        context = entry['context']
        digest = '7f78d91aa4a795bbd525838900bc21cf8af9099c36cbb88f7177d8a93b394667'
        if (entry['title'] != 'Rental scam (rental scam, rsv)'
                or entry['section_sha256'] != digest or hashlib.sha256(context.encode()).hexdigest() != digest):
            return set()
        referral = context.split('Solution Offered: Provided ')[-1].split('\n')[0]
        if entry['wording'] != ['Provided ' + referral]:
            return set()
        spans = set()
        for value in (context, entry['wording'][0]):
            encoded = json.dumps(value, ensure_ascii=False)
            if content.count(encoded) != 1:
                return set()
            match, = PHONE.finditer(encoded)
            if re.sub(r'\D', '', match[0]) != '8883527075':
                return set()
            offset = content.index(encoded)
            spans.add((offset + match.start(), offset + match.end()))
        return spans
    except (ValueError, KeyError, TypeError, AttributeError):
        return set()


def reviewed_reference_phone_spans(filename, content):
    """Allow only the exact reviewed warning inside its hashed JSON context.

    The source-derived wording checks separately verify current owner/mirror
    provenance. This exception never endorses a contact or suppresses the same
    number elsewhere, other numbers, invalid data, or a changed warning.
    """
    if filename != 'call-wording.json':
        return set()
    try:
        data = json.loads(content)
        if data.get('format') != 1 or data.get('source', {}).get('route') != 'xa-notes':
            return set()
        entries = [entry for entry in data['entries'] if entry.get('id') == 'ba8172c8dca34d3b']
        if len(entries) != 1:
            return set()
        entry = entries[0]
        context = entry['context']
        if (entry.get('title') != 'Vendors and partnership solicitations (vendor, partnership)'
                or hashlib.sha256(context.encode()).hexdigest() != entry['section_sha256']):
            return set()
        warnings = list(REFERENCE_WARNING.finditer(context))
        if len(warnings) != 1:
            return set()
        warning = warnings[0]
        if re.sub(r'\D', '', warning['phone'])[-10:] != REVIEWED_REFERENCE_NUMBER:
            return set()
        serialized = json.dumps(context, ensure_ascii=False)
        if content.count(serialized) != 1:
            return set()
        encoded_warning = json.dumps(warning[0], ensure_ascii=False)[1:-1]
        start = content.index(serialized) + serialized.index(encoded_warning) + encoded_warning.index(warning['phone'])
        return {(start, start + len(warning['phone']))}
    except (ValueError, KeyError, TypeError, AttributeError):
        return set()


def nonfictional_phone_matches(filename, content):
    allowed = reviewed_reference_phone_spans(filename, content) | reviewed_support_spans(filename, content)
    return [match for match in PHONE.finditer(content)
            if re.sub(r'\D', '', match[0])[-10:][3:6] != '555'
            and match.span() not in allowed]


def main():
    paths = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
    problems = []
    for filename in filter(None, paths):
        path = Path(filename)
        if (PRESENTATION_PARTS.intersection(part.casefold() for part in path.parts)
                or filename == 'design/skill-router-product-requirements.md'
                or path.suffix.casefold() in {'.ppt', '.pptx'}
                or path.name.casefold().startswith('skill router') and path.suffix.casefold() == '.docx'):
            problems.append((filename, 'presentation or meeting document must remain local'))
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
        if nonfictional_phone_matches(filename, content):
            problems.append((filename, 'non-fictional phone fixture'))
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
