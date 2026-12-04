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
        self.snapshot = self.adapter.prepare(response())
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

    def test_complete_uses_one_search_one_post_and_returns_actual_receipt(self):
        writes, receipts = [], []
        result = self.owner.complete(self.snapshot, self.call, lambda args,url:writes.append(args), lambda *args:receipts.append(args))
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(len(writes), 1)
        self.assertEqual(len(receipts), 1)
        self.assertEqual(result['execution_mode'], 'direct-post-completion')
        posted = self.calls[1][2]
        self.assertFalse(posted['dry_run'])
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

    def test_adapter_reports_safe_failure_phase_without_connector_payloads(self):
        for phase in ('connector_access', 'saved_note_check', 'slack_verification', 'note_submission'):
            with self.subTest(phase=phase), patch.object(escalation_completion.shutil, 'which', return_value='/fixture/codex'), \
                    patch.object(app_server, 'client_lease') as lease:
                client = lease.return_value.__enter__.return_value
                invoke = client.direct_tools.return_value.__enter__.return_value
                item = self.item()
                if phase == 'connector_access':
                    client.direct_tools.side_effect = ValueError('PRIVATE-PAYLOAD')
                elif phase == 'saved_note_check':
                    item['post_completion']['body'] += ' Changed body'
                else:
                    invoke.side_effect = (ValueError('PRIVATE-PAYLOAD') if phase == 'slack_verification'
                                          else [self.search(), ValueError('PRIVATE-PAYLOAD')])
                with self.assertRaises(escalation_completion.CompletionBlocked) as raised:
                    self.adapter.post(item, lambda *args:None, lambda *args:None)
                self.assertEqual(raised.exception.phase, phase)
                self.assertNotIn('PRIVATE-PAYLOAD', str(raised.exception))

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
            with self.assertRaises(ValueError):self.owner.complete(snapshot,self.call,lambda *a:None,lambda *a:None)
        self.assertFalse(self.calls)

    def prepared_workflow(self, path=None):
        flows = escalations.Workflows(path)
        prepared = response(); prepared['_post_completion'] = self.snapshot
        first = flows.execute('draft it', lambda *args:prepared, request_id='prepare', source_revision='synthetic-revision')
        return flows, first

    def finish(self, flows, first, *, adapter=None, version=True, request='post', query=''):
        adapter = adapter or self.adapter
        with patch.object(app_server,'permission_settings',return_value={'approvalPolicy':'never'}):
            return flows.execute(query,lambda *args:self.fail('Completion must not call a model'),
                request_id=request,workflow_id=first['workflow_id'],action='post_note',source_revision='synthetic-revision',
                completion=adapter,completion_version=first['workflow'].get('post_completion_version') if version else 'stale')

    def test_workflow_completion_journals_before_write_and_preserves_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'workflows.json'
            flows, first = self.prepared_workflow(path)
            def direct(item,before,confirmed):
                def invoke(namespace,tool,args):
                    if namespace=='opshub':
                        saved=json.loads(path.read_text())['items'][first['workflow_id']]
                        self.assertEqual(saved['post_completion_attempt']['state'],'submitting')
                    return self.call(namespace,tool,args)
                return self.owner.complete(item['post_completion'],invoke,before,confirmed)
            with patch.object(self.adapter,'post',side_effect=direct):
                done=self.finish(flows,first)
            self.assertEqual(done['workflow']['stage'],'complete')
            reopened=escalations.Workflows(path)
            duplicate=self.finish(reopened,first,request='another-post')
            self.assertEqual(duplicate['status'],'error')
            self.assertEqual(sum(call[0]=='opshub' for call in self.calls),1)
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
                return self.owner.complete(item['post_completion'],invoke,before,confirmed)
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
            with self.assertRaises(ValueError):self.owner.complete(self.snapshot,invoke,lambda *a:None,lambda *a:self.fail('No receipt'))
            self.assertEqual(calls.count('call_operation'),1)


if __name__ == '__main__':
    unittest.main()
