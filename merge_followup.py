"""Button-driven, draft-only continuation after a verified Zendesk merge.

No send/post implementation lives here: destination submissions still use the
existing reviewed TicketActions transport and its independent durable receipts.
"""
import hashlib
import json
import re
import uuid

from zendesk_review import ReviewUnavailable, ticket_id

KINDS={'no_response','customer_reply','internal_note'}
NO_REPLY=re.compile(r'^\s*\[?(?:no (?:(?:customer )?(?:reply|response)|outbound(?: message| reply)?|need to (?:reply|respond))|do not (?:reply|send)|not applicable|n/a)\b',re.I)


class Followup:
    def __init__(self, merges, build=None, recover=None, submission_lookup=None):
        self.merges,self.build,self.recover,self.submission_lookup=merges,build,recover,submission_lookup

    @staticmethod
    def _verified(row):
        result=row.get('result') or {}
        return (row['state']=='completed' and result.get('status')=='completed'
            and result.get('private_reciprocal_notes_verified') is True
            and str(result.get('source_ticket_id'))==row['selection']['source_ticket_id']
            and str(result.get('target_ticket_id'))==row['selection']['target_ticket_id'])

    def choose(self, ident, current, kind):
        if kind not in KINDS:raise ReviewUnavailable('Choose one of the post-merge buttons.')
        current=ticket_id(current)
        self._sync_submission(ident,current)
        with self.merges._connect() as db:
            db.execute('BEGIN IMMEDIATE');row=self.merges._load(db,ident,current)
            if not self._verified(row):
                raise ReviewUnavailable('Verify the original merge before preparing any reply or additional note.')
            follow=row.get('follow_up')
            if not follow:raise ReviewUnavailable('Reopen this merge using the current review controls first.')
            if follow['state'] in {'preparing','draft_unconfirmed','submission_unconfirmed','done'}:
                return self.merges._public(row)
            if kind=='no_response':
                if follow.get('submission_id'):
                    follow['retired_submission_ids']=list(dict.fromkeys(
                        follow.get('retired_submission_ids',[])+[follow['submission_id']]))
                follow.update(state='done_no_response',kind=kind,
                    message='No additional reply or note requested. Destination status and assignment were not changed.')
                self.merges._save(db,row)
                return self.merges._public(row)
            if follow['state']=='ready':
                follow['kind']=kind;self.merges._save(db,row)
                return self.merges._public(row)
            if self.build is None:raise ReviewUnavailable('The draft-only handoff is unavailable.')
            follow.pop('submission_id',None);follow.pop('submission_state',None)
            follow.update(state='preparing',kind=kind,request_id=uuid.uuid4().hex,
                          message='Refreshing the destination conversation and preparing drafts only. Nothing is being sent.')
            self.merges._save(db,row)
        try:outcome=self.build(row,kind,follow['request_id'])
        except Exception:outcome=None
        return self._settle(row,outcome)

    def _settle(self, row, outcome):
        follow=row['follow_up'];target=row['selection']['target_ticket_id']
        chat=(outcome or {}).get('ticket_chat',{}) if isinstance(outcome,dict) else {}
        turns=chat.get('turns',[]) if isinstance(chat,dict) else []
        latest=next((turn for turn in reversed(turns if isinstance(turns,list) else [])
                     if isinstance(turn,dict) and turn.get('role')=='assistant' and turn.get('status')=='finished'),{})
        valid=(isinstance(outcome,dict) and outcome.get('status')=='finished'
               and str(outcome.get('ticket_id'))==target
               and isinstance(chat,dict)
               and str(chat.get('ticket_id'))==target and latest.get('request_id')==follow['request_id']
               and latest.get('text')==outcome.get('result')
               and len(re.findall(r'^```[^\n]*\n([\s\S]*?)\n```\s*$',outcome.get('result',''),re.M))==2)
        if valid:
            boxes=re.findall(r'^```[^\n]*\n([\s\S]*?)\n```\s*$',outcome['result'],re.M)
            follow.update(state='ready',no_reply_recommended=bool(NO_REPLY.match(boxes[0])),
                draft_version=hashlib.sha256((follow['request_id']+'\0'+outcome['result']).encode()).hexdigest(),
                message='Destination drafts refreshed. Review the exact reply/note, recipients and status before approving a submission.')
        elif isinstance(outcome,dict) and outcome.get('status') in {'blocked','needs_input','cancelled'}:
            follow.update(state='blocked',message=outcome.get('message') or 'The destination draft needs attention. Nothing was sent.')
        else:
            follow.update(state='draft_unconfirmed',message='Draft completion is not yet confirmed. Check the saved handoff; do not start it again.')
        with self.merges._connect() as db:
            db.execute('BEGIN IMMEDIATE');latest=self.merges._load(db,row['id'],row['selection']['ticket_id'])
            if latest.get('follow_up',{}).get('request_id')!=follow.get('request_id'):
                raise ReviewUnavailable('The saved follow-up changed. Open its current state.')
            if latest['follow_up']['state'] not in {'preparing','draft_unconfirmed'}:
                public=self.merges._public(latest)
                if valid and latest['follow_up']['state']=='ready':public['followup_ticket_chat']=chat
                return public  # A late draft result cannot undo a newer stop/submission choice.
            latest['follow_up']=follow;self.merges._save(db,latest)
        public=self.merges._public(latest)
        if valid and isinstance(outcome.get('ticket_chat'),dict):public['followup_ticket_chat']=outcome['ticket_chat']
        return public

    def status(self, ident, current):
        self._sync_submission(ident,current)
        with self.merges._connect() as db:row=self.merges._load(db,ident,ticket_id(current))
        follow=row.get('follow_up',{})
        if follow.get('state') in {'preparing','draft_unconfirmed'} and self.recover:
            outcome=self.recover(row['selection']['target_ticket_id'],follow.get('request_id'))
            if outcome:return self._settle(row,outcome)
        return self.merges._public(row)

    def _sync_submission(self, ident, current):
        if not self.submission_lookup:return
        with self.merges._connect() as db:row=self.merges._load(db,ident,ticket_id(current))
        follow=row.get('follow_up',{})
        if follow.get('submission_id') and follow.get('state') in {'ready','submission_unconfirmed'}:
            try:receipt=self.submission_lookup(row['selection']['target_ticket_id'],follow['submission_id'])
            except Exception:return
            if receipt:self.record_submission(row['selection']['target_ticket_id'],receipt)

    def record_submission(self, number, receipt, *, register=False):
        """Bind the existing destination submission receipt; never post from here."""
        if not self.merges.path.exists() or not isinstance(receipt,dict):return
        number=ticket_id(number)
        if str(receipt.get('ticket_id'))!=number or not receipt.get('approval_id'):return
        # Disposition/assignment updates never prove that the chosen message
        # was sent. They must not finish a retained merge reply task.
        if receipt.get('mode') not in {'email_reply','sms_reply','internal_note'}:return
        with self.merges._connect() as db:
            db.execute('BEGIN IMMEDIATE')
            records=db.execute("SELECT data FROM merges WHERE target=? AND state='completed'",(number,)).fetchall()
            for raw in records:
                row=json.loads(raw['data']);follow=row.get('follow_up',{})
                if follow.get('state') not in {'decision','blocked','ready','submission_unconfirmed','done'}:continue
                if not follow.get('submission_id') and not register:continue
                if follow['state']=='done' and receipt.get('state')!='confirmed':continue
                if register and follow['state'] in {'decision','blocked','ready'}:follow.pop('submission_id',None)
                if follow.get('submission_id') not in (None,receipt['approval_id']):continue
                follow.update(submission_id=receipt['approval_id'],submission_state=receipt.get('state'))
                if receipt.get('state')=='confirmed':
                    follow.update(state='done',message='The reviewed destination submission was confirmed.',
                        submitted_mode=receipt.get('mode'),ticket_status=receipt.get('current_ticket_status') or receipt.get('plan',{}).get('status'))
                elif receipt.get('state') in {'checking','submitting','unconfirmed'}:
                    follow.update(state='submission_unconfirmed',message='The destination submission needs verification. Do not send/post it again.')
                elif receipt.get('state') in {'ready','stale'}:
                    follow.update(state='ready' if receipt['state']=='ready' else 'blocked',
                        message='The destination submission has not been confirmed. Review its current approval or refresh the draft before any new action.')
                self.merges._save(db,row)
