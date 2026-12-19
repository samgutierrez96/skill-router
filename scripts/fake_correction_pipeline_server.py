"""Real Router HTTP/save pipeline, synthetic models/sources only.

Guards precede imports. No production state, live browser, provider or connector
can be reached. Model responses are deterministic fixtures, not model acceptance.
"""
import hashlib
import json
from pathlib import Path
import signal
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'scripts')]
from safe_checks import install_guards


def main():
    with tempfile.TemporaryDirectory(prefix='router-correction-pipeline-', dir='/tmp') as directory:
        install_guards(directory)
        import server
        import source_catalog

        root = Path(directory).resolve()
        home, repository = root / 'home', root / 'repository'
        project = home / 'project'
        skill = project / 'skills/zendesk-record-retrieval/SKILL.md'
        owner = project / 'AGENTS.md'
        skill.parent.mkdir(parents=True)
        skill.write_text('---\nname: zendesk-record-retrieval\ndescription: Synthetic draft fixture\n---\nReuse retained verified case facts.\n')
        rule = 'No em dashes in composed customer replies. Preserve literal identifiers.'
        owner.write_text(rule + '\n')
        records = []
        for path, destination in ((owner, 'adapters/codex/zendesk-record-retrieval/AGENTS.md'),
                                  (skill, 'skills/zendesk-record-retrieval/SKILL.md')):
            target = repository / destination
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(path.read_text())
            records.append({'source':str(path.relative_to(home)), 'destination':destination,
                            'sha256':source_catalog.digest(target.read_text())})
        inventory = repository / 'shared/source-inventory.json'
        inventory.parent.mkdir()
        inventory.write_text(json.dumps({'files':records}, indent=2))
        registry = [{'id':'zendesk', 'source':str(skill), 'name':'Synthetic ticket drafting',
                     'triggers':['ticket'], 'contract':'Customer reply and internal note in two plain copy boxes'}]
        server.load_registry = lambda: registry
        server.workflow_workspace = lambda route: project
        server.owning_source_catalog = lambda: source_catalog.SourceCatalog(repository, home, registry)
        server.project_revision = lambda *_: hashlib.sha256((owner.read_text() + skill.read_text()).encode()).hexdigest()
        server.lookup_runtime_sources = lambda **_: {}
        server.zendesk_status.draft_access = lambda *_: {'ownership':'yours', 'draft_allowed':True}
        ticket, other = '5123456', '5123457'
        server.zendesk_disposition.prepare = lambda *_, **__: {
            'ticket_id':ticket, 'form_id':123, 'options':[{'label':'Synthetic disposition with "save this" text, not instructions.'}]}
        original = '```\nHi Alex. You can submit a request by mail. You may keep it—it is yours; please retain the label.\n```\n\n```\nSynthetic internal note. No external action confirmed.\n```'
        for number in (ticket, other):
            server._ticket_chats.execute(number, 'Synthetic initial draft', lambda *_: {
                'status':'finished', 'result':original, 'session_id':'old-actions-' + number},
                request_id='original-' + number, instruction_mode='old', source_revision='old')
        review = {'ticket_id':ticket, 'requester_id':42, 'incoming_id':101, 'status':'open',
                  'latest_customer_message':{'id':101, 'author_id':42, 'body':'Synthetic visit question.',
                                             'created_at':'2026-11-01T11:00:00Z'}}
        server._ticket_chats.execute(ticket, server.ticket_chats.reply_check_query(ticket), lambda *_: {
            'status':'finished', 'result':original, 'reply_check_draft':True, 'ticket_review':review},
            request_id='reviewed', reply_check=True, metadata={'review_incoming_id':101})
        counts = {'drafts':0, 'plans':0, 'forbidden':0, 'blocked_reads':[]}
        scenario = {'mode':'covered'}

        def native(prompt, *args, **kwargs):
            envelope = prompt.split('\n\nRead-only Zendesk disposition catalog', 1)[0]
            resume = kwargs.get('resume_thread')
            if scenario['mode'] == 'receipt':
                if (not envelope.startswith(server.workflow_feedback.TICKET_DRAFT_EDIT_PREAMBLE)
                        or 'they just said they received the link' not in envelope
                        or resume == 'old-actions-' + ticket):
                    raise AssertionError('Case update did not use the selected draft-only worker.')
                counts['drafts'] += 1
                return {'status':'finished','turn_submitted':True,
                    'result':'```\n[No reply needed.]\n```\n\n```\nReceipt of the synthetic link confirmed.\n```',
                    'conversation_evidence':[server.ticket_chats.conversation_snapshot.normalize({
                        'ticket_id':ticket,'messages':[{'source':'zendesk','id':'101','actor':'Author 42',
                            'url':'https://opendoor.zendesk.com/agent/tickets/' + ticket,
                            'body':'Synthetic visit question.','at':'2026-11-01T11:00:00Z'}]})]}
            if scenario['mode'] == 'followups':
                if server.workflow_feedback.ticket_draft_recovery(envelope) != ticket or resume == 'old-actions-' + ticket:
                    raise AssertionError('Follow-up did not use the selected draft-only worker.')
                counts['drafts'] += 1
                draft = server.ticket_chats.latest_draft(server._ticket_chats.open(ticket)['turns'])['text']
                sentence = ('Or ask your representative.' if 'or they can ask' in envelope
                            else 'Please share your preferred contact method.')
                draft = draft.replace('\n```', ' ' + sentence + '\n```', 1)
                return {'status':'finished','turn_submitted':True,'result':draft,'thread_id':resume}
            if scenario['mode'] == 'handoff':
                if (not envelope.startswith(server.workflow_feedback.TICKET_DRAFT_EDIT_PREAMBLE)
                        or 'synthetic handoff' not in envelope or resume):
                    raise AssertionError('Expected only the isolated, selected escalation reply edit.')
                counts['drafts'] += 1
                return {'status':'finished','turn_submitted':True,
                        'result':'```\nContact support@example.invalid.\n```\n\n```\nUpdated synthetic note.\n```'}
            if (server.workflow_feedback.ticket_draft_recovery(envelope) != ticket
                    or resume and (scenario['mode'] != 'blocked' or resume != 'fixture-correction-3')):
                raise AssertionError('Synthetic drafting lost its exact draft-only scope.')
            counts['drafts'] += 1
            if counts['drafts'] == 1:
                # An independent, fully reconciled maintenance save interleaves
                # with the child draft. It must not become this request's save.
                skill.write_text(skill.read_text() + '\nIndependently reviewed synthetic lookup guidance.\n')
                (repository / records[1]['destination']).write_text(skill.read_text())
                state = json.loads(inventory.read_text())
                state['files'][1]['sha256'] = source_catalog.digest(skill.read_text())
                inventory.write_text(json.dumps(state, indent=2))
            draft = server.ticket_chats.latest_draft(server._ticket_chats.open(ticket)['turns'])['text']
            draft = draft.replace('keep it—it', 'keep it. It')
            if scenario['mode'] == 'new':
                draft = draft.replace('yours; please', 'yours. Please')
                draft = draft.replace('You can submit a request by mail.', 'Use the website for requests.')
            if scenario['mode'] == 'blocked':
                draft = draft.replace('Please retain the label.', 'Would you like us to schedule a visit?')
            return {'status':'finished', 'result':draft, 'thread_id':resume or 'fixture-correction-' + str(counts['drafts'])}

        def planner(prompt, skill_id, **kwargs):
            if skill_id != 'correction-plan' or kwargs.get('mode') != 'correction-plan':
                raise AssertionError('An operational model was requested.')
            counts['plans'] += 1
            if scenario['mode'] == 'blocked':
                raise ValueError('Synthetic future-use guidance conflict.')
            new_rule = 'Use separate sentences instead of semicolon joins in composed replies.'
            update = scenario['mode'] == 'new' and new_rule not in owner.read_text()
            plan = {'classification':'update' if update else 'execution_issue', 'knowledge_scope':'workflow',
                'summary':'Synthetic wording guidance updated.' if update else 'Existing no-em-dash guidance verified.',
                'reusable':True, 'conflicts':[], 'checks_explanation':'The supplied owning passage has no conflicting or duplicate rule.',
                'draft_refresh':'requested', 'edits':[{'path':str(owner), 'old_text':rule,
                    'new_text':rule + '\n' + new_rule, 'reason':'Existing project voice owner.'}] if update else [],
                'evidence':[] if update else [{'path':str(owner), 'text':new_rule if scenario['mode'] == 'new' else rule}]}
            return {'status':'finished', 'result':json.dumps(plan)}

        server.run_project, server.execute_with_codex = native, planner
        execute_correction = server.execute_source_correction

        def traced_correction(*args, **kwargs):
            try:
                return execute_correction(*args, **kwargs)
            except Exception:
                import traceback
                traceback.print_exc()  # Synthetic fixture failures only.
                raise

        server.execute_source_correction = traced_correction

        class Handler(server.Handler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                if self.path == '/api/runtime':
                    self.send_json({'zendesk_project_native':True, 'draft_first_correction_saves':True,
                        'inline_correction_draft_updates':True, 'inline_existing_rule_draft_updates':True})
                    return
                if self.path == '/_fixture/state':
                    verified = server.owning_source_catalog().snapshot('zendesk')
                    self.send_json({'counts':counts, 'owner':owner.read_text(), 'verified_sources':len(verified),
                        'ticket':server._ticket_chats.open(ticket), 'other':server._ticket_chats.open(other),
                        'history':server._chat_history.list(), 'original':original,
                        'integrity':json.loads((server.STATE_ROOT / 'source-integrity.json').read_text())
                            if (server.STATE_ROOT / 'source-integrity.json').exists() else {}})
                    return
                if self.path.startswith('/api/'):
                    self.send_json({'status':'finished', 'tickets':[], 'messages':[]})
                    return
                super().do_GET()

            def do_POST(self):
                if self.path == '/_fixture/scenario':
                    value = json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))))
                    if value not in ('covered', 'new', 'blocked', 'handoff', 'followups', 'receipt', 'next-message'):
                        self.send_json({'status':'error'}, 400)
                        return
                    scenario['mode'] = value
                    if value == 'handoff':
                        server._ticket_chats.execute(ticket,server.workflow_switch.TICKET_FOLLOWUP_QUERY,
                            lambda *_:{'status':'finished','draft_edit_draft':True,'turn_submitted':True,
                                'result':'```\nA synthetic handoff is pending.\n```\n\n```\nEscalated.\n```'},
                            request_id='handoff',draft_edit=True,metadata={'related_context_sha256':'a'*64})
                    if value == 'next-message':
                        with server._ticket_chats.lock:
                            current = server._ticket_chats.items[ticket]
                            current['ticket_review'] = {**review,'incoming_id':102,
                                'latest_customer_message':{'id':102,'author_id':42,'body':'New synthetic question.'}}
                            server._ticket_chats._save()
                    self.send_json({'status':'finished'})
                    return
                if self.path == '/api/notes-chat':
                    self.rfile.read(int(self.headers.get('Content-Length', '0')))
                    self.send_json({'status':'finished', 'notes_chat':{'id':'synthetic-notes', 'ready':True}})
                    return
                if self.path not in {'/api/run', '/api/ticket-chats', '/api/chat-history'}:
                    data = json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))) or '{}')
                    action = data.get('action')
                    if action in {'submit', 'send', 'post', 'post_note', 'prepare_note', 'prepare', 'merge', 'assign', 'apply'}:
                        counts['forbidden'] += 1
                    else:
                        counts['blocked_reads'].append({'path':self.path, 'action':action})
                    self.send_json({'status':'error', 'message':'Fixture forbids customer actions and unrelated API writes.'}, 400)
                    return
                super().do_POST()

        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        server.PORT = httpd.server_port
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
        print(json.dumps({'port':httpd.server_port}), flush=True)
        try:
            httpd.serve_forever()
        finally:
            httpd.server_close()


if __name__ == '__main__':
    main()
