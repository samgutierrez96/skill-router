"""Provenance-backed completion adapter; matching/wording live in the owner.

No startup I/O, external SDK, credential reads, model prompts, hidden API or
browser surface. Calls use the same retained native thread's public MCP RPC.
"""
import importlib.util
import os
import shutil
import time
import app_server
from codex_runner import request_context


class CompletionBlocked(Exception):
    """Safe phase metadata, never connector payloads or customer content."""
    def __init__(self, phase, *, checked_fallback=False):
        self.phase = phase
        self.checked_fallback = checked_fallback
        super().__init__('Saved note completion stopped at ' + phase)


class Completion:
    def __init__(self, sources, workspace, revision):
        entries = [row for row in sources.values()
                   if row['record'].get('runtime_role') == 'post-completion-v1']
        if len(entries) != 1:
            raise ValueError('Missing or ambiguous completion owner.')
        entry = entries[0]
        self.owner = importlib.util.module_from_spec(importlib.util.spec_from_loader('_post_completion', loader=None))
        exec(compile(entry['text'], entry['record']['source'], 'exec'), self.owner.__dict__)
        self.workspace, self.revision, self.observer = workspace, revision, None

    def begin(self):
        self.observer = self.owner.Observer()

    def observe(self, event):
        if self.observer:
            self.observer.observe(event)
        return None  # Preparation is never an external-action checkpoint.

    def prepare(self, response):
        return self.observer.prepare(response) if self.observer else None

    def posted_body(self, body, slack_url, property_url):
        """Use the verified owner's pure formatter; never start completion."""
        return self.owner.posted_body(body, slack_url, property_url)

    def eligible(self, item):
        saved = item.get('post_completion')
        callers = {url for url in item.get('case_links', [])
                   if url.startswith('https://opshub.apps.opendoor.com/customers/')}
        return bool(saved and saved.get('source_revision') == self.revision
                    and saved.get('origin_request_id') and item.get('session_id')
                    and not item.get('reviewed_draft') and not item.get('recovery_pending')
                    and not item.get('prior_outcome')
                    and (not callers or 'https://opshub.apps.opendoor.com/customers/' + saved.get('customer_uuid', '') in callers)
                    and set(item.get('note_targets', {})) <= {'https://opshub.apps.opendoor.com/customers/' + saved.get('customer_uuid', '')}
                    and item.get('state', {}).get('stage') in {'drafted','integration_blocked','approval_blocked'}
                    and item.get('state', {}).get('draft_id') == saved.get('draft_id')
                    and app_server.permission_settings()['approvalPolicy'] == 'never')

    def post(self, item, before_write, confirmed):
        started = time.perf_counter()
        binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
        if not binary:
            raise ValueError('The connector runtime is unavailable. Nothing was posted.')
        cancel = getattr(request_context, 'cancel_event', None)
        allowed = {('codex_apps','slack.slack_search_public_and_private'), ('opshub','call_operation')}
        phase = 'connector_access'
        try:
            with app_server.client_lease(binary, self.workspace, cancel_event=cancel) as client:
                if client is None:
                    raise ValueError('Stopped before connector access.')
                with client.direct_tools(item['session_id'], allowed, cancel) as call:
                    phase = 'saved_note_check'
                    def invoke(server, tool, arguments):
                        nonlocal phase
                        phase = 'slack_verification' if server == 'codex_apps' else 'note_submission'
                        return call(server, tool, arguments)
                    response = self.owner.complete(item['post_completion'], invoke, before_write, confirmed)
        except Exception:
            # Only pre-write evidence failures may use the normal checked
            # workflow within this explicit request. Never continue after Stop,
            # an access failure or a possibly submitted note.
            raise CompletionBlocked(phase, checked_fallback=(
                phase in {'saved_note_check', 'slack_verification'}
                and not (cancel is not None and cancel.is_set()))) from None
        response['durationMs'] = round((time.perf_counter() - started) * 1000)
        response['runtime_timing'] = {'completed_ms':response['durationMs'], 'model_turns':0}
        return response
