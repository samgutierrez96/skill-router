"""Approved, note-only Zendesk transport and durable action receipts.

Router-owned transport, not workflow policy. No AI calls, public comments,
recipient edits, status changes, connector-cache patches or ambiguous-write retries.
See Zendesk Tickets API: safe_update / updated_stamp and audit metadata.
"""
import hashlib
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import sqlite3
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime

from zendesk_review import ticket_id, ReviewUnavailable, ReviewSignInRequired
from zendesk_transport import api_credentials, open_response, RateLimited, WriteApprovalExpired

HOST = 'https://opendoor.zendesk.com'


class NoteConflict(ReviewUnavailable):
    code = 'note_conflict'


class NoteUnconfirmed(ReviewUnavailable):
    code = 'note_unconfirmed'


def note_body(value):
    if not isinstance(value, str):
        raise ReviewUnavailable('The internal note must be plain text.')
    value = value.replace('\r\n', '\n')
    if not value.strip() or len(value) > 12000 or '\x00' in value or value.lstrip().startswith('```'):
        raise ReviewUnavailable('Review a nonempty internal note of at most 12,000 characters, without copy-box fences.')
    return value


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def user_records(api, user_ids):
    """User records by id, for the read-only identity check.

    Zendesk's bulk read omits deactivated records, which is exactly the merged
    duplicate that still owns an already-posted comment, so any requested id
    missing from it is read individually. A failed bulk read returns nothing and
    performs no per-record reads; the caller then keeps its strict rule.
    """
    values = [value for value in dict.fromkeys(user_ids) if type(value) is int and value > 0][:100]
    if not values:
        return []
    try:
        data = api._request('GET', '/api/v2/users/show_many.json?ids=' + ','.join(str(value) for value in values))
    except ReviewUnavailable:
        return []
    if not isinstance(data, dict):
        return []
    found = {user['id']: user for user in (data.get('users') or [])
        if isinstance(user, dict) and type(user.get('id')) is int}
    for value in [value for value in values if value not in found][:20]:
        try:
            user = api._request('GET', f'/api/v2/users/{value}.json').get('user')
        except ReviewUnavailable:
            continue
        if isinstance(user, dict) and user.get('id') == value:
            found[value] = user
    return list(found.values())


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # Never forward the local session to a redirect destination.


class NoteAPI:
    """One authentication snapshot for one read/review/submit operation."""
    def __init__(self):
        credentials = api_credentials()
        if credentials:
            headers, self.session_hash = credentials
            self.headers = {**headers, 'Accept':'application/json', 'Content-Type':'application/json',
                            'User-Agent':'SkillRouter/reviewed-ticket-action'}
            self.opener = urllib.request.build_opener(NoRedirect())
            self.operator_binding = getattr(credentials, 'operator_binding', None)
            if self.operator_binding:
                from zendesk_operator import check_actor
                actor = NoteAPI._request(self, 'GET', '/api/v2/users/me.json').get('user', {})
                check_actor(actor, self.operator_binding)
                self.actor_metadata = actor
            return
        try:
            config_path = Path(os.environ.get('SKILL_ROUTER_MCP_CONFIG', Path.home()/'.cursor/mcp.json'))
            config = json.loads(config_path.read_text())['mcpServers']['zendesk']
            path = Path(config['env']['ZENDESK_AUTH_FILE']).expanduser()
            raw = path.read_bytes()
            auth = json.loads(raw)
            cookies, csrf = auth['cookies'], auth['csrf_token']
            if not isinstance(cookies, dict) or not cookies or not isinstance(csrf, str) or not csrf:
                raise ValueError()
            if any(not isinstance(k, str) or not isinstance(v, str) or re.search(r'[\r\n;=]', k)
                   or re.search(r'[\r\n;]', v) for k,v in cookies.items()) or '\n' in csrf or '\r' in csrf:
                raise ValueError()
            self.session_hash = hashlib.sha256(raw).hexdigest()
            self.headers = {'Cookie':'; '.join(f'{k}={v}' for k,v in cookies.items()),
                'X-CSRF-Token':csrf, 'Accept':'application/json', 'Content-Type':'application/json',
                'Origin':HOST, 'Referer':HOST+'/agent/', 'User-Agent':'SkillRouter/approved-private-note'}
            self.opener = urllib.request.build_opener(NoRedirect())
        except (OSError, ValueError, KeyError, TypeError):
            raise ReviewSignInRequired('The configured Zendesk session is unavailable. Reconnect Zendesk, then review the note again.') from None

    def _request(self, method, path, payload=None):
        get_path = re.fullmatch(r'/api/v2/(?:custom_statuses\.json|(?:tickets|users)/show_many\.json\?ids=[1-9][0-9]*(?:,[1-9][0-9]*){0,99}|users/(?:me|[1-9][0-9]*)\.json|tickets/[1-9][0-9]*(?:\.json|/comments\.json\?sort_order=desc&per_page=20|/audits\.json\?sort_order=desc&per_page=100&page=[12]))', path)
        if getattr(self, 'operator_binding', None):
            view = self.operator_binding['view_id']
            get_path = get_path or re.fullmatch(rf'/api/v2/views/{view}/tickets\.json\?per_page=20&page=(?:[1-9]|[1-9][0-9]|100)', path)
            get_path = get_path or re.fullmatch(r'/api/v2/tickets/[1-9][0-9]*/comments\.json\?sort_order=asc&per_page=100&page=1', path)
        if method == 'GET' and get_path and payload is None:
            raw = None
        elif method == 'PUT' and re.fullmatch(r'/api/v2/tickets/[1-9][0-9]*\.json', path):
            value = payload.get('ticket', {}) if isinstance(payload, dict) else {}
            if (set(payload) != {'ticket'} or set(value) != {'comment','safe_update','updated_stamp','metadata'}
                    or value['safe_update'] is not True or value['comment'].get('public') is not False
                    or set(value['comment']) != {'body','public','author_id'}
                    or set(value['metadata']) != {'skill_router_note_action'}):
                raise ReviewUnavailable('Only a collision-protected private note is supported.')
            raw = json.dumps(payload).encode()
        else:
            raise ReviewUnavailable('That Zendesk operation is not supported by internal-note submission.')
        request = urllib.request.Request(HOST+path, data=raw, headers=self.headers, method=method)
        try:
            return open_response(self, request)
        except urllib.error.HTTPError as exc:
            if exc.code in {401,403}:
                raise ReviewSignInRequired('Zendesk requires sign-in or does not permit this action. No retry was made.') from None
            if method == 'GET' and getattr(self, 'draft_read', False) is True:
                raise ReviewUnavailable(f'Zendesk could not complete the ticket read (HTTP {exc.code}). Check the ticket in Zendesk.') from None
            if exc.code == 409:
                raise NoteConflict('The ticket changed. Review its latest state before posting a new note.') from None
            # Do not infer that an HTTP failure proves a write did not happen.
            raise ReviewUnavailable('Zendesk did not return a confirmed result. Verify the note before trying anything else.') from None
        except ReviewUnavailable:
            raise
        except (OSError, ValueError):
            raise ReviewUnavailable('Zendesk disconnected or returned an unreadable result. Verify before retrying.') from None

    def context(self, number):
        number = ticket_id(number)
        # A pinned API constructor already verified this exact session. Reuse
        # that per-operation result, never a cross-request identity cache.
        actor = getattr(self, 'actor_metadata', None)
        if actor is None:
            actor = self._request('GET','/api/v2/users/me.json').get('user', {})
        ticket = self._request('GET',f'/api/v2/tickets/{number}.json').get('ticket', {})
        if (not isinstance(actor, dict) or actor.get('role') not in {'agent','admin'}
                or actor.get('active') is not True or actor.get('suspended') is True
                or type(actor.get('id')) is not int or actor['id'] <= 0 or not actor.get('email')):
            raise ReviewUnavailable('The signed-in Zendesk agent could not be verified.')
        if not isinstance(ticket, dict) or str(ticket.get('id')) != number or ticket.get('status') in {'closed','deleted'}:
            raise NoteConflict('This ticket is unavailable or closed. Open it in Zendesk to review the next step.')
        stamp = ticket.get('updated_at')
        try:
            parsed = datetime.fromisoformat(stamp.replace('Z','+00:00'))
            if parsed.tzinfo is None:
                raise ValueError()
        except (ValueError, TypeError, AttributeError):
            raise ReviewUnavailable('Zendesk did not provide a usable ticket update timestamp.') from None
        requester_id = ticket.get('requester_id')
        if not isinstance(requester_id, int) or isinstance(requester_id, bool) or requester_id <= 0:
            raise ReviewUnavailable('The ticket requester could not be verified.')
        requester = self._request('GET',f'/api/v2/users/{requester_id}.json').get('user', {})
        if not isinstance(requester, dict) or requester.get('id') != requester_id:
            raise ReviewUnavailable('Zendesk returned a different requester. Nothing was submitted.')
        actor = {key:actor.get(key) for key in ('id','name','email','role')}
        requester = {key:requester.get(key) for key in ('id','name','email')}
        state = {key:ticket.get(key) for key in ('id','updated_at','status','requester_id',
            'email_cc_ids','follower_ids','collaborator_ids','assignee_id','group_id','subject')}
        return {'ticket_id':number, 'subject':ticket.get('subject') or 'Subject unavailable',
            'ticket_status':ticket.get('status'), 'stamp':stamp, 'actor':actor, 'requester':requester,
            'fingerprint':digest({'ticket':state,'actor':actor,'requester':requester})}

    def put_note(self, row):
        return self._request('PUT',f"/api/v2/tickets/{row['ticket_id']}.json", {'ticket':{
            'comment':{'body':row['body'],'public':False,'author_id':row['context']['actor']['id']},
            'safe_update':True,'updated_stamp':row['context']['stamp'],
            'metadata':{'skill_router_note_action':row['id']}}})

    def audits(self, number):
        # Two bounded pages; never follow a URL supplied in a response.
        rows = []
        for page in (1,2):
            data = self._request('GET',f'/api/v2/tickets/{ticket_id(number)}/audits.json?sort_order=desc&per_page=100&page={page}')
            audits = data.get('audits')
            if not isinstance(audits, list):
                raise ReviewUnavailable('Ticket audit readback is unavailable. The note remains unconfirmed.')
            rows.extend(audits)
            if not data.get('next_page'):
                break
        return rows


class DraftReadAPI(NoteAPI):
    """Only ticket preview and fresh drafting access checks opt into read recovery."""
    draft_read = True

    def _request(self, method, path, payload=None):
        if method != 'GET' or payload is not None:
            raise ReviewUnavailable('Draft verification is read-only.')
        return super()._request(method, path)


class NoteActions:
    def __init__(self, path, api_factory=NoteAPI):
        self.path, self.api_factory = Path(path), api_factory

    @contextmanager
    def _connect(self):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        # This journal contains private note text and is never a publication file.
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR | getattr(os, 'O_NOFOLLOW', 0), 0o600); os.close(fd)
        os.chmod(self.path, 0o600)
        db = sqlite3.connect(str(self.path), timeout=3)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA synchronous=FULL')
        db.execute('CREATE TABLE IF NOT EXISTS actions (id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, body_hash TEXT NOT NULL, state TEXT NOT NULL, created REAL NOT NULL, data TEXT NOT NULL)')
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def _public(row):
        return {'status':'finished', 'approval_id':row['id'], 'ticket_id':row['ticket_id'],
            'state':row['state'], 'body':row['body'], 'context':row['context'],
            'expires_at':row['created']+300, 'audit_id':row.get('audit_id'),
            'comment_id':row.get('comment_id'), 'url':HOST+'/agent/tickets/'+row['ticket_id'],
            'public':False, 'status_change_requested':False,
            **({key:row[key] for key in ('blocker','retry_after') if key in row})}

    def _save(self, db, row):
        db.execute('UPDATE actions SET state=?,data=? WHERE id=?', (row['state'],json.dumps(row),row['id']))

    def prepare(self, number, body):
        number, body = ticket_id(number), note_body(body)
        api = self.api_factory()
        context = api.context(number)
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            existing = db.execute("SELECT data FROM actions WHERE ticket_id=? AND (state IN ('checking','submitting','unconfirmed') OR (body_hash=? AND state='confirmed')) ORDER BY created DESC LIMIT 1", (number,digest(body))).fetchone()
            if existing:
                row = json.loads(existing['data'])
                if row['state'] != 'confirmed':
                    raise NoteUnconfirmed('A previous note for this ticket needs verification. No new approval was created.')
                return self._public(row)
            row = {'id':uuid.uuid4().hex,'ticket_id':number,'body':body,'body_hash':digest(body),
                'state':'ready','created':time.time(),'context':context,'session_hash':api.session_hash}
            db.execute('INSERT INTO actions VALUES (?,?,?,?,?,?)', (row['id'],number,row['body_hash'],'ready',row['created'],json.dumps(row)))
        return self._public(row)

    def _load(self, db, ident, number):
        if not isinstance(ident, str) or not re.fullmatch('[a-f0-9]{32}', ident):
            raise ReviewUnavailable('Reopen the internal-note review before continuing.')
        value = db.execute('SELECT data FROM actions WHERE id=? AND ticket_id=?',(ident,ticket_id(number))).fetchone()
        if not value:
            raise ReviewUnavailable('This note approval belongs to another ticket or is unavailable.')
        return json.loads(value['data'])

    def _state(self, row, state, **extra):
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            current = self._load(db,row['id'],row['ticket_id'])
            if current['state'] == 'confirmed':
                return self._public(current)  # A later timeout can never erase a verified receipt.
            row.update(state=state, **extra)
            self._save(db,row)
        return self._public(row)

    def submit(self, ident, number, body):
        body = note_body(body)
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = self._load(db,ident,number)
            if row['body'] != body:
                raise NoteConflict('The draft changed after review. Review the edited internal note again.')
            if row['state'] != 'ready':
                return self._public(row)  # Never replay checking/unknown/confirmed actions.
            confirmed = db.execute("SELECT data FROM actions WHERE ticket_id=? AND body_hash=? AND state='confirmed' LIMIT 1",(number,row['body_hash'])).fetchone()
            if confirmed:
                return self._public(json.loads(confirmed['data']))
            if time.time()-row['created'] > 300:
                row['state']='stale'; self._save(db,row)
            else:
                other = db.execute("SELECT id FROM actions WHERE ticket_id=? AND id<>? AND state IN ('checking','submitting','unconfirmed')",(number,ident)).fetchone()
                if other:
                    raise NoteUnconfirmed('Another note needs verification before a new one can be submitted.')
                row['state']='checking'; self._save(db,row)
        if row['state']=='stale':
            return self._public(row)
        try:
            api = self.api_factory()
            latest = api.context(number)
            if api.session_hash != row['session_hash'] or latest['fingerprint'] != row['context']['fingerprint']:
                return self._state(row,'stale')
        except RateLimited as exc:
            return self._state(row,'stale',blocker=str(exc),retry_after=exc.retry_after)
        except Exception:
            # No write was attempted. Consume approval so fresh evidence is needed.
            return self._state(row,'stale')
        self._state(row,'submitting')  # Durable intent committed BEFORE network I/O.
        api.write_not_after = row['created']+300
        try:
            result = api.put_note(row)
        except RateLimited as exc:
            return self._state(row,'stale',blocker=str(exc),retry_after=exc.retry_after)
        except WriteApprovalExpired as exc:
            return self._state(row,'stale',blocker=str(exc))
        except NoteConflict:
            return self._state(row,'stale')
        except Exception:
            return self._state(row,'unconfirmed')
        try:
            audit = result.get('audit')
            if self._match(row,audit):
                # Independently read back the audit; a success sentence is not proof.
                return self._verify(row,api)
            return self._state(row,'unconfirmed')
        except NoteConflict:
            return self._state(row,'stale')  # Known collision rejection, no automatic retry.
        except Exception:
            return self._state(row,'unconfirmed')

    @staticmethod
    def _match(row, audit):
        if (not isinstance(audit,dict) or type(audit.get('id')) is not int or audit['id'] <= 0
                or str(audit.get('ticket_id')) != row['ticket_id']
                or audit.get('author_id') != row['context']['actor']['id']
                or not isinstance(audit.get('metadata'),dict)
                or not isinstance(audit['metadata'].get('custom'),dict)
                or audit['metadata']['custom'].get('skill_router_note_action') != row['id']
                or not isinstance(audit.get('events'),list)):
            return None
        for event in audit.get('events',[]):
            if isinstance(event,dict) and event.get('type') == 'Comment' and event.get('public') is False and event.get('body') == row['body'] and type(event.get('id')) is int and event['id'] > 0:
                return event['id']
        return None

    def _verify(self, row, api):
        for audit in api.audits(row['ticket_id']):
            comment = self._match(row,audit)
            if comment:
                return self._state(row,'confirmed',audit_id=audit.get('id'),comment_id=comment)
        return self._state(row,'unconfirmed')

    def verify(self, ident, number):
        with self._connect() as db:
            row = self._load(db,ident,number)
        if row['state'] not in {'checking','submitting','unconfirmed'}:
            return self._public(row)
        try:
            api = self.api_factory()
            actor = getattr(api, 'actor_metadata', None)
            if actor is None:
                actor = api._request('GET','/api/v2/users/me.json').get('user',{})
            if actor.get('id') != row['context']['actor']['id']:
                raise ReviewUnavailable('The signed-in agent changed. Verify this action in Zendesk.')
            return self._verify(row,api)
        except Exception:
            return self._state(row,'unconfirmed')

    def receipts(self, number):
        with self._connect() as db:
            rows = db.execute('SELECT data FROM actions WHERE ticket_id=? ORDER BY created DESC LIMIT 20',(ticket_id(number),)).fetchall()
        return {'status':'finished','actions':[self._public(json.loads(row['data'])) for row in rows if json.loads(row['data']).get('kind')!='submission-v1']}
