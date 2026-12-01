"""Receipt-only ticket observations; synthetic callers and fixture connectors."""
import copy
from datetime import datetime,timezone
from http.client import HTTPConnection
import json
import threading
import time
import unittest
from unittest.mock import patch

import server
import ticket_note_status as status
import note_receipts
from test_support import isolate_app_state

NUMBER='5123456'
CALLER='00000000-0000-4000-8000-000000000042'
URL='https://opshub.apps.opendoor.com/customers/'+CALLER
PROP='https://opshub.apps.opendoor.com/property/synthetic-property'
BODY=('Property Address: 123 Example St, Testville, VA 22000\n\n'
      'Reason for Call: Agent reported water.\n\nCustomer Concerns: Agent asked about the heater.\n\n'
      'Solution Offered: Confirmed the existing synthetic report.\n\n'
      'Follow Up Link: https://opendoor.zendesk.com/agent/tickets/'+NUMBER+'\n\n'+PROP)


class TicketNoteStatusTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        self.chats=server._ticket_chats
        self.item=self.chats.open(NUMBER)
        self.item=self.chats.items[NUMBER]
        self.now=time.time()
        self.original='Verify this caller '+URL+' +12025550142 at '+PROP+'.\n\n'+BODY.replace('Confirmed the existing','Filed the')
        self.item['turns']=[{'role':'user','request_id':'origin','text':self.original,'at':self.now-300},
            {'role':'assistant','request_id':'origin','text':'No matching note was verified.',
             'context_only':True,'status':'finished'}]
        self.item['pending_ticket_action']={'kind':'opshub_note','origin_request_id':'other-pending'}
        self.receipt={'note_id':'fixture-note','customer_url':URL,'body_sha256':note_receipts.body_hash(BODY)}
        self.candidate={'origin_request_id':'origin','receipt':self.receipt,'body':BODY}
        self.notes=[{'id':'fixture-note','contextIdentifier':CALLER,'body':BODY,
            'createdAt':datetime.fromtimestamp(self.now-60,timezone.utc).isoformat()}]
        self.phone='+12025550142'
        self.calls=[]

    def version(self):return self.chats._context_version(self.item)

    def reader(self,name,args):
        self.calls.append((name,copy.deepcopy(args)))
        self.assertEqual(name,'call_operation')
        if args['operation_name']=='GetRespondToSmsCustomer':
            self.assertEqual(args['variables'],{'uuid':CALLER})
            return {'customerService':{'get':{'customer':{'uuid':CALLER,
                'primaryPhoneNumber':{'number':{'value':self.phone}},'otherPhoneNumbers':[]}}}}
        self.assertEqual(args,{'operation_name':'SearchAcqNotes','variables':{'contextType':'CONTACT','contextIdentifiers':[CALLER]}})
        return {'notes':{'searchNotes':{'notes':copy.deepcopy(self.notes),'numResults':len(self.notes)}}}

    def check(self,**kw):
        return status.refresh(self.chats,NUMBER,self.version(),reader=self.reader,now=self.now,**kw)

    def test_register_reads_current_contact_and_exact_note_without_mutating_work(self):
        before=copy.deepcopy(self.item)
        result=self.check(candidate=self.candidate)
        self.assertEqual(result['state'],'confirmed')
        self.assertTrue(result['read_only'])
        self.assertEqual(result['posted_body'],BODY)
        after=copy.deepcopy(self.item)
        after.pop('opshub_note_tracking');after.pop('opshub_note_status')
        self.assertEqual(after,before,'No turns, drafts, caller, pending action or work version changes')
        self.assertEqual(len(self.calls),2)
        self.assertEqual(self.chats.open(NUMBER)['opshub_note_status']['receipt'],self.receipt)
        self.assertEqual(self.check()['state'],'confirmed')
        self.assertEqual(len(self.calls),2,'Fresh automatic checks share a bounded cache')

    def test_wrong_target_body_property_or_original_is_rejected(self):
        for field,value in [('origin_request_id','foreign'),('body',BODY.replace('Agent reported water.','Different call.')),
                            ('body',BODY.replace(PROP,PROP+'other')),
                            ('receipt',{**self.receipt,'customer_url':URL+'other'})]:
            candidate={**self.candidate,field:value}
            with self.subTest(field=field),self.assertRaises(ValueError):self.check(candidate=candidate)
        self.assertFalse(self.calls)

    def test_read_failure_or_changed_live_note_never_registers_or_retries(self):
        for mutate in (lambda:setattr(self,'phone','+12025550143'),
                       lambda:self.notes[0].update(body=BODY+' changed'),
                       lambda:self.notes[0].update(createdAt=datetime.fromtimestamp(self.now-86400,timezone.utc).isoformat())):
            self.phone='+12025550142';self.notes[0].update(body=BODY,createdAt=datetime.fromtimestamp(self.now-60,timezone.utc).isoformat())
            mutate()
            with self.assertRaises(ValueError):self.check(candidate=self.candidate)
            self.assertNotIn('opshub_note_tracking',self.item)

    def test_expiry_failure_and_changed_context_cannot_keep_green_badge(self):
        self.check(candidate=self.candidate)
        self.assertEqual(status.public(self.item,self.version(),self.now+61)['state'],'stale')
        self.notes=[]
        result=status.refresh(self.chats,NUMBER,self.version(),reader=self.reader,now=self.now+31)
        self.assertEqual(result['state'],'unavailable')
        self.item['turns'].append({'role':'user','text':'Different task','request_id':'new'})
        self.assertEqual(self.check()['state'],'context_changed')

    def test_concurrent_changed_original_rejects_background_result(self):
        def read(name,args):
            result=self.reader(name,args)
            if args['operation_name']=='SearchAcqNotes':self.item['turns'].append({'role':'user','text':'Changed'})
            return result
        with self.assertRaises(ValueError):
            status.refresh(self.chats,NUMBER,self.version(),candidate=self.candidate,reader=read,now=self.now)
        self.assertNotIn('opshub_note_tracking',self.item)

    def test_http_scope_schema_and_read_only_registration(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server.note_status.client,'call',side_effect=self.reader), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('No model or posting')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            payload={'action':'register','ticket_id':NUMBER,'context_version':self.version(),**self.candidate}
            conn.request('POST','/api/ticket-note-status',json.dumps(payload),{'Content-Type':'application/json'})
            response=conn.getresponse();result=json.loads(response.read())
            self.assertEqual(response.status,200,result)
            self.assertEqual(result['opshub_note_status']['state'],'confirmed')
            payload['action']='post'
            conn.request('POST','/api/ticket-note-status',json.dumps(payload),{'Content-Type':'application/json'})
            response=conn.getresponse();response.read();self.assertEqual(response.status,400)
            conn.close()

    def test_normal_action_tracks_only_actual_matching_mcp_receipt_and_body(self):
        result={'note_receipts':[self.receipt],'note_bodies':[{'receipt':self.receipt,'body':BODY}]}
        status.track_action(self.item,{'origin_request_id':'origin'},result,self.version())
        self.assertEqual(self.item['opshub_note_tracking']['receipt'],self.receipt)
        self.assertNotIn('note_bodies',result,'Private note body lives in its owning status record, not duplicate result history')
        self.assertEqual(self.check()['state'],'confirmed')
        self.item.pop('opshub_note_tracking');self.item.pop('opshub_note_status')
        for value in ({'result':'Posted.'},{'note_bodies':[{'receipt':self.receipt,'body':BODY}]},
                      {'note_receipts':[self.receipt],'note_bodies':[{'receipt':self.receipt,'body':BODY+' changed'}]}):
            status.track_action(self.item,{'origin_request_id':'origin'},value,self.version())
            self.assertNotIn('opshub_note_tracking',self.item)


if __name__=='__main__':unittest.main()
