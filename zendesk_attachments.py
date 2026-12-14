"""Local, short-lived attachment staging. Never posts to Zendesk on selection."""
import base64
import binascii
from contextlib import contextmanager
import hashlib
import json
import re
import time
import uuid
from urllib.parse import urlsplit

from zendesk_review import ReviewUnavailable, ticket_id

MAX_FILE = 10 * 1024 * 1024
MAX_TOTAL = 20 * 1024 * 1024
MAX_FILES = 5
TTL = 3600
TYPES = {'.pdf':'application/pdf', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
         '.txt':'text/plain', '.csv':'text/csv',
         '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}


def text_link(value):
    """Accept only account-hosted attachment links, never arbitrary destinations."""
    if (not isinstance(value, str) or not 1 <= len(value) <= 1000
        or any(c.isspace() or ord(c) < 32 for c in value) or any(c in value for c in ('\\', '{', '}', '<', '>'))):
        raise ReviewUnavailable('A safe Zendesk file link could not be verified. No text was sent.')
    parsed = urlsplit(value)
    if (parsed.scheme != 'https' or parsed.netloc != 'opendoor.zendesk.com'
        or not parsed.path.startswith('/attachments/') or parsed.fragment):
        raise ReviewUnavailable('A safe Zendesk file link could not be verified. No text was sent.')
    return value


def text_body(body, uploads):
    value = body + '\n\n' + '\n'.join(text_link(item['content_url']) for item in uploads)
    if len(value) > 1600:
        raise ReviewUnavailable('The text and file links exceed 1,600 characters. Shorten the reply or remove files, then review again.')
    return value


def ids(value):
    if (not isinstance(value, list) or len(value) > MAX_FILES or
        any(not isinstance(v, str) or not re.fullmatch('[a-f0-9]{32}', v) for v in value) or
        len(set(value)) != len(value)):
        raise ReviewUnavailable('Choose up to five distinct attachments.')
    return value


class AttachmentStore:
    def __init__(self, actions):
        self.actions = actions

    @contextmanager
    def connect(self):
        with self.actions._connect() as db:
            db.execute('PRAGMA secure_delete=ON')
            db.execute('CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, session_hash TEXT NOT NULL, created REAL NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, content_type TEXT NOT NULL, data BLOB NOT NULL, action_id TEXT)')
            db.execute('CREATE TABLE IF NOT EXISTS text_attachment_uploads (attachment_id TEXT PRIMARY KEY, state TEXT NOT NULL, context_hash TEXT NOT NULL, data TEXT)')
            db.execute('DELETE FROM attachments WHERE created < ?', (time.time()-TTL,))
            db.execute('DELETE FROM text_attachment_uploads WHERE attachment_id NOT IN (SELECT id FROM attachments)')
            db.commit()
            yield db

    def stage(self, number, name, encoded):
        number = ticket_id(number)
        if (not isinstance(name, str) or not 1 <= len(name) <= 180 or name in {'.','..'} or
            any(c in name for c in '/\\') or any(ord(c) < 32 or ord(c) == 127 for c in name)):
            raise ReviewUnavailable('Choose a file with a plain filename, without folders or control characters.')
        ext = '.' + name.rsplit('.', 1)[-1].lower()
        if ext not in TYPES:
            raise ReviewUnavailable('Supported files: PDF, PNG, JPG, DOCX, XLSX, TXT and CSV.')
        if not isinstance(encoded, str) or len(encoded) > (MAX_FILE+2)//3*4:
            raise ReviewUnavailable('Each attachment must be at most 10 MiB.')
        try:
            data = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error):
            raise ReviewUnavailable('The selected file could not be read.') from None
        if not 0 < len(data) <= MAX_FILE:
            raise ReviewUnavailable('Choose a nonempty file of at most 10 MiB.')
        api = self.actions.api_factory()
        context = api.context(number)
        if not (context['email']['allowed'] or context.get('sms', {}).get('allowed')):
            raise ReviewUnavailable('Attachments require a verified customer email or text reply.')
        item = dict(id=uuid.uuid4().hex, name=name, size=len(data), sha256=hashlib.sha256(data).hexdigest(), content_type=TYPES[ext])
        with self.connect() as db:
            # Bounded private staging even if a client never removes its files.
            count, size = db.execute('SELECT count(*), coalesce(sum(size),0) FROM attachments').fetchone()
            if count >= 25 or size+len(data) > 100*1024*1024:
                raise ReviewUnavailable('Local attachment storage is full. Remove unused files or wait one hour.')
            db.execute('INSERT INTO attachments VALUES (?,?,?,?,?,?,?,?,?,NULL)',
                (item['id'], number, api.session_hash, time.time(), name, len(data), item['sha256'], TYPES[ext], data))
        return {'status':'finished', 'ticket_id':number, 'attachment':item}

    def remove(self, number, ident):
        ids([ident]); number = ticket_id(number)
        api = self.actions.api_factory()
        with self.connect() as db:
            db.execute('DELETE FROM attachments WHERE id=? AND ticket_id=? AND session_hash=? AND action_id IS NULL', (ident, number, api.session_hash))
            db.execute('DELETE FROM text_attachment_uploads WHERE attachment_id NOT IN (SELECT id FROM attachments)')
        return {'status':'finished', 'ticket_id':number}

    def text_uploads(self, db, records, context):
        result = []
        for item in records:
            row = db.execute('SELECT * FROM text_attachment_uploads WHERE attachment_id=?', (item['id'],)).fetchone()
            if not row or row['state'] != 'uploaded':
                raise ReviewUnavailable('Upload the selected files for text review first. No text was sent.')
            if row['context_hash'] != context['fingerprint']:
                raise ReviewUnavailable('The ticket or text recipient changed after file upload. Remove the files and review the current conversation.')
            upload = json.loads(row['data'])
            text_link(upload.get('content_url'))
            result.append(upload)
        return result

    def upload_for_text(self, number, selected):
        """Explicit upload only, with durable no-retry claims. Never posts a comment."""
        number = ticket_id(number)
        if not ids(selected):
            raise ReviewUnavailable('Choose at least one file for the text reply.')
        api = self.actions.api_factory()
        context = api.context(number)
        if not context.get('sms', {}).get('allowed') or context['ticket_status'] in {'solved', 'closed'}:
            raise ReviewUnavailable('A current, verified text conversation is required. No files were uploaded or text sent.')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute("SELECT id FROM actions WHERE ticket_id=? AND state IN ('checking','submitting','unconfirmed')", (number,)).fetchone():
                raise ReviewUnavailable('Verify the saved submission before uploading more files. No text was sent.')
            records = self.records(db, number, selected, api.session_hash)
            pending = []
            for item in records:
                old = db.execute('SELECT * FROM text_attachment_uploads WHERE attachment_id=?', (item['id'],)).fetchone()
                if old:
                    if old['state'] != 'uploaded' or old['context_hash'] != context['fingerprint']:
                        raise ReviewUnavailable('An earlier file upload is unconfirmed or the conversation changed. No automatic retry was made. Remove the file before adding it again.')
                else:
                    pending.append(item)
                    db.execute('INSERT INTO text_attachment_uploads VALUES (?,?,?,NULL)', (item['id'], 'uploading', context['fingerprint']))
        # Every claim is committed before any network write, including a failed
        # or interrupted first upload. Reopening/retrying cannot replay it.
        for item in pending:
            try:
                upload = api.upload_attachment(item)
                text_link(upload.get('content_url'))
                with self.connect() as db:
                    db.execute("UPDATE text_attachment_uploads SET state='uploaded', data=? WHERE attachment_id=? AND state='uploading'", (json.dumps(upload), item['id']))
            except Exception:
                raise ReviewUnavailable('File upload could not be confirmed. No text was sent and no automatic retry was made. Check Zendesk before removing and adding the file again.') from None
        with self.connect() as db:
            records = self.records(db, number, selected, api.session_hash)
            uploads = self.text_uploads(db, records, context)
        return {'status':'finished', 'ticket_id':number,
                'attachments':[{**metadata([item])[0], 'content_url':upload['content_url']} for item, upload in zip(records, uploads)]}

    def records(self, db, number, selected, session_hash, action_id=None):
        result = []
        for ident in ids(selected):
            row = db.execute('SELECT * FROM attachments WHERE id=? AND ticket_id=? AND session_hash=?', (ident, number, session_hash)).fetchone()
            if not row or row['created'] < time.time()-TTL or row['action_id'] not in (None, action_id):
                raise ReviewUnavailable('An attachment expired, was removed, or belongs to another ticket, account or send. Add it again and review.')
            if hashlib.sha256(row['data']).hexdigest() != row['sha256']:
                raise ReviewUnavailable('An attachment changed. Add it again and review.')
            result.append(dict(row))
        if sum(v['size'] for v in result) > MAX_TOTAL:
            raise ReviewUnavailable('Attachments must total at most 20 MiB.')
        return result


def metadata(records):
    return [{k:v[k] for k in ('id','name','size','sha256','content_type')} for v in records]
