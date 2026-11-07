"""Persistence, cleanup and safe continuation without external connectors."""
import sys
import tempfile
import time
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from chat_history import ChatHistory
from taskflows import Sessions


class HistoryTests(unittest.TestCase):
    def test_both_note_handles_survive_interruption_and_process_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'history.json';history=ChatHistory(path)
            history.start('follow-up','post the corrected note please',{'workflow_route':'xa-notes',
                'notes_chat_context':{'id':'saved-session','call_id':'saved-call','action':'follow_up'}})
            restored=ChatHistory(path);row=restored.list()[0]
            self.assertEqual(row['state'],'error')
            self.assertEqual(row['notesChatId'],'saved-session')
            self.assertEqual(row['notesCallId'],'saved-call')
            self.assertEqual(restored.conversation_key(row),'notes:saved-call')

    def test_followup_identity_survives_working_failure_and_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            history = ChatHistory(Path(directory)/'history.json')
            history.start('original', 'Synthetic original note', {'workflow_route':'xa-notes'})
            history.finish('original', {'status':'partial', 'notes_chat':{'call_id':'call-a'}})
            context = {'workflow_route':'xa-notes', 'notes_chat_context':{'call_id':'call-a','action':'follow_up'}}
            history.start('reply', 'primary@example.invalid', context)
            self.assertEqual({history.conversation_key(item) for item in history.list()}, {'notes:call-a'})
            with self.assertRaisesRegex(ValueError, 'finish'):
                history.delete_conversation('notes:call-a')
            restored = ChatHistory(history.path)
            self.assertEqual(restored.items['reply']['state'], 'error')
            self.assertEqual(restored.conversation_key(restored.items['reply']), 'notes:call-a')
            restored.finish('reply', {'status':'error', 'message':'Synthetic interruption'})
            self.assertEqual(restored.conversation_key(restored.items['reply']), 'notes:call-a')
            restored.update_display('notes:call-a', title='Original call')
            self.assertEqual(restored.delete_conversation('notes:call-a'), 2)

    def test_new_caller_never_inherits_previous_call_display_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            history = ChatHistory(Path(directory)/'history.json')
            for request_id, action, new_chat in [('next','new_call',False), ('fresh','follow_up',True)]:
                history.start(request_id, 'Synthetic new caller', {'workflow_route':'xa-notes',
                    'new_chat':new_chat, 'notes_chat_context':{'call_id':'old-call','action':action}})
                self.assertEqual(history.conversation_key(history.items[request_id]), 'notes:' + request_id)
                history.finish(request_id, {'status':'finished','notes_chat':{'call_id':request_id + '-actual'}})
                self.assertEqual(history.conversation_key(history.items[request_id]), 'notes:' + request_id + '-actual')

    def test_delete_removes_all_conversation_turns_and_preferences_persistently(self):
        with tempfile.TemporaryDirectory() as directory:
            history = ChatHistory(Path(directory)/'history.json')
            for key in ('first', 'followup', 'unrelated'):
                history.start(key, 'Synthetic question', {'workflow_id':'case-a' if key != 'unrelated' else 'case-b'})
                history.finish(key, {'status':'finished', 'result':'Synthetic result'})
            history.update_display('workflow:case-a', title='Example', pinned=True)
            self.assertEqual(history.delete_conversation('workflow:case-a'), 2)
            restored = ChatHistory(history.path)
            self.assertEqual([item['id'] for item in restored.list()], ['unrelated'])
            self.assertEqual(restored.display_preferences(), {})
            for invalid in (None, '', [], 'request:missing'):
                with self.assertRaises(ValueError): restored.delete_conversation(invalid)

    def test_delete_rejects_whole_conversation_if_any_turn_is_running(self):
        with tempfile.TemporaryDirectory() as directory:
            history = ChatHistory(Path(directory)/'history.json')
            history.start('done', 'Synthetic question', {'workflow_id':'case-a'})
            history.finish('done', {'status':'finished'})
            history.start('working', 'Synthetic followup', {'workflow_id':'case-a'})
            before = history.list()
            with self.assertRaisesRegex(ValueError, 'finish'):
                history.delete_conversation('workflow:case-a')
            self.assertEqual(history.list(), before)

    def test_delete_ticket_hides_retained_ticket_until_new_activity(self):
        with tempfile.TemporaryDirectory() as directory:
            history = ChatHistory(Path(directory)/'history.json')
            ticket = dict(ticket_id='5123456', updated=time.time(), running=False)
            with self.assertRaisesRegex(ValueError, 'finish'):
                history.delete_conversation('ticket:5123456', [{**ticket, 'running':True}])
            history.update_display('ticket:5123456', pinned=True, tickets=[ticket])
            self.assertEqual(history.delete_conversation('ticket:5123456', [ticket]), 0)
            restored = ChatHistory(history.path)
            self.assertFalse(restored.visible_ticket(ticket))
            self.assertEqual(restored.display_preferences(), {})
            self.assertTrue(restored.visible_ticket({**ticket, 'updated':ticket['updated'] + 1}))

    def test_restart_retains_result_and_marks_interrupted_without_replay(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'history.json'
            history = ChatHistory(path)
            history.start('done', 'call notes', {'workflow_route':'xa-notes'})
            history.finish('done', {'status':'finished', 'result':'saved note', 'trace':'secret', 'session_id':'private'})
            history.start('running', 'escalate', {'workflow_route':'xa-quick-slack'})
            restored = ChatHistory(path)
            rows = {row['id']:row for row in restored.list()}
            self.assertEqual(rows['done']['data']['result'], 'saved note')
            self.assertNotIn('trace', rows['done']['data'])
            self.assertNotIn('session_id', rows['done']['data'])
            self.assertEqual(rows['running']['state'], 'error')
            with self.assertRaises(ValueError):
                restored.start('done', 'duplicate', {})
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_unread_is_per_completed_result_and_survives_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'history.json'
            history = ChatHistory(path)
            history.start('first', 'ticket', {'ticket_id':'5123456'})
            history.mark_read('first')
            history.finish('first', {'status':'finished', 'result':'Draft'})
            self.assertIsNone(history.list()[0]['seenAt'], 'Opening while working does not read its future result')
            history.mark_read('first')
            restored = ChatHistory(path)
            self.assertIsNotNone(restored.list()[0]['seenAt'])
            restored.start('second', 'follow-up', {'ticket_id':'5123456'})
            restored.finish('second', {'status':'finished','result':'New draft'})
            records = {r['id']:r for r in restored.list()}
            self.assertIsNone(records['second']['seenAt'])
            self.assertIsNotNone(records['first']['seenAt'])
            with self.assertRaises(ValueError): restored.mark_read('unknown')

    def test_age_cleanup_keeps_running_and_recent_and_hides_old_tickets(self):
        with tempfile.TemporaryDirectory() as directory:
            history = ChatHistory(Path(directory)/'history.json')
            for key in ('old', 'recent', 'working'):
                history.start(key, key, {})
            for key in ('old', 'recent'):
                history.finish(key, {'status':'finished', 'result':key})
            old = time.time() - 40*86400
            history.items['old']['updatedAt'] = old*1000
            history.items['working']['updatedAt'] = old*1000
            ticket = dict(ticket_id='12345', updated=old, running=False)
            self.assertEqual(history.clear(30, [ticket]), 1)
            self.assertEqual({r['id'] for r in history.list()}, {'recent','working'})
            self.assertFalse(history.visible_ticket(ticket))
            self.assertTrue(history.visible_ticket({**ticket, 'running':True}))
            self.assertTrue(history.visible_ticket({**ticket, 'updated':time.time()}))
            self.assertFalse(ChatHistory(history.path).visible_ticket(ticket))
            for invalid in (True, -1, '30', 8):
                with self.assertRaises(ValueError): history.clear(invalid, [])

    def test_operational_session_and_dedup_survive_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'sessions.json'
            flows = Sessions(path)
            result = flows.execute('agent-verification', 'verify agent',
                lambda q,s:dict(status='finished', result='question', session_id='saved-session'), request_id='first')
            restored = Sessions(path)
            def must_not_run(*args): raise AssertionError('Duplicate execution')
            self.assertEqual(restored.execute('agent-verification','verify agent',must_not_run,request_id='first'),result)
            sessions = []
            restored.execute('agent-verification','answer',lambda q,s:sessions.append(s) or dict(status='finished'),
                request_id='second',workflow_id=result['task_workflow_id'])
            self.assertEqual(sessions, ['saved-session'])
            restored.items[result['task_workflow_id']]['running'] = True
            restored._save()
            interrupted = Sessions(path)
            blocked = interrupted.execute('agent-verification','retry',must_not_run, request_id='third',workflow_id=result['task_workflow_id'])
            self.assertEqual(blocked['status'], 'error')

    def test_display_preferences_survive_restart_without_changing_request_context(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'history.json'
            history = ChatHistory(path)
            history.start('ticket', 'Ticket #5123456', {'ticket_id':'5123456'})
            history.finish('ticket', {'status':'finished','route':'zendesk','result':'Saved draft'})
            original = history.list()
            history.update_display('ticket:5123456', title='My labeled ticket', pinned=True)
            restored = ChatHistory(path)
            self.assertEqual(restored.list(), original)
            self.assertEqual(restored.display_preferences()['ticket:5123456'], {'title':'My labeled ticket','pinned':True})
            self.assertEqual(restored.clear(0, []), 1)
            self.assertEqual(restored.display_preferences(), {}, 'Clearing display history also clears its labels and pins')
            for key, changes in [('request:missing', {'title':'wrong'}), ('ticket:5123456', {'title':'x'*121}), ('ticket:5123456', {'pinned':'true'})]:
                with self.assertRaises(ValueError): restored.update_display(key, **changes)

if __name__ == '__main__': unittest.main()
