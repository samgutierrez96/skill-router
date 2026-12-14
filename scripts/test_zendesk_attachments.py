"""Synthetic attachments only. Network and real ticket writes are forbidden."""
import base64
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import zendesk_submit as submit
import zendesk_attachments as files
from test_zendesk_submit import FakeAPI, selection
from test_support import isolate_app_state


class AttachmentAPI(FakeAPI):
    def __init__(self):
        super().__init__(); self.uploaded=[]; self.comments=[]; self.upload_failure=False

    def upload_attachment(self, item):
        self.uploaded.append(copy.deepcopy(item))
        if self.upload_failure: raise TimeoutError('Synthetic upload failure')
        return {'id':900+len(self.uploaded), 'token':'synthetic-upload-'+str(len(self.uploaded)), 'name':item['name'], 'size':item['size']}

    def put_submission(self, row):
        result=super().put_submission(row)
        self.comments=[{'id':88,'author_id':42,'public':True,'body':row['body'],'attachments':[
            {'id':v['id'],'file_name':v['name'],'size':v['size'],'malware_scan_result':'malware_not_found'} for v in row.get('uploads',[])]}]
        return result

    def _request(self, method, path):
        if '/comments.json' in path:return {'comments':copy.deepcopy(self.comments)}
        return super()._request(method,path)


class AttachmentTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.api=AttachmentAPI();self.actions=submit.TicketActions(Path(temp.name)/'journal.sqlite3',lambda:self.api)
        self.store=files.AttachmentStore(self.actions)

    def stage(self,name='synthetic.txt',data=b'Synthetic attachment only.'):
        return self.store.stage('5123456',name,base64.b64encode(data).decode())['attachment']

    def chosen(self,items):
        chosen=selection('email_reply');chosen['body']="I've attached the requested file."
        chosen['attachment_ids']=[v['id'] for v in items];return chosen

    def test_selection_and_review_are_local_send_once_and_verify_exact_files(self):
        item=self.stage();chosen=self.chosen([item]);ready=self.actions.prepare('5123456',chosen)
        self.assertEqual(self.api.uploaded,[]);self.assertEqual(self.api.writes,[])
        self.assertEqual(ready['plan']['attachments'],[item]);self.assertNotIn('data',json.dumps(ready))
        result=self.actions.submit(ready['approval_id'],'5123456',chosen)
        self.assertEqual(result['state'],'confirmed');self.assertEqual(len(self.api.uploaded),1)
        self.assertNotIn('synthetic-upload',json.dumps(result))
        self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',chosen)['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1);self.assertEqual(len(self.api.uploaded),1)
        with self.store.connect() as db:self.assertEqual(db.execute('SELECT count(*) FROM attachments').fetchone()[0],0)

    def test_attachment_wording_does_not_require_a_new_upload(self):
        for text in ("I've attached a file.", 'I’ve attached a file.', 'Please find attached the file.',
                     'Attached is your document.', 'See the attachment.', 'The document was already sent.'):
            with self.subTest(text=text):
                chosen=selection('email_reply',status='unchanged');chosen['body']=text
                ready=self.actions.prepare('5123456',chosen)
                self.assertEqual(ready['state'],'ready');self.assertEqual(ready['body'],text)
                self.assertFalse(ready['plan'].get('attachments'))
                result=self.actions.submit(ready['approval_id'],'5123456',chosen)
                self.assertEqual(result['state'],'confirmed')
                self.assertEqual(self.api.writes[-1]['body'],text)
                self.assertFalse(self.api.writes[-1].get('uploads'))
        self.assertEqual(self.api.uploaded,[])

    def test_wrong_ticket_account_expired_removed_and_altered_files_block(self):
        for change in ('ticket','session','expired','removed','data'):
            item=self.stage();chosen=self.chosen([item])
            with self.store.connect() as db:
                if change=='ticket':db.execute("UPDATE attachments SET ticket_id='5123457'")
                elif change=='session':db.execute("UPDATE attachments SET session_hash='other'")
                elif change=='expired':db.execute('UPDATE attachments SET created=?',(time.time()-7200,))
                elif change=='removed':db.execute('DELETE FROM attachments')
                else:db.execute("UPDATE attachments SET data=x'01'")
            with self.subTest(change=change),self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',chosen)
        self.assertEqual(self.api.uploaded,[])

    def test_edit_or_remove_after_review_never_uploads(self):
        item=self.stage();chosen=self.chosen([item]);ready=self.actions.prepare('5123456',chosen)
        changed=copy.deepcopy(chosen);changed['attachment_ids']=['a'*32]
        with self.assertRaises(submit.NoteConflict):self.actions.submit(ready['approval_id'],'5123456',changed)
        self.store.remove('5123456',item['id'])
        self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',chosen)['state'],'stale')
        self.assertEqual(self.api.uploaded,[]);self.assertEqual(self.api.writes,[])

    def test_modes_and_file_limits_and_names_fail_closed(self):
        item=self.stage()
        for mode in ('fields_only','internal_note'):
            chosen=selection(mode);chosen['attachment_ids']=[item['id']]
            with self.assertRaises(submit.ReviewUnavailable):submit.choices(chosen)
        for name,data in (('../private.txt',b'x'),('bad\n.txt',b'x'),('bad.exe',b'x'),('empty.txt',b''),('large.txt',b'x'*(files.MAX_FILE+1))):
            with self.subTest(name=name),self.assertRaises(submit.ReviewUnavailable):self.stage(name,data)
        for value in ('not-base64','data:text/plain;base64,eA=='):
            with self.assertRaises(submit.ReviewUnavailable):self.store.stage('5123456','synthetic.txt',value)
        for selected in ([item['id']]*2,['a'*32]*6,'a'*32,['../file']):
            with self.assertRaises(submit.ReviewUnavailable):files.ids(selected)
        with patch.object(files,'MAX_TOTAL',1),self.assertRaises(submit.ReviewUnavailable):self.actions.prepare('5123456',self.chosen([item]))

    def test_unverified_email_never_stages(self):
        self.api.email['allowed']=False
        with self.assertRaises(submit.ReviewUnavailable):self.stage()

    def test_failed_upload_never_posts_or_retries(self):
        item=self.stage();chosen=self.chosen([item]);ready=self.actions.prepare('5123456',chosen)
        self.api.upload_failure=True
        self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',chosen)['state'],'unconfirmed')
        self.actions.submit(ready['approval_id'],'5123456',chosen);self.actions.verify(ready['approval_id'],'5123456')
        self.assertEqual(len(self.api.uploaded),1);self.assertEqual(self.api.writes,[])

    def test_comment_body_without_exact_attachment_readback_never_confirms(self):
        item=self.stage();chosen=self.chosen([item]);ready=self.actions.prepare('5123456',chosen)
        with patch.object(self.actions,'_verify',side_effect=TimeoutError):
            self.assertEqual(self.actions.submit(ready['approval_id'],'5123456',chosen)['state'],'unconfirmed')
        correct=copy.deepcopy(self.api.comments)
        for change in ('missing','extra','name','size','id','malware'):
            self.api.comments=copy.deepcopy(correct);actual=self.api.comments[0]['attachments']
            if change=='missing':actual.clear()
            elif change=='extra':actual.append(copy.deepcopy(actual[0]))
            elif change=='malware':actual[0]['malware_scan_result']='malware_found'
            else:actual[0][{'name':'file_name','size':'size','id':'id'}[change]]='mismatch'
            self.assertEqual(self.actions.verify(ready['approval_id'],'5123456')['state'],'unconfirmed',change)
        self.api.comments=correct
        self.assertEqual(self.actions.verify(ready['approval_id'],'5123456')['state'],'confirmed')
        self.assertEqual(len(self.api.writes),1)

    def test_binary_transport_is_fixed_host_nonredirecting_and_validates_response(self):
        item={**self.stage(), 'data':b'Synthetic attachment only.'}
        api=object.__new__(submit.SubmitAPI);api.headers={'Cookie':'synthetic'}
        class Response:
            headers={}
            status=200
            def __enter__(self):return self
            def __exit__(self,*args):pass
            def read(self,limit):return json.dumps({'upload':{'token':'safe-token','attachment':{'id':99,'file_name':item['name'],'size':item['size']}}}).encode()
        class Opener:
            def open(inner,request,timeout):
                self.assertEqual(request.full_url,submit.HOST+'/api/v2/uploads.json?filename=synthetic.txt')
                self.assertEqual(request.get_method(),'POST');self.assertEqual(request.data,item['data'])
                self.assertEqual(request.get_header('Content-type'),'text/plain');return Response()
        api.opener=Opener();self.assertEqual(api.upload_attachment(item)['id'],99)
        item['size']+=1
        # Response derives size from item, so explicitly reject a malware response.
        with patch.object(Response,'read',return_value=b'{"upload":{"token":"unsafe token"}}'),self.assertRaises(submit.ReviewUnavailable):api.upload_attachment(item)


class AttachmentHTTPTests(unittest.TestCase):
    def setUp(self):isolate_app_state(self)
    def test_stage_and_remove_require_local_origin_and_exact_shape(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start();self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        origin=f'http://127.0.0.1:{httpd.server_port}'
        def request(body,origin_value=origin):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/zendesk-submit',json.dumps(body),headers={'Content-Type':'application/json','Origin':origin_value})
            response=conn.getresponse();code=response.status;response.read();conn.close();return code
        body={'action':'stage_attachment','ticket_id':'5123456','name':'synthetic.txt','data':'eA=='}
        with patch.object(files.AttachmentStore,'stage',return_value={'status':'finished'}) as stage:
            self.assertEqual(request(body),200);stage.reset_mock()
            self.assertEqual(request(body,'https://attacker.invalid'),403)
            self.assertEqual(request({**body,'url':'https://attacker.invalid'}),400);stage.assert_not_called()
        with patch.object(files.AttachmentStore,'remove',return_value={'status':'finished'}) as remove:
            self.assertEqual(request({'action':'remove_attachment','ticket_id':'5123456','attachment_id':'a'*32}),200);remove.assert_called_once()
        body={'action':'upload_text_attachments','ticket_id':'5123456','attachment_ids':['a'*32]}
        with patch.object(files.AttachmentStore,'upload_for_text',return_value={'status':'finished'}) as upload:
            self.assertEqual(request(body,'https://attacker.invalid'),403);upload.assert_not_called()
            self.assertEqual(request({**body,'url':'https://attacker.invalid'}),400);upload.assert_not_called()
            self.assertEqual(request(body),200);upload.assert_called_once_with('5123456',['a'*32])


if __name__=='__main__':unittest.main()
