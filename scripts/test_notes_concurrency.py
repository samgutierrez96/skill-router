"""Independent synthetic callers; no model, browser, or external mutations."""
from http.client import HTTPConnection
import copy
import json
import threading
import unittest
from unittest.mock import patch

import server
from notes_chat import NotesChat
from test_support import isolate_app_state

NOTE = '```\nProperty Address: N/A\n\nReason for Call: Synthetic call.\n\nCustomer Concerns: N/A\n\nSolution Offered: Information provided.\n\nFollow Up Link: N/A\n```'


class ConcurrentNotesTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_http_new_chat_during_merge_uses_independent_durable_session(self):
        chat = server._notes_chat
        chat.prepare('synthetic', lambda _:dict(status='finished', result='Ready when you are.', thread_id='thread-a'))
        original = chat.public()
        started, release = threading.Event(), threading.Event()
        calls, scopes, results = [], [], {}
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(lambda:(httpd.shutdown(), worker.join()))
        self.addCleanup(release.set)

        def post(request_id, context, *, fresh=False, query='Synthetic seller called. Draft only.'):
            conn = HTTPConnection(*httpd.server_address, timeout=8)
            try:
                conn.request('POST', '/api/run', json.dumps(dict(query=query,
                    workflow_route='xa-notes', request_id=request_id, notes_chat_enabled=True,
                    notes_chat_context=context, new_chat=fresh)), {'Content-Type':'application/json'})
                return json.loads(conn.getresponse().read())
            finally:
                conn.close()

        def run(query, *args, **kwargs):
            calls.append(kwargs.get('resume_thread'))
            scopes.append(kwargs.get('runtime_scope'))
            if kwargs.get('resume_thread') == 'thread-a':
                started.set()
                if not release.wait(5):
                    raise AssertionError('New caller was blocked by the original merge')
            return dict(status='finished', result=NOTE, thread_id=kwargs.get('resume_thread') or 'thread-b')

        context = dict(id=original['id'], call_id=None, action='new_call')
        with patch.object(server, 'notes_revision', return_value='synthetic'), \
             patch.object(server, 'read_project_source_load', return_value=True), \
             patch.object(server, 'run_owned_project', side_effect=run):
            first = threading.Thread(target=lambda:results.update(first=post('caller-a', context)), daemon=True)
            first.start()
            try:
                self.assertTrue(started.wait(3))
                second = post('caller-b', context, fresh=True)
                self.assertEqual(second['status'], 'finished', second)
                selected = second['notes_chat']
                self.assertNotEqual(selected['id'], original['id'])
                self.assertTrue(chat.state['running'], 'Original caller must still be working')
                followup = post('caller-b-followup', {**selected, 'action':'follow_up'}, query='Thank you. Draft only.')
                self.assertEqual(followup['notes_chat']['call_id'], selected['call_id'])
                self.assertEqual(calls, ['thread-a', None, 'thread-b'])
                self.assertEqual(scopes, ['notes:'+original['id'], 'notes:'+selected['id'], 'notes:'+selected['id']])
                session = chat.for_session(selected['id'])
                self.assertEqual(session.state['thread_id'], 'thread-b')
                restored = NotesChat(chat.path).for_session(selected['id'])
                self.assertEqual(restored.state['call_id'], selected['call_id'])
                self.assertEqual(restored.state['requests'], ['caller-b', 'caller-b-followup'])
                with self.assertRaises(ValueError):
                    chat.for_session('../unknown')
            finally:
                release.set()
                first.join(5)
            self.assertEqual(results['first']['notes_chat']['id'], original['id'])
            self.assertEqual(chat.for_session(selected['id']).state['call_id'], selected['call_id'])
            next_call = post('caller-c', context, fresh=True)
            self.assertEqual(next_call['status'], 'finished', next_call)
            self.assertNotEqual(next_call['notes_chat']['call_id'], results['first']['notes_chat']['call_id'],
                                'New Chat uses current server state when the previous background caller has just settled')

    def test_owned_notes_execution_does_not_serialize_independent_callers(self):
        entered, release, second_done = threading.Event(), threading.Event(), threading.Event()
        def native(query, *args, **kwargs):
            if query == 'first':
                entered.set()
                if not release.wait(3):
                    raise AssertionError('Second caller could not execute concurrently')
            return {'status':'finished', 'result':'Synthetic draft'}
        def execute(query):
            try:
                server.run_owned_project(query, server.STATE_ROOT, server.STATE_ROOT/'synthetic.md', owner_route='xa-notes')
            finally:
                if query == 'second':
                    second_done.set()
        with patch.object(server.corrections, 'instruction_files', return_value={}), \
             patch.object(server, 'owning_source_catalog') as catalog, \
             patch.object(server, 'source_integrity', return_value=None), \
             patch.object(server, 'run_project', side_effect=native):
            catalog.return_value.snapshot.return_value = {}
            first = threading.Thread(target=execute, args=('first',), daemon=True)
            second = threading.Thread(target=execute, args=('second',), daemon=True)
            first.start()
            try:
                self.assertTrue(entered.wait(2))
                second.start()
                self.assertTrue(second_done.wait(2), 'Source ownership checks must allow parallel native callers')
            finally:
                release.set()
                first.join(4)
                if second.ident:
                    second.join(4)

    def test_parallel_source_readers_block_maintenance_until_both_finish(self):
        lock = server._native_source_locks['xa-notes']
        with lock.access(False):
            with lock.access(False):
                self.assertEqual(lock.readers, 2)
                self.assertFalse(lock.acquire(blocking=False))
                with self.assertRaisesRegex(ValueError, 'source is in use'):
                    with server.source_maintenance_guard('xa-notes'):
                        self.fail('A running caller must block reusable-source edits')
        self.assertTrue(lock.acquire(blocking=False))
        lock.release()

    def test_independent_session_request_deduplication(self):
        chat = server._notes_chat
        first = chat.independent_session('synthetic', 'request-one')
        self.assertIs(first, chat.independent_session('synthetic', 'request-one'))
        self.assertEqual(NotesChat(chat.path).independent_session('synthetic', 'request-one').state['id'], first.state['id'])

    def test_saved_call_detaches_without_acquiring_busy_current_turn(self):
        chat = server._notes_chat
        archived = [dict(id='saved-'+key, call_id='call-'+key, thread_id='thread-'+key,
            revision='synthetic', requests=['old-'+key], needs_input=True, attention=True,
            post_requested=True, post_receipts=[{'call_id':'call-'+key,'note_id':'receipt-'+key}])
            for key in ('a','b')]
        chat.state = dict(id='active', call_id='active-call', thread_id='active-thread',
            revision='synthetic', running=True, requests=['active-request'], archived_sessions=copy.deepcopy(archived))
        chat._save()
        chat.lock.acquire()
        try:
            lanes = [chat.for_call(item['id'],item['call_id']) for item in archived]
            self.assertEqual(chat.state['id'],'active')
            self.assertTrue(chat.state['running'])
            self.assertEqual(len({id(lane.lock) for lane in lanes}),2)
            self.assertEqual(chat.state['archived_sessions'],[])
            for lane,item in zip(lanes,archived):
                self.assertEqual(lane.state['thread_id'],item['thread_id'])
                self.assertEqual(lane.state['post_receipts'],item['post_receipts'])
                self.assertTrue(lane.state['post_requested'])
                self.assertIn(item['requests'][0],lane.state['requests'])
                self.assertIs(chat.for_call(item['id'],item['call_id']),lane)
            reloaded = NotesChat(chat.path)
            for item in archived:
                self.assertEqual(reloaded.for_call(item['id'],item['call_id']).state['thread_id'],item['thread_id'])
            with self.assertRaises(ValueError):
                chat.for_call('saved-a','wrong-call')
        finally:
            chat.lock.release()

    def test_resume_after_saved_lane_rotated_preserves_newer_caller_and_next_call_is_independent(self):
        chat=server._notes_chat
        original=dict(id='saved-owner',call_id='saved-call',thread_id='original-thread',
            revision='synthetic',post_requested=True,requests=['initial'],attention=True)
        chat.state=dict(id='root',call_id='root-call',thread_id='root-thread',requests=[],
                        archived_sessions=[copy.deepcopy(original)])
        chat._save()
        lane=chat.for_call('saved-owner','saved-call')
        # Reproduce the older service rotating a detached caller in its own file.
        newer=dict(id='next',call_id='next-call',thread_id='next-thread',revision='synthetic',
                   requests=['newer'],post_receipts=[dict(call_id='next-call',note_id='newer-note')])
        lane.state={**copy.deepcopy(newer),'archived_sessions':[copy.deepcopy(original)]}
        lane._save()
        history=server._chat_history
        call=dict(id='saved-owner',call_id='saved-call')
        history.items['initial']=dict(id='initial',query='Synthetic call. Post it.',state='finished',
            route='xa-notes',createdAt=1,updatedAt=2,data=dict(status='partial',route='xa-notes',
            notes_chat=call,task_post_requested=True,result='Account merge blocked before submission. The note remains pending.'))
        history.items['resume-error']=dict(id='resume-error',query='Continue merge and note',state='error',
            route='xa-notes',createdAt=3,updatedAt=4,notesChatId=call['id'],notesCallId=call['call_id'],
            data=dict(route='xa-notes',status='error',notes_chat=call,
                message='The saved-call session owner could not be verified. No state was overwritten.'))
        history._save()
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        worker=threading.Thread(target=httpd.serve_forever,daemon=True);worker.start()
        self.addCleanup(httpd.server_close);self.addCleanup(lambda:(httpd.shutdown(),worker.join()))
        def post(**payload):
            conn=HTTPConnection(*httpd.server_address,timeout=8)
            try:
                conn.request('POST','/api/run',json.dumps(dict(workflow_route='xa-notes',**payload)),
                             {'Content-Type':'application/json'})
                return json.loads(conn.getresponse().read())
            finally:conn.close()
        def run(query,*args,**options):
            return dict(status='finished',thread_id=options.get('resume_thread') or 'fresh-thread',result=NOTE)
        with patch.object(server,'notes_revision',return_value='synthetic'), \
             patch.object(server,'read_project_source_load',return_value=True), \
             patch.object(server,'run_owned_project',side_effect=run) as native:
            response=post(query='Resume interrupted workflow.',request_id='resume-one',
                          workflow_resume={'request_id':'resume-error','updated_at':4})
            self.assertEqual(native.call_count,1,response)
            self.assertEqual(native.call_args.kwargs['resume_thread'],'original-thread')
            self.assertEqual(response['notes_chat']['call_id'],'saved-call')
            self.assertTrue(response['task_post_requested'])
            self.assertNotIn('post_receipt',response)
            restored=chat.for_call('saved-owner','saved-call')
            self.assertNotEqual(restored.path,lane.path)
            self.assertEqual(lane.state,{**newer,'archived_sessions':[]})
            self.assertEqual(NotesChat(chat.path).for_call('saved-owner','saved-call').path,restored.path)
            self.assertEqual(restored.state.get('post_receipts',[]),[])
            before=restored.path.read_bytes()
            result=post(query='Synthetic new caller. Draft only.',request_id='caller-three',
                        notes_chat_enabled=True,new_chat=True,notes_chat_context={**call,'action':'new_call'})
            self.assertEqual(result['status'],'finished',result)
            self.assertNotEqual(result['notes_chat']['id'],call['id'])
            self.assertIsNone(native.call_args.kwargs['resume_thread'])
            self.assertEqual(restored.path.read_bytes(),before)
            self.assertEqual(lane.state,{**newer,'archived_sessions':[]})

    def test_conflicting_file_is_not_a_rotated_owner(self):
        chat=server._notes_chat
        saved=dict(id='saved',call_id='original',thread_id='old-thread',requests=[])
        chat.state=dict(id='current',call_id='current',thread_id='new-thread',
            archived_sessions=[copy.deepcopy(saved)],requests=[])
        chat._save()
        slot=chat.for_call('saved','original')
        slot.state=dict(id='foreign',call_id='foreign',thread_id='foreign-thread',requests=[])
        slot._save()
        chat.state['archived_sessions']=[saved];chat._save()
        before=(chat.path.read_bytes(),slot.path.read_bytes())
        with self.assertRaisesRegex(ValueError,'session owner'):
            chat.for_call('saved','original')
        self.assertEqual(before,(chat.path.read_bytes(),slot.path.read_bytes()))

    def test_saved_lane_persistence_failure_keeps_archive_and_committed_child_wins_after_restart(self):
        chat=server._notes_chat
        saved=dict(id='saved',call_id='saved-call',thread_id='saved-thread',revision='synthetic',
            requests=['original-request'],post_requested=True,attention=True)
        chat.state=dict(id='current',call_id='current-call',thread_id='current-thread',
            requests=['current-request'],archived_sessions=[copy.deepcopy(saved)])
        chat._save();before=chat.path.read_bytes()
        with patch.object(NotesChat,'_save',side_effect=OSError('Synthetic child persistence failure')):
            with self.assertRaises(OSError):chat.for_call('saved','saved-call')
        self.assertEqual(chat.path.read_bytes(),before)
        self.assertEqual(chat.state['archived_sessions'],[saved])
        self.assertEqual(chat.sessions,{})
        with patch.object(chat,'_save',side_effect=OSError('Synthetic parent retirement failure')):
            with self.assertRaises(OSError):chat.for_call('saved','saved-call')
        self.assertEqual(chat.path.read_bytes(),before)
        reloaded=NotesChat(chat.path)
        lane=reloaded.for_call('saved','saved-call')
        self.assertEqual(lane.state['thread_id'],'saved-thread')
        self.assertTrue(lane.state['post_requested'])
        runner=unittest.mock.Mock()
        result=lane.execute('Do not replay','synthetic',runner,chat_id='saved',call_id='saved-call',
            action='follow_up',request_id='original-request',post_requested=True)
        self.assertEqual(result['status'],'error');runner.assert_not_called()

    def test_saved_lane_rejects_conflicting_native_thread_and_current_call(self):
        chat=server._notes_chat
        chat.state=dict(id='current',call_id='current-call',thread_id='shared-thread',requests=[],
            archived_sessions=[dict(id='saved',call_id='saved-call',thread_id='shared-thread',requests=[])])
        chat._save();before=chat.path.read_bytes()
        with self.assertRaisesRegex(ValueError,'runtime belongs'):
            chat.for_call('saved','saved-call')
        with self.assertRaises(ValueError):chat.for_call('current','different-call')
        self.assertEqual(chat.path.read_bytes(),before)

    def test_preflight_rollback_cannot_resurrect_a_detached_archive(self):
        chat=server._notes_chat
        chat.state=dict(id='current',call_id='current-call',thread_id='current-thread',revision='synthetic',requests=[],
            archived_sessions=[dict(id='saved',call_id='saved-call',thread_id='saved-thread',requests=[])])
        chat._save()
        def runner(*args):
            lane=chat.for_call('saved','saved-call')
            self.assertEqual(lane.state['thread_id'],'saved-thread')
            return {'status':'error','request_started':False,'turn_submitted':False,'message':'Synthetic local preflight block'}
        result=chat.execute('Synthetic followup','synthetic',runner,chat_id='current',call_id='current-call',
            action='follow_up',request_id='preflight',post_requested=False)
        self.assertEqual(result['status'],'error')
        self.assertEqual(chat.state['archived_sessions'],[])
        self.assertEqual(NotesChat(chat.path).for_call('saved','saved-call').state['thread_id'],'saved-thread')

    def test_two_archived_resumes_start_while_another_note_is_running(self):
        chat = server._notes_chat
        saved = [dict(id='saved-'+key,call_id='call-'+key,thread_id='thread-'+key,
            revision='synthetic',requests=['stopped-'+key],post_requested=True,needs_input=True,attention=True)
            for key in ('a','b')]
        chat.state=dict(id='active',call_id='active-call',thread_id='active-thread',revision='synthetic',
            requests=[],archived_sessions=copy.deepcopy(saved))
        chat.verified=True;chat._save()
        for item in saved:
            key=item['id'][-1]
            server._chat_history.items['stopped-'+key]=dict(id='stopped-'+key,route='xa-notes',
                query='Synthetic stopped merge '+key,state='error',createdAt=1,updatedAt=2,
                data={'status':'error','route':'xa-notes','notes_chat':{k:item[k] for k in ('id','call_id')}})
        server._chat_history._save()
        entered={thread:threading.Event() for thread in ['active-thread','thread-a','thread-b']}
        release=threading.Event();results={};scopes={}
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        worker=threading.Thread(target=httpd.serve_forever,daemon=True);worker.start()
        self.addCleanup(httpd.server_close);self.addCleanup(lambda:(httpd.shutdown(),worker.join()))
        self.addCleanup(release.set)
        def post(key,payload):
            conn=HTTPConnection(*httpd.server_address,timeout=8)
            try:
                conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
                results[key]=json.loads(conn.getresponse().read())
            finally:conn.close()
        def run(query,*args,**kwargs):
            thread=kwargs['resume_thread'];scopes[thread]=kwargs['runtime_scope'];entered[thread].set()
            if not release.wait(5):raise AssertionError('Different caller was blocked behind a shared turn')
            return {'status':'finished','result':NOTE,'thread_id':thread}
        threads=[]
        with patch.object(server,'notes_revision',return_value='synthetic'), \
             patch.object(server,'read_project_source_load',return_value=True), \
             patch.object(server,'run_owned_project',side_effect=run):
            try:
                active=threading.Thread(target=post,args=('active',dict(query='Synthetic note. Draft only.',
                    workflow_route='xa-notes',request_id='active-request',notes_chat_enabled=True,
                    notes_chat_context={'id':'active','call_id':'active-call','action':'follow_up'})),daemon=True)
                threads.append(active);active.start();self.assertTrue(entered['active-thread'].wait(2))
                for key in ('a','b'):
                    thread=threading.Thread(target=post,args=(key,dict(query='Resume interrupted workflow.',
                        workflow_route='xa-notes',request_id='resume-'+key,
                        workflow_resume={'request_id':'stopped-'+key,'updated_at':2})),daemon=True)
                    threads.append(thread);thread.start()
                for key in ('a','b'):
                    self.assertTrue(entered['thread-'+key].wait(2),results)
                self.assertEqual(len(set(scopes.values())),3)
                self.assertTrue(chat.state['running'])
                post('duplicate',dict(query='Duplicate reply',workflow_route='xa-notes',request_id='duplicate',
                    notes_chat_enabled=True,notes_chat_context={'id':'saved-a','call_id':'call-a','action':'follow_up'}))
                self.assertEqual(results['duplicate']['status'],'error')
                self.assertEqual(len(scopes),3)
            finally:
                release.set()
                for thread in threads:thread.join(6)
        for key in ('a','b'):
            self.assertEqual(results[key]['notes_chat']['id'],'saved-'+key,results[key])
            self.assertEqual(results[key]['notes_chat']['call_id'],'call-'+key)
            self.assertTrue(results[key]['task_post_requested'],'Resume must retain only its original posting intent')
        self.assertEqual(chat.state['id'],'active','Saved completions cannot replace the current note')

    def test_separate_merge_tasks_have_parallel_sources_and_stable_runtime_scopes(self):
        entered={key:threading.Event() for key in ('a','b')};release=threading.Event();calls=[];results={}
        def native(query,*args,**kwargs):
            calls.append((query,kwargs.get('runtime_scope'),kwargs.get('resume_thread')))
            if query in entered:
                entered[query].set()
                if not release.wait(4):raise AssertionError('Separate merge tasks serialized')
            return {'status':'finished','result':'Synthetic merge review; no live action.',
                'thread_id':kwargs.get('resume_thread') or 'thread-'+query}
        def execute(key):
            results[key]=server.execute_with_codex('unused','xa-admin-account-merge',query=key,request_id='merge-'+key)
        with patch.object(server.corrections,'instruction_files',return_value={}), \
             patch.object(server,'owning_source_catalog') as catalog, \
             patch.object(server,'source_integrity',return_value=None), \
             patch.object(server,'run_project',side_effect=native):
            catalog.return_value.snapshot.return_value={}
            threads=[threading.Thread(target=execute,args=(key,),daemon=True) for key in ('a','b')]
            try:
                for thread in threads:thread.start()
                for key in ('a','b'):self.assertTrue(entered[key].wait(2),'A different merge must start before the first finishes')
                with self.assertRaisesRegex(ValueError,'source is in use'):
                    with server.source_maintenance_guard('xa-admin-account-merge'):
                        self.fail('Parallel merges cannot allow an instruction edit')
            finally:
                release.set()
                for thread in threads:thread.join(5)
            for key in ('a','b'):
                handle=results[key]['task_workflow_id']
                original=next(call for call in calls if call[0]==key)
                self.assertEqual(original[1],'task:'+handle)
                server.execute_with_codex('unused','xa-admin-account-merge',query='follow-'+key,
                    request_id='follow-'+key,task_workflow_id=handle)
                self.assertEqual(calls[-1][1],original[1])
                self.assertEqual(calls[-1][2],'thread-'+key)

    def test_same_retained_merge_still_blocks_a_second_turn(self):
        flows=server._task_workflows
        initial=flows.execute('xa-admin-account-merge','Synthetic original',
            lambda *args:dict(status='finished',session_id='same-thread'),request_id='seed')
        handle=initial['task_workflow_id'];entered=threading.Event();release=threading.Event();calls=[]
        def native(query,*args,**kwargs):
            calls.append(kwargs['runtime_scope']);entered.set();release.wait(4)
            return {'status':'finished','thread_id':'same-thread','result':'Synthetic review complete.'}
        with patch.object(server,'run_owned_project',side_effect=native):
            worker=threading.Thread(target=lambda:server.execute_with_codex('unused','xa-admin-account-merge',
                query='Synthetic first reply',request_id='first',task_workflow_id=handle),daemon=True)
            worker.start()
            try:
                self.assertTrue(entered.wait(2))
                blocked=server.execute_with_codex('unused','xa-admin-account-merge',query='Second reply',
                    request_id='duplicate',task_workflow_id=handle)
                self.assertEqual(blocked['status'],'error')
                self.assertEqual(calls,['task:'+handle])
            finally:release.set();worker.join(5)
