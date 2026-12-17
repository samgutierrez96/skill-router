"""Synthetic action menus and retained posting intent; no live actions."""
import copy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import escalations
import server
import workflow_resume
from test_support import isolate_app_state
from test_escalation_receipts import native


POST = 'Post the OpsHub note using the verified ticket link'
MENU = 'Remaining choices:\n\n- ' + POST + '\n- Keep pending'


class PostingChoiceTests(unittest.TestCase):
    def test_unverified_merge_keeps_ticket_preparation_and_posting_on_hold(self):
        flows=escalations.Workflows()
        first=flows.execute('post it',lambda *_:{'status':'finished','session_id':'retained',
            'result':'Blocked: account merge pending.'},request_id='first')
        flow=first['workflow_id']
        flows.items[flow]['state']['workflow_ticket']=True
        pack=('Admin merge unverified.\n--- WORKFLOW TICKET ---\nOpen **Example** in **#example**.\n'
              'Context\n```\nSynthetic purpose\n```')
        plan={'channel':'#example','channel_id':'CEXAMPLE','details':'Synthetic purpose'}
        result=flows.execute('Prepare fields',lambda *_:{'status':'finished','session_id':'retained','result':pack},
            action='reply',workflow_id=flow,request_id='prepare',merge_ticket=plan,
            saved_context={'workflow_id':flow,'stopped_call':{'turns':[{'request':'Synthetic call'}]}})
        self.assertFalse(result['workflow']['ticket_fields_ready'])
        self.assertEqual(result['workflow']['stage'],'blocked')
        with self.assertRaisesRegex(ValueError,'Finish the merge'):
            flows.execute('post it',lambda *_:self.fail('No post before verification'),
                workflow_id=flow,action='post_note',request_id='blocked-post')

    def test_merge_then_corrected_ticket_retains_case_and_requires_separate_post(self):
        self.exercise_preparation(False)

    def test_saved_blocked_plan_investigate_preview_resume_after_restart(self):
        self.exercise_preparation(True)

    def exercise_preparation(self,recover):
        isolate_app_state(self)
        history=server._chat_history
        directory=server.owning_source_catalog().escalation_destinations()
        channel='#keyapp-escalations'
        self.assertEqual(directory['ticket_forms'][channel]['title'],'Key App Escalation')
        self.assertEqual(directory['ticket_forms'][channel]['fields'],
            ['Agent Email','Full Address','OpsHub Link','Escalation/Feedback/Question'])
        provider='codex-'+server.PROJECT_NATIVE_MODE
        gap='Merge interrupted. Duplicate check incomplete.'
        first=server._escalation_workflows.execute('post it',lambda *_:{
            'status':'finished','session_id':'active-session','result':gap},
            request_id='original',provider_id=provider,source_revision='current')
        flow=first['workflow_id']
        item=server._escalation_workflows.items[flow]
        item['state'].update(workflow_ticket=True,stage='uncertain')
        history.start('original','Original call',{'workflow_route':'xa-quick-slack'})
        history.finish('original',{**first,'route':'xa-quick-slack','workflow':dict(item['state'])})
        source={'request_id':'stopped','updated_at':1,'call_id':'original-call','chat_id':'session'}
        history.items['original'].update(origin_workflow_id='notes:original-call',workflowSwitch=source,
            stoppedCallContext={'source':source,'turns':[{'request':'Retain synthetic primary and confirmed answers.'}]})
        anchor={'request_id':'original','original_workflow_id':'notes:original-call'}
        details='Please enable an assessment reset after remodeling.'
        plan={'channel':channel,'details':details,'source_revision':directory['source_revision'],
              'updated_at':history.items['original']['updatedAt']}
        base={'workflow_route':'xa-quick-slack','workflow_id':flow,'chat_binding':anchor}
        payload={**base,'query':'Merge and prepare ticket for '+channel+': '+details,'merge_ticket':plan}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        def send(ident,body):
            conn=HTTPConnection(*httpd.server_address,timeout=10)
            try:
                conn.request('POST','/api/run',json.dumps({**body,'request_id':ident}),{'Content-Type':'application/json'})
                return json.loads(conn.getresponse().read())
            finally:conn.close()
        pack=('Account work verified.\n--- WORKFLOW TICKET ---\nOpen **Key App Escalation** in **#keyapp-escalations**.\n'
              'Agent Email\n```\n\n```\nFull Address\n```\n123 Example St\n```\nOpsHub Link\n```\n'
              'https://opshub.apps.opendoor.com/property/example\n```\nEscalation/Feedback/Question\n```\n'+details+'\n```')
        form={**directory['ticket_forms'][channel],'channel':channel}
        self.assertTrue(escalations.matching_ticket_fields(pack,form))
        self.assertFalse(escalations.matching_ticket_fields(pack.replace(channel,'#other'),form))
        self.assertFalse(escalations.matching_ticket_fields(pack.replace('Agent Email','Other'),form))
        decisions=('### Account and note status\n\nMerge unverified. Duplicate uncertainty remains.\n\n'
                   '### Remaining choices\n\nYour previous identity and email selections are retained.\n\n'
                   '- Investigate the interrupted Admin merge independently.\n'
                   '- Prepare the Key App ticket fields independently.\n'
                   '- Keep all remaining work on hold.\n\nNothing changed.')
        responses=[decisions,'Admin merge unverified.',pack,pack] if recover else [pack]
        def prepare(prompt,*args,**options):
            check=options['before_native_submit']
            self.assertEqual(check(prompt),prompt)
            with patch.dict(history.items[latest],{'updatedAt':0}), self.assertRaises(ValueError):
                check(prompt)
            return {'status':'finished','thread_id':'active-session','result':responses.pop(0)}
        with patch.object(server,'workflow_source_revision',return_value='current'), \
                patch.object(server,'run_owned_project',side_effect=prepare) as run:
            for n,extra in enumerate([{'workflow_action':'post_note'},{'workflow_id':'other'},
                    {'merge_ticket':{**plan,'updated_at':0}},{'merge_ticket':{**plan,'source_revision':'old'}},
                    {'merge_ticket':{**plan,'channel':'#other'}},{'chat_binding':None}]):
                rejected=send('reject-'+str(n),{**payload,**extra})
                self.assertEqual(rejected.get('response_kind'),'resume_rejected',rejected)
            self.assertEqual(run.call_count,0)
            latest='original'
            result=send('prepare',payload)
            if recover:
                self.assertEqual(result['workflow']['stage'],'needs_input',result)
                self.assertFalse(result['workflow']['ticket_fields_ready'])
                latest='prepare'
                # The previous build did not recognize the markdown menu.
                state=dict(stage='blocked',workflow_ticket=True,blocker_code='ticket_preparation_pending',
                    ticket_fields_ready=False,ticket_destination=channel,ticket_channel_id=directory['ticket_forms'][channel]['id'])
                history.items[latest]['data']['workflow']=state
                item['state']=state
                server._escalation_workflows._save()
                server._escalation_workflows=escalations.Workflows(server._escalation_workflows.path)
                item=server._escalation_workflows.items[flow]
                with patch.object(server,'stopped_navigation_tail',return_value={'section':'links','state':'open-menu','target':'merge'}):
                    for action in ('investigate','preview','continue_merge'):
                        step={**base,'query':workflow_resume.TICKET_STEPS[action],'ticket_step':action,
                              'ticket_version':history.items[latest]['updatedAt'],
                              'chat_binding':{**anchor,'request_id':latest}}
                        self.assertEqual(send('bad-'+action,{**step,'workflow_action':'post_note'})['status'],'error')
                        result=send(action,step)
                        self.assertEqual(result.get('workflow_id'),flow,result)
                        self.assertEqual(result['workflow']['ticket_fields_ready'],action=='continue_merge')
                        self.assertEqual(bool(result['workflow'].get('ticket_preview')),action=='preview')
                        if action!='preview':
                            self.assertIn('not the final merge confirmation',run.call_args.args[0])
                        if action=='investigate':
                            self.assertIn('Investigate only',run.call_args.args[0])
                        if action=='preview':
                            self.assertIn('Preview only',run.call_args.args[0])
                            self.assertNotIn('resume the remaining account merge',run.call_args.args[0])
                        latest=action
                        self.assertEqual(send('replay-'+action,step)['status'],'error')
                self.assertEqual(run.call_count,4)
                self.assertEqual(item['ticket_preparation']['request_id'],'prepare')
                self.assertEqual(result['workflow']['stage'],'prepared')
                self.assertFalse(responses)
                return
            self.assertEqual(result.get('workflow_id'),flow,result)
            self.assertTrue(result['workflow']['ticket_fields_ready'],result)
            self.assertEqual(result['workflow']['stage'],'prepared')
            self.assertEqual(result['workflow']['ticket_destination'],channel)
            self.assertEqual(run.call_args.kwargs['resume_thread'],'active-session')
            self.assertTrue(any('xa-admin-account-merge' in str(path) for path in run.call_args.kwargs['native_refresh_sources']))
            for term in (channel,details,'Retain synthetic primary','note is on hold','Never repeat'):
                self.assertIn(term,run.call_args.args[0])
            self.assertNotIn('posted_note',result['workflow'])
            self.assertEqual(send('duplicate',payload)['status'],'error')
            post={**base,'query':'Post OpsHub note','workflow_action':'post_note'}
            self.assertEqual(send('stale-post',post)['status'],'error')
            self.assertEqual(run.call_count,1)
            post['chat_binding']={**anchor,'request_id':'prepare'}
            run.side_effect=None
            run.return_value={'status':'finished','thread_id':'active-session','result':'Blocked: no submitted ticket found.'}
            checked=send('post',post)
            self.assertEqual(run.call_count,2)
            self.assertIn('earlier ticket elsewhere does not count',run.call_args.args[0])
            self.assertNotIn('posted_note',checked['workflow'])
            old='https://example.slack.com/archives/COLD/p1234567890123456'
            new=old.replace('COLD',directory['ticket_forms'][channel]['id'])
            self.assertEqual(escalations.case_slack_urls(item,[{'body':old}],{old}),set())
            self.assertEqual(escalations.case_slack_urls(item,[{'body':old+' '+new}],{old,new}),{new})

    def test_incomplete_ticket_history_offers_a_scoped_read_not_a_resume_loop(self):
        gap='**Still blocked.** No matching entry, but 17 of 217 customer notes remain unverified.'
        choices=('- Resume unfinished reconciliation after verification.\n'
                 '- Continue read-only investigation of the incomplete note history.\n- Keep everything pending.')
        menu='### Remaining decision\n\nNo additional identity selections are needed.\n\n'+choices
        self.assertEqual(escalations.native_question(gap+'\n\n'+menu),'### Remaining decision\n'+choices)
        for text in (gap,'**Duplicate check incomplete.**','No match found. A duplicate cannot be ruled out.'):
            self.assertTrue(escalations.note_history_gap(text))
            self.assertFalse(workflow_resume.pending_escalation({'route':'xa-quick-slack','state':'finished',
                'data':{'status':'partial','workflow_id':'saved','workflow':{'workflow_ticket':True,'stage':'uncertain'},
                        'result':text}}))
        self.assertFalse(escalations.note_history_gap('> Duplicate check incomplete.'))
        flows=escalations.Workflows()
        first=flows.execute('post it',lambda *_:{'status':'finished','session_id':'retained','result':gap},
            request_id='first')
        flow=first['workflow_id']
        flows.items[flow]['state']['workflow_ticket']=True
        calls=[]
        result=flows.execute('Continue read-only investigation of the incomplete note history.',
            lambda *args:calls.append(args) or {'status':'finished','session_id':'retained','result':gap},
            action='reply',workflow_id=flow,request_id='read')
        self.assertEqual(calls[0][1:3],('recheck','retained'))
        self.assertIn('flip_note_search',calls[0][0])
        self.assertIn('same verified CONTACT',calls[0][0])
        self.assertEqual(result['workflow']['stage'],'blocked')
        self.assertNotIn('posted_note',result['workflow'])
        self.assertEqual(len(calls),1)

    def test_ticket_blocker_check_is_read_only_and_does_not_answer_the_merge(self):
        isolate_app_state(self)
        flows,history=server._escalation_workflows,server._chat_history
        plan='Should I resume the account merge and cleanup using your previous selections, then finish posting the note?'
        question='Pricing ticket verified. OpsHub note not posted.\n\n'+plan
        first=flows.execute('post it',lambda *_:{'status':'finished','session_id':'saved-session',
            'result':question},request_id='initial',provider_id='codex-'+server.PROJECT_NATIVE_MODE,
            source_revision='fixture')
        flow=first['workflow_id']
        flows.items[flow]['state']['workflow_ticket']=True
        history.start('initial','Post OpsHub note',{'workflow_route':'xa-quick-slack','workflow_id':flow})
        history.finish('initial',{**first,'route':'xa-quick-slack','workflow':{**first['workflow'],'workflow_ticket':True}})
        row=history.items['initial']
        row['origin_workflow_id']='notes:synthetic-call'
        payload={'query':workflow_resume.TICKET_RECHECK_QUERY,'workflow_action':'recheck',
            'workflow_route':'xa-quick-slack','workflow_id':flow,'workflow_recheck_version':row['updatedAt'],
            'chat_binding':{'request_id':'initial','original_workflow_id':'notes:synthetic-call'}}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        def send(ident,**changes):
            conn=HTTPConnection(*httpd.server_address,timeout=10)
            try:
                conn.request('POST','/api/run',json.dumps({**payload,'request_id':ident,**changes}),
                             {'Content-Type':'application/json'})
                response=conn.getresponse()
                return json.loads(response.read())
            finally:conn.close()
        with patch.object(server,'workflow_source_revision',return_value='fixture'), \
                patch.object(server,'run_owned_project',return_value={'status':'finished','thread_id':'saved-session',
                    'result':'Ticket verified. No changes made. Full history unavailable.'}) as run:
            for n,change in enumerate([{'workflow_action':'post_note'},{'workflow_action':'send_and_post'},
                    {'workflow_id':'other'},{'escalation_mode':'send_and_post'},{'query':'post it'},
                    {'workflow_recheck_version':0},{'chat_binding':None}]):
                result=send('invalid-'+str(n),**change)
                self.assertEqual(result.get('response_kind'),'resume_rejected',result)
            self.assertEqual(list(history.items),['initial'])
            self.assertEqual(run.call_count,0)
            result=send('checked')
            self.assertEqual(result.get('workflow_id'),flow,result)
            self.assertEqual(run.call_count,1)
            self.assertEqual(run.call_args.kwargs['resume_thread'],'saved-session')
            prompt=run.call_args.args[0]
            for phrase in ('read-only','Do not file or resubmit','merge and contact','complete OpsHub note history'):
                self.assertIn(phrase,prompt)
            self.assertEqual(result['workflow']['stage'],'needs_input')
            self.assertEqual(result['workflow']['question'],plan)
            self.assertNotIn('posted_note',result['workflow'])
            self.assertEqual(flows.items[flow]['mode'],'post_note')
            self.assertEqual(history.items['checked']['origin_workflow_id'],'notes:synthetic-call')
            self.assertEqual(send('duplicate')['response_kind'],'resume_rejected')
            self.assertEqual(run.call_count,1)
            blocked=flows.execute('post it',lambda *_:self.fail('A check cannot approve a merge'),
                workflow_id=flow,action='post_note',request_id='no-consent',provider_id='codex-'+server.PROJECT_NATIVE_MODE)
            self.assertEqual(blocked['workflow']['stage'],'needs_input')

    def test_declarative_menus_are_pending_questions_without_a_question_mark(self):
        for heading in ('Remaining choices:', '**Available options:**', 'Your choices:', 'Next options:', 'Options:'):
            for gap in ('\n', '\n\n'):
                menu = heading + gap + '- ' + POST + '\n- Keep pending'
                parsed = escalations.native_question('Ticket verified. OpsHub note remains unposted.\n\n' + menu)
                self.assertEqual(parsed, heading + '\n- ' + POST + '\n- Keep pending')
                self.assertTrue(escalations.selected_note_post_choice(POST, parsed))
                self.assertTrue(escalations.selected_note_post_choice('post it', parsed))

    def test_observed_lists_quotes_and_unfilled_or_invalid_menus_are_not_choices(self):
        for text in ('Matched profiles:\n- Alex Example\n- Jordan Example',
                     'Remaining choices:', 'Options:\nNo options were returned.',
                     '```\n' + MENU + '\n```', '> Remaining choices:\n> - Post note\n> - Keep pending',
                     'Options:\n- Keep pending\n- Keep pending', 'Options:\n- ' + 'x' * 121):
            self.assertEqual(escalations.native_question(text), '', text)
        for query in ('Keep pending', 'check again', 'Why must I post it?',
                      'The caller said post it.', '"post it"', 'Do not post it.'):
            self.assertFalse(escalations.selected_note_post_choice(query, MENU), query)

    def test_menu_selection_posts_once_in_same_session_after_a_read_only_recheck(self):
        for command, action in ((POST, 'reply'), ('post it', 'reply'), ('', 'post_note')):
            with self.subTest(command=command, action=action):
                flows = escalations.Workflows()
                calls = []
                def waiting(*args):
                    calls.append(args)
                    return {'status':'finished', 'session_id':'retained-session',
                            'result':'Ticket verified. OpsHub note remains unposted.\n\n' + MENU}
                first = flows.execute('Escalate to Example Advisor', waiting,
                    requested='send_and_post', request_id='initial', source_revision='stable')
                handle = first['workflow_id']
                self.assertEqual(first['workflow']['stage'], 'needs_input')
                before = copy.deepcopy(flows.items[handle])
                checked = flows.execute('check again', waiting, workflow_id=handle,
                    action='reply', request_id='check', source_revision='stable')
                self.assertEqual(calls[-1][1:3], ('recheck', 'retained-session'))
                self.assertIn('This turn is read-only', calls[-1][0])
                self.assertNotIn('posted_note', checked['workflow'])
                self.assertEqual(flows.items[handle]['mode'], before['mode'])
                def finish(*args):
                    calls.append(args)
                    return native()
                posted = flows.execute(command, finish, workflow_id=handle,
                    action=action, request_id='post', source_revision='stable')
                self.assertEqual(calls[-1][1:3], ('post_note', 'retained-session'))
                self.assertEqual(len(calls), 3, 'One selected answer, not another verification turn')
                self.assertEqual(posted['workflow']['stage'], 'complete')
                self.assertTrue(posted['workflow']['posted_note'])
                flows.execute(command, finish, workflow_id=handle,
                    action=action, request_id='post', source_revision='stable')
                self.assertEqual(len(calls), 3, 'Duplicate request cannot replay a post')
                duplicate = flows.execute('post it', finish, workflow_id=handle,
                    action='reply', request_id='new-post-request', source_revision='stable')
                self.assertEqual(duplicate['status'], 'error')
                self.assertEqual(len(calls), 3, 'A new request cannot repost a completed note')

    def test_keep_pending_is_not_a_note_post_selection(self):
        flows = escalations.Workflows()
        first = flows.execute('post it', lambda *args: {
            'status':'finished', 'session_id':'retained', 'result':MENU}, request_id='initial')
        calls = []
        reply = flows.execute('Keep pending', lambda *args:calls.append(args) or {
            'status':'finished', 'session_id':'retained', 'result':'Kept pending. Nothing changed.'},
            workflow_id=first['workflow_id'], action='reply', request_id='pending')
        self.assertEqual(calls[0][0], 'Keep pending', 'The operator decision is not rewritten to post it')
        self.assertEqual(calls[0][2], 'retained')
        self.assertNotIn('posted_note', reply['workflow'])

    def test_post_aliases_cannot_answer_an_independent_identity_question(self):
        question = 'Which caller is this?\n- Alex Example\n- Jordan Example\n\n' + MENU
        for command, action in (('post it', 'reply'), (POST, 'reply'), ('', 'post_note'), ('proceed', 'reply')):
            with self.subTest(command=command, action=action):
                flows = escalations.Workflows()
                first = flows.execute('Escalate to Example Advisor', lambda *args: {
                    'status':'finished', 'session_id':'retained', 'result':question}, request_id='initial')
                reply = flows.execute(command, lambda *args:self.fail('Independent identity is unanswered'),
                    workflow_id=first['workflow_id'], action=action, request_id='follow-up')
                self.assertEqual(reply['workflow']['stage'], 'needs_input')
                self.assertIn('Which caller', reply['workflow']['question'])
                self.assertNotIn('posted_note', reply['workflow'])

    def test_action_menu_does_not_bypass_an_uncertain_attempt_or_stale_view(self):
        for guard in ('uncertain_attempt', 'stale_view'):
            flows = escalations.Workflows()
            first = flows.execute('Escalate to Example Advisor', lambda *args: {
                'status':'finished', 'session_id':'retained', 'result':MENU}, request_id='initial')
            item = flows.items[first['workflow_id']]
            if guard == 'uncertain_attempt':
                item['post_completion_attempt'] = {'state':'submitting'}
            else:
                item['post_completion'] = {'token':'current', 'workflow_id':first['workflow_id']}
            response = flows.execute(POST, lambda *args:self.fail('Posting guard was bypassed'),
                workflow_id=first['workflow_id'], action='reply', request_id='post')
            self.assertEqual(response['status'], 'needs_input')
            self.assertNotIn('posted_note', response['workflow'])


if __name__ == '__main__':
    unittest.main()
