"""Synthetic display envelopes only: no models, connectors or live state."""
import json
import sys
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import record_context_preview as preview


class RecordContextPreviewTests(unittest.TestCase):
    fields = ('OpsHub customer: [Alex Example](https://opshub.apps.opendoor.com/customers/synthetic-customer)\n'
              'OpsHub property: [123 Example St, Testville, CA 90000](https://opshub.apps.opendoor.com/property/synthetic-property)\n'
              'Current stage: Finalizing\nStage checked: December 3, 2026, 10:00 AM EST')

    def event(self, fields=None):
        return {'type':'item.completed', 'item':{'type':'agent_message', 'phase':'commentary',
            'text':'<opshub-record-context ticket="5123456">\n'
                + (self.fields if fields is None else fields) + '\n</opshub-record-context>'}}

    def test_complete_commentary_envelope_only_and_request_binding(self):
        entry = preview.from_event(self.event())
        self.assertEqual(entry['context_text'], self.fields)
        bound = preview.bind(entry, '5123456', 'synthetic-request')
        self.assertEqual(bound['request_id'], 'synthetic-request')
        self.assertEqual(bound['route'], 'zendesk')
        for ticket, request in [('5123457','synthetic-request'), (None,'synthetic-request'), ('5123456',None)]:
            self.assertIsNone(preview.bind(entry, ticket, request))
        for changes in [{'type':'reasoning'}, {'phase':'final_answer'}, {'phase':None}, {'type':'mcp_tool_call'}]:
            event = self.event(); event['item'].update(changes)
            self.assertIsNone(preview.from_event(event))
        event = self.event(); event['type'] = 'item.started'
        self.assertIsNone(preview.from_event(event))

    def test_partial_identity_snapshot_is_allowed_but_not_arbitrary_payloads(self):
        self.assertIsNotNone(preview.from_event(self.event(self.fields.splitlines()[0])))
        for fields in ['Current stage: Finalizing', 'Raw payload: secret', self.fields+'\nCurrent stage: Other',
                       self.fields.replace('\nCurrent', '\n\nCurrent'), self.fields+'\nStage evidence: '+('x'*1201),
                       self.fields+'\nStage evidence: hidden\tdata']:
            self.assertIsNone(preview.from_event(self.event(fields)))
        for text in ['extra\n'+self.event()['item']['text'], self.event()['item']['text']+'\nextra',
                     self.event()['item']['text'].replace('</opshub-record-context>', '')]:
            event=self.event(); event['item']['text']=text
            self.assertIsNone(preview.from_event(event))

    def test_declared_contact_roles_are_retained_without_changing_identity(self):
        for key in ['Contact role', 'Caller role', 'Caller type', 'Customer role']:
            for role in ['Seller', 'Agent', 'Vendor', 'Unknown']:
                fields = self.fields + f'\n{key}: {role}'
                entry = preview.from_event(self.event(fields))
                self.assertEqual(entry['context_text'], fields)
                self.assertEqual(preview.bind(entry, '5123456', 'synthetic-request')['request_id'], 'synthetic-request')

    def test_adapter_emits_before_completion_without_logging_case_details(self):
        emitted = []
        event = self.event()
        class Client:
            def run(inner, prompt, on_event, **kwargs):
                on_event(event)
                self.assertTrue(any(row.get('type') == 'record_context' for row in emitted))
                final = [{'type':'item.completed','item':{'type':'agent_message','phase':'final_answer','text':'Synthetic final'}},
                         {'type':'turn.completed'}]
                return {'stdout':'\n'.join(map(json.dumps, final)), 'thread_id':'synthetic-thread'}
        @contextmanager
        def lease(*args, **kwargs):
            yield Client()
        with patch.dict('os.environ', {'SKILL_ROUTER_CODEX_TRANSPORT':'app-server'}), \
             patch.object(codex_runner.shutil, 'which', return_value='/synthetic/codex'), \
             patch.object(codex_runner.app_server, 'client_lease', lease):
            result = codex_runner.run_project('Synthetic request', '/synthetic/project', '/synthetic/source',
                                              on_progress=emitted.append)
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['result'], 'Synthetic final')
        self.assertNotIn('Alex Example', json.dumps(result['activity']))
        self.assertNotIn('record_context', json.dumps(result['activity']))


if __name__ == '__main__':
    unittest.main()
