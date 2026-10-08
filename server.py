#!/usr/bin/env python3
"""Small local server for Skill Router. No third-party packages required."""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
REGISTRY_PATH = ROOT / "registry.json"
PORT = int(os.environ.get("SKILL_ROUTER_PORT", "4174"))

_cache: dict[str, dict] = {}
_cache_lock = threading.Lock()
_worker = None
_worker_lock = threading.Lock()


def load_registry() -> list[dict]:
    return json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))["skills"]


def resolve_source(source: str) -> Path:
    return Path(os.path.expanduser(source)).resolve()


def parse_skill(text: str) -> tuple[str, list[dict]]:
    title = ""
    sections: list[dict] = []
    current = None
    for line in text.splitlines():
        if line.startswith("# ") and not title:
            title = line[2:].strip()
        match = re.match(r"^(#{1,3})\s+(.+?)\s*$", line)
        if match:
            if current:
                current["text"] = "\n".join(current["lines"]).strip()
                current.pop("lines", None)
                sections.append(current)
            current = {"heading": match.group(2), "level": len(match.group(1)), "lines": []}
        elif current is not None:
            current["lines"].append(line)
    if current:
        current["text"] = "\n".join(current["lines"]).strip()
        current.pop("lines", None)
        sections.append(current)
    return title, sections


def read_skill(item: dict) -> dict:
    path = resolve_source(item["source"])
    try:
        stat = path.stat()
        cached = _cache.get(item["id"])
        if cached and cached["mtime_ns"] == stat.st_mtime_ns and cached["size"] == stat.st_size:
            # Registry edits should take effect without requiring a source-file edit.
            cached["skill"]["triggers"] = item["triggers"]
            return cached["skill"]
        text = path.read_text(encoding="utf-8")
        title, sections = parse_skill(text)
        digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]
        skill = {
            "id": item["id"],
            "name": item["name"],
            "source": str(path),
            "contract": item["contract"],
            "triggers": item["triggers"],
            "title": title,
            "hash": digest,
            "updated": stat.st_mtime,
            "sections": sections,
            "error": None,
        }
        with _cache_lock:
            _cache[item["id"]] = {"mtime_ns": stat.st_mtime_ns, "size": stat.st_size, "skill": skill}
        return skill
    except (OSError, UnicodeError) as exc:
        return {
            "id": item["id"],
            "name": item["name"],
            "source": str(path),
            "contract": item["contract"],
            "triggers": item["triggers"],
            "title": "",
            "hash": None,
            "updated": None,
            "sections": [],
            "error": str(exc),
        }


def compact_skill(skill: dict) -> dict:
    return {key: skill[key] for key in ("id", "name", "source", "contract", "hash", "updated", "error")}


def score_skill(skill: dict, query: str) -> tuple[int, list[str]]:
    normalized = query.lower().strip()
    tokens = set(re.findall(r"[a-z0-9][a-z0-9'-]*", normalized))
    score = 0
    reasons: list[str] = []
    for trigger in skill["triggers"]:
        trigger_lower = trigger.lower()
        if trigger_lower in normalized:
            score += 8 if " " in trigger_lower else 5
            reasons.append(trigger)
        elif trigger_lower in tokens:
            score += 4
            reasons.append(trigger)
    explicit_ticket_number = bool(re.search(
        r"(?:ticket|case|assessment)\s*(?:#|number|id)?\s*\d{5,}|#\d{5,}",
        normalized,
    ))
    if skill["id"] == "zendesk" and explicit_ticket_number:
        score += 6
        reasons.append("ticket ID")
    if skill["id"] == "escalation" and any(word in tokens for word in ("impact", "blocked", "production", "escalated")):
        score += 3
        reasons.append("impact signal")
    if skill["id"] == "xa-quick-slack" and any(phrase in normalized for phrase in ("escalated to", "escalating to", "draft it", "in the thread", "slack")):
        score += 20
        reasons.append("escalated Slack draft")
    return score, reasons[:5]


def search(query: str) -> list[dict]:
    results = []
    for item in load_registry():
        skill = read_skill(item)
        score, reasons = score_skill(skill, query)
        results.append({**compact_skill(skill), "score": score, "reasons": reasons})
    results.sort(key=lambda result: (-result["score"], result["name"]))
    return results


def relevant_sections(skill: dict, query: str, limit: int | None = None) -> list[dict]:
    if limit is None:
        limit = 2 if skill["id"] in {"xa-notes", "xa-quick-slack", "escalation"} else 4
    query_lower = query.lower()
    scored = []
    for section in skill["sections"]:
        haystack = f"{section['heading']} {section['text']}".lower()
        score = sum(1 for token in re.findall(r"[a-z0-9][a-z0-9'-]*", query_lower) if token in haystack)
        if section["heading"].lower() in query_lower:
            score += 4
        scored.append((score, section))
    scored.sort(key=lambda pair: (-pair[0], pair[1]["level"]))
    selected = [section for score, section in scored if score > 0][:limit]
    if not selected:
        selected = skill["sections"][:limit]
    snippet_limit = 1600 if skill["id"] in {"xa-notes", "xa-quick-slack", "escalation"} else 2200
    return [{"heading": section["heading"], "level": section["level"], "text": section["text"][:snippet_limit]} for section in selected]


def validate_contract(skill: dict, sections: list[dict]) -> dict:
    # Selected excerpts are for handoff context, not for deciding whether the
    # source skill supports its contract. A relevant excerpt can omit the
    # section that documents the required output shape.
    headings = " ".join(section["heading"].lower() for section in sections)
    all_headings = " ".join(section["heading"].lower() for section in skill["sections"])
    checks = []
    if skill["id"] == "xa-notes":
        checks = [
            {"label": "Five-field output contract", "passed": "format" in skill["contract"].lower() or "five" in skill["contract"].lower()},
            {"label": "Relevant shorthand guidance", "passed": "shorthand" in all_headings or "walkthrough" in all_headings or "call" in all_headings},
        ]
    elif skill["id"] == "escalation":
        checks = [
            {"label": "Escalation brief guidance", "passed": "escalation" in all_headings or "generate" in all_headings},
            {"label": "Impact or reproduction guidance", "passed": "impact" in all_headings or "reproduction" in all_headings},
        ]
    elif skill["id"] == "zendesk":
        checks = [
            {"label": "Retrieval workflow guidance", "passed": "lookup" in all_headings or "triage" in all_headings or "retrieval" in all_headings},
            {"label": "Drafting guidance", "passed": "reply" in skill["contract"].lower() or "draft" in all_headings},
        ]
    return {"passed": all(check["passed"] for check in checks), "checks": checks}


def build_handoff(skill: dict, query: str, sections: list[dict]) -> str:
    context = "\n\n".join(f"## {section['heading']}\n{section['text']}" for section in sections)
    fidelity_rule = ""
    presentation_rule = ""
    if skill["id"] == "escalation" and re.search(r"\b(?:draft|write|prepare)\b", query.lower()):
        presentation_rule = """\n\nDraft mode:
- Return only the concise, ready-to-send escalation draft.
- Keep the required escalation heading, severity, target team, issue, and specific ask.
- Omit impact-dimension tables, reproduction appendices, unknown-field analysis, supporting-context inventories, optional next-step questions, and meta-commentary.
- Do not fill missing facts with guesses. Omit details that were not provided.
- Do not add a callback, deadline, owner, or customer communication instruction unless the user explicitly provided it.
"""
    if skill["id"] == "xa-quick-slack":
        presentation_rule = """\n\nXA escalation Slack-draft mode:
- Follow the source skill's exact output contract: the OpsHub note first, then the `--- SLACK ---` block.
- Use the source skill's channel routing table to name the correct channel.
- Draft the Slack message only; never send it, create a Slack draft, or claim a Slack action occurred.
- Use only facts from the user request and the source skill's documented standing templates. Do not invent lookups, thread history, contacts, or outcomes.
- No preamble or explanation before the OpsHub note.
"""
    if skill["id"] == "xa-notes":
        fidelity_rule = """\n\nStrict fact-fidelity rules for XA notes:
- Use only facts explicitly stated in the user request.
- Do not invent confirmations, team reviews, safety checks, scheduling, permissions, contacts, or follow-up actions.
- If the request says something was not verified or not completed, state that plainly; do not add a proposed process.
- Keep Solution Offered limited to the actual action or information stated. If none was stated, leave it blank.
- For an unverified buyer calling to view a listing, use this exact standing solution: "Let the buyer know they need to return with a licensed agent to view the property. Access was not granted."
- Do not add trust-and-safety review or callback language unless the user explicitly mentions it.
"""
    return f"""You are handling a new, independent request using the {skill['name']} workflow.

Ignore any prior requests, notes, conclusions, or output in this agent session. Use only the request and skill context below.

Source skill: {skill['source']}
Source version: {skill['hash']}
Output contract: {skill['contract']}

User request:
{query.strip()}

Relevant skill context:
{context}

{fidelity_rule}
{presentation_rule}

Follow the source skill exactly. Use only the connected tools available in the current agent session. Do not claim a lookup or action that was not completed. Return the workflow's required output contract."""


def output_contract_ok(skill_id: str, result: str) -> bool:
    text = result.strip()
    if skill_id == "xa-notes":
        required = ["Property Address:", "Reason for Call:", "Customer Concerns:", "Solution Offered:", "Follow Up Link:"]
        return text.startswith("```") and all(label in text for label in required)
    if skill_id == "escalation":
        return text.startswith("## ESCALATION:") and "**Severity:**" in text and "**Target team:**" in text
    if skill_id == "xa-quick-slack":
        return "Property Address:" in text and "Reason for Call:" in text and "--- SLACK ---" in text
    return bool(text)


def sanitize_result(skill_id: str, query: str, result: str) -> str:
    """Remove unsupported draft embellishments without changing skill content."""
    if skill_id == "escalation" and re.search(r"\b(?:draft|write|prepare)\b", query.lower()):
        if not re.search(r"\b(?:follow[- ]?up|call back|callback|contact|reply)\b", query.lower()):
            result = re.sub(
                r"\s*(?:and\s+)?(?:call|contact|follow up with|respond to|reply to|provide an update to)\s+(?:the\s+)?(?:calling\s+)?agent[^.]*\.?",
                ".",
                result,
                flags=re.IGNORECASE,
            )
            result = re.sub(r"\s+\.", ".", result)
            result = re.sub(r"\s+and\s*\.", ".", result, flags=re.IGNORECASE)
            result = re.sub(r"(?m)^\s*-\s*\.\s*$\n?", "", result)
    return result.strip()


def execute_with_codex(prompt: str, skill_id: str) -> dict:
    global _worker
    try:
        with _worker_lock:
            if _worker is None or _worker.poll() is not None:
                _worker = subprocess.Popen(
                    ["node", str(ROOT / "agent-worker.mjs")],
                    cwd=str(ROOT), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL, text=True, bufsize=1,
                )
            connector_profiles = {
                "xa-notes": [],
                "escalation": [] if re.search(r"\b(?:draft|write|prepare)\b", prompt.lower()) else ["slack", "glean", "opshub"],
                # XA Slack drafts may need OpsHub/browser lookups for the
                # required property and customer links. This is read-only;
                # posting remains unavailable until a Slack connector exists.
                "xa-quick-slack": ["opshub", "browser-mcp", "slack"],
                "zendesk": ["glean", "browser-mcp", "opshub"],
            }
            _worker.stdin.write(json.dumps({
                "prompt": prompt,
                "connectors": connector_profiles.get(skill_id, []),
            }) + "\n")
            _worker.stdin.flush()
            line = _worker.stdout.readline()
            if not line:
                return {"status": "error", "message": "The Codex worker stopped unexpectedly."}
            return json.loads(line)
    except OSError as exc:
        return {"status": "configuration_error", "message": f"Could not start the Codex adapter: {exc}"}
    except json.JSONDecodeError:
        return {"status": "error", "message": "Codex returned an unreadable result."}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, payload: dict, status: int = 200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):  # noqa: N802
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/skills":
            self.send_json({"skills": [compact_skill(read_skill(item)) for item in load_registry()]})
            return
        if parsed.path == "/api/search":
            query = parse_qs(parsed.query).get("q", [""])[0]
            self.send_json({"query": query, "results": search(query)})
            return
        if parsed.path.startswith("/api/skills/"):
            skill_id = parsed.path.rsplit("/", 1)[-1]
            query = parse_qs(parsed.query).get("q", [""])[0]
            item = next((entry for entry in load_registry() if entry["id"] == skill_id), None)
            if not item:
                self.send_json({"error": "Unknown skill"}, 404)
                return
            skill = read_skill(item)
            payload = {**compact_skill(skill), "sections": relevant_sections(skill, query)}
            self.send_json(payload)
            return
        if parsed.path == "/api/handoff":
            skill_id = parse_qs(parsed.query).get("skill", [""])[0]
            query = parse_qs(parsed.query).get("q", [""])[0]
            item = next((entry for entry in load_registry() if entry["id"] == skill_id), None)
            if not item:
                self.send_json({"error": "Unknown skill"}, 404)
                return
            skill = read_skill(item)
            sections = relevant_sections(skill, query)
            self.send_json({
                "skill": compact_skill(skill),
                "prompt": build_handoff(skill, query, sections),
                "validation": validate_contract(skill, sections),
                "sections": sections,
            })
            return
        super().do_GET()

    def do_POST(self):  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/run":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length))
                query = str(payload.get("query", "")).strip()
                if not query:
                    self.send_json({"status": "error", "message": "Enter a request first."}, 400)
                    return
                results = search(query)
                selected = results[0]
                item = next(entry for entry in load_registry() if entry["id"] == selected["id"])
                skill = read_skill(item)
                sections = relevant_sections(skill, query)
                prompt = build_handoff(skill, query, sections)
                execution = execute_with_codex(prompt, skill["id"])
                if execution.get("status") == "finished":
                    execution["result"] = sanitize_result(skill["id"], query, execution.get("result", ""))
                if execution.get("status") == "finished" and not output_contract_ok(skill["id"], execution.get("result", "")):
                    execution = {
                        "status": "contract_error",
                        "message": f"The selected {skill['name']} workflow returned the wrong output format, so it was not shown.",
                    }
                self.send_json({**execution, "skill": skill["name"], "route": selected["id"]})
            except (ValueError, json.JSONDecodeError) as exc:
                self.send_json({"status": "error", "message": f"Invalid request: {exc}"}, 400)
            return
        if parsed.path != "/api/execute":
            self.send_json({"error": "Unknown endpoint"}, 404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length))
            prompt = str(payload.get("prompt", "")).strip()
            if not prompt:
                self.send_json({"status": "error", "message": "No handoff prompt provided."}, 400)
                return
            self.send_json(execute_with_codex(prompt, "zendesk"))
        except (ValueError, json.JSONDecodeError) as exc:
            self.send_json({"status": "error", "message": f"Invalid execution request: {exc}"}, 400)


if __name__ == "__main__":
    print(f"Skill Router running at http://127.0.0.1:{PORT}")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
