"""Provenance-backed completion adapter; matching/wording live in the owner.

No startup I/O, external SDK, credential reads, model prompts, hidden API or
browser surface. Calls use the same retained native thread's public MCP RPC.
"""
import importlib.util
import os
import re
import shutil
import time
import app_server
import escalation_receipts
import tool_receipts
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
        self.on_progress = None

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

    def lookup_draft(self, item):
        """Read a retained draft's channel before the checked post-only turn.

        Unlike post(), this has no OpsHub or Slack write capability. A result
        is a lead for the owner to open and verify, never evidence of delivery.
        No returned message text or raw connector errors leave this adapter.
        """
        draft = item.get('state') or {}
        channel = re.fullmatch(r'https://[a-zA-Z0-9.-]+\.slack\.com/archives/([A-Z0-9]+)',
                               draft.get('draft_url') or '')
        street = (item.get('case_address') or '').split(',')[0]
        words = re.findall(r'[a-zA-Z0-9]+', street)
        created = item.get('created')
        if (not channel or not draft.get('draft_id') or not words or not item.get('session_id')
                or not isinstance(created, (int,float)) or not 0 < created <= time.time()
                or app_server.permission_settings()['approvalPolicy'] != 'never'):
            return None  # Only the approval-aware owner can handle this context.
        tool = ('codex_apps','slack.slack_search_public_and_private')
        args = {'keywords':[max(words,key=len)], 'filters':'in:<#' + channel[1] + '>',
                'after':str(int(created)), 'content_types':'messages','include_context':False,
                'limit':10,'sort':'timestamp','response_format':'detailed','natural_language_query':''}
        cancel = getattr(request_context, 'cancel_event', None)
        binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
        collector = tool_receipts.Collector()
        result = None
        try:
            if not binary:
                raise ValueError('No local connector runtime')
            with app_server.client_lease(binary, self.workspace, cancel_event=cancel) as client:
                with client.direct_tools(item['session_id'], {tool}, cancel, wait_for_startup=True) as call:
                    if self.on_progress:
                        self.on_progress({'label':'Checking Slack for the sent message','route':'xa-quick-slack'})
                    started = time.perf_counter()
                    try:
                        result = call(*tool, args)
                    finally:
                        collector.observe({'type':'item.completed','item':{
                            'type':'mcp_tool_call','server':tool[0],'tool':tool[1],
                            'status':'completed' if result else 'failed','result':result,
                            'durationMs':round((time.perf_counter()-started)*1000)}})
        except Exception:
            result = None
        if cancel is not None and cancel.is_set():
            raise CompletionBlocked('cancelled')
        payload = self.owner.data(result)
        records = (payload or {}).get('results')
        if not isinstance(records,str) or payload.get('status') in {'failed','error','rejected'}:
            return {'status':'unavailable','candidates':[]},collector.receipt()
        # Only forward timestamp-consistent metadata from the saved channel.
        # Filter out other homes and callers before passing any unverified links.
        identity = set(item.get('case_identity') or item.get('case_links') or [])
        links = set()
        for record in re.split(r'(?m)^### Result \d+ of \d+\s*$',records.replace('\\n','\n'))[1:]:
            meta, sep, body = record.partition('\nText:')
            stamp = re.search(r'(?m)^Message_ts: (\d+\.\d{6})\s*$',meta)
            link = re.search(r'(?m)^Permalink: \[[^\]\n]*\]\((https://[^\s)]+)\)\s*$',meta)
            if (not sep or not stamp or not link or not created <= float(stamp[1]) <= time.time()+60
                    or not re.search(r'(?m)^Channel: [^\n]*\(ID: '+channel[1]+r'\)',meta)):
                continue
            url = escalation_receipts.canonical_slack_url(link[1])
            if not url.endswith('/archives/'+channel[1]+'/p'+stamp[1].replace('.','')):
                continue
            if (any('/customers/' in ref for ref in identity) and any('/property/' in ref for ref in identity)
                    and identity == set(escalation_receipts.case_links_in(body))):
                links.add(url)
        return {'status':'searched','candidates':sorted(links)},collector.receipt()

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
                with client.direct_tools(item['session_id'], allowed, cancel, wait_for_startup=True) as call:
                    phase = 'saved_note_check'
                    def invoke(server, tool, arguments):
                        nonlocal phase
                        phase = 'slack_verification' if server == 'codex_apps' else 'note_submission'
                        return call(server, tool, arguments)
                    response = self.owner.complete(item['post_completion'], invoke, before_write, confirmed)
        except Exception as error:
            # A pending catalog isn't an access denial. Only the typed discovery
            # failure before entering direct_tools can take the checked path.
            if phase == 'connector_access' and isinstance(error, app_server.DirectToolsNotReady):
                phase = 'connector_discovery'
            raise CompletionBlocked(phase, checked_fallback=(
                phase in {'connector_discovery', 'saved_note_check', 'slack_verification'}
                and not (cancel is not None and cancel.is_set()))) from None
        response['durationMs'] = round((time.perf_counter() - started) * 1000)
        response['runtime_timing'] = {'completed_ms':response['durationMs'], 'model_turns':0}
        return response
