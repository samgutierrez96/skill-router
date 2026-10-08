#!/usr/bin/env python3
"""Promote a reviewed observed example into the regression suite."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OBSERVED = ROOT / "tests" / "observed_cases.json"
DEFAULT_CASES = ROOT / "tests" / "regression_cases.json"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--id", required=True, help="Observed case ID")
    parser.add_argument("--expected-route", required=True, help="Confirmed skill ID")
    parser.add_argument("--observed", type=Path, default=DEFAULT_OBSERVED)
    parser.add_argument("--cases", type=Path, default=DEFAULT_CASES)
    args = parser.parse_args()

    observed = json.loads(args.observed.read_text(encoding="utf-8"))
    cases = json.loads(args.cases.read_text(encoding="utf-8"))
    entry = next((item for item in observed if item.get("id") == args.id), None)
    if entry is None:
        raise SystemExit(f"Observed case not found: {args.id}")
    if not entry.get("query"):
        raise SystemExit("Observed case has no query")

    case = {
        "id": entry["id"],
        "query": entry["query"],
        "expected_route": args.expected_route,
    }
    if any(item.get("id") == case["id"] for item in cases):
        raise SystemExit(f"Case already exists in regression suite: {case['id']}")
    cases.append(case)
    entry["status"] = "promoted"
    entry["expected_route"] = args.expected_route
    args.cases.write_text(json.dumps(cases, indent=2) + "\n", encoding="utf-8")
    args.observed.write_text(json.dumps(observed, indent=2) + "\n", encoding="utf-8")
    print(f"Promoted {case['id']} -> {args.expected_route}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
