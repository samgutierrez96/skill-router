#!/usr/bin/env python3
"""Benchmark the provider-free Zendesk routing and handoff path.

This intentionally does not call Zendesk, OpsHub, Glean, or an agent provider.
It measures only the local work that should be negligible compared with the
external execution phase.
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from types import SimpleNamespace
from unittest.mock import patch
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import server  # noqa: E402
import codex_runner  # noqa: E402


QUERIES = [
    "ticket 4910953 asking about assessment",
    "ticket 4910953 waiting for final offer",
    "ticket 4910953 access code",
    "ticket 4910953 rental listing report",
    "ticket 4910953 stop sending offers",
]


def measure(query: str, iterations: int) -> dict:
    samples = []
    captured = {}
    item = next(entry for entry in server.load_registry() if entry['id'] == 'zendesk')
    source = server.resolve_source(item['source'])
    entry = source.with_name('FAST-INDEX.md')
    def capture(text, workspace, source, **kwargs):
        _, content, _ = codex_runner._instruction_snapshot(workspace, source, kwargs['entry_source'])
        captured['prompt'] = server.project_prompt(text, workspace, source,
            preload_source=kwargs['preload_source'], entry_source=kwargs['entry_source'], source_text=content) + kwargs['adapter_context']
        return {'status':'finished', 'thread_id':'benchmark-only'}
    chats = SimpleNamespace(execute=lambda number, text, runner, **kwargs: runner(text, None))
    for _ in range(iterations):
        started = time.perf_counter()
        with patch.object(server, '_ticket_chats', chats), patch.object(server, 'run_project', side_effect=capture):
            server.execute_ticket_chat(query, '4910953', 'benchmark-only')
        samples.append((time.perf_counter() - started) * 1000)
    prompt = captured['prompt']
    return {
        'query':query, 'route':'zendesk', 'path':'execute_ticket_chat',
        'median_ms':round(statistics.median(samples), 3),
        'p95_ms':round(sorted(samples)[max(0, int(iterations * .95) - 1)], 3),
        'prompt_chars':len(prompt), 'prompt_estimated_tokens':(len(prompt) + 3) // 4,
        'required_sections_present':entry.read_text() in prompt,
        'full_playbook_preloaded':source.read_text() in prompt,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--iterations", type=int, default=50)
    parser.add_argument("--max-prompt-tokens", type=int, default=None,
                        help="Optional cap for handoff text estimate only; excludes tool schemas/results")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    if args.iterations < 2:
        parser.error("--iterations must be at least 2")
    if args.max_prompt_tokens is not None and args.max_prompt_tokens < 1:
        parser.error("--max-prompt-tokens must be positive")

    results = [measure(query, args.iterations) for query in QUERIES]
    if args.json:
        print(json.dumps(results, indent=2))
    else:
        for result in results:
            print(
                f"{result['median_ms']:.3f} ms median / {result['p95_ms']:.3f} ms p95 "
                f"{result['prompt_estimated_tokens']} est tokens / "
                f"{result['path']}"
            )
        print("Current project fast index present:", all(r["required_sections_present"] for r in results))
        print("Token figures estimate handoff text only; total run usage is not measured here.")
        if args.max_prompt_tokens is not None:
            print(f"Handoff estimate cap ({args.max_prompt_tokens}):", all(
                r["prompt_estimated_tokens"] <= args.max_prompt_tokens for r in results
            ))
    safety_ok = all(r["required_sections_present"] and not r['full_playbook_preloaded'] for r in results)
    budget_ok = args.max_prompt_tokens is None or all(
        r["prompt_estimated_tokens"] <= args.max_prompt_tokens for r in results
    )
    return 0 if safety_ok and budget_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
