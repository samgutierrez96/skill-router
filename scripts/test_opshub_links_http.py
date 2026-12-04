"""Synthetic ticket-bound display lookups; never a live service or action."""
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch

import server
from test_support import isolate_app_state
from test_opshub_links import CUSTOMER, property_result, profile


class OpsHubLinkHTTPTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.calls = []
        self.httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)

    def zendesk(self, name, args):
        self.calls.append((name, args))
        if name == 'get_ticket':
            return {'ticket': {'id': 5123456, 'requester_id': 42, 'subject': 'Re: 123 Example St: update'}}
        if name == 'get_users':
            return {'users': [{'id': 42, 'external_id': CUSTOMER, 'email': 'alex@example.invalid'}]}
        self.fail('No external writes or unrelated reads: ' + name)

    def opshub(self, name, args):
        self.calls.append((name, args))
        if name == 'list_properties':
            self.assertEqual(args, {'address': '123 Example St', 'limit': 5})
            return property_result()
        if name == 'call_operation':
            self.assertEqual(args, {'operation_name': 'GetRespondToSmsCustomer', 'variables': {'uuid': CUSTOMER}})
            return profile(CUSTOMER, 'Alex Example')
        self.fail('No external writes or unrelated reads: ' + name)

    def request(self, payload, headers=None):
        conn = HTTPConnection('127.0.0.1', self.httpd.server_port, timeout=5)
        self.addCleanup(conn.close)
        conn.request('POST', '/api/opshub-links', json.dumps(payload),
            {'Content-Type': 'application/json', **(headers or {})})
        response = conn.getresponse()
        return response.status, json.loads(response.read())

    def test_no_address_uses_only_the_exact_ticket_requester_and_subject(self):
        with patch.object(server.zendesk_review.client, 'call', side_effect=self.zendesk), \
             patch.object(server.opshub_links.LinkReadClient, 'call', side_effect=self.opshub), \
             patch.object(server, 'run_owned_project', side_effect=AssertionError('No generation or posting')):
            status, data = self.request({'ticket_id': '5123456', 'address': '', 'email': 'wrong@example.invalid'})
        self.assertEqual(status, 200, data)
        self.assertEqual(data['customer_status'], 'resolved')
        self.assertEqual(data['property_status'], 'resolved')
        self.assertTrue(data['read_only'])
        self.assertEqual(len(self.calls), 4)
        self.assertEqual(server._ticket_chats.list(), [], 'Display lookup creates no saved conversation')

    def test_invalid_targets_and_cross_origin_requests_cannot_lookup(self):
        with patch.object(server.zendesk_review.client, 'call', side_effect=AssertionError('No lookup')):
            for payload in ({}, {'ticket_id': 'not-a-ticket'}, {'ticket_id': True},
                            {'ticket_id': '5123456', 'action': 'post'}, {'address': 'x' * 201},
                            {'ticket_id': '5123456', 'requester_id': True}, {'address': '123 Example St', 'requester_id': 42}):
                self.assertEqual(self.request(payload)[0], 400)
            self.assertEqual(self.request({'ticket_id': '5123456'},
                {'Origin': 'https://evil.invalid', 'Sec-Fetch-Site': 'cross-site'})[0], 403)


if __name__ == '__main__':
    unittest.main()
