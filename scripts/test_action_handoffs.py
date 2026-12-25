"""Synthetic manual-send handoffs and restart recovery; no live actions."""
import copy
from pathlib import Path
import tempfile
import unittest

import escalations


HANDOFF = ('The pending Slack draft is still blocked from connector sending by the previously '
           'confirmed channel restriction. Please send the existing draft in #synthetic-escalations, '
           'then say `Post it` so I can locate the sent message and complete the OpsHub note.')
RESTRICTION = 'mcp_externally_shared_channel_restricted'
FORMATTED_HANDOFF = ('Profile contact cleanup is verified. The connector rejected sending to '
                     '#synthetic-escalations. A draft is saved in the existing thread, not sent. '
                     'Send it, then click **Post it**. The OpsHub note remains unposted.')
MANUAL_HANDOFF = ('Draft ready in [#synthetic](https://example.invalid/archives/C123). '
                  'Slack blocked automatic sending. Send manually, then click **Post it** '
                  'to complete the OpsHub note.')
REPLY = 'Send the draft manually, then reply **Post it** to complete the OpsHub note.'
DRAFT = {'draft_id':'synthetic-draft','draft_url':'https://example.slack.com/archives/CTEST'}
PUBLIC = ('Both accounts merged and contact cleanup verified.\n\nDraft saved in [#synthetic]('
          + DRAFT['draft_url'] + '). The Slack connector blocked automatic sending.\n\n' + REPLY)


class ActionHandoffTests(unittest.TestCase):
    def test_assignment_blocker_is_not_an_answerable_field(self):
        status = 'The incorrect phone assignment remains unresolved.'
        real = 'Why is this number on the other profile?\n- Incorrectly attached\n- Legitimately shared'
        for text in (status, 'The phone number assignment is still unresolved.'):
            self.assertEqual(escalations.native_question('Not posted. ' + text), '')
            for prompt in ('', 'Please provide the caller phone.', real, 'The caller email remains unresolved.'):
                saved = {'needs_input':True, 'input_question':text, 'result':text + '\n\n' + prompt}
                self.assertEqual(escalations.input_question(saved), prompt)

    def test_reply_post_it_new_and_saved_receipts(self):
        import server
        from test_support import isolate_app_state
        from test_escalation_saved_completion import native, URL
        isolate_app_state(self)
        flows = server._escalation_workflows
        result = flows.execute('Synthetic escalation',lambda *args:{
            'status':'finished','session_id':'synthetic-session','result':PUBLIC,
            'blockers':['slack_channel_restricted'],'escalation_evidence':{'draft':DRAFT}},
            requested='send_and_post',request_id='draft')
        handle = result['workflow_id']
        state = result['workflow']
        self.assertEqual(state['draft_handoff']['action'],'manual_send')
        self.assertEqual(state['draft_handoff']['channel'],'#synthetic')
        # Emulate the original v1 decision on disk, including its frozen question.
        state.update(stage='needs_input',question=REPLY,message='Choose an answer to continue the original request.')
        state['draft_handoff'].update(action='input_required',question=REPLY)
        flows._save()
        server._chat_history.start('draft','Synthetic escalation',{'workflow_route':'xa-quick-slack'})
        server._chat_history.finish('draft',{**result,'route':'xa-quick-slack'})
        row = server._chat_history.list()[0]
        before = copy.deepcopy(row)
        view = escalations.reply_draft_view(row)
        self.assertEqual(view['workflow']['draft_handoff']['action'],'manual_send')
        self.assertEqual(view['workflow']['draft_handoff']['channel'],'#synthetic')
        self.assertEqual(view['workflow']['stage'],'integration_blocked')
        self.assertFalse(view['workflow']['question'])
        self.assertEqual(row,before)
        for change in ({'result':PUBLIC+'\n\nWhich caller?'},{'input_question':'Confirm the caller.'},
                       {'result':PUBLIC.replace(REPLY,'> '+REPLY)},{'result':PUBLIC+'\n- Yes\n- No'},
                       {'workflow_id':'different'},{'blockers':['opshub_auth_expired']},
                       {'post_recovery_required':True},{'post_receipt':{'note_id':'existing'}},
                       {'workflow':{**state,'draft_id':'changed'}},{'workflow':{**state,'workflow_ticket':True}}):
            other={**row,'data':{**row['data'],**change}}
            self.assertIs(escalations.reply_draft_view(other),other['data'],change)
        saved=server.saved_escalation_context(handle)
        self.assertEqual(server._chat_history.list()[0],before)
        reopened=escalations.Workflows(flows.path)
        calls=[]
        def finish(*args):
            calls.append(args)
            return {**native(),'status':'finished','session_id':'synthetic-checked'}
        stale={**saved,'turns':[*saved['turns'],{'request_id':'newer'}]}
        self.assertTrue(reopened.execute('Post OpsHub note',finish,workflow_id=handle,action='post_note',
            request_id='stale',saved_context=stale)['post_recovery_required'])
        self.assertEqual(calls,[])
        for req in ('post','post','again'):
            done=reopened.execute('Post OpsHub note',finish,workflow_id=handle,action='post_note',
                                  request_id=req,saved_context=saved)
            if req=='post':
                self.assertEqual(done['workflow']['stage'],'complete')
                self.assertEqual(done['workflow']['slack_url'],URL)
        self.assertEqual(len(calls),1)
        self.assertEqual(calls[0][1],'post_note')
        self.assertIn('do not send Slack',calls[0][0])
        self.assertIn('Post only the missing matching note',calls[0][0])

    def test_server_handoff_survives_wording_changes_and_rejects_other_decisions(self):
        for index, question in enumerate(('Please paste the link to the sent Slack message.',
                        'Could you share the Slack permalink?', 'Which customer called?',
                        'Please paste the Slack message link and confirm the caller.')):
            with self.subTest(question=question), tempfile.TemporaryDirectory() as folder:
                path=Path(folder)/'fixture.json'
                flows=escalations.Workflows(path)
                url='https://example.slack.com/archives/CSYNTHETIC'
                draft={'draft_id':'d1','draft_url':url}
                first=flows.execute('Synthetic draft',lambda *args:{
                    'status':'finished','session_id':'s1','result':'[Draft in #example]('+url+')',
                    'escalation_evidence':{'draft':draft}},request_id='draft')
                handle=first['workflow_id']
                handoff=first['workflow']['draft_handoff']
                self.assertEqual((handoff['action'],handoff['channel']),('manual_send','#example'))
                next_step=flows.execute('Post OpsHub note',lambda *args:{
                    'status':'finished','session_id':'s2','result':question},action='post_note',
                    workflow_id=handle,request_id='checked')
                handoff=next_step['workflow']['draft_handoff']
                self.assertEqual(handoff['action'],'verify_delivery' if index<2 else 'input_required')
                self.assertEqual(handoff['channel'],'#example')
                reopened=escalations.Workflows(path)
                saved={'workflow_id':handle,'turns':[{'request_id':'checked','result':'Reformatted status.'}]}
                calls=[]
                def checked(*args):
                    calls.append(args[1])
                    return {'status':'finished','result':'Please provide the caller name.', 'session_id':'s3'}
                reopened.execute('post it',checked,action='reply',workflow_id=handle,
                                 request_id='next',saved_context=saved)
                self.assertEqual(calls,['post_note'] if index<2 else [])

    def test_manual_send_after_an_early_post_can_check_again_without_sending(self):
        from test_escalation_saved_completion import native, URL
        prompt = ("I couldn’t verify the submitted Slack message. Please paste its permalink "
                  "so I can post the missing note. Nothing was sent or posted.")
        for action, command in [('post_note', 'Post OpsHub note'), ('reply', 'post it')]:
            with self.subTest(action=action), tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / 'workflows.json'
                flows = escalations.Workflows(path)
                first = flows.execute('send and post it', lambda *args: {
                    'status':'finished','session_id':'session','result':MANUAL_HANDOFF,
                    'blockers':['slack_channel_restricted'],
                    'escalation_evidence':{'draft':{'draft_id':'synthetic-draft'}}}, request_id='first')
                handle = first['workflow_id']
                self.assertTrue(first['workflow']['draft_id'])
                early = flows.execute('Post OpsHub note', lambda *args:{
                    'status':'finished','session_id':'session','result':prompt},
                    action='post_note',workflow_id=handle,request_id='early')
                self.assertEqual(early['workflow']['stage'],'needs_input')
                self.assertEqual(early['workflow']['draft_id'],'synthetic-draft')
                flows = escalations.Workflows(path)
                original = copy.deepcopy(flows.items[handle])
                for changes in [{'question':prompt+' Which caller?'}, {'question':'Please provide the customer link.'},
                                {'draft_id':''}, {'workflow_ticket':True}, {'blocker_code':'opshub_auth_expired'},
                                {'question':prompt+'\n- Send again\n- Hold'}, {'note_revision_pending':True}]:
                    flows.items[handle] = copy.deepcopy(original)
                    flows.items[handle]['state'].update(changes)
                    flows.execute(command,lambda *a:self.fail('Independent gate was skipped'),
                        action=action,workflow_id=handle,request_id='negative-'+str(len(flows.requests)))
                flows.items[handle] = original
                calls = []
                def finish(*args):
                    calls.append(args[:3])
                    return {**native(), 'status':'finished', 'session_id':'session'}
                saved = {'workflow_id':handle,'turns':[{'query':'post it','result':
                    "No matching CONTACT note exists on [Alex’s OpsHub profile](https://example.invalid).\n\n"+prompt}]}
                done = flows.execute(command,finish,action=action,workflow_id=handle,request_id='after-send',
                                     saved_context=saved)
                self.assertEqual(len(calls),1)
                self.assertEqual(calls[0][1:],('post_note',None))
                self.assertIn('Post only the missing matching note',calls[0][0])
                self.assertIn('do not send Slack',calls[0][0])
                self.assertEqual(done['workflow']['stage'],'complete')
                self.assertEqual(done['workflow']['slack_url'],URL)
                flows.execute(command,finish,action=action,workflow_id=handle,request_id='after-send')
                flows.execute(command,finish,action=action,workflow_id=handle,request_id='late')
                self.assertEqual(len(calls),1)

    def test_named_channel_handoffs_are_not_missing_facts(self):
        for text in (HANDOFF, FORMATTED_HANDOFF, MANUAL_HANDOFF, PUBLIC, REPLY.replace('reply','reply with'),
                     'Send it, then click __Post it__.',
                     'Send it, then click **`Post it`**.',
                     'Send the saved Slack message in `#synthetic-escalations`, then click “Post it”.',
                     'Please send your pending draft manually in Slack, then type Post it.'):
            with self.subTest(text=text):
                self.assertEqual(escalations.native_question(text), '')
                self.assertEqual(escalations.retained_question(text), '')
                self.assertEqual(escalations.input_question({
                    'result':text, 'needs_input':True, 'input_question':text}), '')

    def test_independent_facts_and_offered_answers_survive(self):
        for question in ('Please provide the caller phone number.',
                         'Which caller is this?\n\n- Alex Example\n- Separate customer'):
            text = FORMATTED_HANDOFF + ' ' + question
            parsed = escalations.native_question(text)
            self.assertIn(question.replace('\n\n', '\n'), parsed)
            self.assertNotIn('then say', parsed)
        for text in ('Please send the caller customer-page link.',
                     'Please send manually, then confirm the caller.',
                     'Send manually, then click **Post it**?\n- Yes\n- No',
                     'Please send the existing draft after confirming which caller is correct.',
                     'Send the draft, then say Post it?\n- Yes\n- No',
                     'Send the draft, then click **Post it**?\n- Yes\n- No'):
            self.assertTrue(escalations.native_question(text))

    def test_restart_keeps_explicit_post_bound_without_replaying_a_send(self):
        for question in ('', 'Please provide the caller phone number.'):
            for draft_id in (None, 'synthetic-draft'):
                with self.subTest(question=question, draft_id=draft_id), tempfile.TemporaryDirectory() as directory:
                    path = Path(directory) / 'workflows.json'
                    flows = escalations.Workflows(path)
                    calls = []
                    def initial(*args):
                        calls.append(args)
                        return {'status':'finished', 'session_id':'original-session',
                                'result':FORMATTED_HANDOFF + (' ' + question if question else '')}
                    first = flows.execute('Synthetic caller +1 202-555-0110; escalate to Alex Example',
                                          initial, requested='send_and_post', request_id='original')
                    handle = first['workflow_id']
                    # Model an older saved question slot, not just new parsing.
                    state = {'stage':'needs_input', 'question':FORMATTED_HANDOFF + (' ' + question if question else ''),
                             'blocker_code':RESTRICTION}
                    if draft_id:
                        state['draft_id'] = draft_id
                    flows.items[handle]['state'] = state
                    flows._save()
                    saved = path.read_bytes()
                    flows = escalations.Workflows(path)
                    self.assertEqual(path.read_bytes(), saved, 'Loading cannot rewrite or run the saved case')
                    before = copy.deepcopy(flows.items[handle])
                    self.assertEqual(len(calls), 1)
                    def post(*args):
                        calls.append(args)
                        return {'status':'finished', 'session_id':'original-session',
                                'result':'Slack delivery could not be verified. No note was posted.'}
                    response = flows.execute('', post, workflow_id=handle,
                                             action='post_note', request_id='explicit-post')
                    self.assertEqual(response['workflow_id'], handle)
                    self.assertNotIn('posted_note', response['workflow'])
                    if question:
                        self.assertEqual(len(calls), 1, 'Posting cannot answer an independent factual question')
                        self.assertIn(question, response['workflow']['question'])
                    else:
                        self.assertEqual(len(calls), 2)
                        self.assertEqual(calls[-1][:3], ('post it', 'post_note', before['session_id']))
                        self.assertNotEqual(response['workflow']['stage'], 'complete')
                    flows.execute('', post, workflow_id=handle,
                                  action='post_note', request_id='explicit-post')
                    self.assertEqual(len(calls), 1 if question else 2, 'Duplicate requests never replay')

    def test_saved_manual_instruction_can_complete_once_with_verified_receipts(self):
        from test_escalation_saved_completion import native, URL
        for action, query in (('post_note', ''), ('reply', 'post it')):
            with self.subTest(action=action):
                flows = escalations.Workflows()
                first = flows.execute('Synthetic escalation', lambda *args: {
                    'status':'finished', 'session_id':'retained-session', 'result':MANUAL_HANDOFF},
                    request_id='original')
                handle = first['workflow_id']
                self.assertNotEqual(first['workflow']['stage'], 'needs_input')
                # An earlier typed attempt stored the instruction as a question.
                flows.items[handle]['state'].update(stage='needs_input', question=MANUAL_HANDOFF)
                calls = []
                def finish(*args):
                    calls.append(args[:3])
                    return {**native(), 'status':'finished', 'session_id':'retained-session'}
                done = flows.execute(query, finish, workflow_id=handle, action=action, request_id='post')
                self.assertEqual(done['workflow']['stage'], 'complete')
                self.assertEqual(done['workflow']['slack_url'], URL)
                self.assertTrue(done['workflow']['posted_note']['note_id'])
                self.assertFalse(flows.items[handle].get('sent_slack_urls'))
                flows.execute(query, finish, workflow_id=handle, action=action, request_id='again')
                self.assertEqual(calls, [('post it', 'post_note', 'retained-session')])

    def test_typed_post_survives_formatted_handoff_after_read_only_status(self):
        for handoff in (FORMATTED_HANDOFF, MANUAL_HANDOFF):
            with self.subTest(handoff=handoff):
                self.check_typed_post(handoff)

    def check_typed_post(self, handoff):
        flows = escalations.Workflows()
        first = flows.execute('Synthetic caller +1 202-555-0110; escalate to Alex Example',
            lambda *args: {'status':'finished', 'session_id':'retained-session',
                          'result':handoff}, request_id='initial')
        handle = first['workflow_id']
        flows.items[handle]['state'] = {'stage':'needs_input', 'question':handoff,
            'message':'Answer the remaining question below to continue this same escalation.'}
        calls = []
        reply = flows.execute('post it', lambda *args: calls.append(args) or {
            'status':'finished', 'session_id':'retained-session',
            'result':'Slack delivery could not be verified. No note was posted.'},
            workflow_id=handle, action='reply', request_id='typed-post')
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][:3], ('post it', 'post_note', 'retained-session'))
        self.assertNotIn('posted_note', reply['workflow'])
