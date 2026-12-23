"""Synthetic action menus and retained posting intent; no live actions."""
import copy
from http.client import HTTPConnection
import json
import threading
from contextlib import contextmanager
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import escalations
import server
import workflow_resume
from test_support import isolate_app_state
from test_escalation_receipts import native
from test_note_receipts import BODY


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

    def test_separate_login_hold_survives_reopening_and_needs_fresh_contact_evidence(self):
        self.exercise_preparation(True,login=True)

    def test_preview_post_checks_same_filing_before_one_note_only_action(self):
        self.exercise_preparation(True,login=True,filed=True,immediate=True)

    def test_blocked_post_requires_read_only_check_and_new_click(self):
        self.exercise_preparation(True,login=True,filed=True)

    def test_one_reviewed_post_without_changing_accounts(self):
        self.exercise_preparation(True,login=True,filed=True,reviewed=True)

    def test_reviewed_post_lost_response_never_retries(self):
        self.exercise_preparation(True,login=True,filed=True,reviewed=True,lost=True)

    def test_preview_post_lost_receipt_blocks_second_attempt_after_restart(self):
        self.exercise_preparation(True,login=True,filed=True,lost=True)

    def exercise_preparation(self,recover,login=False,filed=False,lost=False,immediate=False,reviewed=False):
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
        if filed:
            stopped=history.items['original']['stoppedCallContext']
            stopped['route']='xa-notes'
            stopped['turns'][0]['request_id']='stopped'
            history.items['stopped']=dict(id='stopped',route='xa-notes',state='cancelled',createdAt=1000,
                updatedAt=2000,notesCallId='original-call',query=stopped['turns'][0]['request'],data={})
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
        if login:
            responses[-1]='Account progress: three merges verified. Admin would disable another person’s independent login. Cleanup is pending.'
            responses.extend([pack,pack,pack])
        def prepare(prompt,*args,**options):
            check=options['before_native_submit']
            self.assertEqual(check(prompt),prompt)
            with patch.dict(history.items[latest],{'updatedAt':0}), self.assertRaises(ValueError):
                check(prompt)
            return {'status':'finished','thread_id':'active-session','result':responses.pop(0),
                    'source_attachment_sha256':'mock-attachment'}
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
                        self.assertEqual(result['workflow']['ticket_fields_ready'],action=='continue_merge' and not login)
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
                if login:
                    self.assertTrue(result['workflow']['login_review'])
                    server._escalation_workflows=escalations.Workflows(server._escalation_workflows.path)
                    for key,kind in ([('view-only','preview')] if filed else
                            [('view-only','preview'),('no-proof','verify_fields'),('checked','verify_fields')]):
                        step={**base,'query':workflow_resume.TICKET_STEPS[kind],'ticket_step':kind,
                              'ticket_version':history.items[latest]['updatedAt'],
                              'chat_binding':{**anchor,'request_id':latest}}
                        prior=run.call_count
                        rejected=send('resume-'+key,{**step,'ticket_step':'continue_merge',
                            'query':workflow_resume.TICKET_STEPS['continue_merge']})
                        self.assertEqual(rejected.get('response_kind'),'resume_rejected')
                        self.assertEqual(send('post-'+key,{**base,'chat_binding':step['chat_binding'],
                            'query':'post it','workflow_action':'post_note'}).get('response_kind'),'resume_rejected')
                        self.assertEqual(prior,run.call_count)
                        with patch.object(server.merge_progress.SeparateContactReview,'verified',return_value=key=='checked'):
                            result=send(key,step)
                        self.assertEqual(result['workflow']['ticket_fields_ready'],key=='checked',result)
                        self.assertNotIn('posted_note',result['workflow'])
                        if kind=='verify_fields':
                            self.assertIn('Verified-caller sole-phone recovery',run.call_args.args[0])
                            self.assertIn('No changes to accounts',run.call_args.args[0])
                        latest=key
                    if filed:
                        link='https://opendoor.slack.com/archives/'+directory['ticket_forms'][channel]['id']+'/p1234567890123456'
                        def post_packet(step='post_filed'):
                            return {**base,'chat_binding':{**anchor,'request_id':latest},'ticket_step':step,
                                'query':workflow_resume.TICKET_STEPS[step],'ticket_version':history.items[latest]['updatedAt']}
                        def preflight(prompt,*args,**options):
                            self.assertEqual(options['before_native_submit'](prompt),prompt)
                            self.assertEqual(options['resume_thread'],'active-session')
                            self.assertIn('Original call started at 1970-01-01T00:00:01',prompt)
                            if name=='success':
                                self.assertIn('Older history is not a duplicate-check gap',prompt)
                            common={'thread_id':'active-session','source_attachment_sha256':'mock-attachment','status':'finished'}
                            if prompt.startswith('Post it.'):
                                self.assertIn(link,prompt)
                                self.assertIn('Do not merge',prompt)
                                if lost:
                                    return {**common,'result':'Note posted.'}
                                body=BODY.replace('Follow Up Link: N/A','Follow Up Link: '+link)
                                receipt={'note_id':'synthetic-note','body':body,
                                    'customer_url':'https://opshub.apps.opendoor.com/customers/synthetic-caller',
                                    'body_sha256':server.note_receipts.body_hash(body)}
                                return {**common,'result':'Note posted.','escalation_evidence':{'posted_notes':[receipt]}}
                            self.assertIn('Read-only preflight',prompt)
                            self.assertIn('SearchAcqNotes',prompt)
                            self.assertIn('"isAscending":false',prompt)
                            self.assertNotIn('flip_note_search',prompt)
                            self.assertIn(channel,prompt)
                            self.assertIn('Original stopped call',prompt)
                            self.assertIn('123 Example St',prompt)
                            evidence={'slack_message_keys':[message_key]}
                            if name!='channel-only':
                                evidence['slack_thread_parents']=[message_key]
                            if name=='duplicate-note':
                                evidence['observed_notes']=[{'body':'Follow Up Link: '+link}]
                            if name=='partial-history':
                                return {**common,'result':'Blocked: Ticket verified. Only 200 of 315 CONTACT notes were accessible.',
                                        'escalation_evidence':evidence}
                            if name=='changed-thread':
                                return {**common,'result':'https://opendoor.slack.com/archives/'+message_key,
                                        'escalation_evidence':evidence}
                            return {**common,'result':link,'escalation_evidence':evidence}
                        run.side_effect=preflight
                        count=run.call_count
                        frozen=post_packet()
                        self.assertEqual(send('stale-version',{**frozen,'ticket_version':0})['status'],'error')
                        self.assertEqual(send('injected',{**frozen,'workflow_action':'send_and_post'})['status'],'error')
                        self.assertEqual(send('no-blocker',post_packet('check_filed'))['status'],'error')
                        self.assertEqual(send('no-retry',post_packet('retry_filed'))['status'],'error')
                        self.assertEqual(run.call_count,count)
                        parent=link.split('/archives/')[1]
                        cases=[('missing',True,'COLD/p1234567890123456'),
                                ('channel-only',True,parent),('duplicate-note',True,parent),
                                ('held',False,parent),('partial-history',True,parent),('ready',True,parent),
                                ('changed-thread',True,parent[:-1]+'8'),('retry-held',False,parent),
                                ('success',True,parent)]
                        for name,verified,message_key in (cases[-1:] if immediate else cases):
                            before=run.call_count
                            retry=not immediate and name in {'retry-held','success'}
                            check=name not in {'missing','changed-thread','success','retry-held'}
                            packet=post_packet('retry_filed' if retry else 'check_filed' if check else 'post_filed')
                            if check or retry:
                                self.assertEqual(send('skip-check-'+name,post_packet())['status'],'error')
                            def project(*args,review=None):
                                if review is not None:
                                    review.keeper='synthetic-caller'
                                    review.expected={review.keeper:(), 'other':()}
                                return args[2]['data']
                            with patch.object(server.merge_progress,'project',side_effect=project), \
                                    patch.object(server.note_status,'no_notes_since_call',return_value=name=='success') as window, \
                                    patch.object(server.merge_progress.SeparateContactReview,'verified',return_value=verified):
                                response=send(name,packet)
                            window.assert_called_once_with('synthetic-caller',1)
                            self.assertEqual(response.get('workflow_id'),flow,response)
                            latest=name
                            if name!='success':
                                self.assertTrue(response['ticket_check_only'],response)
                                self.assertEqual(response['result'],pack)
                                self.assertTrue(response['workflow']['ticket_preview'])
                                if name=='duplicate-note':
                                    self.assertIn('existing note',response['workflow']['ticket_post_blocker'])
                                if name=='partial-history':
                                    self.assertIn('200 of 315',response['workflow']['ticket_post_blocker'])
                                    server._escalation_workflows=escalations.Workflows(server._escalation_workflows.path)
                                if name=='ready':
                                    self.assertTrue(response['workflow']['ticket_post_ready'])
                                    self.assertNotIn('ticket_post_blocker',response['workflow'])
                                    self.assertTrue(response['workflow']['login_review'])
                                else:
                                    self.assertTrue(response['workflow']['ticket_post_blocker'])
                                self.assertNotIn('posted_note',response['workflow'])
                                self.assertEqual(run.call_count,before+1)
                            elif lost:
                                self.assertTrue(response['post_recovery_required'])
                                self.assertNotIn('posted_note',response['workflow'])
                                self.assertNotEqual(response['workflow']['stage'],'complete')
                                server._escalation_workflows=escalations.Workflows(server._escalation_workflows.path)
                                self.assertEqual(send('retry-post',post_packet())['status'],'error')
                                self.assertEqual(send('generic-post',{**base,'chat_binding':post_packet()['chat_binding'],
                                    'query':'post it','workflow_action':'post_note'})['status'],'error')
                                self.assertEqual(run.call_count,before+2)
                            else:
                                self.assertEqual(response['workflow']['stage'],'complete',response)
                                self.assertEqual(response['workflow']['slack_url'],link)
                                self.assertEqual(response['workflow']['posted_note']['note_id'],'synthetic-note')
                                self.assertEqual(run.call_count,before+2)
                            self.assertEqual(send('duplicate-'+name,packet)['status'],'error')
                            if reviewed:
                                self.reviewed_case(send,post_packet('post_reviewed'),history.items[name],link,lost)
                                self.assertEqual(run.call_count,before+1,'No model turn for a reviewed note')
                                return
                        return
                    self.assertTrue(result['workflow']['separate_contacts_verified'])
                    self.assertFalse(server.merge_progress.blocked_flow(history.items.values(),flow))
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

    def reviewed_case(self,send,packet,row,link,lost):
        note=server.filed_note
        uid='00000000-0000-4000-8000-000000000001'
        email='alex@example.invalid'
        phone='+12025550123'
        def project(*args,review=None):
            if review is not None:
                review.keeper=uid
                review.phone=phone
                review.expected={uid:('Alex','Example',email),'other':()}
            return args[2]['data']
        snap=SimpleNamespace()
        project(row,None,row,review=snap)
        prop='https://opshub.apps.opendoor.com/property/example'
        body=BODY.replace('Property Address: N/A','Property Address: 123 Example St').replace(
            'Follow Up Link: N/A','Follow Up Link: '+link+'\n\n'+prop)
        chan=link.split('/archives/')[1].split('/')[0]
        stamp='1234567890.123456'
        operator='user@example.invalid'
        doc={'body':body,'property':prop,'binding':note.binding(row,snap,'active-session',1.0),
             'operator_hash':note.digest(operator),'threads':[dict(channel_id=chan,message_ts=stamp,sha256=note.digest('ticket'))]}
        path=note.path_for(server.STATE_ROOT,row)
        path.parent.mkdir(mode=0o700)
        path.write_text(json.dumps(doc))
        path.chmod(0o600)
        version=note.digest(path.read_text())
        calls=[]
        def call(namespace,tool,args):
            calls.append(args.get('id',tool))
            if tool=='slack.slack_read_thread':
                data={'slack_data':dict(channel_id=chan,message_ts=stamp,ok=True,schema_version=1,
                    messages=[dict(ts=stamp,thread_ts=stamp,text='ticket',message_reference='slack:'+chan+':'+stamp+':'+stamp)])}
            elif args.get('id')=='get-current-human':
                data={'webHuman':{'getCurrentHuman':{'human':dict(email=operator,token='fixture')}}}
            elif args.get('id')=='get-customer':
                data={'customerService':{'get':{'customer':dict(uuid=uid,firstName='Alex',lastName='Example',
                    primaryEmail={'address':{'value':email}},primaryPhoneNumber={'number':{'value':phone}})}}}
            elif args.get('id')=='search-acq-notes':
                data={'notes':{'searchNotes':{'numResults':0,'notes':[]}}}
            else:
                self.assertEqual(tool,'flip_note_add')
                self.assertRegex(args['idempotencyKey'],r'^[a-f0-9]{64}$')
                self.assertEqual(args,dict(contextType='CONTACT',contextIdentifier=uid,body=body,idempotencyKey=args['idempotencyKey']))
                if lost:
                    raise TimeoutError()
                data={'id':'synthetic-verified','contextType':'CONTACT','contextIdentifier':uid,'body':body}
            if namespace!='codex_apps':
                self.assertEqual(namespace,'opendoor-opshub')
                data={'environment':'production','tool':tool,'data':data}
            return {'content':[{'type':'text','text':json.dumps(data)}]}
        @contextmanager
        def direct(thread,*args,**options):
            self.assertEqual(thread,'active-session')
            yield call
        @contextmanager
        def lease(*args,**kwargs):
            yield SimpleNamespace(direct_tools=direct)
        with patch.object(server.merge_progress,'project',side_effect=project), \
                patch.object(server.app_server,'permission_settings',return_value={'approvalPolicy':'never'}), \
                patch.object(server.app_server,'client_lease',lease),patch.object(note.shutil,'which',return_value='fake'):
            self.assertEqual(server.reviewed_filing(row)['body'],body)
            self.assertEqual(send('altered',{**packet,'reviewed_version':'a'*64})['status'],'error')
            self.assertEqual(send('inject',{**packet,'reviewed_version':version,'body':'new'})['status'],'error')
            self.assertEqual(calls,[])
            result=send('reviewed',{**packet,'reviewed_version':version})
            self.assertEqual(calls,['slack.slack_read_thread','get-current-human','get-customer','search-acq-notes','flip_note_add'],result)
            if lost:
                self.assertTrue(result['post_recovery_required'])
                self.assertNotIn('posted_note',result['workflow'])
            else:
                self.assertEqual(result['workflow']['stage'],'complete',result)
                self.assertEqual(result['workflow']['posted_note']['note_id'],'synthetic-verified')
                self.assertTrue(result['workflow']['account_cleanup_pending'])
            self.assertEqual(send('repeat',{**packet,'reviewed_version':version})['status'],'error')
            self.assertEqual(len(calls),5)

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

    def test_listed_questions_do_not_require_a_specific_opening_verb(self):
        choices = '- Yes, apply this exact cleanup\n- No, leave the contacts unchanged'
        for heading in ('Apply this contact cleanup?', 'Apply this contact cleanup to the surviving profile?',
                        '**Keep the original details?**', 'Next step?'):
            for gap in ('\n', '\n\n', '\n\n\n', '\n \n \n', '\r\n\r\n'):
                newline = '\r\n' if '\r' in gap else '\n'
                text = 'Approval required. Note pending.' + newline * 2 + heading + gap + choices.replace('\n', newline)
                self.assertEqual(escalations.native_question(text), heading + '\n' + choices)
        self.assertEqual(escalations.native_question('Apply this contact cleanup?'), '')
        for heading in ('The caller asked: Apply this cleanup?', '“Apply this cleanup?”', 'https://example.invalid/path?'):
            text = heading + '\n' + choices
            self.assertEqual(escalations.native_question(text), '', text)
        self.assertFalse(escalations.selected_note_post_choice('post it', 'Next step?\n- Post note\n- Wait'))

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
