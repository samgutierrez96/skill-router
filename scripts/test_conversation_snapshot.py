"""Synthetic-only source excerpt, context isolation and persistence checks."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import conversation_snapshot as snapshot
import codex_runner
import server
from test_support import isolate_app_state
from ticket_chats import TicketChats, latest_draft

TICKET = '5123456'
URL = 'https://opendoor.zendesk.com/agent/tickets/' + TICKET


def envelope(**changes):
    return {'ticket_id':TICKET, 'messages':[
        {'source':'opshub', 'id':'out-1', 'url':'https://opshub.apps.opendoor.com/customers/fixture-customer',
         'at':'2026-11-02T13:00:00-05:00', 'direction':'outbound', 'channel':'sms', 'actor':'Support',
         'body':'Would you like to keep today’s appointment?'},
        {'source':'zendesk', 'id':'in-1', 'url':URL, 'at':'2026-11-02T18:01:00Z', 'direction':'inbound',
         'channel':'sms', 'actor':'Fixture customer', 'body':'No not today'},
    ], **changes}


class SnapshotTests(unittest.TestCase):
    def test_pasted_case_link_is_read_only_even_with_stale_pending_action(self):
        isolate_app_state(self)
        chats = server._ticket_chats
        draft = '```\nSynthetic reply\n```\n\n```\nSynthetic internal note\n```'
        chats.execute(TICKET, 'Ticket #'+TICKET, lambda q,s: {
            'status':'finished', 'session_id':'old-action-session', 'result':draft},
            request_id='initial', instruction_mode='old', source_revision='old')
        pending = {'kind':'opshub_note', 'origin_request_id':'original-post',
                   'original_request':'Post the note'}
        chats.items[TICKET]['pending_ticket_action'] = pending.copy()
        chats.items[TICKET]['ticket_action_sessions'] = {'original-post': {
            'session_id':'pending-old-session', 'instruction_mode':'old', 'source_revision':'old'}}
        link = 'https://opendoor.enterprise.slack.com/archives/CTEST/p1700000000000000'
        with patch.object(server, 'run_project', return_value={
                'status':'finished', 'thread_id':'evidence-session',
                'result':'The supplied link was checked. Posting remains unconfirmed.'}) as run:
            result = server.execute_ticket_chat(link,TICKET,'pasted-evidence')
        self.assertEqual(result['status'],'finished',result)
        self.assertTrue(result['context_only'])
        self.assertNotIn('ticket_action',result)
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertEqual(run.call_args.kwargs['runtime_scope'],'zendesk:'+TICKET+':context')
        self.assertIn(link,run.call_args.args[0])
        self.assertIn('not a command to continue a pending action',run.call_args.args[0])
        self.assertEqual(chats.items[TICKET]['pending_ticket_action'],pending)
        self.assertEqual(chats.items[TICKET]['session_id'],'old-action-session')
        self.assertEqual(latest_draft(chats.items[TICKET]['turns'])['text'],draft)
        self.assertEqual(chats.items[TICKET]['turns'][-2]['text'],link)

    def test_only_standalone_trusted_case_links_enter_the_evidence_lane(self):
        link = 'https://opendoor.enterprise.slack.com/archives/CTEST/p1700000000000000'
        for value in (link, URL, 'https://opshub.apps.opendoor.com/customers/fixture-customer'):
            self.assertEqual(snapshot.evidence_link(value),value)
            self.assertTrue(snapshot.context_question(value))
        for value in (link+' post it', 'post it '+link, link+'\nfile a report',
                link+'?token=secret',link.replace('opendoor.enterprise.slack.com','other.slack.com'),
                link.replace('https:','http:'),link.replace('.com/','.com.evil.example/')):
            self.assertFalse(snapshot.evidence_link(value),value)

    def test_server_context_route_uses_fresh_read_only_scope(self):
        isolate_app_state(self)
        server._ticket_chats.execute(TICKET,'Ticket #'+TICKET,lambda q,s:{'status':'finished',
            'session_id':'old-action-session','result':'```\nDraft\n```\n\n```\nNote\n```'},
            request_id='initial',instruction_mode='old',source_revision='old')
        with patch.object(server,'run_project',return_value={'status':'finished','thread_id':'context-session',
                'result':'An explanation, not replacement drafts.'}) as run:
            result = server.execute_ticket_chat('what was she replying to?',TICKET,'context-server')
        self.assertEqual(result['status'],'finished')
        self.assertTrue(result['context_only'])
        self.assertEqual(result['response_kind'],'conversation')
        self.assertEqual(run.call_args.kwargs['runtime_scope'],'zendesk:'+TICKET+':context')
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertEqual(server._ticket_chats.items[TICKET]['session_id'],'old-action-session')

    def test_links_sort_exact_text_and_no_invented_parent(self):
        value = snapshot.normalize(envelope())
        self.assertEqual([row['id'] for row in value['messages']], ['out-1','in-1'])
        self.assertEqual(value['messages'][1]['body'], 'No not today')
        self.assertEqual(value['coverage'], 'partial')
        self.assertNotIn('parent', str(value))
        for url in ['javascript:alert(1)', 'https://evil.example/agent/tickets/5123456',
                    URL + '?token=secret', 'https://opendoor.zendesk.com.evil.example/agent/tickets/5123456']:
            self.assertFalse(snapshot.safe_url(url))

    def test_no_prose_capture_or_error_payload(self):
        data = {'skill_router_context_v1':envelope()}
        item = {'type':'mcp_tool_call','server':'functions','tool':'exec','status':'completed',
                'result':{'content':[{'type':'text','text':json.dumps(data)}]}}
        self.assertEqual(len(snapshot.from_item(item)), 1)
        self.assertFalse(snapshot.from_item({**item,'type':'agent_message'}))
        self.assertFalse(snapshot.from_item({**item,'tool':'search_tickets'}))
        self.assertFalse(snapshot.from_item({**item,'result':{'isError':True,'content':[{'text':json.dumps(data)}]}}))
        parsed = codex_runner.parse_events(json.dumps({'type':'item.completed','item':item}))
        self.assertEqual(len(parsed['conversation_evidence']),1)
        self.assertNotIn('No not today',str(parsed['trace']))

    def test_direct_comments_mark_truncation_and_do_not_guess_customer(self):
        item = {'type':'mcp_tool_call','server':'zendesk','tool':'get_ticket_comments','status':'completed',
                'arguments':{'ticket_id':int(TICKET)}, 'result':{'content':[{'text':json.dumps({
                    'ticket_id':int(TICKET),'comments':[{'id':1,'body':'x'*2000,'author_id':2,'created_at':'2026-11-02T18:00:00Z'}]})}]}}
        value = snapshot.from_item(item)[0]
        self.assertTrue(value['direct_ticket_comments'])
        self.assertNotIn('direct_ticket_comments', snapshot.merge(TICKET,[value]))
        self.assertNotIn('direct_ticket_comments', snapshot.normalize(value))
        self.assertTrue(value['messages'][0]['truncated'])
        self.assertEqual(value['messages'][0]['direction'],'unknown')
        item['arguments']['ticket_id'] = 5123457
        self.assertEqual(snapshot.from_item(item),[])

    def test_merge_deduplicates_ids_keeps_distinct_repeats_and_scopes_cache(self):
        old = snapshot.normalize(envelope())
        fresh = snapshot.normalize(envelope())
        self.assertEqual(len(snapshot.merge(TICKET,[fresh],old)['messages']),2)
        self.assertEqual(snapshot.merge('5123457',[fresh]),None)
        preserved = snapshot.merge(TICKET,[],old)
        self.assertEqual(preserved['checked_at'],old['checked_at'])
        fresh['messages'][1]['id'] = 'in-2'
        self.assertEqual(len(snapshot.merge(TICKET,[fresh],old)['messages']),3)

    def test_context_question_is_narrow_and_prompt_bounded(self):
        for query in ['what is she saying no not today to?', 'what was she replying to?',
                      'show the conversation context', 'which email thread was that?', 'what did i say?']:
            self.assertTrue(snapshot.context_question(query), query)
        for query in ['send the reply', 'show context and reopen the ticket', 'revise the draft', 'save this rule']:
            self.assertFalse(snapshot.context_question(query), query)
        data = snapshot.normalize(envelope(messages=[{**envelope()['messages'][0],'id':str(i),'body':'x'*12000} for i in range(30)]))
        prompt = snapshot.context_query(TICKET,'what was she replying to?', data,
                                         [{'role':'assistant','text':'y'*40000} for _ in range(100)])
        self.assertLess(len(prompt),23000)

    def test_stale_context_session_does_not_replace_draft_and_survives_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'tickets.json'
            chats = TicketChats(path)
            draft = '```\nFixture draft\n```\n\n```\nSee https://opendoor.zendesk.com/agent/tickets/5123457\n```'
            chats.execute(TICKET,'Ticket #'+TICKET,lambda q,s:{'status':'finished','session_id':'action-session',
                'result':draft,'conversation_evidence':[snapshot.normalize(envelope())]},request_id='first',instruction_mode='old',source_revision='old')
            calls = []
            def explain(query, session):
                calls.append((query,session))
                return {'status':'finished','session_id':'read-only-session','result':'Historical explanation.'}
            result = chats.execute(TICKET,'what was she replying to?',explain,request_id='second',
                context_only=True,instruction_mode='current',source_revision='new')
            self.assertIsNone(calls[0][1])
            self.assertIn('Read-only',calls[0][0])
            self.assertIn('No not today',calls[0][0])
            self.assertTrue(result['context_only'])
            self.assertEqual(chats.items[TICKET]['session_id'],'action-session')
            chats = TicketChats(path)
            chat = chats.open(TICKET)
            self.assertEqual(len(chat['turns']),4)
            self.assertEqual(latest_draft(chat['turns'])['text'],draft)
            self.assertEqual(chat['conversation_snapshot']['messages'][1]['body'],'No not today')
            self.assertEqual(chat['turns'][2]['request_id'],'second')


if __name__ == '__main__':
    unittest.main()
