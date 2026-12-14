"""Same-case note additions use fictional receipts, never live actions."""
import copy
import json
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

import escalations
import note_receipts
import server
from test_escalations import result, NOTE, SLACK, CUSTOMER
from test_support import isolate_app_state


REQUESTS = (
    'I forgot to say I filed a home issue report. Post the note with the home issue report.',
    'Ok please post the note but include the home issue report.',
    'Post the revised note including the completed inspection.',
    'Update this note with the completed inspection. Post it.',
    'Post it again with the home issue report.',
    'Repost the note including the home issue report.',
    'Add the home issue report to the note. Post it.',
)
REVISED = NOTE.replace('Escalated to the verified owner.',
                       'Escalated to the verified owner. Filed a home issue report.')


def revision_result(body=REVISED, note_id='revised-note', customer=CUSTOMER, observed=False):
    text = body.removeprefix('```\n').removesuffix('\n```')
    row = {'note_id':note_id, 'customer_url':customer, 'body':text,
           'body_sha256':note_receipts.body_hash(text)}
    if observed:
        from datetime import datetime, timezone
        row['created_at'] = datetime.now(timezone.utc).isoformat()
    return {'status':'finished', 'session_id':'revision-session', 'result':body,
            'escalation_evidence':{'slack_urls':[SLACK],
                'observed_notes' if observed else 'posted_notes':[row]}}


class NoteRevisionTests(unittest.TestCase):
    def original(self):
        flows = escalations.Workflows()
        first = flows.execute('Original synthetic escalation.', lambda *_:result(
            'complete', slack_url=SLACK, note_id='original-note', customer_url=CUSTOMER),
            request_id='original', source_revision='current')
        return flows, first['workflow_id']

    def test_explicit_addition_posts_once_in_same_case_without_send_mode(self):
        for query in REQUESTS:
            with self.subTest(query=query):
                flows, handle = self.original()
                original = copy.deepcopy(flows.items[handle]['state'])
                calls = []
                def run(*args):
                    calls.append(args)
                    return revision_result()
                response = flows.execute(query, run, workflow_id=handle, action='reply',
                    request_id='revision', source_revision='current')
                self.assertEqual(len(calls), 1, response)
                self.assertEqual(calls[0][1], 'post_note')
                self.assertIn(CUSTOMER, calls[0][0])
                self.assertIn(query, calls[0][0])
                self.assertEqual(response['workflow']['stage'], 'complete')
                self.assertEqual(response['workflow']['posted_note']['note_id'], 'revised-note')
                self.assertEqual(len(response['workflow']['posted_notes']), 1)
                self.assertEqual(flows.items[handle]['note_revision']['previous_state'], original)
                flows.execute(query, run, workflow_id=handle, action='reply',
                    request_id='revision', source_revision='current')
                self.assertEqual(len(calls), 1, 'Repeated request is idempotent')
                again = flows.execute('Post it', run, workflow_id=handle, action='reply',
                    request_id='duplicate', source_revision='current')
                self.assertEqual(again['status'], 'error')
                self.assertEqual(len(calls), 1)

    def test_old_receipt_read_or_claim_cannot_complete_revision(self):
        for reply in (revision_result(NOTE, 'original-note'),
                      revision_result(NOTE, 'original-note', observed=True),
                      {'status':'finished','result':'The existing note is already posted.'}):
            with self.subTest(reply=reply):
                flows, handle = self.original()
                response = flows.execute(REQUESTS[0], lambda *_:copy.deepcopy(reply),
                    workflow_id=handle, action='reply', request_id='revision', source_revision='current')
                self.assertNotEqual(response['workflow']['stage'], 'complete')
                self.assertNotIn('posted_note', response['workflow'])
                self.assertTrue(response['workflow']['note_revision_pending'])

    def test_new_body_read_can_reconcile_but_wrong_customer_cannot(self):
        for customer in (CUSTOMER, CUSTOMER+'-other'):
            with self.subTest(customer=customer):
                flows, handle = self.original()
                response = flows.execute(REQUESTS[1], lambda *_:revision_result(customer=customer, observed=True),
                    workflow_id=handle, action='reply', request_id='revision', source_revision='current')
                self.assertEqual(response['workflow']['stage'] == 'complete', customer == CUSTOMER)

    def test_ambiguous_inflight_attempt_and_independent_question_remain_guarded(self):
        for state in ({'post_completion_attempt':{'state':'submitting'}},
                      {'state':{'stage':'needs_input','question':'Which email should be primary?'}}):
            flows, handle = self.original()
            flows.items[handle].update(state)
            response = flows.execute(REQUESTS[0], lambda *_:self.fail('No dispatch'),
                workflow_id=handle, action='reply', request_id='revision', source_revision='current')
            self.assertEqual(response['status'], 'needs_input')

    def test_non_revision_requests_never_reopen_completed_work(self):
        for query in ('Post it again', 'Post the note with a different caller.',
                      'A new customer called. Post the note with the report.',
                      'Can we post the note with the report?',
                      '> Post the note with the home issue report.',
                      'Do not post the note with the report.',
                      'Post the note with the report after I approve it.',
                      'Why would you post the note with the report?',
                      'Explain how to post the note with the report.',
                      'The agent said post the note with the report.'):
            with self.subTest(query=query):
                flows, handle = self.original()
                response = flows.execute(query, lambda *_:self.fail('No dispatch'),
                    workflow_id=handle, action='reply', request_id='revision', source_revision='current')
                self.assertEqual(response['status'], 'error')

    def test_new_version_survives_restart_and_read_only_verification(self):
        import tempfile
        from pathlib import Path
        flows, handle = self.original()
        original = copy.deepcopy(flows.items[handle]['state'])
        with tempfile.TemporaryDirectory() as directory:
            flows.path = Path(directory) / 'synthetic.json'
            flows.execute(REQUESTS[1], lambda *_:revision_result(), workflow_id=handle,
                action='reply', request_id='revision', source_revision='current')
            restored = escalations.Workflows(flows.path)
            checked = restored.execute('', lambda *_:{**revision_result(observed=True),
                'result':'Both records verified without changes.'}, workflow_id=handle,
                action='verify', request_id='verify', source_revision='current')
            self.assertEqual(checked['workflow']['stage'],'complete')
            self.assertEqual(checked['workflow']['posted_note']['note_id'],'revised-note')
            self.assertEqual(restored.items[handle]['note_revision']['previous_state'],original)

    def test_revision_cannot_bypass_changed_posting_view(self):
        flows, handle = self.original()
        flows.items[handle]['post_completion']={'token':'current-token','workflow_id':handle}
        response=flows.execute(REQUESTS[0],lambda *_:self.fail('No dispatch'),
            workflow_id=handle,action='reply',request_id='stale',source_revision='current',
            completion_version='stale-token')
        self.assertTrue(response['post_recovery_required'])
        self.assertNotIn('note_revision',flows.items[handle])

    def test_partial_multi_customer_revision_retains_remaining_target(self):
        flows, handle = self.original()
        second = copy.deepcopy(flows.items[handle]['state']['posted_note'])
        second.update(customer_url=CUSTOMER+'-second',note_id='original-second')
        first = flows.items[handle]['state']['posted_note']
        flows.items[handle]['state']['posted_notes']=[first,second]
        response=flows.execute(REQUESTS[0],lambda *_:revision_result(),workflow_id=handle,
            action='reply',request_id='first-target',source_revision='current')
        self.assertEqual(response['workflow']['stage'],'uncertain')
        calls=[]
        done=flows.execute('Post it',lambda *args:calls.append(args) or revision_result(
            note_id='revised-second',customer=CUSTOMER+'-second'),workflow_id=handle,
            action='reply',request_id='remaining-target',source_revision='current')
        self.assertEqual(len(calls),1)
        self.assertEqual(done['workflow']['stage'],'complete')
        self.assertEqual(len(done['workflow']['posted_notes']),2)


class NoteRevisionHttpTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_one_bound_http_followup_reaches_owner_without_changing_original(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        def submit(payload):
            connection=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            try:
                connection.request('POST','/api/run',json.dumps({'workflow_route':'xa-quick-slack',**payload}))
                response=connection.getresponse()
                self.assertEqual(response.status,200)
                return json.loads(response.read())
            finally:
                connection.close()
        with patch.object(server,'run_project',side_effect=[result('complete',slack_url=SLACK,
                note_id='original-note',customer_url=CUSTOMER),revision_result()]) as owner:
            first=submit({'query':'+1 202-555-0142 Synthetic escalation.', 'request_id':'original-http'})
            handle=first['workflow_id']
            original=copy.deepcopy(server._chat_history.items['original-http']['data'])
            response=submit({'query':REQUESTS[0], 'request_id':'revision-http',
                'workflow_id':handle,'workflow_action':'reply',
                'chat_binding':{'request_id':'original-http','original_workflow_id':'workflow:'+handle}})
            self.assertEqual(response['workflow']['stage'],'complete',response)
            self.assertEqual(response['workflow']['posted_note']['note_id'],'revised-note')
            self.assertEqual(response['workflow_id'],handle)
            self.assertEqual(owner.call_count,2,'Only original plus one explicit revision')
            self.assertEqual(server._chat_history.items['original-http']['data'],original)
            self.assertIn(REQUESTS[0],str(owner.call_args))


if __name__ == '__main__':
    unittest.main()
