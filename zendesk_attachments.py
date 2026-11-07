"""Local, short-lived attachment staging. Never posts to Zendesk on selection."""
import base64
import binascii
from contextlib import contextmanager
import hashlib
import re
import time
import uuid

from zendesk_review import ReviewUnavailable, ticket_id

MAX_FILE = 10 * 1024 * 1024
MAX_TOTAL = 20 * 1024 * 1024
MAX_FILES = 5
TTL = 3600
TYPES = {'.pdf':'application/pdf', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
         '.txt':'text/plain', '.csv':'text/csv',
         '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}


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
            db.execute('DELETE FROM attachments WHERE created < ?', (time.time()-TTL,))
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
        if not context['email']['allowed']:
            raise ReviewUnavailable('Attachments require a verified customer email reply.')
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
        return {'status':'finished', 'ticket_id':number}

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
