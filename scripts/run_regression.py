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


def run_fast_path_cases() -> list[dict]:
    cases = [
        {
            "id": "fast-agent-verified-info",
            "query": "Agent called to view property, verified info",
            "must_contain": "Verified identity and license, scheduled the appointment",
        },
        {
            "id": "fast-inspector-verified-info",
            "query": "Inspector called to view property, verified info",
            "must_contain": "provided the lockbox code",
        },
        {
            "id": "fast-written-final-offer-call",
            "query": "Seller called to discuss their final offer. I scheduled a final offer call for them.",
            "must_contain": "Scheduled a final offer call for the seller.",
        },
        {
            "id": "fast-buyer-verification-not-confirmed",
            "query": "Buyer called to view property, unable to verify info",
            "must_contain": "Access was not granted.",
        },
        {
            "id": "fast-cnml-second-half",
            "query": "Seller called for the second half of cash now or later. $#",
            "must_contain": "executive.experience@opendoor.com",
        },
        {
            "id": "fast-agent-lockbox-keypad-issue",
            "query": "Agent unable to gain access to property. Gave the lockbox code, gave the keypad code, and it was also different from the one that was received in the text message. Unable to remotely unlock. File the home issue report.",
            "must_contain": "Filed a home issue report.",
        },
        {
            "id": "fast-showami-no-show",
            "query": "+1 202-555-0116 123 Example St, Example City, NY 10001 showami agent was no show, filed ticket to the channel. post it",
            "must_contain": "Showami agent was a no-show.",
        },
        {
            "id": "fast-freeform-wispr-note",
            "query": "Seller called because they were unable to access the home and the keypad code did not work. I provided the updated code and filed a home issue report.",
            "must_contain": "I provided the updated code",
        },
        {
            "id": "fast-final-offer-schedule-variant",
            "query": "+1 202-555-0140 456 Example Rd, Example City, GA 30024 Seller call to schedule final offer call appointment.",
            "must_contain": "Reason for Call: Seller call to schedule final offer call appointment.",
        },
    ]
    results = []
    for case in cases:
        result = server.local_xa_note(case["query"])
        results.append({
            "id": case["id"],
            "passed": result is not None and case["must_contain"] in result,
        })
    return results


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
    fast_path_results = run_fast_path_cases()
    fast_failures = sum(not result["passed"] for result in fast_path_results)
    for result in fast_path_results:
        print(f"{'PASS' if result['passed'] else 'FAIL'} {result['id']}: local fast path")
    print(f"\n{len(results) - failures}/{len(results)} routing cases passed")
    print(f"{len(fast_path_results) - fast_failures}/{len(fast_path_results)} fast-path cases passed")
    return 1 if failures or fast_failures else 0


if __name__ == "__main__":
    sys.exit(main())
