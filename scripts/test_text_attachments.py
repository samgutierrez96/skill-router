"""Synthetic text-file uploads and receipts. No live network or customer data."""
import base64
import json
from pathlib import Path
import tempfile
from unittest.mock import patch
import unittest

import zendesk_attachments as files
import zendesk_sms as sms
import zendesk_submit as submit
from test_zendesk_attachments import AttachmentAPI
from test_zendesk_sms import SmsAPI
from test_zendesk_submit import selection


class TextAPI(AttachmentAPI, SmsAPI):
    def upload_attachment(self, item):
        value = super().upload_attachment(item)
        return {**value, 'content_url':f"https://opendoor.zendesk.com/attachments/token/synthetic-{value['id']}/?name=synthetic.txt"}

    def put_submission(self, row):
        value = super().put_submission(row)
        for item, upload in zip(self.comments[0]['attachments'], row.get('uploads', [])):
            item['content_url'] = upload['content_url']
        return value


class TextAttachmentTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        self.api = TextAPI()
        self.actions = submit.TicketActions(Path(folder.name)/'actions.sqlite3', lambda:self.api)
        self.store = files.AttachmentStore(self.actions)

    def stage(self):
        return self.store.stage('5123456', 'synthetic.txt', base64.b64encode(b'Synthetic file only.').decode())['attachment']

    def chosen(self, items):
        value = selection('sms_reply', status='unchanged')
        value['body'] = 'Here is the requested document.'
        value['attachment_ids'] = [item['id'] for item in items]
        return value

    def test_text_files_require_explicit_upload_then_exact_review_and_one_send(self):
        item = self.stage()
        chosen = self.chosen([item])
        self.assertEqual(self.api.uploaded, [])
        with self.assertRaisesRegex(submit.ReviewUnavailable, 'Upload the selected files'):
            self.actions.prepare('5123456', chosen)
        result = self.store.upload_for_text('5123456', [item['id']])
        link = result['attachments'][0]['content_url']
        self.assertEqual(len(self.api.uploaded), 1)
        self.assertEqual(self.api.writes, [])
        self.assertNotIn('token', result['attachments'][0])
        self.assertNotIn('data', result['attachments'][0])
        self.assertEqual(self.store.upload_for_text('5123456', [item['id']]), result)
        self.assertEqual(len(self.api.uploaded), 1, 'A repeat click must reuse the verified upload')
        ready = self.actions.prepare('5123456', chosen)
        self.assertEqual(ready['body'], chosen['body']+'\n\n'+link)
        self.assertEqual(ready['selection']['body'], chosen['body'], 'The original draft is preserved')
        self.assertEqual(ready['plan']['text_file_links'], [link])
        self.assertEqual(len(self.api.writes), 0)
        sent = self.actions.submit(ready['approval_id'], '5123456', chosen)
        self.assertEqual(sent['state'], 'confirmed')
        self.assertEqual(sent['delivery_state'], 'sms_notification_recorded')
        self.assertEqual(self.api.saved[0]['events'][0]['body'], ready['body'])
        self.assertEqual(len(self.api.uploaded), 1, 'Send must not upload a second time')
        self.actions.submit(ready['approval_id'], '5123456', chosen)
        self.assertEqual(len(self.api.writes), 1)
        replay = {key:value for key, value in chosen.items() if key != 'attachment_ids'}
        with self.assertRaisesRegex(submit.ReviewUnavailable, 'already confirmed'):
            self.actions.prepare('5123456', replay)

    def test_webhook_gets_exact_reviewed_text_and_links_without_new_provider_fields(self):
        self.api.sms.update(route='opendoor_webhook', customer_uuid='12345678-1234-1234-1234-123456789abc')
        self.api.ticket.update(ticket_form_id=sms.SUPPORT_FORM, tags=['sms'])
        item = self.stage(); chosen = self.chosen([item]); chosen['sms_provider'] = 'opendoor_webhook'
        self.store.upload_for_text('5123456', [item['id']])
        ready = self.actions.prepare('5123456', chosen)
        with patch.object(sms, 'create_rule', return_value=90) as create, patch.object(sms, 'disable_rule', return_value=True), patch.object(sms, 'dispatch_receipt', return_value={'delivery_state':'sms_webhook_accepted'}):
            result = self.actions.submit(ready['approval_id'], '5123456', chosen)
        self.assertEqual(result['state'], 'confirmed')
        row = self.api.writes[0]
        self.assertEqual(sms.webhook_payload(row)['message'], ready['body'])
        self.assertEqual(len(self.api.uploaded), 1)
        self.assertTrue(create.called)

    def test_unknown_upload_outcome_never_retries_or_sends(self):
        item = self.stage(); self.api.upload_failure = True
        for _ in range(2):
            with self.assertRaises(submit.ReviewUnavailable):
                self.store.upload_for_text('5123456', [item['id']])
        self.assertEqual(len(self.api.uploaded), 1)
        self.assertEqual(self.api.writes, [])
        with self.assertRaises(submit.ReviewUnavailable):
            self.actions.prepare('5123456', self.chosen([item]))

    def test_recipient_session_ticket_and_uploaded_link_changes_block_before_send(self):
        for change in ('recipient', 'session', 'ticket', 'link'):
            with self.subTest(change=change):
                self.setUp()
                item = self.stage(); chosen = self.chosen([item])
                self.store.upload_for_text('5123456', [item['id']])
                ready = self.actions.prepare('5123456', chosen)
                if change == 'recipient': self.api.sms['to'] = '+12025550110'
                elif change == 'session': self.api.session_hash = 'different-session'
                elif change == 'ticket': self.api.ticket['updated_at'] = '2026-12-10T18:00:00Z'
                else:
                    with self.store.connect() as db:
                        row = db.execute('SELECT data FROM text_attachment_uploads').fetchone()
                        value = json.loads(row['data']); value['content_url'] += '&different=1'
                        db.execute('UPDATE text_attachment_uploads SET data=?', (json.dumps(value),))
                self.assertEqual(self.actions.submit(ready['approval_id'], '5123456', chosen)['state'], 'stale')
                self.assertEqual(self.api.writes, [])

    def test_unsafe_remote_links_are_rejected_and_never_automatically_reuploaded(self):
        for link in ('https://attacker.invalid/attachments/x', 'http://opendoor.zendesk.com/attachments/x',
                     'https://opendoor.zendesk.com.evil.invalid/attachments/x',
                     'https://opendoor.zendesk.com/attachments/{{text}}',
                     'https://opendoor.zendesk.com/attachments/x\nnew-message', None):
            with self.subTest(link=link):
                item = self.stage()
                with patch.object(self.api, 'upload_attachment', return_value={'id':900, 'token':'synthetic', 'name':item['name'], 'size':item['size'], 'content_url':link}) as upload:
                    for _ in range(2):
                        with self.assertRaises(submit.ReviewUnavailable):
                            self.store.upload_for_text('5123456', [item['id']])
                    self.assertEqual(upload.call_count, 1)
        self.assertEqual(self.api.writes, [])

    def test_file_link_length_and_removal_block_review_without_send(self):
        item = self.stage(); chosen = self.chosen([item])
        self.store.upload_for_text('5123456', [item['id']])
        chosen['body'] = 'x'*1590
        with self.assertRaisesRegex(submit.ReviewUnavailable, '1,600'):
            self.actions.prepare('5123456', chosen)
        chosen['body'] = 'A short reply.'
        ready = self.actions.prepare('5123456', chosen)
        self.store.remove('5123456', item['id'])
        self.assertEqual(self.actions.submit(ready['approval_id'], '5123456', chosen)['state'], 'stale')
        self.assertEqual(self.api.writes, [])

    def test_wrong_ticket_expired_changed_or_unverified_files_never_upload(self):
        for change in ('ticket', 'expired', 'bytes', 'route'):
            with self.subTest(change=change):
                self.setUp(); item = self.stage()
                with self.store.connect() as db:
                    if change == 'ticket': db.execute("UPDATE attachments SET ticket_id='5123457'")
                    elif change == 'expired': db.execute('UPDATE attachments SET created=0')
                    elif change == 'bytes': db.execute("UPDATE attachments SET data=x'01'")
                if change == 'route': self.api.sms['allowed'] = False
                with self.assertRaises(submit.ReviewUnavailable):
                    self.store.upload_for_text('5123456', [item['id']])
                self.assertEqual(self.api.uploaded, [])
                self.assertEqual(self.api.writes, [])

    def test_uncertain_message_blocks_file_uploads_and_files_are_private_metadata_only(self):
        item = self.stage()
        with self.actions._connect() as db:
            db.execute('INSERT INTO actions VALUES (?,?,?,?,?,?)', ('a'*32, '5123456', 'synthetic', 'unconfirmed', 1, '{}'))
        with self.assertRaisesRegex(submit.ReviewUnavailable, 'Verify the saved submission'):
            self.store.upload_for_text('5123456', [item['id']])
        self.assertEqual(self.api.uploaded, [])

    def test_comment_without_the_exact_file_url_does_not_confirm_text_send(self):
        item = self.stage(); chosen = self.chosen([item])
        self.store.upload_for_text('5123456', [item['id']])
        ready = self.actions.prepare('5123456', chosen)
        original = self.api.put_submission
        def missing_link(row):
            result = original(row)
            self.api.comments[0]['attachments'][0]['content_url'] = 'https://opendoor.zendesk.com/attachments/wrong'
            return result
        with patch.object(self.api, 'put_submission', side_effect=missing_link):
            self.assertEqual(self.actions.submit(ready['approval_id'], '5123456', chosen)['state'], 'unconfirmed')


if __name__ == '__main__':
    unittest.main()
