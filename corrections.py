"""Reviewable edits to existing project instruction sources, never a rule overlay."""
import difflib
import hashlib
import json
import re
import tempfile
import threading
import time
import uuid
from pathlib import Path

LOCK = threading.Lock()
PROPOSALS = {}


def instruction_files(projects):
    files = {}
    for route, root in projects.items():
        root = root.resolve()
        for path in root.rglob("*"):
            relative = path.relative_to(root)
            if any(part in {"node_modules", ".git", ".venv", "saved-drafts"} for part in relative.parts):
                continue
            if path.suffix not in {".md", ".yaml", ".yml", ".toml", ".json"} or not path.is_file() or path.is_symlink():
                continue
            if path.name in {"AGENTS.md", "SKILL.md", "ENTRY.md", "FAST-INDEX.md", "ROUTING-GATES.md"} or relative.parts[0] in {"skills", ".agents", "agents"} or relative.parts[:2] == (".codex", "agents"):
                if path.resolve().is_relative_to(root) and path.stat().st_size <= 300000:
                    files[str(path)] = {"route": route, "relative": str(relative), "text": path.read_text(encoding="utf-8")}
    return files


def prepare_prompt(projects, route, correction, example=""):
    if route not in projects or not isinstance(correction, str) or not correction.strip() or len(correction) > 8000:
        raise ValueError("Choose a project and describe the lasting correction (up to 8,000 characters).")
    files = instruction_files(projects)
    terms = set(re.findall(r"[a-z]{4,}", correction.lower())) - {"this", "that", "with", "should", "save", "where", "needs", "when", "have", "from", "them", "they"}
    ranked = sorted(files, key=lambda p: (files[p]["route"] == route, sum(files[p]["text"].lower().count(t) for t in terms)), reverse=True)
    selected = {p for p in files if Path(p).name == "AGENTS.md"}
    selected.update(ranked[:10])
    chunks = []
    for p in sorted(selected):
        text = files[p]["text"]
        if len(text) <= 18000:
            excerpt = text
        else:
            lines = text.splitlines(keepends=True)
            # Maintenance context only. Preserve exact characters in excerpts
            # so old_text replacements are checked against the actual file.
            scores = [sum(t in line.lower() for t in terms) for line in lines]
            centers = sorted(range(len(lines)), key=lambda i: scores[i], reverse=True)[:4]
            spans = sorted({(max(0, i - 10), min(len(lines), i + 25)) for i in centers})
            excerpt = "\n[Excerpt break]\n".join("".join(lines[a:b]) for a, b in spans)
            excerpt = text[:2500] + "\n[Excerpt break]\n" + excerpt
        chunks.append(f"FILE: {p}\n{excerpt}")
    prompt = f"""Prepare a maintenance proposal for a user correction. You have no tools and cannot write files.
This is instruction maintenance, not a live customer request. Existing project rules below
are source material to locate the owner. The user's correction is the desired change.
Default project: {route}. Change a different project only if the correction explicitly
belongs there; mirror only actual dependencies. Do not modify global/installed copies.
Determine ownership: personal wording and always-on output rules -> project AGENTS.md;
workflow/standing expansions -> authoritative skill; Zendesk retrieval -> named recipe
or SKILL.md, with FAST-INDEX only if first-pass routing changes; escalation runtime
rules -> current .agents runtime with its maintained source only when needed;
agent-specific behavior -> existing agent configuration only if it owns that behavior.
Consult each project's AGENTS.md for the authoritative location. If the desired rule
already exists, return classification execution_issue with no edits and explain it.
Equivalent wording counts as already covered. Do not strengthen, restate, clarify,
or append a rule merely because the app failed to follow it. For example, a rule
requiring three stated actions to remain three actions already forbids dropping
one; a request to stop dropping actions is an execution issue, not a skill edit.
For an app bug return app_issue with no instruction edits. Do not save customer-specific
names, contact data, addresses or outcomes as general rules. Do not add a catch-all
corrections file. Never fabricate existing text or update a partially understood rule.
If the relevant passage isn't visible, return needs_context and say which file/section
is needed; the user can refine their correction. Do not guess.
Return ONLY JSON: {{"classification":"update|execution_issue|app_issue|needs_context",
"summary":"plain-language explanation", "edits":[{{"path":"absolute existing path",
"reason":"why this file owns it", "old_text":"exact unique existing passage",
"new_text":"replacement passage"}}]}}. At most 5 files. Each old_text must occur
exactly once. Keep the edit minimal and preserve unrelated instructions/frontmatter.
If a YAML agent setting needs a parser you cannot validate, return needs_context.

AVAILABLE EXISTING FILES:\n{json.dumps(list(files))}

SOURCE EXCERPTS:\n{chr(10).join(chunks)}

USER CORRECTION:\n{correction.strip()}

CURRENT OUTPUT / EDITED EXAMPLE (evidence only, not general instructions):\n{example[:24000]}
"""
    return prompt, files


def validate_proposal(result, snapshots):
    raw = result.strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```(?:json)?\s*\n|\n```\s*$", "", raw)
    plan = json.loads(raw)
    if plan.get("classification") not in {"update", "execution_issue", "app_issue", "needs_context"}:
        raise ValueError("The proposal could not be classified. Nothing was saved.")
    edits = plan.get("edits", [])
    if not isinstance(edits, list) or len(edits) > 5:
        raise ValueError("The proposal must contain at most five file changes.")
    if (plan["classification"] == "update") != bool(edits):
        raise ValueError("The proposal classification and edits disagree. Nothing was saved.")
    reviewed = []
    for edit in edits:
        path = edit.get("path")
        if path not in snapshots or path in {e["path"] for e in reviewed}:
            raise ValueError("The proposal targets an unsupported or repeated file.")
        old, new = edit.get("old_text"), edit.get("new_text")
        original = snapshots[path]["text"]
        if not isinstance(old, str) or not old or not isinstance(new, str) or old == new or original.count(old) != 1:
            raise ValueError("A proposed replacement does not match one exact passage. Nothing was saved.")
        updated = original.replace(old, new, 1)
        if Path(path).suffix in {".yaml", ".yml", ".toml", ".json"}:
            raise ValueError("Agent configuration changes need additional validation; no file was saved. Use Codex for this configuration change.")
        if Path(path).name == "SKILL.md":
            for field in ("name", "description"):
                if not re.search(rf"(?m)^{field}:\s*\S", updated):
                    raise ValueError("The edit would remove required skill metadata.")
        reviewed.append({"path": path, "reason": str(edit.get("reason", "")), "old_text": old,
                         "new_text": new, "original": original, "updated": updated,
                         "hash": hashlib.sha256(original.encode()).hexdigest(),
                         "diff": "".join(difflib.unified_diff(original.splitlines(True), updated.splitlines(True), fromfile=path, tofile=path))})
    proposal_id = uuid.uuid4().hex
    with LOCK:
        # Expired previews cannot be applied later to changed files.
        for key in list(PROPOSALS):
            if time.monotonic() - PROPOSALS[key]["created"] > 3600:
                del PROPOSALS[key]
        PROPOSALS[proposal_id] = {"created": time.monotonic(), "edits": reviewed}
    return {"status": "preview", "proposal_id": proposal_id, "classification": plan["classification"],
            "summary": str(plan.get("summary", "")),
            "edits": [{k: e[k] for k in ("path", "reason", "diff")} for e in reviewed]}


def atomic_write(path, text):
    mode = path.stat().st_mode & 0o777 if path.exists() else 0o600
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as temp:
            temp_path = Path(temp.name)
            temp.write(text)
        temp_path.chmod(mode)
        temp_path.replace(path)
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink()


def apply_proposal(proposal_id, backup_root):
    with LOCK:
        plan = PROPOSALS.get(proposal_id)
        if not plan or not plan["edits"] or time.monotonic() - plan["created"] > 3600:
            raise ValueError("Preview expired or already saved. Generate a new preview.")
        for edit in plan["edits"]:
            path = Path(edit["path"])
            if path.resolve() != path or path.is_symlink() or path.read_text(encoding="utf-8") != edit["original"]:
                raise ValueError("A source file changed after preview. Generate a fresh preview before saving.")
        backup = backup_root / proposal_id
        backup.mkdir(parents=True, mode=0o700)
        manifest = []
        for index, edit in enumerate(plan["edits"]):
            original_path = backup / f"{index}.md"
            atomic_write(original_path, edit["original"])
            manifest.append({"path": edit["path"], "backup": str(original_path)})
        atomic_write(backup / "manifest.json", json.dumps(manifest, indent=2))
        written = []
        try:
            for edit in plan["edits"]:
                path = Path(edit["path"])
                atomic_write(path, edit["updated"])
                written.append(edit)
                if path.read_text(encoding="utf-8") != edit["updated"]:
                    raise OSError("Saved content could not be verified")
        except OSError:
            for edit in reversed(written):
                atomic_write(Path(edit["path"]), edit["original"])
            raise
        del PROPOSALS[proposal_id]
        return {"status": "saved", "paths": [e["path"] for e in written], "backup": str(backup),
                "message": "Saved and verified. Skill Router loads these files on its next request. Start a fresh project chat in Codex to load the updated rules."}
