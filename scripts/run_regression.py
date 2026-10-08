#!/usr/bin/env python3
"""Run provider-free Skill Router regression cases.

This checks deterministic routing and the selected skill's handoff readiness.
It does not start the web server, call Codex, access connectors, or persist
customer input.

Usage:
  python3 scripts/run_regression.py
  python3 scripts/run_regression.py --cases path/to/cases.json --json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import server  # noqa: E402


def load_cases(path: Path) -> list[dict]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, list):
        raise ValueError("cases file must contain a JSON array")
    return value


def run_case(case: dict) -> dict:
    query = str(case.get("query", "")).strip()
    results = server.search(query)
    selected = results[0] if results else None
    route = selected["id"] if selected else None
    checks = {"route": route == case.get("expected_route")}
    handoff = None

    if selected:
        item = next(entry for entry in server.load_registry() if entry["id"] == route)
        skill = server.read_skill(item)
        sections = server.relevant_sections(skill, query)
        handoff = server.validate_contract(skill, sections)
        checks["handoff_contract"] = handoff["passed"]

    passed = all(checks.values())
    return {
        "id": case.get("id", "unnamed"),
        "query": query,
        "expected_route": case.get("expected_route"),
        "actual_route": route,
        "checks": checks,
        "handoff": handoff,
        "passed": passed,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--cases",
        type=Path,
        default=ROOT / "tests" / "regression_cases.json",
    )
    parser.add_argument("--json", action="store_true", help="print machine-readable results")
    args = parser.parse_args()

    try:
        results = [run_case(case) for case in load_cases(args.cases)]
    except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError) as error:
        print(f"ERROR: {error}")
        return 2

    if args.json:
        print(json.dumps(results, indent=2))
    else:
        for result in results:
            status = "PASS" if result["passed"] else "FAIL"
            print(f"{status} {result['id']}: {result['actual_route'] or 'no route'}")
            if not result["passed"]:
                print(f"  expected route: {result['expected_route']}")
                print(f"  checks: {result['checks']}")

    failures = sum(not result["passed"] for result in results)
    print(f"\n{len(results) - failures}/{len(results)} cases passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
