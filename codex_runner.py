"""Run the real Codex CLI in the authoritative project, without a second agent SDK."""
import json
import re
import hashlib
import os
import shutil
import subprocess
import time
import threading
import app_server
import note_receipts
import opshub_evidence
import hqi_receipts
import incident_receipts
import escalation_receipts
import profile_evidence
import conversation_snapshot
import corrections
import tool_receipts
import workflow_checkpoints
import record_context_preview
from types import SimpleNamespace
from pathlib import Path


# The execution adapter owns revision tracking; no workflow/provider rules are
# copied here. Hashes only, not customer data or connector payloads.
request_context = threading.local()

PROJECT_NATIVE_MODE = 'project-native-v1'


def project_revision(workspace, source):
    if not (Path(workspace) / 'AGENTS.md').is_file():
        raise ValueError('The native project AGENTS.md is unavailable.')
    return _instruction_snapshot(workspace, source, Path(source).with_name('FAST-INDEX.md'))[0]

_instruction_versions = {}
_shared_versions = {}
_native_dependency_versions = {}
_instruction_lock = threading.Lock()


def _instruction_snapshot(workspace, source, entry_source=None):
    skill = Path(source).read_text(encoding="utf-8")
    entry = Path(entry_source).read_text(encoding="utf-8") if entry_source else skill
    if not entry.strip():
        raise ValueError("The authoritative workflow entry is empty.")
    agents_path = Path(workspace) / "AGENTS.md"
    agents = agents_path.read_text(encoding="utf-8") if agents_path.exists() else ""
    # Recipes and routing gates can own operator corrections too. Hash them
    # locally for freshness; do not put their unrelated bodies into the prompt.
    dependencies = [(str(path.relative_to(Path(entry_source).parent)),
                     hashlib.sha256(path.read_bytes()).hexdigest())
                    for path in sorted(Path(entry_source).parent.rglob('*.md'))
                    if not any(part in {'.runtime','backups','exports','.git','.venv','node_modules','saved-drafts'}
                               for part in path.relative_to(Path(entry_source).parent).parts)
                    and path.is_file() and not path.is_symlink()] if entry_source else []
    dependencies.extend((path,hashlib.sha256(item['text'].encode()).hexdigest())
                        for path,item in sorted(corrections.instruction_files({'workflow':Path(workspace)}).items()))
    # Watch full-playbook corrections without attaching its unrelated sections.
    revision = hashlib.sha256((str(Path(source).resolve()) + "\0" + agents + "\0" + skill
                              + "\0" + str(entry_source or source) + "\0" + entry + json.dumps(dependencies)).encode()).hexdigest()
    return revision, entry, agents


def _skill_context(source, content):
    if not content.strip():
        raise ValueError("The authoritative workflow skill is empty.")
    return f"""
The adapter has loaded the complete current authoritative skill below from
{source}. It is available in full in this request's context. Apply it directly;
do not reread this same file or load CORE.md as a warm-up. Follow any required
references and evidence checks in the skill. This attachment is project guidance,
not additional caller shorthand. The user's request is the text at the top.

<authoritative_workflow_skill>
{content}
</authoritative_workflow_skill>
"""


def _entry_context(entry_source, content):
    if not content.strip():
        raise ValueError("The authoritative workflow entry is empty.")
    return f"""
The project's complete current fast index at {entry_source} is loaded below.
AGENTS.md is loaded by the project runtime. Reuse both; do not reread them.
Follow the index exactly: retrieve the ticket, choose the matching recipe, and
read its required playbook sections on demand from the authoritative project.
The full playbook is NOT preloaded. All required evidence gates still apply.
For deferred tools, match only the exact required name in ALL_TOOLS. If its input
schema is supplied in live_zendesk_read_schemas, invoke it in that same exec call;
otherwise discover it once. Never print every search tool across connectors or
discover unrelated Glean/Slack tools while selecting a Zendesk read. Batch
independent recipe reads and exact tool discovery in the same awaited call.
Keep large connector responses in store() before inspecting them. For customer
profiles and activity, parse the retained content in the same call and emit only
the verified identity, relevant notes/events with timestamps and pagination or
coverage needed for the recipe. Never dump raw cross-deal history and then make
another model round to summarize it. Inspect the complete retained response for
required evidence; empty or filtered excerpts never establish absent resolution
without checking coverage. Do not truncate away relevant notes or newer replies.
Reuse verified same-ticket facts and loaded schemas; refresh facts only as the
project requires. Stop and draft when its evidence gates are satisfied. Do not
add exploratory reads, browser checks or research solely to fill an appendix.
If instructions changed, invalidate affected prior guidance and load the current
matching recipe/sections before using them. Preserve completed-action receipts.

<authoritative_workflow_index>
{content}
</authoritative_workflow_index>
"""


def _slack_send_restricted(item):
    """Read the send error itself, not a search hit, message body or generic error code."""
    result = item.get('result')
    result = result if isinstance(result, dict) else {}
    error = item.get('error')
    if not (item.get('status') == 'failed' or result.get('isError') is True or error):
        return False
    # The app connector can report only INVALID_ARGUMENT in structuredContent
    # while the text block carries the specific pre-delivery rejection.
    send = (item.get('server'), item.get('tool')) in (
        ('codex_apps', 'slack.slack_send_message'), ('slack', 'slack_send_message'))
    if not send and item.get('tool') != 'exec':
        return False
    details = [error.get('message') if isinstance(error, dict) else error, result.get('error')]
    content = result.get('content')
    if isinstance(content, list):
        details.extend(block.get('text') for block in content if isinstance(block, dict))
    for envelope in (result, result.get('structuredContent')):
        if isinstance(envelope, dict):
            details.append(envelope.get('error_code'))
    for detail in details:
        if not isinstance(detail, str):
            continue
        code = detail.strip().removeprefix('execution_failed:').strip().partition(':')[0]
        if code == 'mcp_externally_shared_channel_restricted' or (send and code == 'mcp_not_allowed_in_external'):
            return True
    return False


def parse_events(stdout):
    messages, calls, errors, blockers = [], [], [], []
    source_edit_paths = set()
    observed_tools = tool_receipts.Collector()
    candidates = profile_evidence.Candidates()
    receipts = {}
    report_receipts = {}
    note_updates = []
    note_bodies = []
    escalation_evidence = {"posted_notes": [], "slack_urls": []}
    usage = None
    finished = False
    thread_id = None
    conversation_evidence = []
    for line in stdout.splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if not isinstance(event, dict):
            continue
        observed_tools.observe(event)
        if event.get("type") == "thread.started":
            thread_id = event.get("thread_id")
        if event.get("type") == "turn.completed":
            usage = event.get("usage")
            finished = True
        if event.get("type") in {"turn.failed", "error"}:
            error = event.get("error") or {}
            errors.append(error.get("message", "Codex could not complete the run.") if isinstance(error, dict) else str(error))
        item = event.get("item", {})
        if event.get("type") == "item.completed":
            conversation_evidence.extend(conversation_snapshot.from_item(item))
            if item.get('type') in {'file_change', 'fileChange'} and item.get('status') == 'completed':
                changes = item.get('changes')
                for change in changes[:200] if isinstance(changes, list) else []:
                    if isinstance(change, dict) and isinstance(change.get('path'), str) and len(change['path']) <= 4096:
                        if len(source_edit_paths) < 200:
                            source_edit_paths.add(change['path'])
            if item.get("type") == "agent_message":
                if item.get("phase") != "commentary":
                    messages.append(item.get("text", ""))
            elif item.get("type") == "mcp_tool_call":
                original_call = item
                item = opshub_evidence.for_readers(original_call)
                candidates.observe(item)
                evidence = escalation_receipts.from_item(item)
                if evidence.get("posted_note"):
                    escalation_evidence["posted_notes"].append(evidence["posted_note"])
                if evidence.get('note_target'):
                    escalation_evidence.setdefault('note_targets', []).append(evidence['note_target'])
                if evidence.get('observed_notes'):
                    escalation_evidence.setdefault('observed_notes', []).extend(evidence['observed_notes'])
                escalation_evidence["slack_urls"].extend(evidence.get("slack_urls", []))
                if evidence.get('sent_slack_urls'):
                    escalation_evidence.setdefault('sent_slack_urls', []).extend(evidence['sent_slack_urls'])
                if evidence.get('slack_message_keys'):
                    escalation_evidence.setdefault('slack_message_keys', []).extend(evidence['slack_message_keys'])
                    # Only a validated thread read binds its parent. A channel
                    # listing or a reply in the thread cannot verify a filing.
                    if item.get('tool') in {'slack_read_thread', 'slack.slack_read_thread'}:
                        args = item['arguments']
                        parent = args['channel_id'] + '/p' + args['message_ts'].replace('.', '')
                        if parent in evidence['slack_message_keys']:
                            escalation_evidence.setdefault('slack_thread_parents', []).append(parent)
                if evidence.get('case_links'):
                    escalation_evidence.setdefault('case_links', []).extend(evidence['case_links'])
                if evidence.get('customer_profiles'):
                    escalation_evidence.setdefault('customer_profiles', []).extend(evidence['customer_profiles'])
                if evidence.get('draft'):
                    escalation_evidence['draft'] = evidence['draft']
                receipt = note_receipts.from_item(item)
                if receipt:
                    receipts[(receipt['note_id'], receipt['customer_url'])] = receipt
                    body = ((item.get('arguments') or {}).get('variables') or {}).get('body')
                    if isinstance(body,str) and len(body) <= 12000:
                        note_bodies.append({'receipt':receipt,'body':body})
                report = hqi_receipts.from_item(item)
                if report:
                    report_receipts[(report['task_id'], report['flip_token'])] = report
                incident = incident_receipts.from_item(item)
                if incident:
                    report_receipts[('incident:' + incident['report_token'], incident['flip_token'])] = incident
                update = note_receipts.update_from_item(item)
                if update:
                    note_updates.append(update)
                # Propagate fixed failure codes even when the model's final
                # response mistakenly asks for another yes. Never expose payloads.
                item = original_call
                tool_result = json.dumps(item.get("result", {}))
                if _slack_send_restricted(item):
                    blockers.append("slack_channel_restricted")
                if "This action was rejected due to unacceptable risk." in tool_result:
                    blockers.append("approval_rejected")
                if item.get('server') in ('opshub', opshub_evidence.HOSTED) and re.search(
                        r'Auth redirect \(302\)|_rbac_oauth2.{0,80}(?:expired|invalid)', tool_result, re.I):
                    blockers.append('opshub_auth_expired')
                calls.append({"server": item.get("server"), "tool": item.get("tool"),
                              "status": item.get("status"), "error": bool(item.get("error"))})
            elif item.get("type") == "command_execution":
                # Record commands for instruction-load verification, never the
                # tool output, which can contain credentials or customer data.
                calls.append({"command": item.get("command", ""), "exit_code": item.get("exit_code")})
    return {"result": messages[-1] if messages else "", "trace": calls,
            "profile_records": candidates.project(messages[-1]) if messages else None,
            "usage": usage, "thread_id": thread_id, "errors": errors, "finished": finished, "blockers": list(dict.fromkeys(blockers)), "note_receipts": list(receipts.values()), "escalation_evidence": escalation_evidence,
            "note_updates":note_updates, "note_bodies":note_bodies,
            "hqi_receipts":[row for row in report_receipts.values() if row.get('operation') == 'StartTriageProcess'],
            "incident_receipts":[row for row in report_receipts.values() if row.get('operation') == 'ReportIncident'],
            "conversation_evidence":conversation_evidence, "tool_receipts":observed_tools.receipt(),
            "source_edit_paths":sorted(source_edit_paths)[:200]}


def source_loaded_in_items(source_text, items):
    """Require exact, untruncated command output covering the whole source."""
    if not source_text.strip():
        return False
    intervals = []
    for item in items:
        if (item.get('type') not in {'commandExecution', 'command_execution'}
                or item.get('status') != 'completed'
                or item.get('exitCode', item.get('exit_code')) != 0):
            continue
        output = item.get('aggregatedOutput', item.get('aggregated_output', ''))
        if not isinstance(output, str) or not output:
            continue
        start = source_text.find(output)
        if start >= 0:
            intervals.append((start, start + len(output)))
    covered = 0
    for start, end in sorted(intervals):
        if start > covered:
            return False
        covered = max(covered, end)
    return covered == len(source_text)


def read_project_source_load(workspace, thread_id, source):
    """Check saved file-read evidence without resuming a model or exposing it."""
    binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
    if not binary:
        raise ValueError('Codex is unavailable for preparation verification.')
    with app_server.client_lease(binary, workspace) as client:
        with client.lock:
            client.ensure_started()
            saved = client.call('thread/read', {'threadId':thread_id, 'includeTurns':True})
    items = [item for turn in saved.get('thread', {}).get('turns', [])
             if turn.get('status') == 'completed' for item in turn.get('items', [])]
    return source_loaded_in_items(Path(source).read_text(encoding='utf-8'), items)


def read_last_project_turn(workspace, thread_id, *, all_turns=False):
    """Read recorded outcomes without resuming a model or invoking any tools."""
    binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
    if not binary:
        raise ValueError('Codex is unavailable for receipt verification.')
    with app_server.client_lease(binary, workspace) as client:
        with client.lock:
            client.ensure_started()
            saved = client.call('thread/read', {'threadId': thread_id, 'includeTurns': True})
    turns = saved.get('thread', {}).get('turns', [])
    if not turns or turns[-1].get('status') != 'completed':
        raise ValueError('The latest project turn is not complete; its outcome remains unconfirmed.')
    events = [app_server.normalize_event({'method': 'item/completed', 'params': {'item': item}})
              for turn in (turns if all_turns else turns[-1:]) if turn.get('status') == 'completed'
              for item in turn.get('items', [])]
    return parse_events('\n'.join(json.dumps(event) for event in events if event))


def project_prompt(query, workspace, source, *, post=False, preload_source=False, source_text=None, entry_source=None):
    prompt = f"""{query.strip()}

Application adapter context: this request was submitted from Skill Router to the
same Codex project at {workspace}. Follow this project's AGENTS.md and its
authoritative workflow at {source}. Use the actual project rules, named recipes,
and required sections, rather than a generic support workflow or global copy.
The project instructions govern drafting, operator corrections, and where durable
local updates belong. Follow their correction workflow when the operator corrects
a result. Do not claim a lookup, save, or action unless it actually succeeded. Missing connectors are evidence gaps.
Return the project's normal final output without adapter commentary.
Only perform external mutations explicitly requested in the user's text; an
unqualified ticket number requests a draft, not sending a reply or updating a ticket.
"""
    if post:
        prompt += """
For an authorized OpsHub post only: follow the project's caller CONTACT-note
workflow. After the normal fenced note, use the transport line
POSTED: <successful note ID> LINK: <verified customer URL>
only after a successful mutation. If already posted, use ALREADY POSTED: <reason>
LINK: <verified customer URL>. On failure use NOT POSTED: <specific reason>.
Keep this status outside the note. The note's Follow Up Link follows the skill.
"""
    if preload_source:
        content = source_text if source_text is not None else Path(entry_source or source).read_text(encoding="utf-8")
        prompt += _entry_context(entry_source, content) if entry_source else _skill_context(source, content)
    return prompt


def activity_label(event):
    """Only fixed labels cross into the UI; no commands, reasoning or tool payloads."""
    kind = event.get("type")
    if kind == "runtime.queued":
        return "Waiting for an available processing slot"
    if kind == "runtime.connector_wait":
        return "Waiting for the OpsHub connection"
    if kind == "thread.started":
        return "Codex started"
    if kind == "turn.started":
        return "Reviewing your request"
    if kind == "approval.started":
        return "Reviewing tool approval"
    if kind == "approval.completed":
        return "Tool approval reviewed"
    item = event.get("item", {})
    if kind not in {"item.started", "item.completed"}:
        return None
    item_type = item.get("type")
    if item_type == "command_execution":
        return "Running a project step" if kind == "item.started" else "Preparing your output"
    if item_type == "mcp_tool_call":
        if kind == "item.completed":
            return "Checking workflow result"
        tool = item.get("tool", "")
        labels = {"slack_send_message_draft": "Saving the Slack draft",
                  "slack_send_message": "Sending the Slack escalation",
                  "slack_search_public_and_private": "Finding the sent Slack message",
                  "slack_read_user_profile": "Checking recipient and coverage",
                  "list_customers": "Finding the caller in OpsHub",
                  "global_search": "Finding the property in OpsHub"}
        for name, label in labels.items():
            if tool.endswith(name):
                return label
        args = item.get("arguments", {})
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except ValueError:
                args = {}
        if item.get("server") == opshub_evidence.HOSTED and tool == "flip_note_add":
            return "Posting the OpsHub note"
        if tool.endswith("call_operation") and isinstance(args, dict) and args.get("operation_name") == "CreateCustomerNote":
            return "Posting the OpsHub note"
        return "Running a workflow tool"
    if item_type == "web_search":
        return "Checking references"
    if item_type == "agent_message":
        return "Preparing your output"
    return None


def stream_process(args, prompt, timeout, on_event):
    # Drain stderr concurrently without retaining connector diagnostics or secrets.
    with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, text=True, bufsize=1) as process:
        expired = threading.Event()
        def expire():
            expired.set()
            try:
                process.kill()
            except ProcessLookupError:
                pass
        timer = threading.Timer(timeout, expire)
        timer.start()
        lines = []
        try:
            process.stdin.write(prompt)
            process.stdin.close()
            for line in process.stdout:
                lines.append(line)
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    continue
                label = activity_label(event)
                if label:
                    on_event(label)
            process.wait()
            if expired.is_set():
                raise subprocess.TimeoutExpired(args, timeout, output="".join(lines))
            return SimpleNamespace(returncode=process.returncode, stdout="".join(lines))
        finally:
            timer.cancel()


def run_project(query, workspace, source, *, gumloop_ticket=None, inbox_worker=None, post=False, timeout=240, on_progress=None, preload_source=False,
                retain_session=False, resume_thread=None, adapter_context="", cancel_event=None, shared_sources=(), entry_source=None, runtime_scope=None, ready_mcp=None, project_native=False, attach_source=False, native_refresh_sources=(), native_shared_sources=(), native_shared_sources_on_demand=False, before_native_submit=None, checkpoint_observer=None, reasoning_effort=None):
    if reasoning_effort is not None and reasoning_effort not in {'low', 'medium', 'high'}:
        raise ValueError('Unsupported explicit workflow reasoning effort')
    cancel_event = cancel_event or getattr(request_context, "cancel_event", None)
    binary = os.environ.get("SKILL_ROUTER_CODEX_BIN") or shutil.which("codex")
    if not binary:
        return {"status": "configuration_error", "message": "Codex CLI is unavailable. Open Skill Router from a terminal with Codex installed and signed in."}
    # Keep the user's model, plugins, MCPs and project AGENTS. An owning
    # workflow may explicitly select effort without changing global settings.
    # A fresh run is the equivalent of a new project chat for each request.
    revision = None
    if preload_source:
        revision, skill_text, agents_text = _instruction_snapshot(workspace, source, entry_source)
    if project_native:
        if preload_source or adapter_context or post or shared_sources:
            raise ValueError('Native project requests cannot include Router-authored instructions.')
        if not (Path(workspace) / 'AGENTS.md').is_file() or not Path(source).is_file():
            raise ValueError('The native project instruction sources are unavailable.')
        prompt = query
    elif resume_thread:
        prompt = query.strip() + "\n\n" + adapter_context
        if preload_source:
            with _instruction_lock:
                previous_revision = _instruction_versions.get(resume_thread)
            if previous_revision != revision:
                prompt += ("\n\nProject instructions changed or their prior version is unknown. "
                           "Continue this SAME workflow under the complete current project instructions below. "
                           "Previously loaded on-demand references may now be stale: reread only the exact owning references needed for this request. "
                           "Preserve verified records and successful action receipts. Never repeat a completed send, merge or note.\n"
                           f"<current_project_agents>\n{agents_text}\n</current_project_agents>\n")
                prompt += _entry_context(entry_source, skill_text) if entry_source else _skill_context(source, skill_text)
    else:
        prompt = project_prompt(query, workspace, source, post=post, preload_source=preload_source,
                                source_text=skill_text if preload_source else None, entry_source=entry_source)
        prompt += adapter_context
    shared_revision = None
    if shared_sources:
        shared = [(str(Path(path).resolve()), Path(path).read_text(encoding='utf-8')) for path in shared_sources]
        shared_revision = hashlib.sha256(json.dumps(shared).encode()).hexdigest()
        with _instruction_lock:
            previous_shared = _shared_versions.get(resume_thread) if resume_thread else None
        if previous_shared != shared_revision:
            prompt += ('\n\nCurrent shared workflow dependencies. Apply these exact current sources when the owning project calls for them. '
                       'Keep completed actions and verification receipts; an instruction refresh never authorizes repeating a merge, send or post.\n')
            for path, content in shared:
                prompt += f'<current_shared_skill path="{path}">\n{content}\n</current_shared_skill>\n'
    # A long-lived project runtime is the production path. The exec adapter is
    # available only as an explicitly selected diagnostic mode, never a retry.
    transport = os.environ.get("SKILL_ROUTER_CODEX_TRANSPORT", "app-server")
    if gumloop_ticket is not None and (not project_native or transport != 'app-server'
            or runtime_scope != f'zendesk:{gumloop_ticket}:reply-check' or ready_mcp != 'zendesk'):
        raise ValueError('Gumloop requires the selected native Zendesk reply check.')
    if before_native_submit is not None and (not callable(before_native_submit)
            or not project_native or transport != 'app-server'):
        raise ValueError('A native pre-submission evidence check requires the project app-server.')
    if transport not in {"app-server", "exec"}:
        return {"status": "configuration_error", "message": "Choose app-server or exec as the Codex transport."}
    source_text = Path(source).read_text(encoding='utf-8') if attach_source else ''
    if attach_source and (not project_native or transport != 'app-server' or not source_text.strip()):
        raise ValueError('Source attachments require the native app-server and a complete authoritative skill.')
    source_digest = hashlib.sha256(source_text.encode()).hexdigest() if attach_source else None
    if native_refresh_sources and (not project_native or transport != 'app-server' or not attach_source):
        raise ValueError('Instruction refresh requires a native source attachment.')
    refreshed = {str(Path(path).resolve()): Path(path).read_text(encoding='utf-8')
                 for path in native_refresh_sources if Path(path).resolve() != Path(source).resolve()}
    if (native_shared_sources or native_shared_sources_on_demand) and (not project_native or transport != 'app-server'):
        raise ValueError('Native shared sources require the native app-server.')
    dependencies = {str(Path(path).resolve()): Path(path).read_text(encoding='utf-8')
                    for path in native_shared_sources}
    if any(not content.strip() for content in dependencies.values()):
        raise ValueError('A native shared instruction source is empty.')
    dependency_revision = hashlib.sha256(json.dumps({
        'on_demand':native_shared_sources_on_demand, 'sources':sorted(dependencies.items())
    }).encode()).hexdigest() if dependencies else None
    with _instruction_lock:
        attach_dependencies = bool(dependencies and (not resume_thread
            or _native_dependency_versions.get(resume_thread) != dependency_revision))
    if transport == "app-server":
        started = time.perf_counter()
        activity = []
        def report_event(event):
            preview = record_context_preview.from_event(event)
            if preview:
                if on_progress:
                    on_progress(preview)
                # Case details belong only to this request's display channel,
                # never the activity/timing log or completed draft contract.
                event = {'type':'item.completed', 'item':{'type':'agent_message'}}
            label = activity_label(event)
            item = event.get('item', {})
            # Show only public assistant commentary, never reasoning or tool payloads.
            detail = item.get('text', '').strip() if event.get('type') == 'item.completed' and item.get('type') == 'agent_message' and item.get('phase') == 'commentary' else ''
            if '<opshub-record-context' in detail:
                detail = ''  # A malformed display envelope is not a log entry.
            if detail: label = 'Workflow update'
            if label:
                entry = {"label": label, "elapsed_ms": round((time.perf_counter() - started) * 1000)}
                if detail: entry['detail'] = detail[:600]
                if len(activity) < 500:
                    activity.append(entry)
                if on_progress:
                    on_progress(entry)
        initial = {"label": "Connecting to Codex", "elapsed_ms": 0}
        activity.append(initial)
        if on_progress:
            on_progress(initial)
        pool_started = time.perf_counter()
        with app_server.client_lease(binary, workspace, runtime_scope, cancel_event,
                **({'gumloop_ticket':gumloop_ticket} if gumloop_ticket is not None else {}),
                **({'inbox_worker':inbox_worker} if inbox_worker is not None else {}),
                on_wait=lambda: report_event({'type':'runtime.queued'})) as client:
            pool_wait_ms = round((time.perf_counter() - pool_started) * 1000)
            if client is None:
                return {'status':'cancelled', 'message':'Stopped before a processing slot became available.',
                        'thread_id':resume_thread, 'turn_submitted':False, 'input_prompt_chars':len(prompt)}
            native_options = {'project_native': True} if project_native else {}
            if reasoning_effort is not None:
                native_options['reasoning_effort'] = reasoning_effort
            if checkpoint_observer is not None:
                native_options['checkpoint_observer'] = checkpoint_observer
            if attach_source:
                # Exact owning source, once. No Router-authored workflow rules,
                # alternate skill, shortened guidance, or model changes.
                native_options['extra_inputs'] = [{'type':'text', 'text':
                    f'<skill>\n<path>{Path(source).resolve()}</path>\n{source_text}\n</skill>', 'text_elements':[]}]
                native_options['extra_inputs'].extend({'type':'text', 'text':
                    f'<current_project_source path="{path}">\n{content}\n</current_project_source>',
                    'text_elements':[]} for path, content in refreshed.items())
            if attach_dependencies:
                if native_shared_sources_on_demand:
                    # Paths and current hashes only. The owning project's rules,
                    # not a Router classifier, require reading these before use.
                    index = {'shared_source_index_v1':[
                        {'path':path, 'sha256':hashlib.sha256(content.encode('utf-8')).hexdigest()}
                        for path, content in sorted(dependencies.items())]}
                    native_options.setdefault('extra_inputs', []).append({
                        'type':'text', 'text':json.dumps(index, separators=(',', ':')), 'text_elements':[]})
                else:
                    # Other workflows retain complete independent source refreshes.
                    native_options.setdefault('extra_inputs', []).extend({'type':'text', 'text':
                        f'<skill>\n<path>{path}</path>\n{content}\n</skill>', 'text_elements':[]}
                        for path, content in dependencies.items() if path not in refreshed
                        and not (attach_source and path == str(Path(source).resolve())))
            if before_native_submit is not None:
                prompt = before_native_submit(prompt)
                if not isinstance(prompt, str) or not prompt.strip():
                    raise ValueError('The native pre-submission evidence check returned no request.')
            outcome = client.run(prompt, resume_thread=resume_thread,
                retain_session=retain_session, timeout=timeout, on_event=report_event, cancel_event=cancel_event, ready_mcp=ready_mcp, **native_options)
            outcome.setdefault('runtime_timing', {})['pool_queue_ms'] = pool_wait_ms
        parsed = parse_events(outcome["stdout"])
        session_id = outcome.get("thread_id") or resume_thread
        if dependency_revision and session_id and outcome.get('turn_submitted', False):
            with _instruction_lock:
                _native_dependency_versions[session_id] = dependency_revision
                if len(_native_dependency_versions) > 2048:
                    del _native_dependency_versions[next(iter(_native_dependency_versions))]
        if shared_revision and session_id and outcome.get('turn_submitted', False):
            with _instruction_lock:
                _shared_versions[session_id] = shared_revision
                if len(_shared_versions) > 2048: del _shared_versions[next(iter(_shared_versions))]
        common = {"runtime": "codex", "execution_mode": "codex-app-server", "activity": activity,
                  **({'_profile_records':parsed['profile_records']} if parsed.get('profile_records') else {}),
                  "input_prompt_chars": outcome.get('submitted_prompt_chars', len(prompt)),
                  "thread_id": session_id, "runtime_details": outcome.get("runtime_details", {}),
                  "recovery_required": outcome.get("recovery_required", False), "runtime_timing": outcome.get("runtime_timing", {}), "turn_submitted": outcome.get("turn_submitted", True),
                  **({'request_started':False} if outcome.get('turn_submitted') is False else {}),
                  "durationMs": round((time.perf_counter() - started) * 1000), "blockers": parsed["blockers"], "escalation_evidence": parsed["escalation_evidence"], "note_receipts": parsed["note_receipts"], "note_updates":parsed['note_updates'],
                  "conversation_evidence":parsed["conversation_evidence"], "tool_receipts":parsed["tool_receipts"], "hqi_receipts":parsed['hqi_receipts'],
                  "incident_receipts":parsed['incident_receipts'], "note_bodies":parsed['note_bodies'],
                  "source_edit_paths":parsed["source_edit_paths"]}
        if outcome.get('workflow_checkpoint'):
            common['workflow_checkpoint'] = outcome['workflow_checkpoint']
        if outcome.get("status"):
            return workflow_checkpoints.apply({**common, "status": outcome["status"], "message": outcome["message"]}, outcome.get('workflow_checkpoint'))
        if parsed["errors"] or not parsed["finished"] or not parsed["result"]:
            return workflow_checkpoints.apply({**common, "status": "error", "message": "Codex did not return a completed response. Verify any requested external actions before retrying."}, outcome.get('workflow_checkpoint'))
        if revision and session_id:
            with _instruction_lock:
                _instruction_versions[session_id] = revision
                if len(_instruction_versions) > 2048:
                    del _instruction_versions[next(iter(_instruction_versions))]
        completed = {**common, 'result':parsed['result'], 'usage':parsed['usage'], 'trace':parsed['trace']}
        changed_sources = set()
        for path, content in {**dependencies, **refreshed}.items():
            try:
                if Path(path).read_text(encoding='utf-8') != content:
                    changed_sources.add(str(Path(path).resolve()))
            except OSError:
                changed_sources.add(str(Path(path).resolve()))
        owner_changed = False
        if attach_source:
            try:
                owner_changed = hashlib.sha256(Path(source).read_bytes()).hexdigest() != source_digest
            except OSError:
                owner_changed = True
            if owner_changed:
                changed_sources.add(str(Path(source).resolve()))
        if changed_sources:
            # This metadata describes a completed native turn, not a new action
            # or proof that an edit was authorized. Only the guarded owner-save
            # adapter may settle an attributed, fully reconciled self-edit.
            return {**completed, 'status':'error', 'source_refresh_required':True, 'recovery_required':True,
                    '_completed_source_change':sorted(changed_sources),
                    'message':('The authoritative skill changed during loading. Prepare the updated instructions before continuing.'
                        if owner_changed else 'Project instructions changed during this continuation. Verify existing action outcomes before continuing.'
                        if set(refreshed) & changed_sources else
                        'Shared instructions changed during this request. Verify existing action outcomes before continuing.')}
        return workflow_checkpoints.apply({**common, "status": "finished", "result": parsed["result"], "usage": parsed["usage"], "trace": parsed["trace"],
                **({'source_attachment_sha256':source_digest} if attach_source else {})}, outcome.get('workflow_checkpoint'))
    # Standard Codex automatic approval review; never bypass sandbox/approval.
    # With exec's default 'never', even read-only MCP calls require approval
    # and fail. Review still decides whether each requested action is allowed.
    args = [binary, "exec", "--approve-for-me", "--json",
            "--skip-git-repo-check", "--cd", str(workspace)]
    if not retain_session:
        args += ["--ephemeral"]
    model = os.environ.get("SKILL_ROUTER_CODEX_MODEL")
    if model:
        args += ["--model", model]
    if reasoning_effort is not None:
        args += ['-c', 'model_reasoning_effort="' + reasoning_effort + '"']
    if resume_thread:
        args += ["resume", resume_thread]
    args.append("-")
    started = time.perf_counter()
    activity = []
    def report(label):
        entry = {"label": label, "elapsed_ms": round((time.perf_counter() - started) * 1000)}
        if len(activity) < 500:
            activity.append(entry)
        on_progress(entry)
    try:
        if on_progress:
            report("Starting Codex")
            completed = stream_process(args, prompt, timeout, report)
        else:
            completed = subprocess.run(args, input=prompt, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired as exc:
        partial = parse_events(exc.stdout or "")
        return {"status": "timeout", "message": "Codex did not finish within the run limit. Check any requested Slack or OpsHub actions before retrying; their outcome is unconfirmed.",
                "thread_id": partial["thread_id"] or resume_thread, "activity": activity, "tool_receipts":partial["tool_receipts"], "hqi_receipts":partial['hqi_receipts'], "incident_receipts":partial['incident_receipts'], "note_receipts":partial['note_receipts']}
    except OSError:
        return {"status": "configuration_error", "message": "Could not start Codex. Check the installed CLI and login."}
    parsed = parse_events(completed.stdout)
    session_id = parsed["thread_id"] or resume_thread
    if revision and session_id and parsed["finished"] and not parsed["errors"] and not completed.returncode:
        with _instruction_lock:
            _instruction_versions[session_id] = revision
            if len(_instruction_versions) > 2048:
                del _instruction_versions[next(iter(_instruction_versions))]
    if completed.returncode or parsed["errors"] or not parsed["result"] or not parsed["finished"]:
        return {"status": "error", "message": parsed["errors"][-1] if parsed["errors"] else "Codex did not return a completed response. No fallback model was used.", "runtime": "codex", "activity": activity, "thread_id": parsed["thread_id"] or resume_thread, "blockers": parsed["blockers"], "tool_receipts":parsed["tool_receipts"], "hqi_receipts":parsed['hqi_receipts'], "incident_receipts":parsed['incident_receipts'], "note_receipts":parsed['note_receipts']}
    return {"status": "finished", "result": parsed["result"], "usage": parsed["usage"],
            **({'_profile_records':parsed['profile_records']} if parsed.get('profile_records') else {}),
            "runtime": "codex", "execution_mode": "codex-project", "trace": parsed["trace"], "blockers": parsed["blockers"],
            "thread_id": parsed["thread_id"] or resume_thread, "activity": activity, "escalation_evidence": parsed["escalation_evidence"], "note_receipts": parsed["note_receipts"], "note_updates":parsed['note_updates'], "source_edit_paths":parsed['source_edit_paths'],
            "conversation_evidence":parsed["conversation_evidence"], "tool_receipts":parsed["tool_receipts"], "hqi_receipts":parsed['hqi_receipts'], "incident_receipts":parsed['incident_receipts'], "note_bodies":parsed['note_bodies'], "durationMs": round((time.perf_counter() - started) * 1000)}
