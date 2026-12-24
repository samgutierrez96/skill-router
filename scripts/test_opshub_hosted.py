"""Synthetic official OpsHub MCP events. No provider, browser or saved workflow."""
import json
import unittest

import codex_runner


def parsed(tool, args, data, *, server='opendoor-opshub', status='completed', **overrides):
    payload = dict({'tool':tool, 'environment':'production', 'data':data}, **overrides)
    item = {'type':'mcp_tool_call', 'server':server, 'tool':tool, 'arguments':args,
            'status':status, 'result':{'content':[{'type':'text','text':json.dumps(payload)}]}}
    return codex_runner.parse_events(json.dumps({'type':'item.completed','item':item}))


class HostedEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.args = {'contextType':'CONTACT','contextIdentifier':'caller-1',
                     'body':'Synthetic note','idempotencyKey':'synthetic-request'}

    def test_direct_create_and_trace(self):
        value = parsed('flip_note_add',self.args,{'id':'one'})
        receipt, = value['note_receipts']
        self.assertEqual(receipt['note_id'],'one')
        self.assertTrue(receipt['customer_url'].endswith('/customers/caller-1'))
        self.assertEqual(value['note_bodies'][0]['body'],self.args['body'])
        self.assertEqual(value['escalation_evidence']['posted_notes'][0]['note_id'],'one')
        self.assertEqual(value['trace'][0]['server'],'opendoor-opshub')
        self.assertNotIn('Synthetic note',json.dumps(value['trace']))

    def test_confirmed_generated_contact_create_matches_direct_receipt(self):
        variables = {k: self.args[k] for k in ('contextType','contextIdentifier','body')}
        args = {'id':'create-customer-note', 'variables':variables, 'confirmed':True}
        data = {'notes':{'createNote':{'note':{'id':'one'}}}}
        direct = parsed('flip_note_add',self.args,{'id':'one'})
        value = parsed('opshub_execute_mutation',args,data)
        for key in ('note_receipts','note_bodies','escalation_evidence'):
            self.assertEqual(value[key], direct[key])
        self.assertEqual(value['trace'][0]['tool'],'opshub_execute_mutation')
        self.assertEqual(value['trace'][0]['server'],'opendoor-opshub')
        self.assertFalse(value['note_updates'])
        self.assertNotIn(variables['body'],json.dumps(value['trace']))

    def test_generated_create_rejects_preview_failure_and_target_conflict(self):
        variables = {k: self.args[k] for k in ('contextType','contextIdentifier','body')}
        args = {'id':'create-customer-note','variables':variables,'confirmed':True}
        def result(**changes):
            return {'notes':{'createNote':{'note':{'id':'one',**changes}}}}
        for confirmation in (False, None, 'true', 1):
            value = parsed('opshub_execute_mutation',{**args,'confirmed':confirmation},result())
            self.assertFalse(value['note_receipts'])
            self.assertNotIn('note_targets',value['escalation_evidence'])
        for invalid in [result(id=''),result(contextIdentifier='caller-2'),result(body='other'),
                        result(contextType='WEB_FLIP'),{**result(),'nothingChanged':True},
                        {**result(),'status':'preview_only'},{**result(),'errors':['denied']},
                        {'notes':{'createNote':{'note':None}}},None]:
            value = parsed('opshub_execute_mutation',args,invalid)
            self.assertFalse(value['note_receipts'])
            self.assertFalse(value['escalation_evidence']['posted_notes'])
            self.assertEqual(len(value['escalation_evidence']['note_targets']),1)
        for options in ({'environment':'staging'},{'status':'failed'},{'server':'other'}):
            self.assertFalse(parsed('opshub_execute_mutation',args,result(),**options)['note_receipts'])
        self.assertFalse(parsed('opshub_execute_action',args,result())['note_receipts'])
        other = {**args,'variables':{**variables,'contextType':'WEB_FLIP'}}
        self.assertFalse(parsed('opshub_execute_mutation',other,result())['note_receipts'])

    def test_failed_attempt_retains_target_without_receipt(self):
        value = parsed('flip_note_add',self.args,{'id':'one'},status='failed')
        self.assertFalse(value['note_receipts'])
        self.assertEqual(len(value['escalation_evidence']['note_targets']),1)

    def test_only_an_exact_thread_query_echo_can_differ_from_the_request(self):
        url = 'https://example.enterprise.slack.com/archives/CTEST/p1234567890123456?thread_ts=1234567800.000001&cid=CTEST'
        body = 'R&D\nFollow Up Link: '+url+'\n\nhttps://example.invalid/?a=1&b=2'
        args = {**self.args,'body':body}
        encoded = body.replace('&cid=', '&amp;cid=')
        baseline = parsed('flip_note_add',args,{'id':'one','body':body})
        for text in (body,encoded):
            result = parsed('flip_note_add',args,{'id':'one','body':text})
            self.assertEqual(result['note_receipts'],baseline['note_receipts'])
            self.assertEqual(result['note_bodies'][0]['body'],body)
        for other in (encoded.replace('CTEST','COTHER'),encoded.replace('000001','000002'),
                      encoded.replace('R&D','R&amp;D'), encoded.replace('&b=','&amp;b='),
                      encoded.replace('&amp;', '&amp;amp;'), encoded.replace('&amp;', '&#38;'),
                      encoded.split('&amp;')[0], encoded+' changed'):
            self.assertFalse(parsed('flip_note_add',args,{'id':'one','body':other})['note_receipts'])
        for changes in ({'contextIdentifier':'other'}, {'contextType':'WEB_FLIP'}, {'preview':True}):
            self.assertFalse(parsed('flip_note_add',args,{'id':'one','body':encoded,**changes})['note_receipts'])

    def test_untrusted_or_mismatched_results(self):
        for kwargs in ({'server':'other'}, {'environment':'staging'}, {'preview':True},
                       {'errors':['denied']}, {'truncated':True}):
            self.assertFalse(parsed('flip_note_add',self.args,{'id':'one'},**kwargs)['note_receipts'])
        for data in ({'id':'one','contextIdentifier':'other'}, {'id':'one','body':'unrelated'},
                     {'id':'one','error':'denied'}, {'preview':True,'id':'one'}, {}, None):
            self.assertFalse(parsed('flip_note_add',self.args,data)['note_receipts'])
        other = {**self.args,'contextType':'WEB_FLIP'}
        self.assertFalse(parsed('flip_note_add',other,{'id':'one'})['note_receipts'])

    def test_mutation_preview_is_not_confirmation(self):
        for action, variables, result, field in (
                ('update-customer-note',{'contextType':'CONTACT','body':'changed','id':'one'},
                 {'notes':{'updateNote':{'note':{'id':'one'}}}},'note_updates'),
                ('start-triage-process',{'input':{'flipToken':'test-flip','source':{'message':'fixture'}}},
                 {'homework':{'startTriageProcess':{'taskId':'test-task'}}},'hqi_receipts')):
            args = {'id':action,'variables':variables}
            for confirmation in (None, False, 'true', True):
                value = parsed('opshub_execute_mutation',{**args,'confirmed':confirmation},result)
                self.assertEqual(bool(value[field]),confirmation is True)
                self.assertFalse(value['note_receipts'])
            self.assertFalse(parsed('opshub_execute_action',args,result)[field])

    def test_profile_and_contact_readback_cannot_create(self):
        profile = {'customerService':{'get':{'customer':{'uuid':'caller-1'}}}}
        for uid in ('caller-1','other'):
            value = parsed('opshub_execute_action',{'id':'get-customer','variables':{'uuid':uid}},profile)
            self.assertEqual(bool(value['escalation_evidence'].get('customer_profiles')),uid=='caller-1')
        value = parsed('flip_note_search',{'contextType':'CONTACT','contextIdentifiers':['caller-1']},
                       {'notes':[{**self.args,'id':'one'}],'truncated':False})
        self.assertEqual(value['escalation_evidence']['observed_notes'][0]['note_id'],'one')
        self.assertFalse(value['note_receipts'])
