#!/usr/bin/env python3
"""Display saved Notes wording from its verified owner; never author policy here.

Emits JSON to stdout, or checks the reviewed local bundle. No server imports,
customer/history reads, model calls, connector calls or file writes.
"""
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from source_catalog import SourceCatalog
from call_wording import bundle


def main():
    repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY', ROOT.parent.parent / 'agent-skills'))
    registry = json.loads((ROOT / 'registry.json').read_text())['skills']
    expected = bundle(SourceCatalog(repository, Path.home(), registry))
    if '--check' in sys.argv:
        actual = json.loads((ROOT / 'call-wording.json').read_text())
        if actual != expected:
            raise SystemExit('Saved call wording is stale. Rebuild from the verified Notes owner.')
        print('Saved call wording matches the verified Notes owner and inventory.')
    else:
        print(json.dumps(expected, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
