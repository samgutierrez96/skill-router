"""Reviewed UI merge transport. Workflow matching rules stay in the owning skill.

Uses the existing guarded MCP tools, not another merge API implementation.
Local review tokens bind the selected saved chat, exact direction, note and
operator snapshot. Neither rendering, preview nor recovery submits a merge.
"""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import sqlite3
import time
import uuid

from merge_connector import MergeConnector, MergeConnectionChanged
from reply_intent import reply_intent
from zendesk_review import ReviewUnavailable, ticket_id


def choice(current, source, target, note, version):
    current, source, target = map(ticket_id, (current, source, target))
    if source == target or current not in {source, target}:
        raise ReviewUnavailable('Choose two different tickets, including the currently selected ticket.')
    if not isinstance(note, str) or not note.strip() or len(note) > 8000 or '\x00' in note:
        raise ReviewUnavailable('Enter a private merge reason of 1–8,000 characters.')
    if not isinstance(version, str) or not re.fullmatch(r'[a-f0-9]{20}', version):
        raise ReviewUnavailable('Open the saved ticket before reviewing its merge.')
    return {'ticket_id':current, 'source_ticket_id':source, 'target_ticket_id':target,
            'internal_note':note.strip(), 'context_version':version}


def needs_draft_pair(row):
    """Only unstarted handoffs and recognized pre-model refusals are recoverable."""
    follow=row.get('follow_up') or {}
    result=row.get('result') or {}
    if (row.get('state')!='completed' or follow.get('draft_version')
            or follow.get('submission_id') or follow.get('submission_state') or follow.get('retired_submission_ids')):
        return False
    if (follow.get('state')=='blocked' and not follow.get('note_access_checked')
            and follow.get('message')=='Assigned elsewhere · Viewing only. Reply drafting is unavailable while another agent owns this ticket.'
            and result.get('target_status') in {'new','open','pending','hold','solved'}
            and follow.get('request_id') and (row.get('preview') or {}).get('target',{}).get('requester_id')):
        return True
    if follow.get('automatic_pair'):return False
    if follow.get('state')=='decision':
        return not follow.get('request_id')
    target=row['selection']['target_ticket_id']
    return (follow.get('state')=='blocked' and result.get('target_status')=='solved'
            and follow.get('message')==f'The continuing ticket #{target} is Solved. Reopen that ticket with separate approval before preparing a fresh reply or internal note. Nothing was sent or reopened.')


class MergeActions:
    def __init__(self, path, connector_factory=MergeConnector, validate_context=None):
        self.path, self.connector_factory = Path(path), connector_factory
        self.validate_context = validate_context or (lambda number, version: None)

    @contextmanager
    def _connect(self):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR | getattr(os, 'O_NOFOLLOW', 0), 0o600)
        os.close(fd); self.path.chmod(0o600)
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA synchronous=FULL')
        db.execute('CREATE TABLE IF NOT EXISTS merges (id TEXT PRIMARY KEY, ticket TEXT NOT NULL, '
                   'source TEXT NOT NULL, state TEXT NOT NULL, data TEXT NOT NULL, target TEXT)')
        if 'target' not in {entry[1] for entry in db.execute('PRAGMA table_info(merges)')}:
            db.execute('ALTER TABLE merges ADD COLUMN target TEXT')
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def _save(db, row):
        prior=db.execute('SELECT data FROM merges WHERE id=?',(row['id'],)).fetchone()
        row['revision']=max(row.get('revision',0),json.loads(prior[0]).get('revision',0) if prior else 0)+1
        db.execute('INSERT OR REPLACE INTO merges (id,ticket,source,state,data,target) VALUES (?, ?, ?, ?, ?, ?)',
                   (row['id'], row['selection']['ticket_id'], row['selection']['source_ticket_id'],
                    row['state'], json.dumps(row),row['selection']['target_ticket_id']))

    @staticmethod
    def _load(db, ident, current):
        if not isinstance(ident, str) or not re.fullmatch(r'[a-f0-9]{32}', ident):
            raise ReviewUnavailable('Choose a saved merge review.')
        raw = db.execute('SELECT data FROM merges WHERE id=? AND ticket=?', (ident,current)).fetchone()
        if not raw:
            raise ReviewUnavailable('This merge review belongs to a different ticket or is unavailable.')
        return json.loads(raw['data'])

    @staticmethod
    def _public(row):
        follow=row.get('follow_up') or {}
        retained=(follow.get('retained_draft') or {}).get('customer_reply')
        return {'status':'finished', 'approval_id':row['id'], 'state':row['state'],
                'needs_draft_pair':needs_draft_pair(row),
                'revision':row.get('revision',0),
                'selection':row['selection'], 'preview':row.get('preview'),
                'result':row.get('result'), 'expires_at':row['created']+600,
                **({'source_reopen_result':row['source_reopen_result']} if row.get('source_reopen_result') else {}),
                **({'follow_up':{**{key:value for key,value in follow.items() if key!='retained_draft'},
                    **({'source_no_reply':True} if reply_intent(retained)['reason']=='no_reply' else {})}} if follow else {}),
                'message':{'ready':'Review both tickets and the private note before confirming.',
                    'submitting':'Merge accepted locally; completion is not verified.',
                    'pending':'Zendesk is processing this merge. Check its result; do not submit again.',
                    'completed':'Merge verified. Continue on the destination ticket.',
                    'stale':'This review changed or expired. Preview again before confirming.',
                    'not_applied':'Zendesk rejected this attempt. Review again before a new attempt.',
                    'blocked':'The tickets could not be approved for this merge.',
                    'reopening':'Reopening the reviewed source only. No merge has been submitted.',
                    'reopen_unconfirmed':'Source reopening is unconfirmed. Check result; do not repeat it.',
                    'unconfirmed':'The result is not fully verified. Check result; do not submit again.'
                }.get(row['state'],'Review the saved result before taking another action.')}

    @staticmethod
    def _tool_args(selected):
        return {'source_ticket_id':int(selected['source_ticket_id']),
                'target_ticket_id':int(selected['target_ticket_id']),
                'internal_note':selected['internal_note']}

    @staticmethod
    def _requester_ids(preview):
        source, target = preview.get('source') or {}, preview.get('target') or {}
        ids = [source.get('requester_id'), target.get('requester_id')]
        review = preview.get('requester_review')
        if not review:
            if ids[0] != ids[1]:
                raise ReviewUnavailable('Different requesters need a fresh identity and recipient review. Nothing was submitted.')
            return None
        if (not isinstance(review,dict) or any(type(i) is not int or i <= 0 for i in ids) or ids[0] == ids[1]
                or review.get('requester_ids') != ids or review.get('ccs_enabled') is not True
                or any(not isinstance(review.get(key), dict)
                    or review[key].get('id') != ident or not review[key].get('name')
                    or not (review[key].get('email') or review[key].get('phone'))
                    for key, ident in zip(('source','target'), ids))):
            raise ReviewUnavailable('The requester review is incomplete or does not match the exact tickets.')
        return ids

    def prepare(self, current, source, target, note, version, *, draft=None, followup=False,
                review_options=False, prefer_newer=False, review_requesters=False):
        selected = choice(current, source, target, note, version)
        self.validate_context(selected['ticket_id'], version)
        retained = None
        if followup:
            if (not isinstance(draft,dict) or set(draft) != {'customer_reply','internal_note'}
                    or any(not isinstance(value,str) or len(value)>24000 or '\x00' in value for value in draft.values())):
                raise ReviewUnavailable('The current reply and note drafts could not be retained. Nothing was submitted.')
            retained = dict(draft)
        # Previously accepted attempts remain discoverable after reload. Do not
        # create a fresh approval to bypass an in-flight or uncertain operation.
        with self._connect() as db:
            existing = db.execute("SELECT data FROM merges WHERE source=? AND state IN "
                "('submitting','pending','unconfirmed','completed','reopening','reopen_unconfirmed') ORDER BY rowid DESC LIMIT 1",
                (selected['source_ticket_id'],)).fetchone()
        if existing:
            row = json.loads(existing['data'])
            if row['selection']['ticket_id'] != selected['ticket_id']:
                raise ReviewUnavailable('This source already has a saved attempt in its original ticket. Open that ticket to verify it.')
            if followup and not row.get('follow_up'):
                with self._connect() as db:
                    db.execute('BEGIN IMMEDIATE');row=self._load(db,row['id'],selected['ticket_id'])
                    if not row.get('follow_up'):
                        row['follow_up']={'state':'decision' if row['state']=='completed' else 'waiting_merge',
                            'retained_draft':retained,'destination_ticket_id':row['selection']['target_ticket_id']}
                        self._save(db,row)
            return self._public(row)
        connector = self.connector_factory()
        response = connector.call('merge_tickets', {**self._tool_args(selected),'include_conversation':True,
            **({'review_requesters':True} if review_requesters else {}),
            **({'review_collaborators':True,'prefer_newer':prefer_newer} if review_options else {})})
        preview = response['result']
        if review_options and prefer_newer and preview.get('status')=='previous_attempt':
            src,dst=str(preview.get('source_ticket_id')),str(preview.get('target_ticket_id'))
            if {src,dst}=={selected['source_ticket_id'],selected['target_ticket_id']}:
                selected=choice(current,src,dst,note,version)
        if review_options and prefer_newer and isinstance(preview.get('source'),dict) and isinstance(preview.get('target'),dict):
            src, dst = str(preview['source'].get('id')), str(preview['target'].get('id'))
            if {src,dst} != {selected['source_ticket_id'],selected['target_ticket_id']}:
                raise ReviewUnavailable('The connector returned a different pair. Nothing was submitted.')
            selected = choice(current,src,dst,note,version)
        if (preview.get('status') == 'preview' or review_options and preview.get('source_reopen_available')) and (
                not isinstance(preview.get('source'),dict) or not isinstance(preview.get('target'),dict)
                or str(preview['source'].get('id')) != selected['source_ticket_id']
                or str(preview['target'].get('id')) != selected['target_ticket_id']
                or not preview.get('expected_source_updated_at')
                or not preview.get('expected_target_updated_at')):
            raise ReviewUnavailable('The connector returned an incomplete or different ticket preview. Nothing was submitted.')
        row = {'id':uuid.uuid4().hex, 'state':'ready' if preview.get('status') == 'preview' and not preview.get('errors') else 'blocked',
               'selection':selected, 'preview':preview, 'created':time.time(),
               'connection_id':response['connection_id']}
        if review_options:row['review_options']=True
        if review_requesters:row['review_requesters']=True
        if row['state']=='ready':self._requester_ids(preview)
        if followup:
            row['follow_up']={'state':'waiting_merge','retained_draft':retained,
                             'destination_ticket_id':selected['target_ticket_id']}
        if preview.get('status') == 'previous_attempt':
            row['result'] = preview
            row['state'] = 'unconfirmed'
        self.validate_context(selected['ticket_id'], version)
        with self._connect() as db:
            if followup:
                db.execute('BEGIN IMMEDIATE')
                concurrent=db.execute("SELECT data FROM merges WHERE source=? AND state IN ('submitting','pending','unconfirmed','completed','reopening','reopen_unconfirmed') LIMIT 1",(selected['source_ticket_id'],)).fetchone()
                if concurrent:
                    prior=json.loads(concurrent['data'])
                    if prior['selection']['ticket_id']!=selected['ticket_id']:
                        raise ReviewUnavailable('This source has a saved attempt in its original ticket. Open that ticket to verify it.')
                    return self._public(prior)
                for prior in db.execute("SELECT data FROM merges WHERE source=? AND state='ready'",(selected['source_ticket_id'],)).fetchall():
                    old=json.loads(prior['data'])
                    if old.get('follow_up'):
                        old['state']='dismissed';old['follow_up']['state']='cancelled';self._save(db,old)
            self._save(db, row)
        return self.verify(row['id'], selected['ticket_id']) if row['state'] == 'unconfirmed' else self._public(row)

    def submit(self, ident, selected, confirmed, approved_collaborator_ids=None, approved_requester_ids=None):
        if not isinstance(selected,dict) or set(selected) != {
                'ticket_id','source_ticket_id','target_ticket_id','internal_note','context_version'}:
            raise ReviewUnavailable('Review only the exact ticket direction and private note.')
        selected = choice(selected.get('ticket_id'), selected.get('source_ticket_id'),
                          selected.get('target_ticket_id'), selected.get('internal_note'),
                          selected.get('context_version'))
        if confirmed is not True:
            raise ReviewUnavailable('Confirm this exact irreversible merge after reviewing it.')
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = self._load(db, ident, selected['ticket_id'])
            if selected != row['selection']:
                raise ReviewUnavailable('The direction, note or saved conversation changed. Preview again.')
            if row['state'] != 'ready':
                return self._public(row)
            requester_ids = self._requester_ids(row['preview'])
            if (approved_requester_ids != requester_ids
                    or approved_requester_ids is not None and any(type(i) is not int for i in approved_requester_ids)
                    or requester_ids and not row.get('review_requesters')):
                raise ReviewUnavailable('Separately approve the exact source and destination requesters shown in this review.')
            expected = (row.get('preview',{}).get('privacy_review') or {}).get('additional_collaborator_ids',[])
            if (approved_collaborator_ids is not None and (not isinstance(approved_collaborator_ids,list)
                    or any(type(i) is not int or i <= 0 for i in approved_collaborator_ids))
                    or sorted(approved_collaborator_ids or []) != sorted(expected)):
                raise ReviewUnavailable('Approve only the additional collaborators shown in this exact review.')
            self.validate_context(selected['ticket_id'], selected['context_version'])
            if time.time() > row['created']+600:
                row['state'] = 'stale'; self._save(db, row)
                return self._public(row)
            # Block two distinct ready approvals for the same source, including
            # parallel tabs/processes. The connector adds its own durable guard.
            other = db.execute("SELECT id FROM merges WHERE source=? AND id!=? AND state IN "
                "('submitting','pending','unconfirmed','completed','reopening','reopen_unconfirmed') LIMIT 1",
                (selected['source_ticket_id'],ident)).fetchone()
            if other:
                raise ReviewUnavailable('Another saved merge attempt owns this source. Verify it; do not submit another.')
            row['state'] = 'submitting'; self._save(db, row)
        try:
            response = self.connector_factory().call('merge_tickets', {
                **self._tool_args(selected), 'confirmed':True,
                'expected_source_updated_at':row['preview']['expected_source_updated_at'],
                'expected_target_updated_at':row['preview']['expected_target_updated_at'],
                **({'review_collaborators':True,'approved_collaborator_ids':expected} if row.get('review_options') else {}),
                **({'review_requesters':True,'approved_requester_ids':requester_ids} if row.get('review_requesters') else {}),
            }, row['connection_id'])
            self._apply(row, response['result'])
        except MergeConnectionChanged as exc:
            # The bridge proves this rejection happened before tool startup,
            # unlike a timeout where a live merge may already have happened.
            row['state'] = 'stale'
            if exc.code=='merge_requester_review_unavailable':row['preview']['errors']=[str(exc)]
        except ReviewUnavailable:
            row['state'] = 'unconfirmed'
        return self._persist_result(row)

    def reopen_source(self, ident, current, selected, confirmed, approved_requester_ids=None):
        """Separate approval, not merge consent. Persist before the single status write."""
        current=ticket_id(current)
        if confirmed is not True:raise ReviewUnavailable('Explicitly approve reopening the reviewed older ticket.')
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE');row=self._load(db,ident,current)
            if row['state'] in {'reopening','reopen_unconfirmed'}:return self._public(row)
            if (selected != row['selection'] or row['state']!='blocked' or not row.get('review_options')
                    or row.get('preview',{}).get('source_reopen_available') is not True
                    or time.time()>row['created']+600):
                raise ReviewUnavailable('Review this exact solved source and eligible destination again before reopening.')
            requester_ids=self._requester_ids(row['preview'])
            if (approved_requester_ids != requester_ids
                    or approved_requester_ids is not None and any(type(i) is not int for i in approved_requester_ids)
                    or requester_ids and not row.get('review_requesters')):
                raise ReviewUnavailable('Review and approve both requester identities before reopening this source.')
            self.validate_context(current,row['selection']['context_version'])
            other=db.execute("SELECT id FROM merges WHERE source=? AND id!=? AND state IN "
                "('submitting','pending','unconfirmed','completed','reopening','reopen_unconfirmed') LIMIT 1",
                (row['selection']['source_ticket_id'],ident)).fetchone()
            if other:raise ReviewUnavailable('Another saved attempt owns this source. Verify its result first.')
            row['state']='reopening';self._save(db,row)
        try:
            result=self.connector_factory().call('reopen_merge_source',{
                'source_ticket_id':int(row['selection']['source_ticket_id']),
                'target_ticket_id':int(row['selection']['target_ticket_id']),'confirmed':True,
                'expected_source_updated_at':row['preview']['expected_source_updated_at'],
                'expected_target_updated_at':row['preview']['expected_target_updated_at'],
                **({'review_requesters':True,'approved_requester_ids':requester_ids} if row.get('review_requesters') else {})},row['connection_id'])['result']
            self._apply_reopen(row,result)
        except MergeConnectionChanged as exc:
            row['state']='stale'
            if exc.code=='merge_requester_review_unavailable':row['preview']['errors']=[str(exc)]
        except ReviewUnavailable:
            row['state']='reopen_unconfirmed'
        return self._persist_result(row)

    @staticmethod
    def _apply_reopen(row,result):
        row['source_reopen_result']=result
        if (result.get('status')=='source_open'
                and str(result.get('source',{}).get('id'))==row['selection']['source_ticket_id']
                and str(result.get('target',{}).get('id'))==row['selection']['target_ticket_id']
                and result['source'].get('status') in {'new','open','pending','hold'}):
            row['state']='stale'  # Fresh preview and separate merge approval are mandatory.
        elif result.get('status')=='blocked':row['state']='stale'
        else:row['state']='reopen_unconfirmed'

    def _persist_result(self, row):
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            prior = self._load(db,row['id'],row['selection']['ticket_id'])
            if prior['state'] == 'completed':
                return self._public(prior)
            if (prior.get('source_reopen_result',{}).get('status')=='source_open'
                    and row.get('source_reopen_result',{}).get('status')!='source_open'):
                return self._public(prior)
            if row['state']=='completed' and row.get('follow_up',{}).get('state')=='waiting_merge':
                row['follow_up']['state']='decision'
            self._save(db,row)
        return self._public(row)

    @staticmethod
    def _apply(row, result):
        row['result'] = result
        if (result.get('source_ticket_id') is not None and
                (str(result['source_ticket_id']) != row['selection']['source_ticket_id']
                 or str(result.get('target_ticket_id')) != row['selection']['target_ticket_id'])):
            row['state'] = 'unconfirmed'
            return
        if result.get('status') == 'completed' and not (
                str(result.get('source_ticket_id')) == row['selection']['source_ticket_id']
                and str(result.get('target_ticket_id')) == row['selection']['target_ticket_id']
                and result.get('source_status') == 'closed'
                and result.get('private_reciprocal_notes_verified') is True):
            row['state'] = 'unconfirmed'
            return
        if (result.get('status') in {'blocked','stale_or_missing_preview'}
                and str((result.get('source') or {}).get('id')) == row['selection']['source_ticket_id']
                and str((result.get('target') or {}).get('id')) == row['selection']['target_ticket_id']):
            row['preview']=result  # Show the actual current blocker, not the previously ready review.
        row['state'] = {'submitted':'pending', 'pending':'pending', 'completed':'completed',
            'not_applied':'not_applied', 'stale_or_missing_preview':'stale',
            'blocked':'blocked', 'dry_run':'blocked'}.get(result.get('status'), 'unconfirmed')

    def verify(self, ident, current):
        current = ticket_id(current)
        with self._connect() as db:
            row = self._load(db, ident, current)
        if row['state'] in {'ready','stale','blocked','not_applied'}:
            return self._public(row)
        if row['state'] in {'reopening','reopen_unconfirmed'}:
            try:
                result=self.connector_factory().call('reopen_merge_source',{
                    'source_ticket_id':int(row['selection']['source_ticket_id']),
                    'target_ticket_id':int(row['selection']['target_ticket_id'])},row['connection_id'])['result']
                self._apply_reopen(row,result)
            except ReviewUnavailable:row['state']='reopen_unconfirmed'
            return self._persist_result(row)
        try:
            connector = self.connector_factory()
            operation = (row.get('result') or {}).get('operation_id')
            if not operation:
                # Recover a lost response through the connector's read-only
                # source lookup. Never call confirmed=True during recovery.
                found = connector.call('merge_tickets', self._tool_args(row['selection']), row['connection_id'])['result']
                operation = found.get('operation_id') if found.get('status') == 'previous_attempt' else None
            if operation:
                result = connector.call('get_merge_status', {'operation_id':operation}, row['connection_id'])['result']
                self._apply(row, result)
            else:
                row['state'] = 'unconfirmed'
        except ReviewUnavailable:
            row['state'] = 'unconfirmed'
        return self._persist_result(row)

    def gate(self, number, submission_id=None):
        """Local-only hold; no customer lookup and no model invocation."""
        if not self.path.exists():return None
        number=ticket_id(number)
        with self._connect() as db:
            rows=db.execute('SELECT data FROM merges WHERE source=? OR target=?',(number,number)).fetchall()
        for raw in rows:
            row=json.loads(raw['data']);follow=row.get('follow_up')
            if not follow:continue  # Existing, pre-handoff clients retain their own behavior.
            state=row['state'];target=row['selection']['target_ticket_id']
            if state in {'stale','blocked','not_applied','dismissed'}:continue
            if state=='ready' and time.time()>row['created']+600:continue
            message=None
            if state=='completed' and number==row['selection']['source_ticket_id']:
                message=f'This source was merged. Continue on ticket #{target}; do not post on the closed source.'
            elif state=='completed' and submission_id in follow.get('retired_submission_ids',[]):
                message='That prepared submission was retired by the no-response choice. Review a new action explicitly instead.'
            elif state=='completed' and follow['state']=='done_no_response' and submission_id and follow.get('submission_id')==submission_id:
                message='No further response was selected. A previously prepared handoff submission cannot be sent; review a new action explicitly.'
            elif state=='completed' and follow['state'] in {'decision','ready','done_no_response','done'}:continue
            else:
                message=f'Finish the merge and its follow-up choice first. Continue on ticket #{target}; nothing was sent or posted by this review.'
            return {'approval_id':row['id'],'ticket_id':number,'destination_ticket_id':target,'message':message}
        return None

    def assert_can_submit(self, number, submission_id=None, *, selection=None):
        held=self.gate(number,submission_id)
        if held:raise ReviewUnavailable(held['message'])
        pending=self.latest_followup(number)
        if pending and pending['follow_up'].get('assigned_note'):
            follow=pending['follow_up']
            if (not isinstance(selection,dict) or selection.get('mode')!='internal_note'
                    or 'assignment' in selection or selection.get('attachment_ids')
                    or submission_id and submission_id!=follow.get('submission_id')):
                raise ReviewUnavailable('Review only the current private note and disposition. Customer replies and reassignment are unavailable.')
        if (isinstance(selection,dict) and selection.get('mode')=='fields_only'
                and selection.get('status') in {'solved','closed'} and pending):
            raise ReviewUnavailable('The merged conversation still needs its reply or internal note. Submit that message before solving, or explicitly choose no further response.')

    def latest_followup(self, number):
        if not self.path.exists():return None
        with self._connect() as db:
            rows=db.execute("SELECT data FROM merges WHERE target=? AND state='completed' ORDER BY rowid DESC",(ticket_id(number),)).fetchall()
        for raw in rows:
            row=json.loads(raw['data'])
            if row.get('follow_up',{}).get('state') not in {None,'done','done_no_response','cancelled'}:
                return self._public(row)
        return None

    def thread_receipts(self):
        """Read-only display links, never infer a merge from closure or prose.

        Use a read-only connection so history polling cannot migrate/create the
        action journal. Original chats, approvals and sessions remain intact.
        """
        if not self.path.exists():return []
        with sqlite3.connect(self.path.resolve().as_uri()+'?mode=ro',uri=True) as db:
            records=db.execute("SELECT data FROM merges WHERE state='completed' ORDER BY rowid").fetchall()
        receipts=[]
        for raw in records:
            row=json.loads(raw[0]);result=row.get('result') or {};selection=row.get('selection') or {}
            if (result.get('status')=='completed' and result.get('source_status')=='closed'
                    and result.get('private_reciprocal_notes_verified') is True
                    and str(result.get('source_ticket_id'))==selection.get('source_ticket_id')
                    and str(result.get('target_ticket_id'))==selection.get('target_ticket_id')):
                receipts.append(self._public(row))
        return receipts

    def current(self, number):
        """Restore/reconcile one retained attempt, never submit or draft."""
        if not self.path.exists():return None
        number=ticket_id(number)
        with self._connect() as db:
            records=db.execute("SELECT data FROM merges WHERE (source=? OR target=?) "
                "AND state IN ('submitting','pending','unconfirmed','completed','reopening','reopen_unconfirmed') ORDER BY rowid DESC LIMIT 1",
                (number,number)).fetchall()
        if not records:return None
        row=json.loads(records[0]['data'])
        if row['state'] != 'completed':
            return self.verify(row['id'],row['selection']['ticket_id'])
        return self._public(row)

    def dismiss(self, ident, current):
        with self._connect() as db:
            db.execute('BEGIN IMMEDIATE');row=self._load(db,ident,ticket_id(current))
            if row['state'] not in {'ready','stale','blocked','dismissed'}:
                raise ReviewUnavailable('An accepted merge must be verified, not cancelled or repeated.')
            row['state']='dismissed'
            if row.get('follow_up'):row['follow_up']['state']='cancelled'
            self._save(db,row)
        return self._public(row)
