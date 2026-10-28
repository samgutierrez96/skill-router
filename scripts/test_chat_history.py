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

if __name__ == '__main__': unittest.main()
