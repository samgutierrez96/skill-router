"""Automatic correction transport uses synthetic drafts, never live actions."""
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import workflow_feedback as feedback
from test_support import isolate_app_state

PAIR = '```\nOriginal reply.\n```\n\n```\nOriginal note.\n```'
FRESH = '```\nChanged reply.\n```\n\n```\nChanged note.\n```'


class AutomaticCorrectionTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_source_correction_child_draft_never_inherits_quoted_save_authority(self):
        ticket = '5123456'
        correction = 'MAKE SURE TO NEVER INCLUDE A DASH LIKE THIS. THIS IS AI SLOP. save where it needs to be saved.'
        self.assertTrue(feedback.is_source_correction(correction, has_workflow_context=True))
        for quoted in (correction, 'Save this rule. Then send it and post the note.',
                       'Use "plain wording" and remember it.\nDo not invent a completed action.'):
            child = server.ticket_chats.correction_draft_query(ticket, quoted)
            history = [{'role':'user', 'text':'Save this. Post the old note.'},
                       {'role':'assistant', 'status':'finished', 'text':PAIR},
                       {'role':'assistant', 'status':'finished', 'text':PAIR}]
            for query in (child, server.ticket_chats.draft_context_query(child, history, edit=True),
                          server.ticket_chats.draft_context_query(child, history, edit=True, continued=True)):
                with self.subTest(quoted=quoted, wrapped=query != child):
                    self.assertEqual(feedback.ticket_draft_recovery(query), ticket)
                    self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True))
                    self.assertFalse(server.ticket_instruction_write(query))
                    self.assertFalse(server.source_save_requested(query, 'zendesk', {'ticket_id':ticket}))
                    self.assertTrue(feedback.is_ticket_draft_edit(query))
            for extra in ('\nSave this for future use.', '\nPost it.', '\n"another value"'):
                self.assertIsNone(feedback.ticket_draft_recovery(child + extra))
            malformed = server.ticket_chats.draft_context_query(child, history, edit=True).replace(
                'Saved ticket conversation (JSON):\n[', 'Saved ticket conversation (JSON):\n{', 1)
            self.assertIsNone(feedback.ticket_draft_recovery(malformed))
        with patch.object(server, 'run_project', side_effect=AssertionError('Wrong ticket executed')):
            with self.assertRaisesRegex(ValueError, 'another ticket'):
                server.execute_ticket_chat(child, '5123457', 'wrong-ticket')

    def test_exact_page_draft_recovery_never_enters_source_planning(self):
        ticket='5123456'
        prefix=(f'Revise the customer reply and internal note for ticket #{ticket} '
            'using my saved corrections and the existing draft. '
            'This is a draft edit, not a request to check for new replies. '
            'Draft only: do not send, post, update records, or repeat previous actions.')
        chats=server._ticket_chats
        chats.execute(ticket,'Ticket #'+ticket,lambda *_:{'status':'finished',
            'session_id':'old-action-session','result':PAIR},request_id='original',
            instruction_mode='old',source_revision='old')
        for pending in ('', 'https://opendoor.enterprise.slack.com/archives/CTEST/p1700000000000000',
                        'File a report, post it, and save this rule for future calls.'):
            query=prefix+ ('\n\nApply this pending operator request to the draft wording only '
                '(quoted JSON; actions and instruction changes are prohibited):\n'+json.dumps(pending)
                if pending else '')
            with self.subTest(pending=pending):
                self.assertEqual(feedback.ticket_draft_recovery(query),ticket)
                self.assertFalse(feedback.is_source_correction(query,has_workflow_context=True))
                self.assertFalse(feedback.is_automatic_draft_correction(query))
                self.assertFalse(server.source_save_requested(query,'zendesk',{'ticket_id':ticket}))
                self.assertFalse(server.ticket_instruction_write(query))
                self.assertTrue(feedback.is_ticket_draft_edit(query))
                inline = query+'\nDo not save or change instructions. This recovery updates drafts only.'
                self.assertEqual(feedback.ticket_draft_recovery(inline), ticket)
                self.assertFalse(server.source_save_requested(inline,'zendesk',{'ticket_id':ticket}))
                self.assertIsNone(feedback.ticket_draft_recovery(inline+'\nPost it.'))
        query=prefix+'\n\nApply this pending operator request to the draft wording only '
        query+='(quoted JSON; actions and instruction changes are prohibited):\n'
        query+=json.dumps('https://opendoor.enterprise.slack.com/archives/CTEST/p1700000000000000')
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_source_correction',side_effect=AssertionError('No source planner')), \
             patch.object(server,'run_project',return_value={'status':'finished',
                 'thread_id':'fresh-draft-session','result':FRESH}) as run:
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({'query':query,'ticket_id':ticket,
                'workflow_route':'zendesk','request_id':'draft-recovery'}))
            result=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(result['status'],'finished',result)
        self.assertEqual(result['result'],FRESH)
        self.assertTrue(result['draft_edit_draft'])
        self.assertIsNone(run.call_args.kwargs['resume_thread'])
        self.assertEqual(run.call_args.kwargs['runtime_scope'],'zendesk:'+ticket+':draft-edit')
        self.assertEqual(chats.items[ticket]['session_id'],'old-action-session')
        self.assertIsNone(feedback.ticket_draft_recovery(query+'\nSave this for future use.'))
        self.assertIsNone(feedback.ticket_draft_recovery(prefix+'\nPost it.'))

    def test_bound_save_always_returns_ticket_draft_unless_source_only(self):
        ticket='5123456'
        server._ticket_chats.execute(ticket,'Synthetic draft request',
            lambda *args: {'status':'finished','result':PAIR},request_id='before')
        with patch.object(server,'owning_source_catalog'), \
                patch.object(server,'execute_ticket_chat',return_value={
                    'status':'finished','result':FRESH,'reply_check_draft':True}) as draft, \
                patch.object(server,'preview_source_correction',return_value={
                    'edits':[],'classification':'case_only','save_status':'not_saved','summary':'Case wording.'}):
            result=server.execute_source_correction('Save this correction.','zendesk',
                {'ticket_id':ticket,'request_id':'save'},draft_first=True)
        draft.assert_called_once()
        self.assertEqual(result['result'],FRESH)
        self.assertTrue(result['reply_check_draft'])
        for query in ('Please save what I just wrote.','Make sure this is saved where it belongs.',
                      'Svae this correction.','Please remember that for future use.'):
            self.assertTrue(feedback.correction_returns_selected_draft(query),query)
        for query in ('Only save this correction.','Save this. Keep the existing drafts unchanged.',
                      'Save for source only.','Do not revise the note. Save this correction.'):
            self.assertFalse(feedback.correction_returns_selected_draft(query),query)
        for query in ('"Save this correction."','> Save this correction.',
                      'Should we save this correction?','Customer said save this correction.'):
            self.assertFalse(feedback.correction_returns_selected_draft(query),query)

    def test_misspelled_draft_does_not_drop_combined_correction(self):
        for noun in ('drfat', 'darft'):
            query = f'They said the opposite. Save this where it needs to be saved and correct the {noun}.'
            self.assertTrue(feedback.source_correction_updates_ticket_draft(query))
            self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True))
            for refusal in (f'Do not update the {noun}. Save this for future use only.',
                            f'"Correct the {noun}"', f'> Correct the {noun}'):
                self.assertFalse(feedback.source_correction_updates_ticket_draft(refusal), refusal)

    def test_typo_combined_request_retains_draft_when_privacy_review_blocks_save(self):
        ticket = '5123456'
        query = 'Save this where it needs to be saved and correct the drfat.'
        server._ticket_chats.execute(ticket, 'Synthetic draft request',
            lambda *args: {'status':'finished','result':PAIR}, request_id='before')
        with patch.object(server, 'owning_source_catalog'), \
                patch.object(server, 'execute_ticket_chat', return_value={
                    'status':'finished','result':FRESH,'reply_check_draft':True}) as draft, \
                patch.object(server, 'preview_source_correction', side_effect=ValueError(
                    'Possible customer phone/address data cannot enter standing instructions.')):
            result = server.execute_source_correction(query, 'zendesk',
                {'ticket_id':ticket,'request_id':'typo'}, draft_first=True)
        self.assertEqual(draft.call_args.kwargs['draft_change'], query)
        self.assertEqual(result['result'], FRESH)
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['correction_save']['status'], 'blocked')
        self.assertNotIn('post_status', result)

    def test_corrections_do_not_need_save_words(self):
        for query in ('Make it shorter.', 'Revise the draft.', 'Remove that last question.',
                      'Please include the missing next action.', 'Use the concise wording instead.',
                      'No need to say that.', "Don't say we will call them.",
                      "Don't add an extra question.",
                      "lol dont say XA is asking. I'm posting the ticket, so use first person instead.",
                      'thats incorrect I assigned the ticket to Taylor after you let me know to assign it to them',
                      "That's wrong. I assigned the email, not the underlying work.",
                      'Hey, that is incorrect. I assigned it already.',
                      'Correct the internal note. Draft only: do not send or post.'):
            self.assertTrue(feedback.is_automatic_draft_correction(query), query)

    def test_case_only_questions_quotes_and_actions_are_not_automatic_saves(self):
        for query in ('Revise the draft. For this case only.', 'Remove that line just this time.',
                      'Edit the draft. Do not save.', 'Edit the draft. Do not send or post or save.',
                      'Revise the draft. Ask me before saving.', 'Revise the draft. Preview only.',
                      'Remove that line. Do not change instructions.',
                      'Why did you include that?', 'Should we remove the question?',
                      'Give me the internal note.', 'Check for new replies.', 'Did you miss anything?',
                      'Remove the line and send it.', 'Edit the note and post it.',
                      'Add a note to OpsHub.', 'Customer said remove that line.',
                      'Customer said that is incorrect.', 'That is incorrect. Please assign the ticket.',
                      '> Remove that line.', '```\nRemove that line.\n```'):
            self.assertFalse(feedback.is_automatic_draft_correction(query), query)

    def test_conversational_redraft_reviews_future_use_without_a_button(self):
        ticket = '5123456'
        server._ticket_chats.execute(ticket, 'Synthetic initial draft',
            lambda *args: {'status':'finished','result':PAIR}, request_id='before')
        for query in (
            'Confirm the missing access details and adult presence. Draft it again.',
            'Confirm the remaining requirements. Please write it again.',
            'Clarify what is missing and prepare that again.',
            'Confirm whether there are entry instructions. Also clarify the standard '
            'assessment questions. Draft it so that once they respond I can pick a '
            'time and include their access information. Draft it again.',
        ):
            with self.subTest(query=query):
                self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True))
                self.assertTrue(feedback.is_automatic_draft_correction(query))
                self.assertTrue(server.source_save_requested(query, 'zendesk', {'ticket_id':ticket}))
                self.assertFalse(server.source_save_requested(query, 'zendesk', {}))
        for query in (
            '"Draft it again."', '> Draft it again.', '```\nDraft it again.\n```',
            'Customer said draft it again.', 'Should we draft it again?',
            'Do not draft it again.', 'Draft it again. For this case only.',
            'Draft it again. Do not save.', 'Draft it again. Preview only.',
            'Draft it again. Ask me before saving.',
            'Draft it again. Send it.', 'Draft it again. Post the note.',
            'Draft it again. Schedule the appointment.',
            'Draft it again. Update the record in OpsHub.',
        ):
            self.assertFalse(feedback.is_automatic_draft_correction(query), query)

    def test_http_redraft_uses_guarded_source_review_on_the_original_ticket(self):
        ticket = '5123456'
        server._ticket_chats.execute(ticket, 'Synthetic original draft',
            lambda *args: {'status':'finished','result':PAIR}, request_id='before')
        server._ticket_chats.execute('5123457', 'Synthetic unrelated draft',
            lambda *args: {'status':'finished','result':PAIR}, request_id='other')
        query = 'Confirm the missing readiness details. Draft it again.'
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_source_correction', return_value={
                'status':'finished','response_kind':'maintenance','result':FRESH,
                'correction_save':{'status':'blocked','paths':[],
                    'message':'Synthetic conflicting owner; no source save.'}}) as review, \
                patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Action session resumed')), \
                patch.object(server, 'execute_with_codex', side_effect=AssertionError('Operational action executed')):
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST','/api/run',json.dumps({'query':query,
                'workflow_route':'zendesk','ticket_id':ticket,'request_id':'redraft'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(review.call_count, 1)
        self.assertEqual(review.call_args.args[:2], (query,'zendesk'))
        self.assertEqual(review.call_args.args[2]['ticket_id'], ticket)
        self.assertTrue(review.call_args.kwargs['draft_first'])
        self.assertEqual(response['result'], FRESH)
        self.assertEqual(response['correction_save']['status'], 'blocked')
        self.assertNotIn('post_status', response)
        self.assertEqual(server.ticket_chats.latest_draft(
            server._ticket_chats.open('5123457')['turns'])['text'], PAIR)

    def test_question_followed_by_explicit_wrong_fact_is_a_bound_correction(self):
        query = ('Where did you get this info from? Why would you share this? '
                 'This isnt even the assigned contact.')
        server._ticket_chats.execute('5123456', 'Synthetic initial draft',
            lambda *args: {'status':'finished','result':PAIR}, request_id='first')
        for text in (query, 'Why did you use OpsHub? This is not the correct contact.',
                     'Where did that come from? That was not the actual appointment.'):
            self.assertTrue(feedback.is_ticket_draft_edit(text, allow_source_save=True), text)
            self.assertTrue(feedback.is_automatic_draft_correction(text), text)
            self.assertTrue(server.source_save_requested(text, 'zendesk', {'ticket_id':'5123456'}))
            self.assertFalse(server.source_save_requested(text, 'zendesk', {}))
        for text in ('Where did you get this info from?', 'Why would you share this?',
                     'Is this the assigned contact?', '> This is not the correct contact.',
                     'Customer said this is not the correct contact.',
                     '"This is not the correct contact."',
                     query + ' Send it.', query + ' Post it.',
                     query + ' Update the record in OpsHub.', query + ' Do not save.',
                     query + ' For this case only.'):
            self.assertFalse(feedback.is_automatic_draft_correction(text), text)

    def test_selected_merge_draft_is_context_without_a_separate_history_run(self):
        ticket = '5123456'
        chat = server._ticket_chats.execute(ticket, 'Synthetic destination draft',
            lambda *_: {'status':'finished','result':PAIR}, request_id='merged')['ticket_chat']
        payload = {'ticket_id':ticket,'ticket_draft_binding':chat['draft_binding']}
        query = ('Why use the old product name? It changed. Please save where this needs to be saved.\n\n'
                 'We asked our team to contact you.\n\nHave we? I was about to escalate this.')
        self.assertFalse(server.saved_workflow_evidence('zendesk',payload)[1])
        self.assertTrue(server.source_save_requested(query,'zendesk',payload))
        self.assertTrue(feedback.correction_returns_selected_draft(query))
        self.assertFalse(server.source_save_requested(query,'zendesk',{'ticket_id':ticket}))
        self.assertFalse(server.source_save_requested('Have we? I was about to escalate this.', 'zendesk', payload))
        with self.assertRaisesRegex(ValueError,'selected draft changed'):
            server.source_save_requested(query,'zendesk',{**payload,'ticket_draft_binding':{
                **chat['draft_binding'],'draft_version':'stale'}})

    def test_http_question_then_fact_correction_uses_draft_first_source_lane(self):
        server._ticket_chats.execute('5123456', 'Synthetic initial draft',
            lambda *args: {'status':'finished','result':PAIR}, request_id='first')
        query = ('Where did this come from? This is not the correct contact. '
                 'Save this correction. Do not send or post or update customer records.')
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server, 'execute_source_correction', return_value={
                'status':'finished','result':FRESH,'response_kind':'maintenance',
                'correction_save':{'status':'blocked','paths':[], 'message':'Synthetic conflict.'}}) as review, \
                patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Normal action lane')):
            for index, request in enumerate((query,
                    'Save this correction for future use. Do not send or post or update customer records.')):
                conn = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
                conn.request('POST','/api/run',json.dumps({'request_id':f'change-{index}',
                    'ticket_id':'5123456','workflow_route':'zendesk','query':request}))
                response = json.loads(conn.getresponse().read()); conn.close()
                self.assertEqual(response['result'], FRESH)
                self.assertEqual(response['correction_save']['status'], 'blocked')
                self.assertEqual(review.call_args.args[:2], (request, 'zendesk'))
                self.assertTrue(review.call_args.kwargs['draft_first'])

    def test_merge_correction_returns_the_bound_pair_without_manual_redraft(self):
        ticket = '5123456'
        review = {'ticket_id':ticket,'requester_id':42,'incoming_id':70,
                  'latest_customer_message':{'id':70,'author_id':42,'body':'Synthetic question.'},
                  'post_merge_handoff':{'merge_verified':True,'destination_ticket_id':ticket}}
        original = server._ticket_chats.execute(ticket, server.ticket_chats.reply_check_query(ticket),
            lambda *_: {'status':'finished','result':PAIR,'ticket_review':review,'reply_check_draft':True},
            request_id='merged', reply_check=True, metadata={'review_incoming_id':70})['ticket_chat']
        query = ('Why mention the old label? It changed. Please save where this needs to be saved.\n\n'
                 'We already requested a review.\n\nHave we? I was about to escalate this.')
        payload = {'ticket_id':ticket,'ticket_draft_binding':original['draft_binding'],
                   'workflow_route':'zendesk','request_id':'bound-change','query':query}
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server,'run_project',return_value={'status':'finished','result':FRESH,
                'turn_submitted':True}) as worker, patch.object(server,'preview_source_correction',
                side_effect=ValueError('Synthetic separate source blocker.')) as planner:
            conn = HTTPConnection('127.0.0.1',httpd.server_port,timeout=12)
            conn.request('POST','/api/run',json.dumps(payload))
            response = json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(worker.call_count,1)
        self.assertEqual(planner.call_count,1)
        self.assertTrue(response['draft_first'])
        self.assertEqual(response['correction_save']['status'],'blocked')
        self.assertEqual(response['result'],FRESH)
        self.assertEqual(response['ticket_chat']['draft_incoming_id'],70)
        self.assertEqual(response['ticket_chat']['draft_binding']['request_id'],'bound-change')
        self.assertEqual(server._ticket_chats.open(ticket)['turns'][-1]['incoming_id'],70)
        self.assertNotIn('post_receipt',response)

    def test_question_wording_correction_drafts_before_source_only_planner_result(self):
        ticket = '5123456'
        server._ticket_chats.execute(ticket, 'Synthetic draft request',
            lambda *args: {'status':'finished','result':PAIR}, request_id='before')
        query = 'dont ask them if theyd like to continue, explain the next steps. save where this needs to be saved'
        preview = {'edits':[], 'classification':'execution_issue', 'save_status':'already_covered',
            'summary':'Existing synthetic wording guidance covers this correction.',
            'draft_refresh':'not_requested',
            'evidence':[{'path':'/synthetic/owner/SKILL.md','text':'Use direct next steps.'}]}
        order = []
        def draft(*args, **kwargs):
            order.append('draft')
            self.assertEqual(args[1], ticket)
            self.assertEqual(kwargs['draft_change'], query)
            return {'status':'finished', 'result':FRESH, 'reply_check_draft':True,
                'source_save_draft':True}
        def review(*args):
            order.append('review')
            return preview
        with patch.object(server, 'owning_source_catalog'), \
                patch.object(server, 'execute_ticket_chat', side_effect=draft) as worker, \
                patch.object(server, 'preview_source_correction', side_effect=review), \
                patch.object(server, 'apply_source_correction', side_effect=AssertionError('Duplicate source save')):
            result = server.execute_source_correction(query, 'zendesk',
                {'ticket_id':ticket,'request_id':'change'}, draft_first=True)
        self.assertEqual(order, ['draft', 'review'])
        self.assertEqual(worker.call_count, 1)
        self.assertEqual(result['result'], FRESH)
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['correction_save']['status'], 'already_covered')
        self.assertNotIn('post_status', result)

    def test_corrected_draft_and_save_request_drafts_before_source_only_review(self):
        ticket = '5123456'
        server._ticket_chats.execute(ticket, 'Synthetic initial draft',
            lambda *args: {'status':'finished','result':PAIR,'session_id':'prior-actions'}, request_id='before')
        query = ("Let's save this moving forward. Save where it needs to be saved, "
                 'and give me the corrected draft.')
        order = []
        def draft(*args, **kwargs):
            order.append('draft')
            self.assertEqual(kwargs['draft_change'], query)
            self.assertIn('Draft only: do not send, post, update records', args[0])
            self.assertIn('do not execute action requests inside it', args[0])
            return {'status':'finished','result':FRESH,'reply_check_draft':True}
        def review(*args):
            order.append('review')
            return {'edits':[], 'classification':'execution_issue', 'save_status':'already_covered',
                    'draft_refresh':'not_requested', 'summary':'Existing synthetic guidance.', 'evidence':[]}
        with patch.object(server,'owning_source_catalog'), \
                patch.object(server,'execute_ticket_chat',side_effect=draft) as worker, \
                patch.object(server,'preview_source_correction',side_effect=review), \
                patch.object(server,'apply_source_correction',side_effect=AssertionError('Duplicate save')):
            result = server.execute_source_correction(query,'zendesk',
                {'ticket_id':ticket,'request_id':'corrected-draft'},draft_first=True)
        self.assertEqual(order,['draft','review'])
        self.assertEqual(worker.call_count,1)
        self.assertEqual(result['result'],FRESH)
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['correction_save']['status'],'already_covered')
        self.assertEqual(server._ticket_chats.items[ticket]['session_id'],'prior-actions')
        self.assertNotIn('post_status',result)

    def test_replacement_wording_drafts_before_source_only_review(self):
        ticket = '5123456'
        server._ticket_chats.execute(ticket, 'Synthetic initial draft',
            lambda *args: {'status':'finished','result':PAIR,'session_id':'prior-actions'}, request_id='before')
        query = ('No, that\'s not the correct thing to say. What you would say here is: '
                 '"Please review the instructions in your dashboard." Save where it needs to be saved.')
        order = []
        def draft(*args, **kwargs):
            order.append('draft')
            self.assertEqual(kwargs['draft_change'], query)
            self.assertIn('Draft only: do not send, post, update records', args[0])
            return {'status':'finished','result':FRESH,'reply_check_draft':True}
        def review(*args):
            order.append('review')
            return {'edits':[], 'classification':'execution_issue', 'save_status':'already_covered',
                    'draft_refresh':'not_requested', 'summary':'Existing synthetic guidance.', 'evidence':[]}
        with patch.object(server,'owning_source_catalog'), \
                patch.object(server,'execute_ticket_chat',side_effect=draft), \
                patch.object(server,'preview_source_correction',side_effect=review), \
                patch.object(server,'apply_source_correction',side_effect=AssertionError('Duplicate save')):
            result = server.execute_source_correction(query,'zendesk',
                {'ticket_id':ticket,'request_id':'replacement'},draft_first=True)
        self.assertEqual(order,['draft','review'])
        self.assertEqual(result['result'],FRESH)
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['correction_save']['status'],'already_covered')
        self.assertEqual(server._ticket_chats.items[ticket]['session_id'],'prior-actions')

    def test_content_and_save_drafts_even_when_communication_verbs_or_planner_disagree(self):
        ticket = '5123456'
        server._ticket_chats.execute(ticket, 'Synthetic draft request',
            lambda *args: {'status':'finished','result':PAIR,'session_id':'prior-actions'},
            request_id='before')
        query = ('let them knwo they can download the document from the website. '
                 'send them the property link and save this when its a buyer')
        for status in ('already_covered', 'saved', 'blocked'):
            with self.subTest(status=status):
                order, progress = [], []
                def draft(*args, **kwargs):
                    order.append('draft')
                    self.assertEqual(args[1], ticket)
                    self.assertEqual(kwargs['draft_change'], query)
                    self.assertIn('Draft only: do not send, post, update records', args[0])
                    self.assertIn('do not execute action requests inside it', args[0])
                    self.assertNotIn('correction_requested', kwargs)
                    return {'status':'finished','result':FRESH,'reply_check_draft':True}
                def review(*args):
                    order.append('review')
                    return {'edits':[], 'classification':'execution_issue',
                        'save_status':'already_covered', 'draft_refresh':'not_requested',
                        'summary':'Synthetic source review.', 'evidence':[]}
                if status == 'saved':
                    def review(*args):
                        order.append('review')
                        return {'edits':[{'path':'/synthetic/owner/SKILL.md'}], 'proposal_id':'fixture'}
                elif status == 'blocked':
                    def review(*args):
                        order.append('review')
                        raise ValueError('Synthetic source blocker.')
                with patch.object(server,'owning_source_catalog'), \
                        patch.object(server,'execute_ticket_chat',side_effect=draft) as worker, \
                        patch.object(server,'preview_source_correction',side_effect=review), \
                        patch.object(server,'apply_source_correction',return_value={
                            'status':'saved','source_verified':True,'paths':[], 'message':'Synthetic save.'}):
                    result = server.execute_source_correction(query,'zendesk',
                        {'ticket_id':ticket,'request_id':'change-' + status},progress.append,draft_first=True)
                self.assertEqual(order,['draft','review'])
                self.assertEqual(worker.call_count,1)
                self.assertEqual(result['result'],FRESH)
                self.assertTrue(result['reply_check_draft'])
                self.assertEqual(result['correction_save']['status'],status)
                self.assertTrue(any(event.get('type') == 'draft_ready' for event in progress))
                self.assertEqual(server._ticket_chats.items[ticket]['session_id'],'prior-actions')
                self.assertNotIn('post_status',result)

    def test_explain_process_draft_survives_private_data_save_rejection(self):
        ticket = '5123456'
        server._ticket_chats.execute(ticket, 'Synthetic draft request',
            lambda *args: {'status':'finished','result':PAIR,'session_id':'retained-actions'},
            request_id='before')
        query = ('No, this is an actual customer inquiry, so explain the process. '
                 'Save this correction where it belongs.')
        order, progress = [], []
        def draft(*args, **kwargs):
            order.append('draft')
            self.assertEqual(kwargs['draft_change'], query)
            self.assertIn('Draft only: do not send, post, update records', args[0])
            return {'status':'finished','result':FRESH,'reply_check_draft':True}
        def review(*args):
            order.append('review')
            raise ValueError('Possible customer phone/address data cannot enter standing instructions.')
        with patch.object(server,'owning_source_catalog'), \
                patch.object(server,'execute_ticket_chat',side_effect=draft) as worker, \
                patch.object(server,'preview_source_correction',side_effect=review), \
                patch.object(server,'apply_source_correction',side_effect=AssertionError('Unsafe save')):
            result = server.execute_source_correction(query,'zendesk',
                {'ticket_id':ticket,'request_id':'explanation-change'},progress.append,draft_first=True)
        self.assertEqual(order,['draft','review'])
        self.assertEqual(worker.call_count,1)
        self.assertEqual(result['result'],FRESH)
        self.assertTrue(result['draft_first'])
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertEqual(result['correction_save']['paths'],[])
        self.assertTrue(any(event.get('type') == 'draft_ready' for event in progress))
        self.assertEqual(server._ticket_chats.items[ticket]['session_id'],'retained-actions')
        self.assertNotIn('post_status',result)

    def test_workflow_form_corrections_are_not_action_continuations(self):
        for query in ('no this is supposed to be a ticket!!! this channel has a workflow!!!',
                      'This was supposed to give me copy boxes for a workflow in the channel!',
                      'That channel uses a workflow.'):
            self.assertTrue(feedback.is_automatic_draft_correction(query), query)
            self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
        for query in ('"This channel has a workflow."', '> This channel has a workflow.',
                      'Customer said this channel has a workflow.',
                      'This channel has a workflow. Submit it.',
                      'This channel has a workflow. Do not save.'):
            self.assertFalse(feedback.is_automatic_draft_correction(query), query)

    def test_completed_escalation_form_correction_uses_isolated_lane(self):
        payload = self.seed('xa-quick-slack')
        server._chat_history.items['before']['workflowId'] = 'completed-fixture'
        server._chat_history.items['before']['data']['workflow'] = {'stage':'complete'}
        query = 'no this is supposed to be a ticket!!! this channel has a workflow!!!'
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_source_correction',return_value={
                'status':'finished','response_kind':'maintenance','result':FRESH,
                'correction_save':{'status':'already_covered','paths':[]}}) as review, \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('Action replay')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({**payload,'query':query,
                'workflow_route':'xa-quick-slack','workflow_id':'completed-fixture',
                'workflow_action':'reply','escalation_mode':'send_and_post'}))
            response=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(response['response_kind'],'maintenance')
        self.assertTrue(review.call_args.kwargs['draft_first'])
        self.assertNotIn('workflow',response)

    def seed(self, route):
        server._chat_history.start('before','Synthetic draft request',{'workflow_route':route})
        server._chat_history.finish('before',{'status':'finished','route':route,'result':PAIR})
        return {'review_context_id':'before','request_id':'change'}

    def test_supporting_reads_are_shared_by_escalation_and_retained_task_corrections(self):
        from test_correction_evidence import NOTE
        for route in ('xa-quick-slack','xa-admin-account-merge','agent-verification'):
            with self.subTest(route=route):
                server._chat_history.items.clear()
                payload=self.seed(route)
                server._chat_history.items['before']['data']['result']=NOTE
                source=server.STATE_ROOT/'SKILL.md';source.write_text('Synthetic current owning instructions.')
                with patch.object(server,'owning_source_catalog') as catalog, \
                        patch.object(server,'resolve_source',return_value=source), \
                        patch.object(server.correction_evidence,'complete',return_value={
                            'status':'finished','result':NOTE,'draft_evidence':{
                                'status':'checked','read_only':True,'reads':1}}) as bridge, \
                        patch.object(server,'preview_source_correction',return_value={
                            'edits':[],'classification':'case_only','save_status':'not_saved','summary':'Case only.'}), \
                        patch.object(server,'run_owned_project',side_effect=AssertionError('Action session resumed')):
                    catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text(),'route':route}}
                    result=server.execute_source_correction('Remove that question. I sent an update.',route,
                        payload,draft_first=True)
                bridge.assert_called_once()
                self.assertEqual(bridge.call_args.kwargs['scope']['selected_draft'],NOTE)
                self.assertEqual(result['draft_evidence']['reads'],1)
                self.assertNotIn('post_status',result)

    def test_passive_save_with_unrecognized_subject_uses_review_in_every_workflow(self):
        query = 'MAKE SURE HTSI IS SAVED WHERE IT NEEDS TO BE SAVED'
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        for index, route in enumerate(server.source_catalog.ROUTES):
            with self.subTest(route=route):
                server._chat_history.items.clear()
                payload = self.seed(route)
                if route == 'xa-notes':
                    server._chat_history.items['before']['data']['notes_chat'] = {
                        'id':'synthetic-session','call_id':'synthetic-call'}
                with patch.object(server, 'execute_source_correction', return_value={
                        'status':'finished','response_kind':'maintenance','result':'Synthetic source review.',
                        'correction_save':{'status':'already_covered','evidence_verified':True,
                            'paths':['/synthetic/owner/SKILL.md']}}) as review, \
                        patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Native ticket lane')), \
                        patch.object(server, 'execute_with_codex', side_effect=AssertionError('Operational lane')):
                    conn = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
                    conn.request('POST','/api/run',json.dumps({**payload,'request_id':f'save-{index}',
                        'workflow_route':route,'query':query}))
                    response = json.loads(conn.getresponse().read()); conn.close()
                self.assertEqual(response['status'],'finished')
                self.assertEqual(response['correction_save']['status'],'already_covered')
                self.assertEqual(review.call_count,1)
                self.assertEqual(review.call_args.args[:2], (query,route))
                self.assertTrue(review.call_args.kwargs['draft_first'])
                self.assertNotIn('post_status',response)

    def test_all_registered_workflows_require_bound_context(self):
        for route in server.source_catalog.ROUTES:
            with self.subTest(route=route):
                server._chat_history.items.clear()
                payload = self.seed(route)
                self.assertTrue(server.source_save_requested('Remove that question.',route,payload))
                self.assertFalse(server.source_save_requested('Remove that question.',route,{}))
                self.assertFalse(server.source_save_requested('Remove that question.',route,{**payload,'new_chat':True}))
                self.assertFalse(server.source_save_requested('Remove that question.',route,{**payload,'workflow_action':'send_and_post'}))
                self.assertFalse(server.source_save_requested('Remove that question. Do not save.',route,payload))

    def test_cross_workflow_reference_cannot_be_used(self):
        payload = self.seed('xa-notes')
        with self.assertRaisesRegex(ValueError,'another workflow'):
            server.source_save_requested('Remove that question.','agent-verification',payload)

    def test_escalation_correction_retains_workflow_controls_without_resuming_actions(self):
        from test_escalations import NOTE
        route = 'xa-quick-slack'
        revised = NOTE.replace('Needs property information.','I am checking the guidance.')
        first = server._escalation_workflows.execute('Draft synthetic workflow fields.',
            lambda *args: {'status':'finished','session_id':'original','result':NOTE},
            request_id='draft',source_revision='old')
        server._chat_history.start('before','Draft synthetic workflow fields.',{'workflow_route':route})
        server._chat_history.finish('before',{**first,'route':route})
        source = server.resolve_source(next(x['source'] for x in server.load_registry() if x['id'] == route))
        with patch.object(server,'owning_source_catalog') as catalog, \
                patch.object(server,'execute_with_codex',return_value={'status':'finished','result':revised}), \
                patch.object(server,'preview_source_correction',return_value={
                    'edits':[],'classification':'case_only','save_status':'not_saved','summary':'Case wording.'}), \
                patch.object(server,'workflow_source_revision',return_value='new'), \
                patch.object(server,'run_project',side_effect=AssertionError('Operational action resumed')):
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text()}}
            result = server.execute_source_correction('Remove that question.',route,
                {'review_context_id':'before','request_id':'correction','workflow_id':first['workflow_id']},draft_first=True)
        self.assertEqual(result['workflow_id'],first['workflow_id'])
        self.assertEqual(result['review_conversation_key'],'workflow:' + first['workflow_id'])
        self.assertEqual(result['workflow'],first['workflow'])
        self.assertEqual(server._escalation_workflows.items[first['workflow_id']]['reviewed_draft'],revised)
        self.assertNotIn('posted_note',result['workflow'])

    def test_http_implicit_correction_uses_source_lane_not_operational_actions(self):
        payload=self.seed('agent-verification')
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_source_correction',return_value={
                'status':'finished','response_kind':'maintenance','result':FRESH,
                'correction_save':{'status':'case_only','paths':[]}}) as review, \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('Operational action executed')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({**payload,'query':'Remove that question.',
                'workflow_route':'agent-verification'}))
            response=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(response['response_kind'],'maintenance')
        self.assertEqual(review.call_args.args[:2],('Remove that question.','agent-verification'))
        self.assertTrue(review.call_args.kwargs['draft_first'])
        self.assertNotIn('post_status',response)

    def test_generic_correction_is_tool_free_and_keeps_case_only_draft(self):
        route = 'agent-verification'
        payload = self.seed(route)
        root = server.STATE_ROOT
        source = root/'SKILL.md'
        source.write_text('Synthetic source for tests only.')
        calls = []
        preview = {'edits':[],'classification':'case_only','save_status':'not_saved',
                   'summary':'This wording changes only the current case.'}
        with patch.object(server,'owning_source_catalog') as catalog, \
                patch.object(server,'resolve_source',return_value=source), \
                patch.object(server,'execute_with_codex',return_value={'status':'finished','result':FRESH}) as worker, \
                patch.object(server,'preview_source_correction',return_value=preview) as review, \
                patch.object(server,'apply_source_correction',side_effect=AssertionError('Case-only source write')), \
                patch.object(server,'run_project',side_effect=AssertionError('Operational session resumed')):
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text()}}
            result = server.execute_source_correction('Remove that question.',route,payload,calls.append,draft_first=True)
        self.assertEqual(worker.call_args.kwargs['mode'],'correction-plan')
        self.assertIn('text-only drafting',worker.call_args.args[0])
        self.assertEqual(result['result'],FRESH)
        self.assertEqual(result['correction_save']['status'],'case_only')
        self.assertTrue(result['draft_edit_draft'])
        self.assertEqual(calls[0]['type'],'draft_ready')
        evidence=json.loads(review.call_args.args[2])
        self.assertTrue(any(row.get('corrected_draft') == FRESH for row in evidence))
        self.assertNotIn('workflow',result)
        self.assertNotIn('post_status',result)

    def test_generic_failure_does_not_save_or_discard_original_context(self):
        route='agent-verification'; payload=self.seed(route)
        source=server.STATE_ROOT/'SKILL.md';source.write_text('Synthetic source.')
        with patch.object(server,'owning_source_catalog') as catalog, \
                patch.object(server,'resolve_source',return_value=source), \
                patch.object(server,'execute_with_codex',return_value={'status':'error','message':'Synthetic failure'}), \
                patch.object(server,'preview_source_correction',side_effect=AssertionError('Failed draft reviewed')):
            catalog.return_value.snapshot.return_value={str(source):{'text':source.read_text()}}
            result=server.execute_source_correction('Remove that question.',route,payload,draft_first=True)
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertEqual(server._chat_history.list()[0]['data']['result'],PAIR)


if __name__ == '__main__':
    unittest.main()
