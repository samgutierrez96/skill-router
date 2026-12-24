"""Caller boundaries, durable handles and posting intent for the warm notes chat."""
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.client import HTTPConnection

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from notes_chat import NotesChat
import server
from test_support import isolate_app_state, owning_catalog_fixture

NOTE = '```\nProperty Address: N/A\n\nReason for Call: Seller called.\n\nCustomer Concerns: Offer refresh.\n\nSolution Offered: Confirmed the refresh.\n\nFollow Up Link: N/A\n```'


class NotesChatTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        loaded = patch.object(server, 'read_project_source_load', return_value=True)
        self.source_loaded = loaded.start()
        self.addCleanup(loaded.stop)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'chat.json'
        self.chat = NotesChat(self.path)
        self.calls = []
        self.warms = []
        self.ready()

    def warm(self, thread):
        self.warms.append(thread)
        return {'status': 'finished', 'result': 'Ready when you are.', 'thread_id': thread or 'native-one'}

    def ready(self, **kwargs):
        return self.chat.prepare('revision-one', self.warm, **kwargs)

    def submit_note(self, query='PRIVATE CALLER', action='new_call', post=False, result=None, request=None, **overrides):
        def runner(text, thread, boundary, intent, call_id):
            self.calls.append((thread, boundary, intent, call_id))
            return {'status': 'finished', 'result': NOTE, 'thread_id': thread, **(result or {})}
        s = self.chat.public()
        return self.chat.execute(query, 'revision-one', runner,
            **{'chat_id': s['id'], 'call_id': s['call_id'], 'action': action,
               'request_id': request or f'request-{len(self.calls)}', 'post_requested': post, **overrides})

    def test_browser_helper_changes_invalidate_notes_and_workflow_context_without_running_tools(self):
        project = self.path.parent / 'browser-context-project'
        project.mkdir()
        source = project / 'AGENTS.md'
        source.write_text('Synthetic project guidance')
        merge = project / 'merge.md'
        merge.write_text('Synthetic merge guidance')
        helper = project / 'guard.js'
        registry = [{'id':'xa-notes', 'source':str(source)},
                    {'id':'xa-admin-account-merge', 'source':str(merge)}]
        with patch.object(server, 'workflow_workspace', return_value=project), \
             patch.object(server, 'load_registry', return_value=registry), \
             patch.object(server.app_server, 'config_revision', return_value='config'), \
             patch.object(server, 'browser_runtime_sources', return_value={str(helper):{'text':'guard version one'}}) as browser, \
             patch.object(server, 'run_project', side_effect=AssertionError('Maintenance must not run a model')):
            notes_before, workflow_before = server.notes_revision(), server.workflow_source_revision('xa-notes')
            browser.return_value = {str(helper):{'text':'guard version two'}}
            self.assertNotEqual(notes_before, server.notes_revision())
            self.assertNotEqual(workflow_before, server.workflow_source_revision('xa-notes'))

    def test_shared_merge_skill_edits_change_notes_revision(self):
        project = self.path.parent / 'project'
        (project / 'skills').mkdir(parents=True)
        (project / 'AGENTS.md').write_text('Owning project rules')
        merge = self.path.parent / 'merge.md'
        merge.write_text('Merge version one')
        with patch.object(server, 'workflow_workspace', return_value=project), patch.object(server, 'load_registry', return_value=[{'id':'xa-notes','source':str(project / 'AGENTS.md')}, {'id':'xa-admin-account-merge','source':str(merge)}]), patch.object(server.app_server, 'config_revision', return_value='fixture-config'):
            before = server.notes_revision()
            merge.write_text('Merge version two, fewer redundant checks')
            self.assertNotEqual(before, server.notes_revision())

    def test_on_demand_merge_reference_changes_invalidate_notes_without_model_or_browser(self):
        project = self.path.parent / 'reference-project'
        project.mkdir()
        source = project / 'AGENTS.md'
        source.write_text('Synthetic notes instructions')
        merge = project / 'merge' / 'SKILL.md'
        merge.parent.mkdir()
        merge.write_text('Synthetic identity decision rules')
        reference = merge.parent / 'references' / 'browser-execution.md'
        reference.parent.mkdir()
        registry = [{'id':'xa-notes', 'source':str(source)},
                    {'id':'xa-admin-account-merge', 'source':str(merge)}]
        with patch.object(server, 'workflow_workspace', return_value=project), \
             patch.object(server, 'load_registry', return_value=registry), \
             patch.object(server.app_server, 'config_revision', return_value='config'), \
             patch.object(server, 'browser_runtime_sources', return_value={}), \
             patch.object(server, 'run_project', side_effect=AssertionError('No model during revision checks')):
            before = server.notes_revision()
            reference.write_text('Synthetic search-only recovery')
            added = server.notes_revision()
            self.assertNotEqual(before, added)
            reference.write_text('Updated synthetic search-only recovery')
            self.assertNotEqual(added, server.notes_revision())
            reference.unlink()
            self.assertEqual(before, server.notes_revision())

    def test_cleanup_executor_changes_invalidate_next_caller_without_loading_code_into_prompt(self):
        project = self.path.parent / 'cleanup-version-project'
        project.mkdir()
        source = project / 'AGENTS.md'
        source.write_text('Synthetic notes guidance')
        merge = project / 'merge' / 'SKILL.md'
        merge.parent.mkdir()
        merge.write_text('Synthetic merge gates')
        helper = merge.parent / 'scripts' / 'contact_cleanup.js'
        helper.parent.mkdir()
        registry = [{'id':'xa-notes','source':str(source)}, {'id':'xa-admin-account-merge','source':str(merge)}]
        with patch.object(server, 'workflow_workspace', return_value=project), \
             patch.object(server, 'load_registry', return_value=registry), \
             patch.object(server.app_server, 'config_revision', return_value='synthetic-config'), \
             patch.object(server, 'browser_runtime_sources', return_value={}), \
             patch.object(server, 'run_project', side_effect=AssertionError('No model during version checks')):
            before = server.notes_revision()
            helper.write_text('Synthetic deterministic cleanup v1')
            self.assertNotEqual(before, server.notes_revision())
            v1 = server.notes_revision()
            helper.write_text('Synthetic deterministic cleanup v2')
            self.assertNotEqual(v1, server.notes_revision())

    def test_warmup_attaches_registry_merge_decisions_without_browser_procedures(self):
        chat = NotesChat(self.path.with_name('merge-warmup.json'))
        output = {'status':'finished', 'result':'Ready when you are.', 'thread_id':'synthetic-warm'}
        with patch.object(server, '_notes_chat', chat), \
             patch.object(server, 'run_project', return_value=output) as run:
            prepared = server.prepare_notes_chat()
            self.assertTrue(prepared['notes_chat']['ready'])
            self.assertTrue(run.call_args.kwargs['attach_source'])
            self.assertEqual(run.call_args.kwargs['reasoning_effort'], 'low')
            dependencies = run.call_args.kwargs['native_refresh_sources']
            merge = next(row for row in server.load_registry() if row['id'] == 'xa-admin-account-merge')
            self.assertEqual(dependencies, (server.resolve_source(merge['source']),))
            self.assertFalse(any('references' in path.parts for path in dependencies))
            server.prepare_notes_chat()
            self.assertEqual(run.call_count, 1, 'Already prepared callers must not load another model turn')

    def test_deferred_first_call_attaches_merge_once_and_retains_question_and_authority(self):
        chat = NotesChat(self.path.with_name('merge-cold-start.json'))
        question = 'Not posted. Which is the caller?\n\n- Alex Example\n- Jordan Example\n- Neither / unsure'
        output = {'status':'finished', 'result':NOTE + '\n\n' + question,
                  'thread_id':'synthetic-cold', 'source_attachment_sha256':'checked-source'}
        with patch.object(server, '_notes_chat', chat), \
             patch.object(server, 'notes_revision', return_value='synthetic-revision'), \
             patch.object(server, 'run_owned_project', return_value=output) as run:
            prepared = server.prepare_notes_chat(defer=True)
            self.assertEqual(run.call_count, 0, 'Caller-ready cold start needs no separate model warm-up')
            first = server.execute_notes_chat('Seller called. Post it.', {
                'notes_chat_id':prepared['notes_chat']['id'], 'notes_call_id':None,
                'notes_action':'new_call', 'request_id':'synthetic-first-merge'})
            self.assertTrue(first['needs_input'])
            self.assertTrue(first['task_post_requested'])
            self.assertNotIn('post_receipt', first)
            options = run.call_args.kwargs
            self.assertTrue(options['attach_source'])
            self.assertEqual(options['ready_mcp'], 'opendoor-opshub')
            merge = next(row for row in server.load_registry() if row['id'] == 'xa-admin-account-merge')
            self.assertEqual(options['native_refresh_sources'], (server.resolve_source(merge['source']),))
            caller = first['notes_chat']['call_id']
            response = server.execute_notes_chat('Alex Example', {
                'notes_chat_id':first['notes_chat']['id'], 'notes_call_id':caller,
                'notes_action':'follow_up', 'request_id':'synthetic-merge-answer'})
            self.assertEqual(run.call_count, 2)
            self.assertEqual(run.call_args.kwargs['resume_thread'], 'synthetic-cold')
            self.assertEqual(run.call_args.kwargs['ready_mcp'], 'opendoor-opshub', 'Retained posting answers also wait for tools')
            self.assertNotIn('attach_source', run.call_args.kwargs)
            self.assertNotIn('native_refresh_sources', run.call_args.kwargs)
            self.assertEqual(response['notes_chat']['call_id'], caller)
            self.assertTrue(response['task_post_requested'])
            self.assertNotIn('post_receipt', response)

    def test_draft_only_does_not_wait_for_opshub_or_inherit_post_intent(self):
        output={'status':'finished','result':NOTE,'thread_id':'native-one'}
        with patch.object(server,'_notes_chat',self.chat), \
             patch.object(server,'notes_revision',return_value='revision-one'), \
             patch.object(server,'run_owned_project',return_value=output) as run:
            response=server.execute_notes_chat('Draft only. Do not post.',{
                'notes_chat_id':self.chat.state['id'],'notes_call_id':None,
                'notes_action':'new_call','request_id':'synthetic-draft-only'})
        self.assertFalse(response['task_post_requested'])
        self.assertNotIn('ready_mcp',run.call_args.kwargs)

    def test_connector_preflight_keeps_prior_caller_and_unsent_work(self):
        self.submit_note(result={'status':'partial','result':NOTE,'needs_input':True},post=True)
        before=json.loads(json.dumps(self.chat.state))
        failure={'status':'error','request_started':False,'turn_submitted':False,
                 'recovery_required':False,'thread_id':'native-one',
                 'message':'OpsHub connection failed. No note was posted.'}
        with patch.object(server,'_notes_chat',self.chat), \
             patch.object(server,'notes_revision',return_value='revision-one'), \
             patch.object(server,'run_owned_project',return_value=failure):
            response=server.execute_notes_chat('Synthetic identity answer',{
                'notes_chat_id':before['id'],'notes_call_id':before['call_id'],
                'notes_action':'follow_up','request_id':'synthetic-preflight-failure'})
        self.assertFalse(response['turn_submitted'])
        self.assertIn('No note was posted',response['message'])
        self.assertNotIn('post_receipt',response)
        for key in before.keys()-{'requests'}:
            self.assertEqual(self.chat.state[key],before[key],key)
        self.assertIn('synthetic-preflight-failure',self.chat.state['requests'])

    def test_agent_skill_and_rule_inventory_changes_invalidate_notes(self):
        project = self.path.parent / 'project-inventory'
        project.mkdir()
        (project / 'AGENTS.md').write_text('Project guidance')
        source = project / 'skills' / 'notes' / 'SKILL.md'
        source.parent.mkdir(parents=True)
        source.write_text('Notes skill')
        merge = self.path.parent / 'merge.md'
        merge.write_text('Shared merge skill')
        registry = [{'id':'xa-notes', 'source':str(source)},
                    {'id':'xa-admin-account-merge', 'source':str(merge)}]
        with patch.object(server, 'workflow_workspace', return_value=project), patch.object(server, 'load_registry', return_value=registry), patch.object(server.app_server, 'config_revision', return_value='config'):
            for relative in ('AGENTS.md', 'skills/notes/SKILL.md', '.codex/agents/notes.toml', '.agents/agents/notes.yaml', 'agents/notes.json'):
                with self.subTest(relative=relative):
                    before = server.notes_revision()
                    path = project / relative
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text('Changed instruction source')
                    self.assertNotEqual(before, server.notes_revision())
                    before = server.notes_revision()
                    path.unlink()
                    if path == source:
                        path.write_text('Notes skill')
                    self.assertNotEqual(before, server.notes_revision())

    def test_context_rotation_preserves_follow_up_then_rotates_settled_new_call(self):
        usage = {'last': {'totalTokens':800}, 'total':{'totalTokens':999999}, 'modelContextWindow':1000}
        self.submit_note(result={'usage':usage})
        self.assertTrue(self.chat.public()['rotation_due'])
        self.assertEqual(self.chat.public()['context']['percent'], 80)
        self.submit_note('wording correction', action='follow_up')
        self.assertEqual(self.calls[-1][0], 'native-one')
        old_id = self.chat.public()['id']
        prepared = self.chat.prepare('revision-one', self.warm, new_call=True, defer=True)
        self.assertNotEqual(prepared['notes_chat']['id'], old_id)
        self.assertEqual(prepared['notes_chat']['rotation_reason'], 'context_limit')
        self.assertIsNone(prepared['notes_chat']['context']['tokens'])
        self.assertEqual(self.chat.state['archived_sessions'][-1]['thread_id'], 'native-one')

    def test_large_model_rotates_at_latency_cap_without_touching_unfinished_caller(self):
        self.submit_note(result={'usage':{'last':{'totalTokens':162230}, 'modelContextWindow':997500}})
        context = self.chat.public()['context']
        self.assertEqual(context['limit'], 100000)
        self.assertTrue(context['rotation_due'])
        original = self.chat.public()['id']
        self.submit_note('Same caller question', action='follow_up', result={'needs_input':True})
        self.assertEqual(self.calls[-1][0], 'native-one')
        blocked = self.chat.prepare('revision-one', self.warm, new_call=True, defer=True)
        self.assertEqual(blocked['status'], 'error')
        self.assertEqual(self.chat.public()['id'], original)
        self.assertTrue(self.chat.public()['needs_input'])

    def test_native_post_and_followup_request_low_effort_without_global_config_change(self):
        chat = NotesChat(self.path.with_name('low-effort.json'))
        output = {'status':'finished', 'result':NOTE, 'thread_id':'synthetic-low'}
        with patch.object(server, '_notes_chat', chat), \
             patch.object(server, 'notes_revision', return_value='synthetic-effort-revision'), \
             patch.object(server, 'run_owned_project', return_value=output) as run:
            server.prepare_notes_chat(defer=True)
            state = chat.public()
            server.execute_notes_chat('Synthetic caller note', {'notes_chat_id':state['id'],
                'notes_call_id':state['call_id'], 'notes_action':'new_call', 'request_id':'low-new'})
            state = chat.public()
            server.execute_notes_chat('Synthetic follow-up', {'notes_chat_id':state['id'],
                'notes_call_id':state['call_id'], 'notes_action':'follow_up', 'request_id':'low-follow-up'})
        self.assertEqual(run.call_count, 2)
        self.assertTrue(all(call.kwargs['reasoning_effort'] == 'low' for call in run.call_args_list))
        self.assertEqual(run.call_args.kwargs['resume_thread'], 'synthetic-low')

    def test_measured_latency_cap_boundary_and_small_model_capacity(self):
        self.chat.remember_usage({'usage':{'last':{'totalTokens':99999},'modelContextWindow':997500}})
        self.assertFalse(self.chat.public()['rotation_due'])
        self.chat.remember_usage({'usage':{'last':{'totalTokens':100000}}})
        self.assertTrue(self.chat.public()['rotation_due'])
        self.chat.remember_usage({'usage':{'last':{'totalTokens':800},'modelContextWindow':1000}})
        self.assertEqual(self.chat.public()['context']['limit'], 800)
        self.assertTrue(self.chat.public()['rotation_due'])

    def test_context_rotation_blocks_uncertain_actions_and_uses_unmeasured_fallback(self):
        self.chat.state['call_count'] = 40
        self.assertTrue(self.chat.public()['rotation_due'])
        self.chat.state['attention'] = True
        old = self.chat.public()['id']
        result = self.chat.prepare('revision-one', self.warm, new_call=True, defer=True)
        self.assertEqual(result['status'], 'error')
        self.assertEqual(self.chat.public()['id'], old)
        self.chat.state['attention'] = False
        self.chat.remember_usage({'usage':{'last':{'totalTokens':500}, 'total':{'totalTokens':900000}}})
        self.assertFalse(self.chat.public()['rotation_due'], 'Cumulative billable tokens are not context size')
        self.chat.remember_usage({'usage':{'last':{'totalTokens':100000}}})
        self.assertTrue(self.chat.public()['rotation_due'])
        self.chat._save()
        self.assertTrue(NotesChat(self.path).public()['rotation_due'])

    def test_http_context_limit_rotates_before_new_caller_without_extra_ready(self):
        self.submit_note(result={'usage':{'last':{'totalTokens':800}, 'modelContextWindow':1000}})
        original = self.chat.public()
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'result':NOTE, 'thread_id':'rotated-native'}) as run:
                conn = HTTPConnection('127.0.0.1', httpd.server_port)
                conn.request('POST', '/api/run', json.dumps({
                    'query':'Seller called about appointment. Draft only.', 'workflow_route':'xa-notes',
                    'request_id':'context-rotation', 'notes_chat_enabled':True, 'new_chat':True,
                    'notes_chat_context':{'id':original['id'], 'call_id':original['call_id'], 'action':'new_call'}
                }), {'Content-Type':'application/json'})
                result = json.loads(conn.getresponse().read())
                conn.close()
                self.assertEqual(result['status'], 'finished')
                self.assertNotEqual(result['notes_chat']['id'], original['id'])
                self.assertEqual(result['notes_chat']['rotation_reason'], 'context_limit')
                self.assertEqual(run.call_count, 1)
                self.assertIsNone(run.call_args.kwargs['resume_thread'])
                self.assertEqual(self.chat.state['archived_sessions'][-1]['thread_id'], 'native-one')
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_direct_first_call_skips_ready_and_retains_thread_for_follow_up(self):
        chat = NotesChat(self.path.with_name('direct.json'))
        prepared = chat.prepare('revision-one', self.warm, defer=True)
        self.assertEqual(len(self.warms), 1, 'No extra ready model turn')
        self.assertFalse(prepared['notes_chat']['ready'], 'Do not claim a model warm-up happened')
        calls = []
        def run(text, thread, action, post, call_id):
            calls.append((thread, post))
            self.assertTrue(chat.state['running'])
            self.assertIn('first', json.loads(chat.path.read_text())['requests'])
            return {'status':'finished', 'result':NOTE, 'thread_id':'direct-native'}
        state = prepared['notes_chat']
        result = chat.execute('Seller called. post it', 'revision-one', run,
            chat_id=state['id'], call_id=None, action='new_call', request_id='first', post_requested=True)
        self.assertEqual(result['status'], 'finished')
        self.assertTrue(result['notes_chat']['ready'])
        state = result['notes_chat']
        chat.execute('Correction', 'revision-one', run, chat_id=state['id'],
            call_id=state['call_id'], action='follow_up', request_id='follow', post_requested=False)
        self.assertEqual(calls, [(None, True), ('direct-native', False)])

    def test_failed_direct_first_call_cannot_be_automatically_retried(self):
        chat = NotesChat(self.path.with_name('failed-direct.json'))
        state = chat.prepare('revision-one', self.warm, defer=True)['notes_chat']
        def run(*args):
            raise RuntimeError('Lost response after submission')
        result = chat.execute('Seller called. post it', 'revision-one', run,
            chat_id=state['id'], call_id=None, action='new_call', request_id='lost', post_requested=True)
        self.assertEqual(result['status'], 'error')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertEqual(chat.prepare('revision-one', self.warm, defer=True)['status'], 'error')
        self.assertEqual(len(self.warms), 1)

    def test_preflight_block_preserves_diagnostic_and_does_not_strand_first_call(self):
        chat = NotesChat(self.path.with_name('blocked-direct.json'))
        state = chat.prepare('revision-one', self.warm, defer=True)['notes_chat']
        blocked = {'status':'needs_input', 'needs_input':True, 'message':'Reconcile owning sources first.',
                   'result':'Reconcile owning sources first.', 'request_started':False,
                   'turn_submitted':False, 'correction_save':{'status':'blocked'}}
        result = chat.execute('Seller called. post it', 'revision-one', lambda *args:blocked,
            chat_id=state['id'], call_id=None, action='new_call', request_id='blocked', post_requested=True)
        self.assertEqual(result['message'], blocked['message'])
        self.assertEqual(result['status'], 'error')
        self.assertFalse(result['needs_input'])
        self.assertEqual(result['correction_save'], blocked['correction_save'])
        self.assertEqual(result['recovery_action'], 'new_call')
        self.assertIsNone(chat.state.get('call_id'))
        self.assertFalse(chat.public()['attention'])
        self.assertFalse(chat.public()['needs_input'])
        self.assertEqual(chat.state['call_count'], 0)
        self.assertIn('blocked', chat.state['requests'])
        self.assertEqual(chat.prepare('revision-one', self.warm, defer=True)['status'], 'finished')
        completed = chat.execute('Seller called. post it', 'revision-one',
            lambda *args:{'status':'finished','result':NOTE,'thread_id':'first-native'},
            chat_id=state['id'], call_id=None, action='new_call', request_id='repaired', post_requested=True)
        self.assertEqual(completed['status'], 'finished')
        self.assertEqual(chat.state['thread_id'], 'first-native')

    def test_http_preflight_block_can_retry_after_source_repair_without_ready_or_follow_up(self):
        chat = NotesChat(self.path.with_name('http-blocked.json'))
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        def submit(request_id, context):
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            conn.request('POST', '/api/run', json.dumps({
                'query':'Seller called about assessment. Draft only.', 'workflow_route':'xa-notes',
                'request_id':request_id, 'notes_chat_enabled':True, 'notes_chat_context':context
            }), {'Content-Type':'application/json'})
            response = json.loads(conn.getresponse().read())
            conn.close()
            return response
        blocked = {'status':'needs_input','needs_input':True,'response_kind':'maintenance',
            'result':'Reconcile owning sources first.','message':'Reconcile owning sources first.',
            'request_started':False,'turn_submitted':False,'correction_save':{'status':'blocked'}}
        with patch.object(server, '_notes_chat', chat), patch.object(server, 'notes_revision', return_value='revision-one'), \
             patch.object(server, 'run_owned_project', side_effect=[blocked,
                 {'status':'finished','result':NOTE,'thread_id':'repaired-native'}]) as native:
            first = submit('first-blocked', {'id':None,'call_id':None,'action':'new_call'})
            self.assertEqual(first['status'], 'error')
            self.assertEqual(first['message'], blocked['message'])
            self.assertFalse(first['request_started'])
            self.assertFalse(first['notes_chat']['attention'])
            self.assertIsNone(first['notes_chat']['call_id'])
            second = submit('retry-repaired', {'id':first['notes_chat']['id'],
                'call_id':None,'action':'new_call'})
            self.assertEqual(second['status'], 'finished')
            self.assertTrue(second['notes_chat']['ready'])
            self.assertEqual(native.call_count, 2)
            self.assertIsNone(native.call_args.kwargs['resume_thread'])

    def test_preflight_block_does_not_replace_existing_caller_or_posting_intent(self):
        self.submit_note(post=True, result={'needs_input':True})
        before = dict(self.chat.state)
        result = self.submit_note(action='follow_up', post=False, result={
            'status':'needs_input','message':'Reconcile owning sources first.',
            'request_started':False,'turn_submitted':False})
        for key in ('call_id','call_count','thread_id','post_requested','needs_input','attention'):
            self.assertEqual(self.chat.state.get(key), before.get(key), key)
        self.assertEqual(result['recovery_action'], 'follow_up')

    def test_missing_thread_keeps_runtime_failure_diagnostic_but_is_not_retryable(self):
        result = self.submit_note(result={'status':'error','thread_id':None,
            'message':'Synthetic runtime unavailable.'})
        self.assertEqual(result['message'], 'Synthetic runtime unavailable.')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertNotIn('request_started', result)

    def test_separate_chat_preserves_unresolved_state_and_dedup_across_restart(self):
        self.submit_note(post=True, result={'status':'cancelled'}, request='stopped-request')
        self.chat.state['post_receipts'] = [{'call_id':self.chat.state['call_id'], 'note_id':'synthetic-note'}]
        original = dict(self.chat.state)
        result = self.chat.prepare('revision-one', self.warm, separate=True,
                                   expected_id=original['id'], new_call=True, defer=True)
        self.assertEqual(result['status'], 'finished')
        self.assertNotEqual(result['notes_chat']['id'], original['id'])
        self.assertFalse(result['notes_chat']['attention'])
        self.assertNotIn('post_requested', self.chat.state)
        archived = self.chat.state['archived_sessions'][-1]
        self.assertTrue(archived['attention'])
        self.assertTrue(archived['post_requested'])
        self.assertEqual(archived['post_receipts'], original['post_receipts'])
        self.assertEqual(archived['call_id'], original['call_id'])
        self.assertEqual(len(self.warms), 1, 'Separating does not warm up or replay a note')
        restored = NotesChat(self.path)
        restored.restore(original['id'], original['call_id'])
        self.assertTrue(restored.public()['attention'])
        self.assertTrue(restored.state['post_requested'])
        self.assertEqual(restored.state['thread_id'], 'native-one')
        runner = unittest.mock.Mock()
        replay = restored.execute('Do not replay', 'revision-one', runner,
            chat_id=original['id'], call_id=original['call_id'], action='follow_up',
            request_id='stopped-request', post_requested=True)
        self.assertEqual(replay['status'], 'error')
        runner.assert_not_called()

    def test_separate_chat_requires_matching_idle_state(self):
        self.submit_note(result={'needs_input':True})
        original = self.chat.public()
        self.assertEqual(self.chat.prepare('revision-one', self.warm, separate=True,
                         expected_id='stale-tab', defer=True)['status'], 'error')
        self.assertEqual(self.chat.public()['id'], original['id'])
        self.chat.lock.acquire()
        try:
            self.assertEqual(self.chat.prepare('revision-one', self.warm, separate=True,
                             expected_id=original['id'], defer=True)['status'], 'busy')
            with self.assertRaises(ValueError):
                self.chat.restore(original['id'], original['call_id'])
        finally:
            self.chat.lock.release()
        result = self.chat.prepare('revision-one', self.warm, separate=True,
                                   expected_id=original['id'], defer=True)
        self.assertEqual(result['status'], 'finished')
        self.assertTrue(self.chat.state['archived_sessions'][-1]['needs_input'])
        current = self.chat.public()['id']
        with self.assertRaises(ValueError):
            self.chat.restore(original['id'], 'wrong-call')
        self.assertEqual(self.chat.public()['id'], current)

    def test_http_new_chat_after_stop_is_separate_and_old_verification_resumes_original(self):
        self.submit_note(post=True, result={'status':'cancelled'})
        original = self.chat.public()
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        def submit(query, context, request_id, **extra):
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            conn.request('POST', '/api/run', json.dumps({
                'query':query, 'workflow_route':'xa-notes', 'request_id':request_id,
                'notes_chat_enabled':True, 'notes_chat_context':context, **extra
            }), {'Content-Type':'application/json'})
            result = json.loads(conn.getresponse().read())
            conn.close()
            return result
        try:
            with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'result':NOTE, 'thread_id':'separate-native'}) as run:
                new = submit('Seller called about appointment. Draft only.',
                    {'id':original['id'], 'call_id':original['call_id'], 'action':'new_call'},
                    'separate-request', new_chat=True)
                self.assertEqual(new['status'], 'finished')
                self.assertNotEqual(new['notes_chat']['id'], original['id'])
                self.assertNotEqual(new['notes_chat']['call_id'], original['call_id'])
                self.assertEqual(new['notes_chat']['rotation_reason'], 'separate_call')
                self.assertFalse(new['task_post_requested'], 'Old posting intent must not leak into the new caller')
                self.assertEqual(run.call_count, 1)
                self.assertIsNone(run.call_args.kwargs['resume_thread'])
                run.return_value = {'status':'finished', 'result':'Outcome checked. No changes made.', 'thread_id':'native-one'}
                checked = submit('Verify the previous outcome without making changes.',
                    {'id':original['id'], 'call_id':original['call_id'], 'action':'follow_up'},
                    'verify-original', new_chat=False, notes_recovery='verify')
                self.assertEqual(checked['response_kind'], 'verification')
                self.assertEqual(checked['notes_chat']['id'], original['id'])
                self.assertEqual(checked['notes_chat']['call_id'], original['call_id'])
                self.assertTrue(checked['notes_chat']['attention'], 'Checking must not silently settle an uncertain post')
                self.assertEqual(run.call_args.kwargs['resume_thread'], 'native-one')
                self.assertEqual(run.call_count, 2, 'Recovery has no new Ready turn or original-post replay')
                original_lane = self.chat.for_session(original['id'])
                self.assertTrue(original_lane.state['post_requested'], 'Pending intent remains only on the original caller')
                self.assertEqual(self.chat.state['id'], new['notes_chat']['id'], 'Reopening a saved call must not replace the newer caller')
                self.assertFalse(self.chat.state['post_requested'], 'The newer caller cannot inherit the saved caller’s posting intent')
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_ready_once_same_thread_many_distinct_calls_and_explicit_post(self):
        self.ready()
        self.assertEqual(len(self.warms), 1)
        first = self.submit_note()
        self.submit_note('post it', action='follow_up', post=True)
        second = self.submit_note('DIFFERENT PRIVATE CALLER')
        self.assertEqual([x[0] for x in self.calls], ['native-one'] * 3)
        self.assertEqual([x[2] for x in self.calls], [False, True, False])
        self.assertEqual(self.calls[0][3], self.calls[1][3])
        self.assertNotEqual(first['notes_chat']['call_id'], second['notes_chat']['call_id'])
        self.assertEqual(second['notes_chat']['call_count'], 2)
        self.assertNotIn('PRIVATE', self.path.read_text())
        self.assertNotIn('Reason for Call', self.path.read_text())

    def test_ready_requires_full_source_read_evidence(self):
        chat = NotesChat(self.path.with_name('full-load.json'))
        output = {'status':'finished', 'result':'Ready when you are.', 'thread_id':'prepared-native'}
        with patch.object(server, '_notes_chat', chat), patch.object(server, 'run_project', return_value=output):
            self.source_loaded.return_value = False
            incomplete = server.prepare_notes_chat()
            self.assertEqual(incomplete['status'], 'error')
            self.assertFalse(incomplete['notes_chat']['ready'])
            self.source_loaded.return_value = True
            ready = server.prepare_notes_chat()
            self.assertTrue(ready['notes_chat']['ready'])
            server.prepare_notes_chat()
            self.assertEqual(self.source_loaded.call_count, 2, 'Prepared sessions must not reread the source')

    def test_post_intent_only_survives_pending_question_and_can_be_cancelled(self):
        self.submit_note(post=True, result={'needs_input': True})
        rejected = self.submit_note()
        self.assertEqual(rejected['status'], 'error')
        self.assertEqual(len(self.calls), 1)
        self.submit_note('answer', action='follow_up', post=None)
        self.assertTrue(self.calls[-1][2])
        self.submit_note('wording correction', action='follow_up', post=None)
        self.assertFalse(self.calls[-1][2], 'Completed post authorization is consumed')
        self.submit_note(post=True, result={'needs_input': True})
        self.submit_note('draft only', action='follow_up', post=False)
        self.assertFalse(self.calls[-1][2])

    def test_http_corrected_repost_retains_caller_and_deduplicates_matching_body_receipt(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        corrected = NOTE.replace('Confirmed the refresh.', 'Confirmed the appointment time.')
        initial_query = '+1 202-555-0123 synthetic caller about an appointment. post it'
        correction = 'You were supposed to include the appointment time.'
        calls = []

        def receipt(note, note_id):
            return {'note_id': note_id, 'customer_url':
                    'https://opshub.apps.opendoor.com/customers/synthetic-caller',
                    'body_sha256': server.note_receipts.body_hash(note.split('```\n')[1].split('\n```')[0])}

        def model(query, workspace, source, **kwargs):
            calls.append((query, kwargs.get('resume_thread')))
            note = NOTE if query == initial_query else corrected
            result = {'status': 'finished', 'thread_id': 'native-one', 'result': note}
            if query in {initial_query, 'post it again'}:
                result['note_receipts'] = [receipt(note, 'synthetic-' + str(len(calls)))]
            elif query == 'post the corrected note':
                # An old receipt for a different body cannot prove this post.
                result['note_receipts'] = [receipt(NOTE, 'synthetic-old')]
            return result

        worker_calls=[]
        def correction_transport(prompt, route, **kwargs):
            worker_calls.append(kwargs.get('mode'))
            return {'status':'finished','result':corrected,
                    **({'note_receipts':[receipt(corrected,'synthetic-corrected')]}
                       if kwargs.get('mode')=='opshub-post' else {})}

        state = self.chat.public()
        source=server.resolve_source(next(row['source'] for row in server.load_registry() if row['id']=='xa-notes'))
        with patch.object(server, '_notes_chat', self.chat), \
                patch.object(server, 'notes_revision', return_value='revision-one'), \
                patch.object(server, 'owning_source_catalog') as catalog, \
                patch.object(server, 'preview_source_correction', return_value={'edits':[],
                    'classification':'case_only','save_status':'not_saved','summary':'Synthetic case wording only.'}), \
                patch.object(server, 'execute_with_codex', side_effect=correction_transport), \
                patch.object(server, 'run_project', side_effect=model):
            catalog.return_value.snapshot.return_value={str(source):{'text':'Synthetic note instructions.','route':'xa-notes'}}
            original_call = None
            for index, text in enumerate((initial_query, correction, 'post it again', 'post it with the corrected note')):
                conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
                conn.request('POST', '/api/run', json.dumps({
                    'query': text, 'workflow_route': 'xa-notes',
                    'request_id': f'continuity-{index}', 'notes_chat_enabled': True,
                    'notes_chat_context': {'id': state['id'], 'call_id': state['call_id'],
                                           'action': 'new_call' if index == 0 else 'follow_up'},
                    **({'review_context_id': f'continuity-{index - 1}'} if index else {})}))
                result = json.loads(conn.getresponse().read())
                conn.close()
                self.assertIn('notes_chat', result, result)
                state = result['notes_chat']
                original_call = original_call or state['call_id']
                self.assertEqual(state['call_id'], original_call)
                self.assertEqual(state['call_count'], 1)
                if index in {0, 2}:
                    self.assertEqual(result['post_status'], 'posted')
                    self.assertEqual(result['post_receipt']['body_sha256'],
                                     receipt(NOTE if index == 0 else corrected, 'unused')['body_sha256'])
                elif index == 1:
                    self.assertEqual(result['result'], corrected)
                    self.assertFalse(result.get('task_post_requested'), 'Completed posting intent is not replayed')
                    self.assertNotIn('post_receipt', result)
                else:
                    self.assertEqual(result['post_status'], 'already_posted')
                    self.assertEqual(result['post_receipt']['body_sha256'],receipt(corrected,'unused')['body_sha256'])
        self.assertEqual([thread for _, thread in calls], ['native-one'],'Only the initial caller may run in the operational model')
        self.assertEqual(worker_calls,['correction-plan','opshub-post'],'One isolated correction and one exact post; no replay')
        rows = server._chat_history.list()
        self.assertEqual(len(rows), 4)
        self.assertEqual({server._chat_history.conversation_key(row) for row in rows},
                         {'notes:' + original_call})

    def test_unposted_note_keeps_original_call_and_post_intent(self):
        state = self.chat.public()
        with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'native-one', 'result':NOTE + '\nNOT POSTED: Merge is not yet verified.'}):
            result = server.execute_notes_chat('post it', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'new_call', 'request_id':'blocked-post'})
        self.assertEqual(result['status'], 'partial')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertTrue(self.chat.state['post_requested'])
        self.assertEqual(self.submit_note()['status'], 'error')
        self.submit_note('confirmed primary', action='follow_up', post=None)
        self.assertTrue(self.calls[-1][2])
        self.assertEqual(self.calls[-1][3], result['notes_chat']['call_id'])

    def test_imperative_blockers_retain_question_and_posting_intent(self):
        for report in (
            'Not posted. Customer-detail lookup failed. Please provide the caller email or customer-page link.',
            'Not posted. Duplicate profiles need review. Please choose the primary email.\n\n- primary@example.invalid\n- alternate@example.invalid',
        ):
            with self.subTest(report=report):
                state = self.chat.public()
                with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'native-one', 'result':NOTE + '\n\n' + report}):
                    result = server.execute_notes_chat('post it', {
                        'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                        'notes_action':'follow_up' if state['call_id'] else 'new_call',
                        'request_id':'imperative-' + str(len(report))})
                self.assertTrue(result['needs_input'])
                self.assertTrue(result['notes_chat']['needs_input'])
                self.assertTrue(result['task_post_requested'])
                self.assertIn('Please', result['input_question'])
                self.assertNotIn('post_receipt', result)
                self.assertEqual(self.submit_note()['status'], 'error', 'New caller cannot consume a pending answer')

    def test_assignment_status_keeps_post_pending_without_requesting_details(self):
        status = 'The incorrect phone assignment remains unresolved.'
        for index, ending in enumerate((status, 'ROUTER_INPUT: ' + json.dumps({'question':status}))):
            with self.subTest(ending=ending):
                state = self.chat.public()
                report = NOTE + '\n\nNOT POSTED: The phone is on another profile.\n\n' + ending
                with patch.object(server, '_notes_chat', self.chat), \
                     patch.object(server, 'notes_revision', return_value='revision-one'), \
                     patch.object(server, 'run_project', return_value={'status':'finished',
                         'thread_id':'native-one', 'result':report}) as run:
                    result = server.execute_notes_chat('post it', {
                        'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                        'notes_action':'follow_up' if state['call_id'] else 'new_call',
                        'request_id':'assignment-' + str(index)})
                self.assertEqual(run.call_count, 1)
                self.assertEqual(result['status'], 'partial')
                self.assertFalse(result.get('needs_input'))
                self.assertFalse(result['notes_chat']['needs_input'])
                self.assertTrue(result['notes_chat']['attention'])
                self.assertTrue(result['task_post_requested'])
                self.assertIn(status, result['result'])
                self.assertNotIn('post_receipt', result)

    def test_browser_failure_without_note_is_not_an_operator_question(self):
        report = ('Primary email selected: primary@example.invalid.\n\n'
                  'The required merge is blocked because the browser connection is disconnected '
                  '(native pipe closed). No merge or note post occurred. Reconnect the browser.')
        state = self.chat.public()
        with patch.object(server, '_notes_chat', self.chat), \
             patch.object(server, 'notes_revision', return_value='revision-one'), \
             patch.object(server, 'run_project', return_value={'status':'finished',
                 'thread_id':'native-one', 'result':report}) as run:
            result = server.execute_notes_chat('post it', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'new_call', 'request_id':'synthetic-browser-blocker'})
        self.assertEqual(run.call_count, 1)
        self.assertEqual(result['status'], 'partial')
        self.assertFalse(result['needs_input'])
        self.assertFalse(result['notes_chat']['needs_input'])
        self.assertEqual(result['input_question'], '')
        self.assertTrue(result['notes_chat']['attention'])
        self.assertTrue(result['task_post_requested'])
        self.assertEqual(result['result'], report)
        self.assertNotIn('post_receipt', result)


    def test_verification_report_retains_pending_intent_without_posting(self):
        self.submit_note(post=True, result={'status':'partial'})
        state = self.chat.public()
        report = 'Merge confirmed; secondary email cleanup remains.\nNOT POSTED: Verification only.'
        with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'native-one', 'result':report}) as run:
            result = server.execute_notes_chat('Draft only. Do not post. Verify previous outcome.', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'follow_up', 'request_id':'verify-post', 'notes_recovery':'verify'})
        self.assertEqual(result['status'], 'partial')
        self.assertEqual(result['response_kind'], 'verification')
        self.assertEqual(result['result'], report)
        self.assertTrue(run.call_args.kwargs['project_native'])
        self.assertNotIn('post', run.call_args.kwargs)
        self.assertTrue(self.chat.state['post_requested'])
        self.assertTrue(result['notes_chat']['attention'])
        self.submit_note('finish the remaining steps', action='follow_up', post=None)
        self.assertTrue(self.calls[-1][2])
        self.assertEqual(self.calls[-1][3], state['call_id'])

    def test_retry_and_stale_tab_do_not_run_again(self):
        initial = self.chat.public()
        first = self.submit_note(request='same')
        again = self.submit_note(request='same', call_id=initial['call_id'])
        self.assertEqual(first, again)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.submit_note(call_id=None)['status'], 'error')
        self.assertEqual(len(self.calls), 1)

    def test_restart_resumes_native_thread_and_refuses_old_request_replay(self):
        self.submit_note(request='saved-request')
        original = self.chat.public()
        self.chat = NotesChat(self.path)
        self.assertFalse(self.chat.public()['ready'])
        self.ready()
        self.assertEqual(self.warms[-1], 'native-one')
        self.assertEqual(self.chat.public()['id'], original['id'])
        rejected = self.submit_note(request='saved-request')
        self.assertEqual(rejected['status'], 'error')
        self.assertEqual(len(self.calls), 1)

    def test_instruction_change_and_manual_reset_rotate_only_when_safe(self):
        old = self.chat.public()['id']
        self.assertEqual(self.chat.prepare('revision-two', self.warm)['status'], 'error')
        updated = self.chat.prepare('revision-two', self.warm, reset=True, expected_id=old)
        self.assertNotEqual(updated['notes_chat']['id'], old)
        self.assertIsNone(self.warms[-1])
        current = updated['notes_chat']['id']
        self.assertEqual(self.ready(reset=True, expected_id=old)['status'], 'error')
        self.chat.state['needs_input'] = True
        self.assertEqual(self.ready(reset=True, expected_id=current)['status'], 'error')
        self.assertEqual(self.chat.public()['id'], current)

    def test_changed_instructions_preserve_draft_for_followup_before_rotation(self):
        self.submit_note()
        original = self.chat.public()
        calls = []
        def runner(text, thread, action, intent, call_id):
            calls.append((thread, call_id))
            return {'status': 'finished', 'result': NOTE, 'thread_id': thread}
        response = self.chat.execute('post it', 'revision-two', runner,
            chat_id=original['id'], call_id=original['call_id'], action='follow_up',
            request_id='changed-followup', post_requested=True)
        self.assertEqual(response['status'], 'error')
        self.assertIs(response['request_started'], False)
        self.assertEqual(response['recovery_action'], 'follow_up')
        self.assertEqual(calls, [], 'Stale instructions cannot submit a follow-up')
        self.assertEqual(self.chat.public()['id'], original['id'])
        refreshed = self.chat.prepare('revision-two', self.warm, reset=True, expected_id=original['id'])
        self.assertNotEqual(refreshed['notes_chat']['id'], original['id'])

    def test_current_sources_can_refresh_retained_pending_call_without_reset(self):
        self.submit_note(post=True, result={'needs_input':True})
        original = self.chat.public()
        calls = []
        def runner(text, thread, action, intent, call_id):
            calls.append((thread, call_id, intent))
            return {'status':'finished', 'result':NOTE, 'thread_id':thread,
                    'loaded_instruction_revision':'revision-two'}
        kwargs = dict(chat_id=original['id'], call_id=original['call_id'],
            action='follow_up', request_id='refreshed-followup', post_requested=None,
            refresh_instructions=True)
        stale = self.chat.execute('Yes', 'revision-two', runner, **{**kwargs, 'call_id':'other-call'})
        self.assertEqual(stale['status'], 'error')
        stale_new = self.chat.execute('Other caller', 'revision-two', runner,
            **{**kwargs, 'action':'new_call', 'request_id':'stale-new'})
        self.assertEqual(stale_new['status'], 'error')
        self.assertEqual(calls, [])
        response = self.chat.execute('Yes', 'revision-two', runner, **kwargs)
        self.assertEqual(response['status'], 'finished')
        self.assertEqual(calls, [('native-one', original['call_id'], True)])
        self.assertEqual(self.chat.state['loaded_instruction_revision'], 'revision-two')
        self.assertEqual(self.chat.state['revision'], 'revision-one')
        self.assertEqual(self.chat.public()['id'], original['id'])
        self.assertEqual(self.chat.execute('Yes', 'revision-two', runner, **kwargs), response)
        self.assertEqual(len(calls), 1)
        refreshed = self.chat.prepare('revision-two', self.warm, new_call=True)
        self.assertNotEqual(refreshed['notes_chat']['id'], original['id'])

    def test_failed_same_call_refresh_keeps_pending_intent_and_blocks_new_caller(self):
        self.submit_note(post=True, result={'needs_input':True})
        original = self.chat.public()
        response = self.chat.execute('Yes', 'revision-two',
            lambda *args: {'status':'error', 'message':'Current source unavailable.',
                           'thread_id':'native-one', 'turn_submitted':False},
            chat_id=original['id'], call_id=original['call_id'], action='follow_up',
            request_id='failed-refresh', post_requested=None, refresh_instructions=True)
        self.assertEqual(response['status'], 'error')
        self.assertTrue(self.chat.state['attention'])
        self.assertTrue(self.chat.state['post_requested'])
        self.assertNotIn('loaded_instruction_revision', self.chat.state)
        self.assertEqual(self.chat.state['call_id'], original['call_id'])
        self.assertEqual(self.chat.prepare('revision-two', self.warm, new_call=True)['status'], 'error')
        self.assertEqual(self.chat.state['revision'], 'revision-one')
        self.assertEqual(self.chat.public()['id'], original['id'])

    def test_server_refreshes_current_sources_on_same_call_and_keeps_post_intent(self):
        self.submit_note(post=True, result={'needs_input':True})
        original = self.chat.public()
        result = {'status':'finished', 'result':NOTE, 'thread_id':'native-one',
                  'source_attachment_sha256':'checked-current-source'}
        payload = {'notes_chat_id':original['id'], 'notes_call_id':original['call_id'],
                   'notes_action':'follow_up', 'request_id':'server-refresh'}
        with patch.object(server, '_notes_chat', self.chat), \
             patch.object(server, 'notes_revision', return_value='revision-two'), \
             patch.object(server, 'run_owned_project', return_value=result) as native:
            response = server.execute_notes_chat('Yes, same person', payload)
        self.assertEqual(native.call_count, 1)
        self.assertEqual(native.call_args.args[0], 'Yes, same person')
        self.assertEqual(native.call_args.kwargs['resume_thread'], 'native-one')
        self.assertTrue(native.call_args.kwargs['attach_source'])
        sources = [str(path) for path in native.call_args.kwargs['native_refresh_sources']]
        self.assertTrue(any(path.endswith('AGENTS.md') for path in sources))
        self.assertTrue(any('xa-admin-account-merge' in path for path in sources))
        self.assertTrue(any('browser-navigation/SKILL.md' in path for path in sources))
        self.assertTrue(any('browser-navigation/references/agent360-execution.md' in path for path in sources))
        self.assertFalse(any(path.endswith(('.js', '.mjs', '.py')) for path in sources),
                         'Shared executable helpers stay on-demand, not a second instruction bundle')
        self.assertTrue(response['task_post_requested'])
        self.assertEqual(response['notes_chat']['call_id'], original['call_id'])
        self.assertEqual(self.chat.state['loaded_instruction_revision'], 'revision-two')

    def test_duplicate_correction_refresh_keeps_original_call_and_posting_pending(self):
        self.submit_note(post=True, result={'status':'partial',
            'result':NOTE + '\n\nNot posted. The second profile has no removable phone.'})
        original = self.chat.public()
        requests = list(self.chat.state['requests'])
        correction = ('These two retained profiles are duplicates for Alex Example. '
                      'Merge into the selected alex@example.invalid profile; retain the original caller number.')
        result = {'status':'finished', 'thread_id':'native-one',
                  'source_attachment_sha256':'checked-current-merge-source',
                  'result':NOTE + '\n\nNot posted. Admin merge verified; survivor contact cleanup remains blocked.'}
        payload = {'notes_chat_id':original['id'], 'notes_call_id':original['call_id'],
                   'notes_action':'follow_up', 'request_id':'bound-duplicate-correction'}
        with patch.object(server, '_notes_chat', self.chat), \
             patch.object(server, 'notes_revision', return_value='corrected-merge-revision'), \
             patch.object(server, 'run_owned_project', return_value=result) as native:
            response = server.execute_notes_chat(correction, payload)
            repeated = server.execute_notes_chat(correction, payload)
        self.assertEqual(native.call_count, 1, 'A duplicate continuation cannot replay the action')
        self.assertEqual(native.call_args.args[0], correction, 'Forward the exact operator correction')
        self.assertEqual(native.call_args.kwargs['resume_thread'], 'native-one')
        merge = next(row for row in server.load_registry() if row['id'] == 'xa-admin-account-merge')
        self.assertIn(server.resolve_source(merge['source']), native.call_args.kwargs['native_refresh_sources'])
        self.assertTrue(native.call_args.kwargs['attach_source'])
        self.assertEqual(response['notes_chat']['id'], original['id'])
        self.assertEqual(response['notes_chat']['call_id'], original['call_id'])
        self.assertEqual(self.chat.state['requests'], requests + ['bound-duplicate-correction'])
        self.assertTrue(response['task_post_requested'])
        self.assertTrue(response['notes_chat']['attention'])
        self.assertEqual(response['status'], 'partial', 'A merge alone is not a note-post receipt')
        self.assertNotIn('post_receipt', response)
        self.assertEqual(response, repeated)

    def test_phone_assignment_button_retains_original_call_and_post_intent(self):
        page = (Path(__file__).resolve().parents[1] / 'index.html').read_text()
        import re
        commands = re.findall(r"'((?:Merge and post note|Post note only)\. Recheck the saved phone assignment[^'\n]*)'", page)
        self.assertEqual(len(commands), 2)
        for index, command in enumerate(commands):
            with self.subTest(command=command):
                self._check_assignment_action(command, index)

    def _check_assignment_action(self, command, index):
        if index:
            self.chat = NotesChat(self.path.parent / 'note-only-fixture.json')
            self.chat.prepare('revision-one', self.warm)
        self.submit_note(post=True, result={'status':'finished','needs_input':True,
            'result':'The note is still pending. Would you like me to post it directly to the verified profile and leave the other account untouched?'})
        call = self.chat.public()
        payload = {'notes_chat_id':call['id'], 'notes_call_id':call['call_id'],
                   'notes_action':'follow_up', 'request_id':'recheck-assignment-'+str(index)}
        with patch.object(server, '_notes_chat', self.chat), \
             patch.object(server, 'run_owned_project', return_value={'status':'finished',
                 'thread_id':'native-one','result':NOTE+'\n\nNot posted. Account review pending.'}) as native:
            response = server.execute_notes_chat(command, payload)
            self.assertEqual(response, server.execute_notes_chat(command, payload))
        self.assertEqual(native.call_count, 1)
        self.assertEqual(native.call_args.args[0], command)
        self.assertEqual(native.call_args.kwargs['resume_thread'], 'native-one')
        self.assertEqual(response['notes_chat']['call_id'], call['call_id'])
        self.assertTrue(response['task_post_requested'])
        self.assertNotIn('post_receipt', response)

    def test_bound_background_stop_refreshes_merge_source_and_retains_original_call(self):
        self.submit_note(post=True, result={'status':'partial',
            'result':'Account merge blocked before submission. Admin reported focus. The note remains pending.'})
        original = self.chat.public()
        payload = {'notes_chat_id':original['id'], 'notes_call_id':original['call_id'],
                   'notes_action':'follow_up', 'request_id':'background-continue'}
        result = {'status':'finished','thread_id':'native-one','source_attachment_sha256':'current',
                  'result':NOTE + '\n\nNot posted. Admin merge verified; contact cleanup remains pending.'}
        with patch.object(server, '_notes_chat', self.chat), \
             patch.object(server, 'run_owned_project', return_value=result) as native:
            response = server.execute_notes_chat('Continue merge and note', payload)
            self.assertEqual(response,server.execute_notes_chat('Continue merge and note', payload))
        self.assertEqual(native.call_count,1)
        self.assertEqual(native.call_args.kwargs['resume_thread'],'native-one')
        merge = next(row for row in server.load_registry() if row['id']=='xa-admin-account-merge')
        owner = server.resolve_source(merge['source'])
        self.assertIn(owner,native.call_args.kwargs['native_refresh_sources'])
        self.assertIn('io.openKeeper',owner.read_text())
        self.assertEqual(response['notes_chat']['call_id'],original['call_id'])
        self.assertTrue(response['task_post_requested'])
        self.assertNotIn('post_receipt',response)
        self.assertEqual(response['status'],'partial')

    def test_new_call_rotates_settled_stale_session_without_replaying(self):
        self.submit_note(request='completed-request')
        original = self.chat.public()
        prepared = self.chat.prepare('revision-two', self.warm, new_call=True)
        self.assertEqual(prepared['status'], 'finished')
        self.assertNotEqual(prepared['notes_chat']['id'], original['id'])
        self.assertIsNone(self.warms[-1])
        self.assertEqual(len(self.calls), 1)
        self.assertIn('completed-request', self.chat.state['requests'])
        self.assertEqual(self.chat.state['archived_sessions'][-1]['call_id'], original['call_id'])

    def test_new_call_cannot_rotate_unresolved_stale_session(self):
        for flag in ('attention', 'needs_input'):
            with self.subTest(flag=flag):
                self.chat.state.update(attention=False, needs_input=False)
                self.chat.state[flag] = True
                original = dict(self.chat.state)
                result = self.chat.prepare('revision-two', self.warm, new_call=True)
                self.assertEqual(result['status'], 'error')
                self.assertEqual(self.chat.state, original)
                self.assertEqual(len(self.warms), 1)

    def test_interruption_stays_uncertain_after_restart(self):
        self.chat.state.update(running=True, post_requested=True)
        self.chat._save()
        self.chat = NotesChat(self.path)
        self.assertTrue(self.chat.public()['attention'])
        self.assertEqual(self.submit_note()['status'], 'error')
        self.assertEqual(self.ready(reset=True, expected_id=self.chat.public()['id'])['status'], 'error')

    def test_concurrent_turn_is_rejected(self):
        self.chat.lock.acquire()
        try:
            self.assertEqual(self.submit_note()['status'], 'error')
            self.assertEqual(self.ready()['status'], 'busy')
            self.assertEqual(self.calls, [])
        finally:
            self.chat.lock.release()

    def test_http_second_ready_observes_busy_then_completed_preparation(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        entered, release = threading.Event(), threading.Event()
        first_response = []
        def model(*args, **kwargs):
            entered.set()
            release.wait(3)
            return {'status':'finished', 'result':'Ready when you are.', 'thread_id':'shared-ready-thread'}
        def request(action):
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/notes-chat', json.dumps({'action':action}), {'Content-Type':'application/json'})
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            result = json.loads(response.read()); conn.close()
            return result
        chat = NotesChat(self.path.with_name('concurrent-ready.json'))
        try:
            with patch.object(server, '_notes_chat', chat), patch.object(server, 'run_project', side_effect=model) as native:
                worker = threading.Thread(target=lambda: first_response.append(request('ready')))
                worker.start()
                self.assertTrue(entered.wait(2))
                second = request('ready')
                self.assertEqual(second['status'], 'busy')
                self.assertTrue(second['notes_chat']['running'])
                self.assertEqual(native.call_count, 1)
                release.set(); worker.join(3)
                self.assertEqual(first_response[0]['status'], 'finished')
                status = request('status')
                self.assertTrue(status['notes_chat']['ready'])
                self.assertFalse(status['notes_chat']['running'])
                self.assertEqual(native.call_count, 1, 'Checking completion must not start another ready turn')
        finally:
            release.set()
            httpd.shutdown(); httpd.server_close()

    def test_correction_maintenance_save_is_verified_and_next_call_is_unblocked(self):
        self.submit_note()
        project = self.path.parent / 'project'
        project.mkdir()
        agents = project / 'AGENTS.md'
        agents.write_text('Existing instructions.\n')
        source = project / 'SKILL.md'
        source.write_text('---\nname: xa-notes\ndescription: Synthetic notes\n---\nUse existing rules.\n')
        catalog = owning_catalog_fixture(self, project, 'xa-notes', source, [source, agents])
        def model(query, workspace, source, **kwargs):
            agents.write_text('Existing instructions.\nKeep the corrected expansion.\n')
            return {'status':'finished', 'thread_id':'native-one', 'source_edit_paths':[str(agents)], 'result':
                'Saved the correction.'}
        state = self.chat.public()
        with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'workflow_workspace', return_value=project), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', side_effect=model), patch.object(server, 'resolve_source', return_value=source), patch.object(server,'owning_source_catalog',side_effect=catalog):
            result = server.execute_notes_chat('Save this standing correction.', {
                'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                'notes_action':'follow_up', 'request_id':'maintenance'})
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['response_kind'], 'maintenance')
        self.assertEqual(result['correction_save']['status'], 'saved')
        self.assertEqual(result['result'], 'Saved the correction.')
        self.assertFalse(result['notes_chat']['attention'])
        self.assertEqual(self.submit_note()['status'], 'finished')

    def test_maintenance_cannot_hide_invalid_post_or_unmarked_note(self):
        self.submit_note()
        project = self.path.parent / 'project'
        project.mkdir()
        (project / 'AGENTS.md').write_text('Existing instructions.')
        state = self.chat.public()
        for index, (query, text) in enumerate([
            ('Normal shorthand', 'Not a valid note.'),
            ('post it', 'Saved.\nROUTER_CORRECTION: ' + json.dumps({
                'kind':'maintenance', 'status':'saved', 'paths':[]})),
        ]):
            with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'workflow_workspace', return_value=project), patch.object(server, 'notes_revision', return_value='revision-one'), patch.object(server, 'run_project', return_value={'status':'finished', 'thread_id':'native-one', 'result':text}):
                result = server.execute_notes_chat(query, {
                    'notes_chat_id':state['id'], 'notes_call_id':state['call_id'],
                    'notes_action':'follow_up', 'request_id':f'invalid-{index}'})
            self.assertEqual(result['status'], 'partial')
            self.assertFalse(result['needs_input'], 'Invalid output without a question is a blocker, not an answer request')
            self.assertTrue(result['notes_chat']['attention'])
            self.assertEqual(result['result'], text)
            self.assertNotIn('response_kind', result)

    def test_http_new_call_refreshes_stale_instructions_before_submission(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        model_calls = []

        def model(query, workspace, source, **kwargs):
            model_calls.append(query)
            return {'status': 'finished', 'result': 'Ready when you are.' if query == 'ready' else NOTE,
                    'thread_id': kwargs.get('resume_thread') or 'fresh-native'}

        def submit(state, request_id):
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            conn.request('POST', '/api/run', json.dumps({
                'query': 'Seller called about appointment. Draft only.', 'workflow_route': 'xa-notes',
                'request_id': request_id, 'notes_chat_enabled': True,
                'notes_chat_context': {'id': state['id'], 'call_id': state['call_id'], 'action': 'new_call'}
            }), {'Content-Type': 'application/json'})
            result = json.loads(conn.getresponse().read())
            conn.close()
            return result

        original = self.chat.public()
        self.chat.state['attention'] = True
        try:
            with patch.object(server, '_notes_chat', self.chat), patch.object(server, 'notes_revision', return_value='revision-two'), patch.object(server, 'run_project', side_effect=model):
                rejected = submit(original, 'stale-pending')
                self.assertEqual(rejected['status'], 'error')
                self.assertIs(rejected['request_started'], False)
                self.assertEqual(rejected['recovery_action'], 'new_call')
                self.assertEqual(model_calls, [])
                self.chat.state['attention'] = False
                result = submit(original, 'stale-new-call')
                self.assertEqual(result['status'], 'finished')
                self.assertNotEqual(result['notes_chat']['id'], original['id'])
                self.assertEqual(result['notes_chat']['call_count'], 1)
                self.assertEqual(model_calls, ['Seller called about appointment. Draft only.'])
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_http_warm_then_draft_post_new_call_use_same_native_thread(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        model_calls = []
        def model(query, workspace, source, **kwargs):
            model_calls.append((query, kwargs))
            result = 'Ready when you are.' if query == 'ready' else NOTE
            if query == 'Save standing guidance':
                path = Path(workspace) / 'AGENTS.md'
                result = 'The guidance is already saved.'
            if query == 'post it':
                result += '\nPOSTED: test-receipt LINK: https://opshub.apps.opendoor.com/customers/test-caller'
                result += '\nROUTER_MERGE: '+json.dumps({'status':'completed','customer_url':'https://opshub.apps.opendoor.com/customers/test-caller','primary_email':'test@example.invalid','primary_phone':'+15555550100'})
            return {'status': 'finished', 'result': result, 'thread_id': kwargs.get('resume_thread') or 'http-native'}
        def request(path, payload):
            conn = HTTPConnection('127.0.0.1', httpd.server_port)
            conn.request('POST', path, json.dumps(payload), {'Content-Type': 'application/json'})
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            data = json.loads(response.read()); conn.close()
            return data
        # A separate empty persisted chat exercises real warm-up through HTTP.
        test_chat = NotesChat(self.path.with_name('http.json'))
        try:
            with patch.object(server, '_notes_chat', test_chat), patch.object(server, 'run_project', side_effect=model), patch.object(
                    server,'preview_source_correction',return_value={'edits':[], 'save_status':'already_covered',
                        'classification':'execution_issue', 'summary':'Existing source guidance applies.',
                        'evidence':[{'path':'/synthetic/SKILL.md','text':'Existing standing guidance is already present.'}]}) as source_review:
                ready = request('/api/notes-chat', {'action': 'ready'})
                state = ready['notes_chat']
                for index, (text, action) in enumerate([('Seller called about refresh.', 'new_call'), ('post it', 'follow_up'), ('Save standing guidance', 'follow_up'), ('Agent called for appointment.', 'new_call')]):
                    result = request('/api/run', {'query': text, 'workflow_route': 'xa-notes',
                        'request_id': f'http-{index}', 'notes_chat_enabled': True,
                        'notes_chat_context': {'id': state['id'], 'call_id': state['call_id'], 'action': action}})
                    self.assertEqual(result['status'], 'finished')
                    state = result['notes_chat']
                    if text == 'Save standing guidance':
                        self.assertEqual(result['response_kind'], 'maintenance')
                        self.assertEqual(result['correction_save']['status'],'already_covered')
                        self.assertTrue(result['correction_save']['evidence_verified'])
                        self.assertNotIn('ROUTER_CORRECTION', result['result'])
                        self.assertFalse(state['attention'])
                    if text == 'post it':
                        self.assertEqual(result['post_status'], 'posted')
                        self.assertEqual(result['merge_receipt']['primary_email'], 'test@example.invalid')
                        self.assertNotIn('ROUTER_MERGE', result['result'])
                        self.assertEqual(model_calls[-1][1]['timeout'], 900)
                        saved = request('/api/notes-chat', {'action':'status'})
                        self.assertEqual(saved['latest_response']['post_status'], 'posted')
                self.assertEqual(state['call_count'], 2)
                self.assertEqual([text for text, _ in model_calls], ['ready', 'Seller called about refresh.', 'post it', 'Agent called for appointment.'])
                self.assertEqual(source_review.call_count,1)
                for _, kwargs in model_calls:
                    self.assertTrue(kwargs['project_native'])
                    self.assertNotIn('adapter_context', kwargs)
                    self.assertNotIn('preload_source', kwargs)
                    self.assertNotIn('post', kwargs)
                for _, kwargs in model_calls[1:]:
                    self.assertEqual(kwargs['resume_thread'], 'http-native')
        finally:
            httpd.shutdown(); httpd.server_close()


if __name__ == '__main__':
    unittest.main()
