"""Verify project-owned correction saves without choosing their business content."""
import difflib
import hashlib
import json
import re
import uuid
from pathlib import Path

import corrections

MARKER = 'ROUTER_CORRECTION:'


def snapshot(project):
    return corrections.instruction_files({'zendesk': Path(project)})


def receipt(text):
    lines, metadata, fenced = [], None, False
    for line in text.splitlines(keepends=True):
        if re.match(r'^```', line):
            fenced = not fenced
        if not fenced and line.startswith(MARKER):
            try:
                value = json.loads(line[len(MARKER):])
                if isinstance(value, dict) and metadata is None:
                    metadata = value
            except (ValueError, TypeError):
                pass
            continue
        lines.append(line)
    return ''.join(lines).strip(), metadata


def verify(project, before, text, backup_root, *, passive=False):
    clean, report = (text, None) if passive else receipt(text)
    after = snapshot(project)
    changed = {path for path in before.keys() & after.keys()
               if before[path]['text'] != after[path]['text']}
    result = {'status':'not_applicable', 'paths':[], 'changes':[]}
    if not report and not changed:
        return clean, result
    requested = report.get('status') if report else None
    paths = report.get('paths', []) if report else []
    if not isinstance(paths, list) or any(not isinstance(path, str) for path in paths):
        paths = []
    claims = {str(Path(path).resolve()) for path in paths if Path(path).is_absolute()}
    # Report actual filesystem evidence, never a model's unsupported "saved" claim.
    if changed:
        backup = Path(backup_root) / uuid.uuid4().hex
        backup.mkdir(parents=True, mode=0o700)
        changes = []
        for index, path in enumerate(sorted(changed)):
            old, new = before[path]['text'], after[path]['text']
            original = backup / f'{index}.md'
            corrections.atomic_write(original, old)
            changes.append({'path':path, 'before_hash':hashlib.sha256(old.encode()).hexdigest(),
                            'after_hash':hashlib.sha256(new.encode()).hexdigest(),
                            'backup':str(original),
                            'diff':''.join(difflib.unified_diff(old.splitlines(True), new.splitlines(True), fromfile=path, tofile=path))})
        corrections.atomic_write(backup / 'manifest.json', json.dumps(changes, indent=2))
        result.update(paths=sorted(changed), changes=changes)
    if passive:
        if changed:
            result.update(status='saved', message='Local project source changes verified on disk. GitHub synchronization is a separate check.')
        return clean, result
    if requested == 'saved' and claims and claims == changed:
        result.update(status='saved', message='Saved to the owning project source and verified on disk.')
    elif requested == 'already_covered' and not changed:
        evidence = report.get('evidence', [])
        if isinstance(evidence, list):
            evidence = [dict(item, path=str(Path(item['path']).resolve())) if isinstance(item, dict) and isinstance(item.get('path'), str) and Path(item['path']).is_absolute() else item for item in evidence]
        valid = isinstance(evidence, list) and bool(evidence) and all(
            isinstance(item, dict) and item.get('path') in after
            and isinstance(item.get('text'), str) and item['text'].strip()
            and item['text'] in after[item['path']]['text'] for item in evidence)
        if valid:
            result.update(status='already_covered', paths=sorted({item['path'] for item in evidence}),
                          message='The existing project rule already covers this correction; no duplicate rule was added.')
        else:
            result.update(status='unverified', message='The existing-rule claim could not be verified. No save is confirmed.')
    elif requested == 'ticket_only' and not changed:
        result.update(status='ticket_only', message='Updated this ticket’s drafts; no reusable instruction change was needed.')
    elif requested == 'blocked' and not changed:
        result.update(status='blocked', message='The corrected draft is available, but saving the reusable correction was blocked.')
    elif requested == 'not_applicable' and not changed:
        pass
    else:
        result.update(status='unverified', paths=sorted(changed),
                      message='The instruction save could not be fully verified. Review the project source before relying on it.')
    return clean, result
