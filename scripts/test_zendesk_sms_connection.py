"""No providers: SMS service credentials must never replace the operator."""
import copy
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import zendesk_sms_connection as connection
from zendesk_review import ReviewUnavailable


class ConnectionTests(unittest.TestCase):
    def setUp(self):
        self.actor={'id':42,'email':'operator@example.invalid','role':'agent','active':True}
        self.service={**self.actor,'id':99,'role':'admin','email':'sms@example.invalid'}
        self.binding={'operator_id':42,'service_actor_id':99}
        self.api=SimpleNamespace(actor_metadata=copy.deepcopy(self.actor),headers={'Cookie':'original'},session_hash='original')
        self.operator=copy.deepcopy(self.actor)
        self.reads=[]
        self.token='synthetic-token-hash'
        self.credentials=patch.object(connection,'token_credentials',side_effect=lambda path,**kw:({'Authorization':'Basic operator' if kw.get('email') else 'Basic service'},self.token))
        self.credentials.start();self.addCleanup(self.credentials.stop)
        self.read=patch.object(connection,'open_response',side_effect=self.response)
        self.read.start();self.addCleanup(self.read.stop)

    def response(self,api,request):
        self.assertEqual(request.get_method(),'GET');self.assertEqual(request.full_url,'https://opendoor.zendesk.com/api/v2/users/me.json')
        self.reads.append(request)
        return {'user':copy.deepcopy(self.service if api.headers['Authorization']=='Basic service' else self.operator)}

    def connect(self):return connection.connect(self.api,self.binding)

    def row(self,key):return {'context':{'sms':{'connection_fingerprint':key}}}

    def test_session_unchanged_ticket_transport_uses_operator_service_transport_uses_admin(self):
        key=self.connect();row=self.row(key)
        ticket=connection.ticket_transport(self.api,row)
        self.assertEqual(ticket.headers,{'Authorization':'Basic operator','Accept':'application/json','Content-Type':'application/json','User-Agent':'SkillRouter/reviewed-sms'})
        service=connection.service_transport(self.api,row,lambda:None)
        self.assertEqual(service.headers['Authorization'],'Basic service')
        self.assertEqual(self.api.headers,{'Cookie':'original'});self.assertEqual(self.api.session_hash,'original')
        self.assertNotIn('synthetic-token',key)
        with self.assertRaises(ReviewUnavailable):service._request('PUT','/api/v2/tickets/5123456.json')
        with self.assertRaises(ReviewUnavailable):service._request('GET','/api/v2/tickets/5123456.json')

    def test_wrong_operator_blocks_before_loading_credentials_or_making_requests(self):
        self.api.actor_metadata['id']=41
        with self.assertRaises(ReviewUnavailable):self.connect()
        self.assertFalse(self.reads)

    def test_fresh_pinned_identical_operator_token_reuses_verified_identity_only(self):
        self.api.operator_binding={'operator_id':42}
        self.api.headers={'Authorization':'Basic operator'}
        self.connect()
        self.assertEqual(len(self.reads),1,'Only the independent service identity needs another read')
        self.assertEqual(self.reads[0].headers['Authorization'],'Basic service')
        self.api.headers={'Authorization':'Basic other'};self.reads.clear()
        self.connect()
        self.assertEqual(len(self.reads),2,'Different credentials still require independent operator verification')

    def test_failed_recheck_discards_the_previous_connection(self):
        old=self.connect();self.service['active']=False
        with self.assertRaises(ReviewUnavailable):self.connect()
        self.assertFalse(hasattr(self.api,'_sms_connection'))
        with self.assertRaises(ReviewUnavailable):connection.ticket_transport(self.api,self.row(old))

    def test_inactive_suspended_wrong_id_or_role_blocks_without_writes(self):
        for target,field,value in [('operator','id',41),('operator','role','admin'),('operator','active',False),
                                   ('operator','suspended',True),('operator','email','other@example.invalid'),
                                   ('service','id',98),('service','role','agent'),('service','active',False),('service','suspended',True)]:
            original=copy.deepcopy(getattr(self,target));getattr(self,target)[field]=value
            with self.subTest(target=target,field=field),self.assertRaises(ReviewUnavailable):self.connect()
            setattr(self,target,original)

    def test_credentials_rotation_and_changed_binding_invalidate_both_transports(self):
        old=self.connect();self.token='rotated-key';self.connect()
        with self.assertRaises(ReviewUnavailable):connection.ticket_transport(self.api,self.row(old))
        with self.assertRaises(ReviewUnavailable):connection.service_transport(self.api,self.row(old),lambda:None)

    def test_recovery_reconnects_read_only_with_current_operator_and_exact_binding(self):
        key=self.connect();del self.api._sms_connection
        result=connection.service_transport(self.api,self.row(key),lambda:{'api_connection':self.binding})
        self.assertEqual(result.headers['Authorization'],'Basic service');self.assertEqual(len(self.reads),4)
        del self.api._sms_connection
        with self.assertRaises(ReviewUnavailable):connection.service_transport(self.api,self.row(key),lambda:None)

    def test_binding_requires_explicit_positive_ids_and_no_implicit_activation(self):
        for value in (None,{}, {'operator_id':42}, {'operator_id':True,'service_actor_id':99},
                      {'operator_id':42,'service_actor_id':0},{**self.binding,'extra':1}):
            with self.subTest(value=value),self.assertRaises(ValueError):connection.validate(value)
        row={'context':{'sms':{}}}
        self.assertIs(connection.ticket_transport(self.api,row),self.api)
        self.assertIs(connection.service_transport(self.api,row,lambda:None),self.api)
        self.assertFalse(self.reads)


if __name__=='__main__':unittest.main()
