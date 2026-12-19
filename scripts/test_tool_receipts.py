"""Synthetic runtime observations only; no providers, connectors or actions."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import run_metrics
import server
import tool_receipts
import workflow_feedback
from chat_history import ChatHistory
from ticket_chats import TicketChats
from test_support import isolate_app_state


def event(kind, item, elapsed=None):
    return {'type': kind, 'item': item, **({'elapsed_ms': elapsed} if elapsed is not None else {})}


def parse(*items):
    return codex_runner.parse_events('\n'.join(json.dumps(item) for item in items))['tool_receipts']


class ToolReceiptTests(unittest.TestCase):
    def test_gumloop_credit_cost_includes_blocked_reads_and_deduplicates_waits(self):
        def observation(key, session, usage):
            return event('item.completed',{'id':key,'type':'mcp_tool_call',
                'tool':'wait_browser' if key=='wait' else 'read_browser','server':'zendesk_gumloop',
                'status':'completed','result':{'content':[{'type':'text','text':json.dumps({
                    'session_id':session,'state':'needs_review','usage':usage})}]}})
        first=observation('read','private-a',{'credit_cost':5})
        wait=observation('wait','private-a',{'credit_cost':12.5,'tool_credit_cost':4,'credits':99})
        other=observation('next','private-b',{'credit_cost':3})
        receipt=parse(first,wait,other)
        self.assertTrue(receipt['gumloop_blocked'])
        self.assertEqual(receipt['gumloop_credits'],15.5)
        self.assertNotIn('private-',json.dumps(receipt))
        self.assertNotIn('gumloop_credits',parse(first,observation('next','private-b',{})))

    def test_trial_metrics_never_grade_a_draft_or_double_count_waits(self):
        def observation(tool, credits):
            return event('item.completed', {'id':tool,'type':'mcp_tool_call','server':'zendesk_gumloop',
                'tool':tool,'durationMs':12,'status':'completed','result':{'content':[{'text':json.dumps({
                'session_id':'private-session','usage':{'credits':credits},'state':'needs_input',
                'response':'PRIVATE'})}]}})
        receipt = parse(observation('read_browser',4),observation('wait_browser',7))
        self.assertEqual(receipt['gumloop_credits'],7)
        self.assertNotIn('private',json.dumps(receipt).lower())
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'metrics.jsonl'
            for value in (receipt,parse()):
                run_metrics.record(dict(route='zendesk',reply_check=True,browser_trial='gumloop',
                    execution_mode='codex-app-server',tool_receipts=value,reply_check_draft=True),path)
            trial, direct = [json.loads(line)['browser_check'] for line in path.read_text().splitlines()]
            self.assertTrue(trial['reported_block'])
            self.assertEqual(trial['tool_sum_ms'],24)
            self.assertEqual(direct['observed'],[])
            self.assertNotIn('tool_sum_ms',direct)
            self.assertNotIn('quality',trial)

    def test_platform_completion_at_login_is_not_a_successful_experiment_sample(self):
        for field in ('response','native_evidence'):
            receipt = parse(event('item.completed',{'id':'fixture','type':'mcp_tool_call',
                'tool':'read_browser','server':'zendesk_gumloop','status':'completed',
                'result':{'content':[{'type':'text','text':json.dumps({
                    'state':'completed',field:{'status':'needs_input','reason':'sign_in_required'}})}]}}))
            sample = server.inbox_browser.measure({'tool_receipts':receipt,'reply_check_draft':True,
                'status':'finished'},dict(provider='gumloop',mode='experiment',group='initial',cohort='test'),100)
            summary = server.inbox_browser.summarize([sample],{})[0]
            self.assertEqual(summary['observed'],1)
            self.assertEqual(summary['completed'],0)
            self.assertIsNone(summary['median_ms'])
            self.assertIsNone(summary['credits'])

    def test_completed_call_duration_and_payload_exclusion(self):
        start = {'id':'private-id', 'type':'mcp_tool_call', 'server':'zendesk', 'tool':'get_ticket',
                 'arguments':{'email':'private@example.invalid'}}
        receipt = parse(event('item.started', start, 10), event('item.completed', {
            **start, 'status':'completed', 'result':{'content':[{'text':'PRIVATE BODY'}]},
            'error':None}, 40))
        self.assertEqual(receipt['calls'], [{'kind':'mcp', 'server':'zendesk', 'tool':'get_ticket',
            'outcome':'completed', 'result_check':'no-reported-error', 'duration_ms':30}])
        for text in ('private-id', 'private@example.invalid', 'PRIVATE BODY', 'arguments'):
            self.assertNotIn(text, json.dumps(receipt))

    def test_error_flags_fail_even_when_runtime_completed(self):
        for failure in ({'error':{'message':'SECRET ERROR'}}, {'result':{'isError':True}},
                        {'success':False}, {'status':'failed'}):
            receipt = parse(event('item.completed', {'id':'one', 'type':'mcp_tool_call',
                'tool':'get_ticket', 'status':'completed', **failure}))
            self.assertEqual(receipt['calls'][0]['outcome'], 'failed')
            self.assertNotIn('SECRET ERROR', json.dumps(receipt))

    def test_opshub_error_envelopes_are_failures_not_successful_reads(self):
        for result in ({'content':[{'type':'text','text':json.dumps({'_error':'Authentication cookie expired or invalid. SECRET'})}]},
                       {'structuredContent':{'result':[{'type':'text','text':json.dumps({'_error':'Authentication cookie expired or invalid. SECRET'})}]}}):
            row = parse(event('item.completed', {'id':'one','type':'mcp_tool_call','server':'opshub',
                'tool':'list_customers','status':'completed','result':result}))['calls'][0]
            self.assertEqual(row['outcome'],'failed')
            self.assertEqual(row['failure_kind'],'authentication')
            self.assertNotIn('SECRET',json.dumps(row))
        # Customer-written text and arbitrary data fields are not protocol errors.
        row = parse(event('item.completed', {'id':'one','type':'mcp_tool_call','tool':'get_thread',
            'status':'completed','result':{'content':[{'type':'text','text':json.dumps({
                'messages':[{'body':'Error: cookie expired or invalid','error':'customer wording'}]})}]}}))['calls'][0]
        self.assertEqual(row['outcome'],'completed')

    def test_dynamic_and_commands_do_not_expose_input(self):
        receipt = parse(event('item.completed', {'id':'dynamic', 'type':'dynamicToolCall',
            'tool':'exec', 'success':True, 'status':'completed', 'arguments':'SECRET CODE'}),
            event('item.completed', {'id':'command', 'type':'command_execution', 'command':'SECRET COMMAND',
                'exit_code':1, 'aggregatedOutput':'SECRET OUTPUT'}))
        self.assertEqual([row['tool'] for row in receipt['calls']], ['exec','command_execution'])
        self.assertEqual([row['outcome'] for row in receipt['calls']], ['completed','failed'])
        self.assertIn('nested connector', receipt['limits'])
        self.assertNotIn('SECRET', json.dumps(receipt))

    def test_no_backfill_zero_calls_and_unknown_outcomes(self):
        self.assertEqual(parse()['calls'], [])
        self.assertIsNone(tool_receipts.sanitize(None))
        self.assertEqual(parse(event('item.started', {'id':'pending','type':'mcp_tool_call','tool':'get_ticket'}))['calls'][0]['outcome'], 'incomplete')
        row = parse(event('item.completed', {'id':'done','type':'mcp_tool_call','tool':'get_ticket'}))['calls'][0]
        self.assertEqual(row['outcome'], 'unknown')
        self.assertNotIn('duration_ms', row)

    def test_names_numbers_and_boundaries_are_allowlisted(self):
        receipt = tool_receipts.sanitize({'version':1,'request_ref':'SECRET', 'limits':'SECRET',
            'calls':[{'kind':'mcp','tool':'private@example.invalid','server':'SECRET NAME',
                      'outcome':'SECRET','result_check':'SECRET','duration_ms':float('nan'),'arguments':'SECRET'}]})
        self.assertEqual(receipt['calls'], [{'kind':'mcp','tool':'unknown','server':'unknown',
            'outcome':'unknown','result_check':'not-visible'}])
        self.assertNotIn('SECRET', json.dumps(receipt))
        collector = tool_receipts.Collector()
        for i in range(tool_receipts.MAX_CALLS + 2):
            collector.observe(event('item.completed', {'id':str(i), 'type':'mcp_tool_call','tool':'get_ticket','status':'completed'}))
        self.assertTrue(collector.receipt()['truncated'])
        self.assertEqual(len(collector.receipt()['calls']), tool_receipts.MAX_CALLS)

    def test_duplicate_completion_does_not_double_count(self):
        item = {'id':'one','type':'mcp_tool_call','tool':'get_ticket','status':'completed'}
        self.assertEqual(len(parse(event('item.completed', item), event('item.completed', item))['calls']), 1)

    def test_receipts_survive_failed_transport_results(self):
        from types import SimpleNamespace
        stdout = '\n'.join(json.dumps(x) for x in [event('item.completed', {
            'id':'tool','type':'mcp_tool_call','tool':'get_ticket','status':'failed'}),
            {'type':'turn.failed','error':{'message':'Synthetic failure'}}])
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root/'SKILL.md'; source.write_text('Synthetic instructions')
            (root/'AGENTS.md').write_text('Synthetic project')
            with patch('codex_runner.shutil.which', return_value='/fixture/codex'), \
                    patch.dict('os.environ', {'SKILL_ROUTER_CODEX_TRANSPORT':'app-server'}), \
                    patch('codex_runner.app_server.client_lease') as lease:
                lease.return_value.__enter__.return_value.run.return_value = {
                    'stdout':stdout, 'thread_id':'synthetic', 'turn_submitted':True,
                    'status':'error', 'message':'Synthetic failure'}
                result = codex_runner.run_project('Read only', root, source, project_native=True)
            self.assertEqual(result['tool_receipts']['calls'][0]['outcome'], 'failed')

    def test_persistence_and_metrics_keep_receipts_without_raw_trace(self):
        receipt = parse(event('item.completed', {'id':'one','type':'mcp_tool_call','tool':'get_ticket','status':'completed'}))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            response = {'status':'finished','result':'Synthetic result', 'execution_mode':'codex-app-server',
                        'tool_receipts':receipt, 'trace':[{'command':'SECRET COMMAND'}]}
            chats = TicketChats(root/'tickets.json')
            result = chats.execute('5123456','Ticket #5123456',lambda *a: response,request_id='one')
            self.assertNotIn('trace', result)
            self.assertEqual(TicketChats(chats.path).items['5123456']['requests']['one']['response']['tool_receipts'], receipt)
            history = ChatHistory(root/'history.json')
            history.start('one','Synthetic request',{'ticket_id':'5123456','workflow_route':'zendesk'})
            history.finish('one',response)
            self.assertEqual(ChatHistory(history.path).items['one']['data']['tool_receipts'], receipt)
            self.assertNotIn('SECRET COMMAND', history.path.read_text())
            self.assertTrue(run_metrics.record(response,root/'metrics.jsonl'))
            self.assertEqual(json.loads((root/'metrics.jsonl').read_text())['tool_receipts'], receipt)
            self.assertNotIn('SECRET COMMAND',(root/'metrics.jsonl').read_text())


class ReviewReceiptTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_saved_tool_questions_are_reviews_not_fresh_lookups(self):
        for query in ('Which tools ran?', 'Did OpsHub MCP work?', 'Were there tool errors?',
                      'Are the tools running correctly?'):
            self.assertTrue(workflow_feedback.is_process_review(query), query)
        for query in ('Recheck the recent OpsHub notes.', 'Did the seller reply? Fetch the OpsHub thread.',
                      'Run the OpsHub lookup again.', 'The customer says the tool failed.',
                      'Revise the reply after checking OpsHub.'):
            self.assertFalse(workflow_feedback.is_process_review(query), query)

    def test_review_gets_selected_receipts_without_rereading_records(self):
        history = server._chat_history
        for key, ticket, tool in [('chosen','5123456','get_ticket'),('other','5123457','PRIVATE_OTHER_TOOL')]:
            history.start(key,'Synthetic request',{'ticket_id':ticket,'workflow_route':'zendesk'})
            history.finish(key,{'route':'zendesk','status':'finished','result':'Synthetic answer',
                'tool_receipts':parse(event('item.completed', {'id':'one','type':'mcp_tool_call','tool':tool,'status':'completed'}))})
        with patch.object(server,'run_project',return_value={'status':'finished','result':'Synthetic review'}) as run:
            server.execute_workflow_review('Why was this slow?', 'zendesk', {'review_context_id':'chosen'})
        prompt = run.call_args.args[0]
        self.assertIn('get_ticket',prompt)
        self.assertIn('nested connector',prompt)
        self.assertNotIn('PRIVATE_OTHER_TOOL',prompt)
        self.assertNotIn('resume_thread',run.call_args.kwargs)
