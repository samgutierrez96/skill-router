#!/usr/bin/env python3
"""Save an observed XA example for later review and promotion."""

from __future__ import annotations

import argparse
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = ROOT / "tests" / "observed_cases.json"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--query", required=True, help="The shorthand or request that was tested")
    parser.add_argument("--output", help="The observed note, if available")
    parser.add_argument("--source", default="XA Post Call Notes")
    parser.add_argument("--file", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    try:
        entries = json.loads(args.file.read_text(encoding="utf-8"))
        if not isinstance(entries, list):
            raise ValueError("observed cases file must contain a JSON array")
    except FileNotFoundError:
        entries = []

    entry = {
        "id": f"observed-{uuid.uuid4().hex[:10]}",
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "source": args.source,
        "query": args.query.strip(),
        "observed_output": args.output.strip() if args.output else None,
        "status": "pending_review",
    }
    entries.append(entry)
    args.file.write_text(json.dumps(entries, indent=2) + "\n", encoding="utf-8")
    print(entry["id"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
