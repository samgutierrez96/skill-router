"""App authorization and continuation for one escalation at a time.

Business rules remain in the Escalations project. The execution adapter retains
verified records and mutation receipts across questions / draft -> post turns.
Only opaque workflow IDs cross from the browser into the session lookup.
"""
import os
from pathlib import Path
import copy
import json
import re
import threading
import time
import uuid


def choose_mode(query, requested="draft"):
    text = re.sub(r"\s+", " ", query.lower()).strip()
    if re.search(r"\b(?:do not|don['’]t|never)\s+(?:post|escalate)\b|\bdraft only\b", text):
        return "draft"
    if re.search(r"\b(?:already (?:sent|posted)|i sent|slack (?:is )?(?:sent|posted))\b", text):
        return "post_note"
    no_send = bool(re.search(r"\b(?:do not|don['’]t|never)\s+send\b", text))
    explicit_send = bool(re.search(r"\bsend (?:it|(?:the|this) (?:slack )?(?:message|draft|escalation)|and post)\b", text))
    # A compound send-then-post instruction is one ordered action. The word
    # "post" does not imply Slack was already sent when sending is requested.
    if explicit_send and not no_send:
        return "send_and_post"
    if re.search(r"\bdraft\b", text):
        return "draft"
    if re.search(r"\bpost it (?:after|afterwards|once|when)\b", text):
        return requested if requested in {"draft", "send_and_post"} else "draft"
    if re.search(r"\bpost (?:it|the (?:ops\s*hub )?note|(?:the )?ops\s*hub note)\b|^post[.! ]*$", text):
        return "post_note"
    if no_send:
        return "draft"
    return requested if requested in {"draft", "send_and_post"} else "draft"


def execution_request(query, mode):
    action = {
        "verify": "READ ONLY: verify this retained escalation's existing Admin merge, saved contact lists, Slack and OpsHub note state. Do not merge, edit, send, post or create drafts. Report verified completed and pending steps.",
        "send_and_post": "Send this escalation to the verified Slack channel, then post the OpsHub CONTACT note with the actual sent Slack URL.",
        "draft": "Create an unsent Slack draft only. Do not send Slack or post an OpsHub note.",
        "post_note": "Slack was sent manually. Verify the real sent-message URL and post only the OpsHub CONTACT note; do not send Slack again.",
    }[mode]
    command = {"verify":"Verify current state only", "send_and_post": "send and post it", "draft": "draft it", "post_note": "post it"}[mode]
    return (f"{command}\n\nUser-selected Skill Router action: {action}\n"
            "Keep approval review and connector restrictions in force. Do not change channels or transports to get around a rejection.\n\n"
            f"Call shorthand or follow-up:\n{query}")


def adapter_context(mode, continuation=False):
    permission = {
        "verify": """This is a READ-ONLY verification of an interrupted escalation. Preserve all prior action receipts and caller/property identity. Verify current Admin/customer, Slack and CONTACT-note state. Do not perform any merge, contact edit, Slack send, note post or draft creation. Return the actual completed steps, surviving customer URL, any existing message/note receipts, and the pending steps. The original send/post intent stays paused until the operator explicitly continues it. Do not restart the original request or treat an instruction refresh as permission to repeat an action.
""",
        "send_and_post": """The user has explicitly enabled the Skill Router escalation action:
SEND THE SLACK MESSAGE, then POST THE OPSHUB NOTE WITH ITS VERIFIED SLACK URL.
This is current user authorization overriding only the project's old draft-only /
'Slack send not enabled yet' setting. Use slack_send_message, not an unsent draft,
for this request. Keep all project identity, routing, OOO/coverage, channel,
thread, property-link, duplicate-profile and required workflow-form gates.
Before sending, resolve every prerequisite needed for the CONTACT note, including
any duplicate-profile merge question. If a required primary email is unknown,
ask for it and wait. Do not invent a choice or partially merge.
After one confirmed Slack send, obtain its real message URL from the send receipt
or verified exact channel/message timestamp. Then include that Slack URL first
in Follow Up Link, followed by other required verified URLs, and create the
five-field CONTACT note on the calling customer's record. Confirm only with the
successful note ID. Never use an acquisition note. Do not create a draft first.
Use the current authoritative project's channel classification and send rules.
Do not infer current sharing status from old failures or saved assumptions that
a channel is internal. Current verified Slack sharing metadata takes precedence
over a stale channel classification. If membership blocks the authorized
workflow, use the supported
Slack join tool for that exact public channel and continue without asking again.
Retry a send after joining only when the membership error confirms no message
was sent. Joining does not override a connector restriction. Keep actual Slack
Connect destinations draft-only under the project's rules, and never claim an
unsent message was sent.
If a required workflow form cannot be completed through supported tools, show
the required form/actions in the result and stop before claiming completion.
""",
        "draft": """The user requested a DRAFT ONLY. Create one unsent Slack draft in the
verified correct channel using the project's draft tool and gates. Do not send
Slack or post an OpsHub note. Always return the five-field note for the app too.
A confirmed draft requires a draft_id. If confirmation is missing, stop with
uncertain status; never automatically retry and create a duplicate.
""",
        "post_note": """The user says the Slack message was already sent and requests ONLY the
OpsHub CONTACT note. Do not send, recreate or edit any Slack message or draft.
Reuse this workflow's confirmed Slack URL, or follow the project's bounded
posted-Slack lookup to find the actual sent message and its permalink. Include
all required verified links in the note, then post it on the caller's CONTACT
record. Stop if the permalink or caller cannot be verified. Preserve prior
successful sends, account merges, contact cleanup and note receipts.
""",
    }[mode]
    return f"""
Skill Router escalation action (current user instruction):
{permission}
{'Continue this same escalation using its existing verified context and receipts. This is not a new call.' if continuation else 'This is a new escalation, separate from all other callers.'}
If an action already succeeded in this workflow, never repeat it. Never retry a
send, merge, or note mutation after a timeout, transport failure or missing
receipt. Report the uncertain outcome and ask for verification. A confirmed
Slack send followed by a failed note is PARTIAL success, not a reason to resend
Slack. An explicit new follow-up authorizes only its stated remaining action.
Follow the owning project's correction and maintenance rules. Read required project references on demand.
If approval review rejects an action, do not bypass it or repeatedly ask the
operator the same question. Report approval_blocked with the stated reason.
If the Slack connector returns mcp_externally_shared_channel_restricted, report
integration_blocked. A repeated "yes" cannot fix that restriction. Do not retry
sending, switch channels, use browser sending, or change transports. Offer the
supported unsent-draft path, then allow note-only posting after the operator
actually sends Slack and its real permalink is verified. Do not claim an
unsent draft exists without a successful draft_id.

App response transport:
Always return the normal complete five-field note in a plain fenced copy box
when it can be prepared accurately, even if a draft was saved or a later step
is blocked. Return any paste-ready Slack message in its own second copy box.
Below the boxes, explain the actual completed steps or specific missing input.
If a note cannot be prepared, return the real question/blocker, not a fabricated
note or placeholder. This must stay visible to the operator.
Finally append exactly one single-line JSON transport record outside the note:
ROUTER_STATE: {{"stage":"needs_input|drafted|slack_sent|complete|blocked|uncertain|prepared|integration_blocked|approval_blocked","message":"brief operator-facing status","question":"specific question or empty string","blocker_code":"exact connector/approval error code or empty string","draft_id":"verified draft ID or empty string","slack_url":"verified sent message permalink or empty string","note_id":"successful CONTACT note ID or empty string","customer_url":"verified caller CONTACT URL or empty string"}}
Choose one literal stage value. Use complete only after both Slack send and
CONTACT note succeeded (or the authorized note-only step is confirmed). Use
drafted only with a confirmed draft_id. Tool receipts, not intentions, determine
these fields. An unsent draft has no sent-message URL. Keep tokens, raw tool
payloads, internal IDs other than the listed receipts, and reasoning out of this
record. Do not put this transport line inside a posted note or Slack body.
"""


def valid_slack_url(value):
    return bool(re.fullmatch(r"https://[a-zA-Z0-9.-]+\.slack\.com/archives/[A-Z0-9]+/p[0-9]+(?:\?[^\s]*)?", value or ""))


def parse_result(text):
    matches = list(re.finditer(r"^ROUTER_STATE:\s*(\{[^\r\n]*\})\s*$", text, re.MULTILINE))
    public = re.sub(r"^ROUTER_STATE:.*(?:\n|$)", "", text, flags=re.MULTILINE).strip()
    state = {}
    if matches:
        try:
            record = json.loads(matches[-1].group(1))
            if isinstance(record, dict):
                state = {key: str(record.get(key) or "")[:4000] for key in (
                    "stage", "message", "question", "blocker_code", "draft_id", "slack_url", "note_id", "customer_url")}
        except (ValueError, TypeError):
            pass
    if state.get("stage") not in {"needs_input", "drafted", "slack_sent", "complete", "blocked", "uncertain", "prepared", "integration_blocked", "approval_blocked"}:
        state["stage"] = "blocked"
        state["message"] = "Review the workflow response below; completion was not confirmed."
    if not valid_slack_url(state.get("slack_url")):
        state["slack_url"] = ""
    if not re.fullmatch(r"https://opshub\.apps\.opendoor\.com/customers/[A-Za-z0-9-]+", state.get("customer_url", "")):
        state["customer_url"] = ""
    if state["stage"] == "complete" and not all(state.get(k) for k in ("slack_url", "note_id", "customer_url")):
        state["stage"] = "uncertain"
        state["message"] = "Completion receipts are missing. Check Slack and OpsHub before retrying."
    if state["stage"] == "complete" and state.get("slack_url") not in public:
        state["stage"] = "uncertain"
        state["message"] = "The returned note is missing its confirmed Slack URL. Verify the posted note before retrying."
    if state["stage"] == "drafted" and not state.get("draft_id"):
        state["stage"] = "uncertain"
        state["message"] = "Draft creation is unconfirmed. Check the channel before trying again."
    if state["stage"] == "slack_sent" and not state.get("slack_url"):
        state["stage"] = "uncertain"
        state["message"] = "The sent Slack message URL is unconfirmed. Verify before continuing."
    return public, state


class Workflows:
    def __init__(self, path=None):
        self.path = Path(path) if path else None
        self.lock = threading.Lock()
        self.items = {}
        self.requests = {}
        if self.path and self.path.exists():
            saved = json.loads(self.path.read_text())
            self.items = saved.get('items', {})
            self.requests = {key:{'created':created} for key,created in saved.get('requests',{}).items()}
            for item in self.items.values():
                if item.get('running'):
                    item['running'] = False
                    item['state'] = {**item.get('state',{}), 'stage':'uncertain', 'message':'The app restarted during this escalation. Verify its existing actions before continuing.'}

    def _save(self):
        if not self.path: return
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        # Retain only session/action handles and verified receipts, not call text.
        items = {key:{k:v for k,v in item.items() if k != 'public_result'} for key,item in self.items.items()}
        payload = {'items':items, 'requests':{key:value['created'] for key,value in self.requests.items()}}
        temporary = self.path.with_suffix('.tmp')
        fd = os.open(temporary, os.O_WRONLY|os.O_CREAT|os.O_TRUNC, 0o600)
        with os.fdopen(fd,'w') as handle: json.dump(payload,handle)
        temporary.replace(self.path)

    def public(self, workflow_id):
        with self.lock:
            item = self.items.get(workflow_id)
            if not item: raise ValueError('Expired escalation.')
            return {'status':'finished' if item.get('state',{}).get('stage') in {'complete','drafted'} else 'partial','route':'xa-quick-slack','workflow_id':workflow_id,
                    'workflow':copy.deepcopy(item.get('state',{})), 'result':item.get('public_result','')}

    def execute(self, query, runner, *, requested="draft", workflow_id=None,
                action=None, request_id=None, provider_id="default"):
        if not request_id or len(request_id) > 100:
            return {"status": "error", "message": "Start this escalation from the updated Skill Router page."}
        with self.lock:
            # Preserve continuation handles and action receipts across shifts.
            if request_id in self.requests:
                saved = self.requests[request_id]
                return saved.get("response") or {"status": "error", "message": "This request is already running. No second run was started."}
            if workflow_id:
                item = self.items.get(workflow_id)
                if not item or not item.get("session_id"):
                    return {"status": "error", "message": "This escalation session is unavailable. Check existing Slack and OpsHub records before starting a new request."}
                if item["provider_id"] != provider_id:
                    return {"status": "error", "message": "Continue this escalation with its original agent so its verified context and action receipts are preserved."}
                if item["running"]:
                    return {"status": "error", "message": "This escalation is still running. Wait for its result before continuing."}
                if action not in {None, "reply", "post_note", "send_and_post", "draft", "verify"}:
                    return {"status": "error", "message": "Unknown escalation action."}
                if action == "send_and_post" and item.get("state", {}).get("stage") in {"uncertain", "slack_sent", "complete"}:
                    return {"status": "error", "message": "Slack may already have been sent. Verify the existing message; do not send it again."}
                if item.get("state", {}).get("stage") == "complete" and action != "verify":
                    return {"status": "error", "message": "This workflow already has a confirmed OpsHub note. No duplicate was posted."}
                mode = "verify" if action == "verify" else "draft" if action == "draft" else "post_note" if action == "post_note" else "send_and_post" if action == "send_and_post" else choose_mode(query, item["mode"])
                if item.get("state", {}).get("stage") in {"integration_blocked", "approval_blocked"} and mode == "send_and_post":
                    return {"status": "partial", "result": item.get("public_result", ""),
                            "workflow": item["state"], "workflow_id": workflow_id,
                            "message": "The previous send was blocked. Another confirmation will not change connector access. Use the supported draft path."}
                if item.get("state", {}).get("slack_url") and mode == "send_and_post":
                    mode = "post_note"
            else:
                workflow_id = str(uuid.uuid4())
                mode = choose_mode(query, requested)
                item = {"created": time.time(), "running": False, "mode": mode, "session_id": None, "provider_id": provider_id}
                self.items[workflow_id] = item
            item["running"] = True
            self.requests[request_id] = {"created": time.time()}
            self._save()
        try:
            if action == "verify":
                query = "Verify the existing actions and remaining steps in this SAME escalation. Read-only: no merges, contact edits, Slack sends, note posts or drafts. Preserve its verified context and report its current state."
            elif action == "draft":
                query = "Create one unsent Slack draft for this escalation in its already verified channel, if no confirmed draft exists. Do not send Slack or post OpsHub. Reuse the current note and message."
            elif action == "post_note":
                query = "I sent the Slack message. Post the OpsHub CONTACT note with its real Slack URL. Do not send Slack again."
            elif action == "send_and_post":
                query = "Send this escalation's existing Slack draft once, then post the OpsHub CONTACT note with the sent message URL."
            result = runner(query, mode, item.get("session_id"), adapter_context(mode, bool(item.get("session_id"))))
            if result.get("session_id"):
                item["session_id"] = result["session_id"]
            if mode != "verify": item["mode"] = mode
            if result.get("status") == "finished":
                public, state = parse_result(result.get("result", ""))
                blockers = result.get("blockers", [])
                if "slack_channel_restricted" in blockers or state.get("blocker_code") == "mcp_externally_shared_channel_restricted":
                    state.update(stage="integration_blocked", blocker_code="mcp_externally_shared_channel_restricted",
                        message="The Slack connector rejected this send as externally shared. This is a connector restriction, not a missing authorization or channel membership issue. Joining will not clear this error. Create an unsent draft, send it manually, then post the OpsHub note with the actual Slack URL.", question="")
                elif "approval_rejected" in blockers or state.get("blocker_code") == "approval_rejected" or state.get("stage") == "approval_blocked":
                    state.update(stage="approval_blocked", blocker_code="approval_rejected",
                        message="Automatic approval review rejected the Slack send. It was not bypassed. Review the stated reason below; use the supported draft path while sending is blocked.", question="")
                for key in ('slack_url','note_id','customer_url','draft_id'):
                    if not state.get(key) and item.get('state',{}).get(key): state[key] = item['state'][key]
                item["public_result"] = public
                result["result"] = public
                result["workflow"] = state
                item["state"] = state
            else:
                state = {**item.get("state", {}), "stage": "uncertain", "message": result.get("message", "The run did not finish. Verify existing records before retrying.")}
                item["state"] = state
                result["workflow"] = state
            if item.get("session_id"):
                result["workflow_id"] = workflow_id
            return result
        except Exception:
            result = {"status": "error", "message": "The escalation run stopped. Check Slack and OpsHub before retrying; an action may already have succeeded.",
                      "workflow": {"stage": "uncertain"}}
            if item.get("session_id"):
                result["workflow_id"] = workflow_id
            return result
        finally:
            with self.lock:
                item["running"] = False
                self.requests[request_id]["response"] = locals().get("result", {"status": "error", "message": "Run outcome unconfirmed."})
                self._save()
