"""Owner + Router synthetic completion checks. No models, browsers or live MCP."""
import copy
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_server
import escalation_completion
import escalations
import server
from test_support import isolate_app_state

ADDRESS = '123 Example St, Test City, VA 22000'
CUSTOMER = 'https://opshub.apps.opendoor.com/customers/synthetic-caller'
PROPERTY = 'https://opshub.apps.opendoor.com/property/synthetic-property'
BODY = ('Property Address: ' + ADDRESS + '\n\nReason for Call: Seller called about their Final Offer.'
        '\n\nCustomer Concerns: Wants to discuss the offer.'
        '\n\nSolution Offered: Prepared an escalation to Synthetic Advisor.\n\nFollow Up Link:')
MESSAGE = '<@UFAKE> [' + ADDRESS + '](' + PROPERTY + ')\nSeller <' + CUSTOMER + '|Synthetic Caller> called about their Final Offer.'


def content(value):
    return {'content':[{'type':'text', 'text':json.dumps(value)}]}


def response():
    return {'status':'finished', 'session_id':'synthetic-thread', 'result':'```\n' + BODY + '\n```',
            'escalation_evidence':{'draft':{'draft_id':'synthetic-draft'}}}


def event(tool, args, value, *, namespace='opshub'):
    return {'type':'item.completed', 'item':{'type':'mcp_tool_call', 'status':'completed',
        'server':namespace, 'tool':tool, 'arguments':args, 'result':content(value)}}


class CompletionTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        sources = server.owning_source_catalog().completion_snapshot('xa-quick-slack')
        self.adapter = escalation_completion.Completion(sources, Path.cwd(), 'synthetic-revision')
        self.owner = self.adapter.owner
        self.adapter.begin()
        self.draft = event('slack.slack_send_message_draft', {'channel_id':'CFAKE','message':MESSAGE},
                           {'draft_id':'synthetic-draft'}, namespace='codex_apps')
        variables = {'contextType':'CONTACT','contextIdentifier':'synthetic-caller','body':BODY,'createdByToken':'SYNTHETIC-OPERATOR'}
        self.preview = event('call_operation', {'operation_name':'CreateCustomerNote','dry_run':True,'variables':variables},
                             {'_dry_run':True,'would_execute':{'operation':'CreateCustomerNote','variables':variables}})
        self.adapter.observe(self.draft)
        self.adapter.observe(self.preview)
        self.assertIsNone(self.adapter.prepare(response()))
        self.snapshot = self.adapter.observer.prepare(response())  # historical fixture only
        self.assertIsNotNone(self.snapshot)
        self.calls = []

    def search(self, *, message=MESSAGE, channel='CFAKE', stamp=None, extra=''):
        stamp = stamp or ('%.6f' % time.time())
        url = 'https://opendoor.slack.com/archives/' + channel + '/p' + stamp.replace('.', '')
        return content({'pagination_info':'End of results - No more pages available.',
            'results':'## Messages (1 results)\n### Result 1 of 1\nChannel: #synthetic (ID: ' + channel + ')\nMessage_ts: ' + stamp
            + '\nPermalink: [Open](' + url + ')\nText: \n' + message + '\n\n---\n' + extra})

    def call(self, namespace, tool, args):
        self.calls.append((namespace,tool,copy.deepcopy(args)))
        if namespace == 'codex_apps':
            return self.search()
        return content({'notes':{'createNote':{'note':{'id':'synthetic-note'}}}})

    def simulate_reviewed(self, snapshot, call, before, done):
        # Synthetic approval transport exercises the retained journal and receipt
        # paths only. Production sends old drafts to the checked owner.
        def reviewed(args, url):
            before(args, url)
            data = self.owner.data(call('opendoor-opshub','opshub_execute_mutation',{**args,'confirmed':True}))
            try:
                return data['notes']['createNote']['note']['id']
            except (TypeError,KeyError):
                return None
        return self.owner.complete(snapshot, call, reviewed, done)

    def test_complete_uses_one_search_one_post_and_returns_actual_receipt(self):
        writes, receipts = [], []
        result = self.simulate_reviewed(self.snapshot, self.call, lambda args,url:writes.append(args), lambda *args:receipts.append(args))
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(len(writes), 1)
        self.assertEqual(len(receipts), 1)
        self.assertEqual(result['execution_mode'], 'direct-post-completion')
        posted = self.calls[1][2]
        self.assertTrue(posted['confirmed'])
        self.assertEqual(posted['variables']['contextIdentifier'], 'synthetic-caller')
        self.assertIn('Solution Offered: Escalated to Synthetic Advisor.', posted['variables']['body'])
        self.assertTrue(posted['variables']['body'].endswith(PROPERTY))
        self.assertNotIn('SYNTHETIC-OPERATOR', json.dumps(result))
        self.assertEqual(result['note_receipts'][0]['note_id'], 'synthetic-note')

    def test_posting_and_readback_share_the_same_pure_completed_body(self):
        url='https://opendoor.slack.com/archives/CFAKE/p1234567890123456'
        body=self.adapter.posted_body(BODY,url,PROPERTY)
        self.assertEqual(body,BODY.replace('Prepared an escalation to','Escalated to')+' '+url+'\n\n'+PROPERTY)
        self.assertEqual(self.calls,[],'Formatting a read-back expectation never calls a connector')
        for original,link,prop in [(BODY+' already linked',url,PROPERTY),(BODY,'https://example.invalid',PROPERTY),
                                   (BODY,url,CUSTOMER)]:
            with self.assertRaises(ValueError):self.adapter.posted_body(original,link,prop)

    def test_historical_dry_run_cannot_submit_even_under_full_access(self):
        item=self.item()
        item['post_completion']['body']+=' altered'
        with patch.object(app_server,'client_lease') as lease, patch.object(escalation_completion.shutil,'which',return_value='fake'):
            with self.assertRaises(escalation_completion.CompletionBlocked) as raised:
                self.adapter.post(item,lambda *a:self.fail('journaled'),lambda *a:self.fail('posted'))
            self.assertEqual(raised.exception.phase,'saved_note_check')
            self.assertTrue(raised.exception.checked_fallback)
            lease.return_value.__enter__.return_value.direct_tools.return_value.__enter__.return_value.assert_not_called()

    def test_draft_or_preview_alone_never_establishes_post_readiness(self):
        for events in ([], [self.draft], [self.preview]):
            observer = self.owner.Observer()
            for value in events:
                observer.observe(value)
            self.assertIsNone(observer.prepare(response()))

    def test_eligible_refuses_a_draft_for_a_different_verified_caller(self):
        """Recovery identity must match the draft's own destination."""
        with patch.object(app_server, 'permission_settings', return_value={'approvalPolicy':'never'}):
            self.assertTrue(self.adapter.eligible(self.item()))
            for caller in ('synthetic-caller', 'other-caller'):
                item = self.item()
                item['case_links'] = ['https://opshub.apps.opendoor.com/customers/' + caller]
                with self.subTest(caller=caller):
                    self.assertEqual(self.adapter.eligible(item), caller == 'synthetic-caller')
            item = self.item()
            item['case_links'] = ['https://opshub.apps.opendoor.com/property/synthetic-property']
            self.assertTrue(self.adapter.eligible(item), 'A property-only identity does not block its caller')

    def item(self):
        saved = {**copy.deepcopy(self.snapshot), 'source_revision':self.adapter.revision,
                 'origin_request_id':'synthetic-request'}
        return {'session_id':'synthetic-thread', 'post_completion':saved,
                'state':{'stage':'drafted', 'draft_id':saved['draft_id']},
                'note_targets':{'https://opshub.apps.opendoor.com/customers/synthetic-caller':saved['body_sha256']}}

    def test_incomplete_changed_threaded_or_multi_contact_draft_is_not_ready(self):
        for kind in ('body','customer','multi','thread','question','address','dry-run-error','existing-links'):
            draft, preview, result = copy.deepcopy(self.draft), copy.deepcopy(self.preview), response()
            if kind == 'body':result['result'] = result['result'].replace('Wants to discuss', 'Changed')
            if kind == 'customer':draft['item']['arguments']['message'] = MESSAGE.replace('synthetic-caller','wrong-caller')
            if kind == 'multi':draft['item']['arguments']['message'] += ' ' + CUSTOMER.replace('synthetic-caller','another-caller')
            if kind == 'thread':draft['item']['arguments']['thread_ts'] = '1234567890.123456'
            if kind == 'question':result['needs_input'] = True
            if kind == 'address':draft['item']['arguments']['message'] = MESSAGE.replace(ADDRESS,'456 Different St')
            if kind == 'dry-run-error':preview['item']['result']['isError'] = True
            if kind == 'existing-links':result['result'] = result['result'].replace('Follow Up Link:', 'Follow Up Link: https://example.invalid/')
            observer = self.owner.Observer()
            for value in (draft, preview):observer.observe(value)
            with self.subTest(kind=kind):self.assertIsNone(observer.prepare(result))

    def test_exact_sent_match_accepts_slack_link_rendering_not_changed_content(self):
        rendered = MESSAGE.replace('[' + ADDRESS + '](' + PROPERTY + ')','<' + PROPERTY + '|' + ADDRESS + '>')
        self.assertTrue(self.owner.match_message(self.search(message=rendered), self.snapshot, time.time()))
        for value in (self.search(message=MESSAGE + ' Changed request.'), self.search(channel='COTHER'),
                      self.search(message=MESSAGE + '\n---\nChanged request.'),
                      self.search(message=MESSAGE.replace('Synthetic Caller','Different Caller')),
                      self.search(message=MESSAGE.replace(ADDRESS,'456 Different St')),
                      self.search(message=MESSAGE + '\n### Result 1 of 1\nChanged request.'),
                      self.search(stamp='1234567890.123456'), content({'results':'No results found.'}),
                      {'isError':True}):
            with self.assertRaises(ValueError):self.owner.match_message(value,self.snapshot,time.time())

    def test_two_exact_sent_matches_are_ambiguous(self):
        a, b = self.search(), self.search(stamp='%.6f' % (time.time()+.1))
        first, second = json.loads(a['content'][0]['text']), json.loads(b['content'][0]['text'])
        combined = (first['results'] + second['results'].replace('## Messages (1 results)\n','')).replace('1 of 1','1 of 2',1)
        combined = combined.replace('1 of 1','2 of 2').replace('## Messages (1 results)','## Messages (2 results)')
        with self.assertRaises(ValueError):
            self.owner.match_message(content({'results':combined,'pagination_info':'End of results - No more pages available.'}),self.snapshot,time.time())

    def test_group_mentions_never_equal_person_style_group_ids(self):
        group = '<!subteam^SFAKE1|@synthetic-team>'
        invalid = '<@SFAKE1|synthetic-team>'
        self.assertEqual(self.owner.normalized(group), self.owner.normalized('<!subteam^SFAKE1>'))
        self.assertNotEqual(self.owner.normalized(group), self.owner.normalized(invalid))
        snapshot = {**self.snapshot, 'message': MESSAGE.replace('<@UFAKE>', group)}
        self.assertTrue(self.owner.match_message(self.search(message=snapshot['message']), snapshot, time.time()))
        with self.assertRaises(ValueError):
            self.owner.match_message(self.search(message=MESSAGE.replace('<@UFAKE>', invalid)), snapshot, time.time())

    def test_invalid_group_draft_cannot_prepare_automatic_note_completion(self):
        draft = copy.deepcopy(self.draft)
        draft['item']['arguments']['message'] = MESSAGE.replace('<@UFAKE>', '<@SFAKE1|synthetic-team>')
        observer = self.owner.Observer()
        for value in (draft, self.preview):
            observer.observe(value)
        self.assertIsNone(observer.prepare(response()))

    def test_incomplete_search_cannot_establish_uniqueness(self):
        for key,value in (('pagination_info','More results available'),('next_cursor','next-page'),('has_more',True),('total',11)):
            result=json.loads(self.search()['content'][0]['text'])
            result[key]=value
            with self.assertRaises(ValueError):self.owner.match_message(content(result),self.snapshot,time.time())

    def test_checked_continuation_invalidates_the_old_snapshot(self):
        flows,first=self.prepared_workflow()
        edited=response()
        edited['result']=edited['result'].replace('Wants to discuss','New concern about')
        flows.execute('Correct the note',lambda *args:edited,request_id='edit',workflow_id=first['workflow_id'],action='reply')
        self.assertNotIn('post_completion',flows.items[first['workflow_id']])
        self.assertNotIn('post_completion_version',flows.items[first['workflow_id']]['state'])

    def test_stale_body_or_snapshot_does_not_even_search(self):
        for snapshot in ({**self.snapshot,'body':BODY+' edited'}, {**self.snapshot,'created':time.time()-1801},
                         {**self.snapshot,'customer_uuid':'wrong-customer'}, {**self.snapshot,'channel_id':'COTHER'}):
            with self.assertRaises(ValueError):self.simulate_reviewed(snapshot,self.call,lambda *a:None,lambda *a:None)
        self.assertFalse(self.calls)

    def prepared_workflow(self, path=None, *, origin='prepare',channel_url=None):
        flows = escalations.Workflows(path)
        prepared = response(); prepared['_post_completion'] = self.snapshot
        if channel_url:
            prepared['escalation_evidence']['draft']['draft_url']=channel_url
        first = flows.execute('draft it', lambda *args:prepared, request_id=origin, source_revision='synthetic-revision')
        return flows, first

    def finish(self, flows, first, *, adapter=None, version=True, request='post', query='', runner=None):
        adapter = adapter or self.adapter
        with patch.object(app_server,'permission_settings',return_value={'approvalPolicy':'never'}):
            return flows.execute(query,runner or (lambda *args:self.fail('Completion must not call a model')),
                request_id=request,workflow_id=first['workflow_id'],action='post_note',source_revision='synthetic-revision',
                completion=adapter,completion_version=first['workflow'].get('post_completion_version') if version else 'stale')

    def test_unmatched_fast_lookup_finishes_the_same_authorized_note_request(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'workflows.json'
            flows, first = self.prepared_workflow(path)
            checked = []
            def runner(query, mode, session, context):
                checked.append((query, mode, session, context))
                pending = json.loads(path.read_text())['items'][first['workflow_id']]
                self.assertTrue(pending['running'])
                self.assertNotIn('post_completion', pending)
                self.assertNotIn('post_completion_attempt', pending)
                self.assertIn(CUSTOMER, query)
                self.assertIn(PROPERTY, query)
                self.assertIn(BODY, query.replace('\\n', '\n'))
                self.assertIn('Post only the missing matching note', query)
                self.assertIn('do not send Slack', query)
                self.assertEqual(mode, 'post_note')
                self.assertIsNone(session)
                return {**self.simulate_reviewed(self.snapshot, self.call, lambda *a:None, lambda *a:None),
                        'session_id':'checked-thread'}
            with patch.object(escalation_completion.shutil, 'which', return_value='/fixture/codex'), \
                    patch.object(app_server, 'client_lease') as lease:
                invoke = lease.return_value.__enter__.return_value.direct_tools.return_value.__enter__.return_value
                invoke.return_value = content({'results':'No results found.'})
                done = self.finish(flows, first, runner=runner)
                self.assertEqual(done['workflow']['stage'], 'complete')
                self.assertNotIn('post_recovery_required', done)
                self.assertNotIn('saved note could not be completed directly', done['result'])
                self.assertEqual(len(checked), 1)
                self.assertEqual(invoke.call_count, 1, 'No direct post after the unmatched search')
                self.assertEqual(sum(call[0]=='opendoor-opshub' for call in self.calls), 1)
                self.assertEqual(self.finish(flows, first, runner=runner), done, 'Same request is idempotent')
                reopened = escalations.Workflows(path)
                self.assertEqual(self.finish(reopened, first, request='stale')['status'], 'needs_input')
                current = {'workflow_id':first['workflow_id'], 'workflow':{}}
                self.assertEqual(self.finish(reopened, current, request='again')['status'], 'error')
                self.assertEqual(len(checked), 1, 'No duplicate fallback after reopening')

    def test_early_miss_then_explicit_post_searches_again_even_with_a_silent_runner(self):
        """Real adapter and workflow with a fake transport, never a live customer."""
        question = ('Please paste the Slack message permalink for 123 Example St so I can '
                    'complete the OpsHub note. No duplicate note or Slack message was created.')
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(app_server,'permission_settings',return_value={'approvalPolicy':'never'}), \
                patch.object(escalation_completion.shutil,'which',return_value='/fixture/codex'), \
                patch.object(app_server,'client_lease') as lease:
            path = Path(directory)/'workflows.json'
            flows, first = self.prepared_workflow(path,channel_url='https://opendoor.slack.com/archives/CFAKE')
            handle = first['workflow_id']
            self.assertEqual(first['workflow']['draft_handoff']['action'],'manual_send')
            client = lease.return_value.__enter__.return_value
            invoke = client.direct_tools.return_value.__enter__.return_value
            lookup = 'slack.slack_search_public_and_private'
            invoke.return_value = content({'results':'No results found.'})
            def silent(*args):
                return {'session_id':'checked','result':question,'status':'finished','tool_receipts':{'version':1,'calls':[]}}
            early = self.finish(flows,first,runner=silent)
            self.assertEqual(early['workflow']['stage'],'needs_input')
            self.assertEqual(early['workflow']['draft_handoff']['action'],'verify_delivery')
            self.assertEqual(invoke.call_count,1)
            flows = escalations.Workflows(path)
            self.assertNotIn('post_completion',flows.items[handle])
            self.assertEqual(flows.items[handle]['case_address'],ADDRESS)
            saved = {'workflow_id':handle,'turns':[{'result':first['result']},{'result':question}]}
            for changed in [question.replace('123 Example St','789 Other St'),
                            question+' Please confirm the agent.',question+' Which profile should I use?']:
                self.assertFalse(escalations.draft_permalink_retry(flows.items[handle],changed,saved))
            self.assertFalse(escalations.draft_permalink_retry(flows.items[handle],question,
                {'turns':[{'result':question+'\n\nWhich profile should I use?'}]}))
            progress=[]
            self.adapter.on_progress=progress.append
            def click(request,runner):
                return flows.execute('Post OpsHub note',runner,workflow_id=handle,action='post_note',
                    request_id=request,source_revision='synthetic-revision',completion=self.adapter,saved_context=saved)
            parked = click('check-1',silent)
            self.assertEqual(invoke.call_count,2,'Another actual search must happen, even when the worker makes zero calls')
            self.assertEqual(parked['draft_lookup'],'searched')
            self.assertEqual(progress[0]['label'],'Checking Slack for the sent message')
            self.assertEqual(parked['tool_receipts']['calls'][0]['tool'],lookup)
            self.assertNotIn('posted_note',parked['workflow'])
            self.assertNotIn('slack_url',parked['workflow'])
            self.assertEqual(parked['workflow']['draft_id'],'synthetic-draft')
            self.assertEqual(client.direct_tools.call_args.args[1],{('codex_apps',lookup)})
            call = invoke.call_args.args
            self.assertEqual(call[:2],('codex_apps',lookup))
            self.assertEqual(call[2]['filters'],'in:<#CFAKE>')
            self.assertEqual(call[2]['keywords'],['Example'])
            self.assertEqual(click('check-1',silent),parked)
            self.assertEqual(invoke.call_count,2)
            found=self.search()
            invoke.return_value=found
            url=json.loads(found['content'][0]['text'])['results'].split('Permalink: [Open](')[1].split(')')[0]
            seen=[]
            def checked(query,mode,session,context):
                seen.append((mode,session))
                self.assertIn(url,query)
                self.assertIn('unverified',query)
                self.assertIn(CUSTOMER,query)
                self.assertIn(PROPERTY,query)
                self.assertIn('do not send Slack',query)
                self.assertNotIn(url,flows.items[handle]['slack_urls'])
                def verification(server_name,tool,args):
                    return found if server_name=='codex_apps' else self.call(server_name,tool,args)
                return {**self.simulate_reviewed(self.snapshot,verification,lambda *a:None,lambda *a:None),
                        'session_id':'checked-again'}
            done=click('check-2',checked)
            self.assertEqual(seen,[('post_note',None)])
            self.assertEqual(done['workflow']['stage'],'complete')
            self.assertEqual(done['workflow']['slack_url'],url)
            self.assertEqual(invoke.call_count,3)
            click('later',checked)
            self.assertEqual(len(self.calls),1,'One simulated note write, never a Slack send')
            self.assertEqual(invoke.call_count,3)

    def test_lookup_never_promotes_unrelated_message_text_or_stale_search_hits(self):
        item={**self.item(),'created':time.time()-10,'case_address':ADDRESS,'case_identity':[CUSTOMER,PROPERTY]}
        item['state']['draft_url']='https://opendoor.slack.com/archives/CFAKE'
        with patch.object(app_server,'permission_settings',return_value={'approvalPolicy':'never'}), \
                patch.object(escalation_completion.shutil,'which',return_value='/fixture/codex'), \
                patch.object(app_server,'client_lease') as lease:
            invoke=lease.return_value.__enter__.return_value.direct_tools.return_value.__enter__.return_value
            for result in [self.search(channel='COTHER'), self.search(message=MESSAGE.replace(CUSTOMER,'other')),
                           self.search(message=MESSAGE+' https://opshub.apps.opendoor.com/customers/other'),
                           self.search(message=MESSAGE.replace(PROPERTY,'wrong')), self.search(stamp='1234567890.123456'),
                           {'isError':True}]:
                invoke.return_value=result
                evidence,receipt=self.adapter.lookup_draft(item)
                self.assertEqual(evidence['candidates'],[])
                self.assertNotIn('synthetic-caller',json.dumps(receipt))
            invoke.side_effect=TimeoutError('sensitive error details')
            evidence,receipt=self.adapter.lookup_draft(item)
            self.assertEqual(evidence['status'],'unavailable')
            self.assertEqual(receipt['calls'][0]['outcome'],'failed')
            self.assertNotIn('sensitive',json.dumps(receipt))
            with patch.object(app_server,'permission_settings',return_value={'approvalPolicy':'on-request'}):
                self.assertIsNone(self.adapter.lookup_draft(item))

    def test_stale_shortcut_snapshot_uses_checked_path_not_stale_payload(self):
        flows, first = self.prepared_workflow()
        snapshot = flows.items[first['workflow_id']]['post_completion']
        snapshot['created'] = time.time() - 1801
        snapshot['snapshot_sha256'] = self.owner.fingerprint(snapshot)
        calls = []
        def runner(*args):
            calls.append(args)
            return {**response(), 'result':'Which contact should receive this note?\n- Synthetic Caller\n- Other Caller'}
        with patch.object(escalation_completion.shutil, 'which', return_value='/fixture/codex'), \
                patch.object(app_server, 'client_lease') as lease:
            blocked = self.finish(flows, first, runner=runner)
            lease.return_value.__enter__.return_value.direct_tools.return_value.__enter__.return_value.assert_not_called()
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1], 'post_note')
        self.assertEqual(blocked['workflow']['stage'], 'needs_input')
        self.assertIn('Which contact', blocked['workflow']['question'])
        self.assertNotIn('posted_note', blocked['workflow'])
        self.assertNotIn('post_recovery_required', blocked)

    def test_checked_lookup_reports_the_actual_blocker_without_another_verify_step(self):
        flows, first = self.prepared_workflow()
        calls = []
        def runner(*args):
            calls.append(args)
            return {**response(), 'result':'```\n' + BODY + '\n```\n\nBlocked: No matching sent message exists in the original channel.'}
        with patch.object(escalation_completion.shutil, 'which', return_value='/fixture/codex'), \
                patch.object(app_server, 'client_lease') as lease:
            lease.return_value.__enter__.return_value.direct_tools.return_value.__enter__.return_value.return_value = content({'results':'No results found.'})
            blocked = self.finish(flows, first, runner=runner)
        self.assertEqual(len(calls), 1)
        self.assertEqual(blocked['workflow']['stage'], 'blocked')
        self.assertIn('No matching sent message exists', blocked['workflow']['message'])
        self.assertNotIn('post_recovery_required', blocked)
        self.assertNotIn('posted_note', blocked['workflow'])
        self.assertNotIn('post_completion_failure', flows.items[first['workflow_id']])

    def test_direct_discovery_gap_uses_one_checked_note_only_turn_unless_stopped(self):
        from threading import Event
        for stopped in (False, True):
            flows, first = self.prepared_workflow()
            checked, cancel = [], Event()
            def unavailable(*args, **kwargs):
                self.assertTrue(kwargs['wait_for_startup'])
                if stopped:
                    cancel.set()
                raise app_server.DirectToolsNotReady('PRIVATE-PAYLOAD')
            def runner(query, mode, session, context):
                checked.append((query, mode, session))
                return {'status':'finished', 'session_id':'checked-thread',
                        'result':'Blocked: No matching sent message exists.'}
            with self.subTest(stopped=stopped), patch.object(escalation_completion.shutil,'which',return_value='/fixture/codex'), \
                    patch.object(escalation_completion.request_context,'cancel_event',cancel,create=True), \
                    patch.object(app_server,'client_lease') as lease:
                client = lease.return_value.__enter__.return_value
                client.direct_tools.side_effect = unavailable
                result = self.finish(flows, first, runner=runner)
                self.assertEqual(self.finish(flows, first, runner=runner), result)
                self.assertEqual(client.direct_tools.call_count, 1)
                self.assertNotIn('PRIVATE-PAYLOAD', json.dumps(result))
                self.assertNotIn('post_completion_attempt', flows.items[first['workflow_id']])
                if stopped:
                    self.assertEqual(checked, [])
                    continue
                self.assertEqual(len(checked), 1)
                query, mode, session = checked[0]
                self.assertEqual(mode, 'post_note')
                self.assertIsNone(session)
                for target in (CUSTOMER, PROPERTY, 'sent Slack message', 'current CONTACT notes', 'do not send Slack'):
                    self.assertIn(target, query)
                self.assertIn('No matching sent message exists', result['workflow']['message'])

    def test_connector_access_block_waits_for_new_bound_click_then_checks_existing_note(self):
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(escalation_completion.shutil,'which',return_value='/fixture/codex'), \
                patch.object(app_server,'client_lease') as lease:
            path = Path(directory) / 'workflows.json'
            flows, first = self.prepared_workflow(path)
            client = lease.return_value.__enter__.return_value
            client.direct_tools.side_effect = app_server.RpcError('PRIVATE-PAYLOAD')
            failed = self.finish(flows, first)
            self.assertEqual(failed['post_completion_failure'], {'phase':'connector_access','write_attempted':False})
            self.assertNotIn('PRIVATE-PAYLOAD', json.dumps(failed))
            self.assertEqual(failed['workflow']['post_completion_version'], first['workflow']['post_completion_version'])
            reopened = escalations.Workflows(path)
            self.assertEqual(self.finish(reopened, failed, version=False, request='stale')['status'], 'needs_input')
            checked = []
            def check(query, mode, session, context):
                checked.append(query)
                self.assertEqual(mode,'post_note')
                self.assertIsNone(session)
                return {'status':'finished', 'session_id':'new-session', 'result':'Blocked: Slack access unavailable.'}
            args = dict(workflow_id=first['workflow_id'], request_id='new-click', action='post_note',
                        completion=self.adapter, completion_version=failed['workflow']['post_completion_version'],
                        source_revision='synthetic-revision', saved_context={'workflow_id':first['workflow_id'],
                        'turns':[{'request_id':'post','result':failed['result']}]})
            result = reopened.execute('', check, **args)
            self.assertEqual(reopened.execute('', check, **args), result)
            self.assertEqual(client.direct_tools.call_count, 1)
            self.assertEqual(len(checked), 1)
            for target in (CUSTOMER, PROPERTY, BODY, 'sent Slack message', 'current CONTACT notes', 'do not send Slack'):
                self.assertIn(target, checked[0].replace('\\n','\n'))
            self.assertNotIn('posted_note', result['workflow'])

    def test_cancelled_lookup_never_starts_checked_continuation(self):
        flows, first = self.prepared_workflow()
        from threading import Event
        cancel = Event()
        def stopped(*args):
            cancel.set()
            raise ValueError('Synthetic cancelled lookup')
        with patch.object(escalation_completion.shutil, 'which', return_value='/fixture/codex'), \
                patch.object(escalation_completion.request_context, 'cancel_event', cancel, create=True), \
                patch.object(app_server, 'client_lease') as lease:
            lease.return_value.__enter__.return_value.direct_tools.return_value.__enter__.return_value.side_effect = stopped
            blocked = self.finish(flows, first)
        self.assertTrue(blocked['post_recovery_required'])
        self.assertNotIn('post_completion_attempt', flows.items[first['workflow_id']])

    def test_old_preview_never_grants_post_even_with_exact_sent_link(self):
        flows, first = self.prepared_workflow()
        with patch.object(escalation_completion.shutil, 'which', return_value='/fixture/codex'), \
                patch.object(app_server, 'client_lease') as lease:
            client=lease.return_value.__enter__.return_value
            invoke = client.direct_tools.return_value.__enter__.return_value
            invoke.return_value = self.search()
            self.finish(flows,first,runner=lambda *a: {'status':'needs_input','result':'Review this note?'})
            self.assertEqual(invoke.call_count,1)
            self.assertEqual(client.direct_tools.call_args.args[1],{('codex_apps','slack.slack_search_public_and_private')})
            self.assertNotIn('post_completion_attempt',flows.items[first['workflow_id']])

    def test_button_and_typed_post_keep_original_case_through_server_fallback(self):
        for action in ('post_note', 'reply'):
            with self.subTest(action=action):
                origin = 'prepare-' + action
                unrelated_id = 'unrelated-' + action
                flows, first = self.prepared_workflow(origin=origin)
                flow = flows.items[first['workflow_id']]
                flow['provider_id'] = 'codex-' + server.PROJECT_NATIVE_MODE
                original = '+1 202-555-0142\n' + ADDRESS + '\nEscalate to Synthetic Advisor. Draft only.'
                server._chat_history.start(origin, original, {'workflow_route':'xa-quick-slack'})
                server._chat_history.finish(origin, first)
                server._chat_history.start(unrelated_id, '+1 202-555-0199 Other caller.', {'workflow_route':'xa-quick-slack'})
                server._chat_history.finish(unrelated_id, {'status':'finished', 'workflow_id':'other-workflow',
                                                        'result':'Unrelated unsent work.'})
                unrelated = copy.deepcopy(server._chat_history.items[unrelated_id])
                completed = {**self.simulate_reviewed(self.snapshot, self.call, lambda *a:None, lambda *a:None),
                             'thread_id':'checked-thread'}
                with patch.object(server, '_escalation_workflows', flows), \
                        patch.object(server, 'workflow_source_revision', return_value='synthetic-revision'), \
                        patch.object(server, 'run_owned_project', return_value=completed) as run, \
                        patch.object(app_server, 'permission_settings', return_value={'approvalPolicy':'never'}), \
                        patch.object(escalation_completion.shutil, 'which', return_value='/fixture/codex'), \
                        patch.object(app_server, 'client_lease') as lease:
                    lease.return_value.__enter__.return_value.direct_tools.return_value.__enter__.return_value.return_value = content({'results':'No results found.'})
                    done = server.execute_with_codex('post it', 'xa-quick-slack', query='post it',
                        workflow_id=first['workflow_id'], workflow_action=action, request_id='post-'+action,
                        completion_version=first['workflow']['post_completion_version'])
                self.assertEqual(run.call_count, 1, 'One checked turn in the same explicit request')
                prompt = run.call_args.args[0]
                self.assertIn(original.replace('\n', '\\n'), prompt)
                self.assertIn(CUSTOMER, prompt)
                self.assertIn(PROPERTY, prompt)
                self.assertNotIn('Other caller', prompt)
                self.assertIsNone(run.call_args.kwargs['resume_thread'])
                self.assertTrue(run.call_args.kwargs['attach_source'])
                self.assertEqual(done['workflow']['stage'], 'complete')
                self.assertEqual(done['workflow_id'], first['workflow_id'])
                self.assertEqual(server._chat_history.items[unrelated_id], unrelated)

    def test_workflow_completion_journals_before_write_and_preserves_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'workflows.json'
            flows, first = self.prepared_workflow(path)
            def direct(item,before,confirmed):
                def invoke(namespace,tool,args):
                    if namespace=='opendoor-opshub':
                        saved=json.loads(path.read_text())['items'][first['workflow_id']]
                        self.assertEqual(saved['post_completion_attempt']['state'],'submitting')
                    return self.call(namespace,tool,args)
                return self.simulate_reviewed(item['post_completion'],invoke,before,confirmed)
            with patch.object(self.adapter,'post',side_effect=direct):
                done=self.finish(flows,first)
            self.assertEqual(done['workflow']['stage'],'complete')
            reopened=escalations.Workflows(path)
            duplicate=self.finish(reopened,first,request='another-post')
            self.assertEqual(duplicate['status'],'error')
            self.assertEqual(sum(call[0]=='opendoor-opshub' for call in self.calls),1)
            self.assertNotIn('SYNTHETIC-OPERATOR',json.dumps(done))
            saved=json.loads(path.read_text())
            saved['items'][first['workflow_id']]['running']=True
            path.write_text(json.dumps(saved))
            self.assertEqual(escalations.Workflows(path).public(first['workflow_id'])['workflow']['stage'],'complete')

    def test_uncertain_post_blocks_model_and_direct_replay_even_after_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'workflows.json'
            flows,first=self.prepared_workflow(path)
            def uncertain(item,before,confirmed):
                def invoke(namespace,tool,args):
                    self.calls.append((namespace,tool,copy.deepcopy(args)))
                    if namespace=='codex_apps':return self.search()
                    raise TimeoutError()
                return self.simulate_reviewed(item['post_completion'],invoke,before,confirmed)
            with patch.object(self.adapter,'post',side_effect=uncertain) as post:
                done=self.finish(flows,first)
                self.assertNotEqual(done['workflow']['stage'],'complete')
                reopened=escalations.Workflows(path)
                self.assertEqual(self.finish(reopened,first,request='again')['status'],'needs_input')
                for index,(action,query) in enumerate((('send_and_post',''),('reply','send and post it'),('draft','draft it'),('reply','restore the note'))):
                    blocked=reopened.execute(query,lambda *args:self.fail('An uncertain write must not enter the model'),
                        workflow_id=first['workflow_id'],request_id='uncertain-'+str(index),action=action,
                        completion_version=first['workflow']['post_completion_version'])
                    self.assertEqual(blocked['status'],'needs_input')
                self.assertEqual(post.call_count,1)
            posted_body=self.calls[-1][2]['variables']['body']
            receipt={'note_id':'synthetic-note','body':posted_body,'body_sha256':self.owner.digest(posted_body),'customer_url':CUSTOMER,
                'created_at':datetime.fromtimestamp(flows.items[first['workflow_id']]['created'],timezone.utc).isoformat()}
            url=posted_body.split('Follow Up Link:',1)[1].strip().split()[0]
            verified=reopened.execute('',lambda *args:{'status':'finished','result':'Verified current records.',
                'session_id':'verified-thread','escalation_evidence':{'observed_notes':[receipt],'slack_urls':[url]}},
                workflow_id=first['workflow_id'],action='verify',request_id='verify-current')
            self.assertEqual(verified['workflow']['stage'],'complete')
            self.assertEqual(reopened.items[first['workflow_id']]['post_completion_attempt']['state'],'confirmed')

    def test_stale_button_cannot_fall_through_to_a_model(self):
        flows,first=self.prepared_workflow()
        with patch.object(self.adapter,'post',side_effect=AssertionError('Stale action')):
            blocked = self.finish(flows,first,version=False)
            self.assertEqual(blocked['status'],'needs_input')
            self.assertTrue(blocked['post_recovery_required'])
            self.assertIn('Verify current state', blocked['workflow']['message'])

    def test_failed_preflight_keeps_version_and_recovers_read_only_after_reload(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'workflows.json'
            flows, first = self.prepared_workflow(path)
            with patch.object(self.adapter, 'post', side_effect=escalation_completion.CompletionBlocked('slack_verification')) as post:
                failed = self.finish(flows, first)
            self.assertEqual(post.call_count, 1)
            self.assertTrue(failed['post_recovery_required'])
            self.assertIn('sent Slack message could not be verified', failed['message'])
            self.assertEqual(failed['workflow']['post_completion_version'], first['workflow']['post_completion_version'])
            self.assertNotIn('post_completion_attempt', flows.items[first['workflow_id']])
            reopened = escalations.Workflows(path)
            captured = []
            checked = reopened.execute('', lambda *args: captured.append(args) or {
                'status':'finished', 'session_id':'checked-thread', 'result':'Current note is still pending.'},
                workflow_id=first['workflow_id'], request_id='verify-failed-preflight', action='verify')
            self.assertEqual(len(captured), 1)
            self.assertEqual(captured[0][1], 'verify')
            self.assertIsNone(captured[0][2])
            self.assertIn('without making changes', captured[0][0])
            self.assertIn(CUSTOMER, captured[0][0])
            self.assertNotIn('post_completion', reopened.items[first['workflow_id']])
            self.assertNotIn('post_completion_failure', reopened.items[first['workflow_id']])
            self.assertEqual(checked['workflow_id'], first['workflow_id'])

    def test_explicit_post_after_preflight_failure_uses_checked_recovery_not_direct_retry(self):
        flows, first = self.prepared_workflow()
        with patch.object(self.adapter, 'post', side_effect=ValueError('PRIVATE-CONNECTOR-PAYLOAD')) as post:
            failed = self.finish(flows, first)
            self.assertNotIn('PRIVATE-CONNECTOR-PAYLOAD', json.dumps(failed))
            captured = []
            result = flows.execute('post it', lambda *args: captured.append(args) or {
                'status':'finished', 'session_id':'fresh-thread', 'result':'Blocked: Required evidence is unavailable.'},
                workflow_id=first['workflow_id'], request_id='checked-post', action='post_note',
                completion=self.adapter, completion_version=failed['workflow']['post_completion_version'],
                source_revision='synthetic-revision')
            self.assertEqual(post.call_count, 1, 'A failed fast path is not blindly retried')
            self.assertEqual(len(captured), 1)
            self.assertIsNone(captured[0][2])
            self.assertIn('Post only the missing matching note', captured[0][0])
            self.assertIn(CUSTOMER, captured[0][0])
            self.assertNotIn('posted_note', result['workflow'])

    def test_no_receipt_never_confirms_or_retries_the_mutation(self):
        for value in ({'_dry_run':True},{'errors':[{'message':'synthetic'}]},{'notes':{'createNote':{'note':{}}}}):
            calls=[]
            def invoke(namespace,tool,args):
                calls.append(tool)
                return self.search() if namespace=='codex_apps' else content(value)
            with self.assertRaises(ValueError):self.simulate_reviewed(self.snapshot,invoke,lambda *a:None,lambda *a:self.fail('No receipt'))
            self.assertEqual(calls.count('opshub_execute_mutation'),1)


if __name__ == '__main__':
    unittest.main()
