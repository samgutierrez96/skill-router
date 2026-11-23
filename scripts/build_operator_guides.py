#!/usr/bin/env python3
"""Emit/check the static display bundle from verified workflow-owned excerpts.

No server import, model, customer read or file writes. Apply emitted JSON through
the normal reviewed source-edit workflow; never author workflow prose here.
"""
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from source_catalog import SourceCatalog, digest


def bundle(catalog):
    guide = catalog.operator_guide('zendesk', 'ticket-merge')['guide']
    return {'format':1, 'generated_from':'inventory-selected workflow sources; do not edit prose here',
            'guides':{'zendesk/ticket-merge':{'guide':guide, 'sha256':digest(guide)}}}


def main():
    repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
    registry = json.loads((ROOT / 'registry.json').read_text())['skills']
    expected = bundle(SourceCatalog(repository, Path.home(), registry))
    if '--check' in sys.argv:
        actual = json.loads((ROOT / 'operator-guides.json').read_text())
        if actual != expected:
            raise SystemExit('Operator display bundle is stale. Regenerate from the verified owner.')
        print('Operator display bundle matches the verified owning source.')
    else:
        print(json.dumps(expected, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
