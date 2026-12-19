"""Synthetic status reads only; no Zendesk connection or ticket writes."""
from http.client import HTTPConnection
import io
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import unittest
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import zendesk_status as status
from zendesk_notes import NoteAPI
from zendesk_review import ReviewUnavailable, ReviewSignInRequired


class StatusTests(unittest.TestCase):
    def test_handoff_uses_only_latest_matching_confirmed_solve_time(self):
        with tempfile.TemporaryDirectory() as folder:
            journal = Path(folder)/'synthetic.sqlite3'
            result = {'tickets':[{'ticket_id':number,'ownership':owner,'available':True}
                      for number,owner in [('5123456','elsewhere'),('5123457','yours'),('5123458','elsewhere')]]}
            status.add_prior_solve_times(result, journal)
            self.assertFalse(journal.exists())
            db = sqlite3.connect(journal)
            db.execute('CREATE TABLE actions (ticket_id TEXT, state TEXT, created REAL, data TEXT)')
            def record(number, created, **updates):
                receipt = dict(ticket_id=number, kind='submission-v1',state='confirmed',
                               body='Synthetic private text',ticket_update_verified=True,plan={'status':'solved'})
                receipt.update(updates)
                db.execute('INSERT INTO actions VALUES (?,?,?,?)',(number,receipt['state'],created,json.dumps(receipt)))
            record('5123456', 100)
            record('5123456', 200)
            record('5123456', 300, state='unconfirmed')
            record('5123456', 400, plan={'status':'pending'})
            record('5123456', 500, ticket_update_verified=False)
            record('5123457', 600)
            record('5123458', 700, ticket_id='5123456')
            db.commit()
            db.close()
            before = journal.read_bytes()
            status.add_prior_solve_times(result, journal)
            self.assertEqual([row.get('prior_solve_at') for row in result['tickets']],
                             ['1970-01-01T00:03:20Z',None,None])
            self.assertNotIn('Synthetic private text',json.dumps(result))
            self.assertEqual(before,journal.read_bytes())

    def api(self, tickets, custom=None):
        api = Mock()
        api._request.side_effect = [{'tickets':tickets}, {'custom_statuses':custom or []}]
        return api

    def test_reads_exact_ids_and_reports_solved_without_thread_or_model(self):
        api = self.api([{'id':5123456, 'status':'solved', 'subject':'Do not expose',
                        'updated_at':'2026-11-18T22:13:00Z'}])
        result = status.read_statuses(['5123456', '5123456'], lambda:api)
        api._request.assert_called_once_with('GET', '/api/v2/tickets/show_many.json?ids=5123456')
        self.assertTrue(result['read_only'])
        self.assertEqual(result['tickets'][0]['label'], 'Solved')
        self.assertEqual(result['tickets'][0]['updated_at'], '2026-11-18T22:13:00Z')
        self.assertNotIn('subject', result['tickets'][0])

    def test_custom_requested_action_label_and_closed_category(self):
        api = self.api([{'id':5123456, 'status':'pending', 'custom_status_id':7},
                        {'id':5123457, 'status':'closed'}],
                       [{'id':7, 'status_category':'pending', 'agent_label':'Requested Action'}])
        rows = status.read_statuses(['5123456', '5123457'], lambda:api)['tickets']
        self.assertEqual([row['label'] for row in rows], ['Requested Action', 'Closed'])
        self.assertTrue(all(call.args[0] == 'GET' for call in api._request.call_args_list))

    def test_missing_or_unknown_status_is_unavailable_not_solved(self):
        api = self.api([{'id':5123456, 'status':'unexpected'}])
        rows = status.read_statuses(['5123456', '5123457'], lambda:api)['tickets']
        self.assertEqual([row['available'] for row in rows], [False, False])
        self.assertTrue(all('label' not in row for row in rows))

    def test_wrong_or_duplicate_ticket_fails_closed(self):
        for tickets in [[{'id':5123457, 'status':'solved'}],
                        [{'id':5123456, 'status':'solved'}] * 2]:
            with self.assertRaises(ReviewUnavailable):
                status.read_statuses(['5123456'], lambda:self.api(tickets))

    def test_inputs_are_bounded_before_auth(self):
        factory = Mock()
        for value in [[], ['5123456'] * 101, '5123456', [True], ['1&include=users']]:
            with self.assertRaises(ReviewUnavailable):
                status.read_statuses(value, factory)
        factory.assert_not_called()

    def test_custom_label_failure_falls_back_to_verified_category(self):
        api = self.api([{'id':5123456, 'status':'solved', 'custom_status_id':7}])
        api._request.side_effect = [{'tickets':[{'id':5123456, 'status':'solved', 'custom_status_id':7}]},
                                   ReviewUnavailable('Metadata unavailable')]
        self.assertEqual(status.read_statuses(['5123456'], lambda:api)['tickets'][0]['label'], 'Solved')

    def test_live_ownership_and_batched_names_do_not_expose_user_records(self):
        tickets = [{'id':5123456+i, 'status':'open', 'assignee_id':owner}
                   for i,owner in enumerate([42,43,None,43])]
        api = Mock()
        api._request.side_effect = [{'tickets':tickets},
            {'user':{'id':42,'role':'agent','active':True}},
            {'users':[{'id':43,'name':'Taylor Example','email':'private@example.invalid'}]}]
        rows = status.read_statuses([str(row['id']) for row in tickets], lambda:api)['tickets']
        self.assertEqual([row['ownership'] for row in rows], ['yours','elsewhere','unassigned','elsewhere'])
        self.assertEqual(rows[1]['assignee_name'], 'Taylor Example')
        self.assertNotIn('email', json.dumps(rows))
        self.assertEqual(api._request.call_args_list[-1].args,
                         ('GET','/api/v2/users/show_many.json?ids=43'))
        self.assertTrue(all(call.args[0] == 'GET' for call in api._request.call_args_list))

    def test_ownership_failure_preserves_verified_status_without_guessing(self):
        for actor in [ReviewUnavailable('Offline'), {'user':{'id':42,'role':'end-user','active':True}},
                      {'user':{'id':True,'role':'agent','active':True}}]:
            api = Mock()
            api._request.side_effect = [{'tickets':[{'id':5123456,'status':'open','assignee_id':43}]}, actor]
            row = status.read_statuses(['5123456'], lambda:api)['tickets'][0]
            self.assertEqual((row['label'],row['ownership']), ('Open','unknown'))
            self.assertNotIn('assignee_name', row)

    def test_missing_assignee_is_not_unassigned_and_terminal_status_needs_no_actor(self):
        for ticket,ownership in [({'status':'new'},'unknown'),
                ({'status':'open','assignee_id':False},'unknown'),
                ({'status':'open','assignee_id':None},'unassigned'),
                ({'status':'solved','assignee_id':43},None)]:
            api = self.api([{'id':5123456,**ticket}])
            row = status.read_statuses(['5123456'], lambda:api)['tickets'][0]
            self.assertEqual(row.get('ownership'),ownership)
            self.assertEqual(api._request.call_count,1)

    def test_name_failure_does_not_hide_verified_handoff(self):
        api = Mock()
        api._request.side_effect = [{'tickets':[{'id':5123456,'status':'open','assignee_id':43}]},
            {'user':{'id':42,'role':'admin','active':True}}, ReviewUnavailable('Names unavailable')]
        row = status.read_statuses(['5123456'], lambda:api)['tickets'][0]
        self.assertEqual(row['ownership'],'elsewhere')
        self.assertNotIn('assignee_name',row)

    def test_read_transport_allows_only_bounded_fixed_get_paths(self):
        api = object.__new__(NoteAPI)
        api.headers = {}
        api.opener = MagicMock()
        response=io.BytesIO(b'{"tickets":[]}');response.headers={};response.status=200
        api.opener.open.return_value.__enter__.return_value = response
        self.assertEqual(api._request('GET', '/api/v2/tickets/show_many.json?ids=5123456'), {'tickets':[]})
        self.assertEqual(api.opener.open.call_args.args[0].method, 'GET')
        response=io.BytesIO(b'{"users":[]}');response.headers={};response.status=200
        api.opener.open.return_value.__enter__.return_value = response
        api._request('GET', '/api/v2/users/show_many.json?ids=42,43')
        for path in ['/api/v2/tickets/show_many.json?ids=5123456&include=users',
                     '/api/v2/users/show_many.json?ids=42&include=organizations',
                     '/api/v2/users/show_many.json?ids=' + ','.join(['42'] * 101),
                     '/api/v2/tickets/show_many.json?ids=' + ','.join(['5123456'] * 101)]:
            with self.assertRaises(ReviewUnavailable): api._request('GET', path)
        with self.assertRaises(ReviewUnavailable):
            api._request('PUT', '/api/v2/tickets/show_many.json?ids=5123456', {})

    def test_endpoint_has_no_write_payloads_and_requires_same_origin(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        def request(payload, headers=None):
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/zendesk-status', json.dumps(payload), headers={
                'Content-Type':'application/json', 'Origin':f'http://127.0.0.1:{httpd.server_port}', **(headers or {})})
            response = conn.getresponse()
            code, data = response.status, json.loads(response.read())
            conn.close()
            return code, data
        with patch.object(status, 'read_statuses', return_value={'status':'finished', 'tickets':[]}) as read:
            self.assertEqual(request({'ticket_ids':['5123456']})[0], 200)
            read.assert_called_once_with(['5123456'])
            read.reset_mock()
            for payload in [[], {'ticket_ids':['5123456'], 'status':'solved'}, {'action':'solve'}]:
                self.assertEqual(request(payload)[0], 400)
            self.assertEqual(request({'ticket_ids':['5123456']}, {'Origin':'https://attacker.invalid'})[0], 403)
            self.assertEqual(request({'ticket_ids':['5123456']}, {'Sec-Fetch-Site':'cross-site'})[0], 403)
            read.assert_not_called()
        with patch.object(status, 'read_statuses', side_effect=ReviewSignInRequired('Reconnect Zendesk.')):
            code, data = request({'ticket_ids':['5123456']})
            self.assertEqual((code, data['error_kind']), (400, 'sign_in_required'))


if __name__ == '__main__':
    unittest.main()
