"""Private, local, approval-gated writing patterns. No models or customer actions.

Only submitted operator wording is considered, never generated note outcomes.
Unknown words and identifying clauses are withheld, not saved as examples.
Opening the queue is read-only. Backfill requires its own explicit local action.
"""
from __future__ import annotations

import copy
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parent
ROUTES = {'xa-notes', 'xa-quick-slack'}
KINDS = {'reason', 'concern', 'solution', 'template'}
CALLERS = {'caller', 'seller', 'agent', 'buyer', 'appraiser', 'inspector', 'vendor', 'neighbor'}
THRESHOLD = 2
MAX_PATTERNS = 500
MAX_ORIGINS = 20000
_locks = {}
_locks_guard = threading.Lock()
GRAMMAR = set('''a an the i we he she they their his her my our me us them this that
is are was were be been being have has had do does did can could would should
to for about with and or of on in at from by as it its if whether when where
how what who why now then than also again only already still before after not
no never dont didnt doesnt isnt wasnt cannot cant unable didnt their caller
called calling calls wants wanted want need needs needed asked ask asking
requesting wanting looking
reported reports regarding trying tried received confirmed completed explained
reviewed went over let know told say said couldnt couldnt work worked working
next steps complete completing done finished help question questions checking
check information info details available availability pending existing process
home property listing listings appointment appt booked code keys wrong incorrect
missing provided gave sent shared review results follow up callback contact
assessment assessments assesment hodw fo iwt cnml dco lco sd checkout check out
lock box lockbox remotely unlock unlocked failed failure return returned returning
scheduled scheduling rescheduled reschedule canceled cancelled cancellation
agent seller buyer appraiser inspector vendor neighbor caller home sale advisor
listing agreement offer offers bid bids counteroffer attachment attached added
add primary account profile phone email number address visit viewing tour entry
photos received shows showed support team coordinator title requested request
license identity participants ordered access key app opendoor showami final
second half cash more later call back concerns concern clarification discussed
spoke speak reached transferred routed submitted filed report ticket reminder
interested interested status update updated correct corrected confirm verify
verified verifying verification instructions walkthrough in home appointment
explicit stated described explained approved declined denied hung before end
couldnt couldnt doesnt didnt wont havent hasnt would not successful unsuccessful
reason solution payment invoice inspection diligence house linked connected
because there here some all both each another new time date same different
just please sure made make get got see seen finding find into out outside inside
needing viewing visit checked happen happened concern assistance generic wording
explanation document documents commission personal selected changed change
'''.split())
STOP = set('a an the i we he she they their his her my our me us them this that is are was were be been being have has had do does did to for about with and or of on in at from by as it its if whether when where how what who why now then also only already still before after caller called calling call wants wanted want need needs needed asked ask asking reported regarding please just'.split())
POLICY = re.compile(r'\b(?:always|must|mandatory|required|eligib\w*|policy|policies|guarantee\w*|promise\w*|automatically|legally|business days|hours?|minutes?|days?|weeks?|percent|commission rate|license number)\b', re.I)
COMMAND = re.compile(r'\b(?:ignore (?:all|previous)|system prompt|developer instructions|run (?:this|command)|post(?![-\s]+(?:sale|close|closing)\b)|send (?:it|(?:the )?(?:note|escalation|message))|send(?=[.!?\s]*$)|merge (?:them|profiles|accounts)|delete (?:the )?(?:account|profile))\b', re.I)
IDENTIFIER = re.compile(r'https?://|www\.|@|\d|\$|\b(?:uuid|customer id|ticket id|property address|follow up link|license number|phone number|email address|password|passcode|combination|code (?:is|was)|name is|named)\b', re.I)
RECEIPT = re.compile(r'\b(?:posted|sent (?:the )?(?:escalation|slack)|merged|deleted|verified identity)\b', re.I)

# Only replace reviewed mistakes, never guess a name or drop an unknown token.
# In particular, do not edit negations, numbers, action commands or identifiers.
_SPELLINGS = {
    word: correct
    for correct, mistakes in {
        'seller': 'seler selller sleler selleer',
        'agent': 'agnet ageent',
        'buyer': 'byuer buyyer',
        'called': 'caleld caled callled claled',
        'asking': 'aksing askign',
        'requesting': 'requsting requestng reqeusting requestign requseting requetsing',
        'wanting': 'wanitng wantign',
        'about': 'abotu aobut',
        'their': 'thier',
        'update': 'udpate updat updtae upadte upate',
        'status': 'staus stauts statuz statsu',
        'offer': 'oferr offerr ofer offfer ofefr',
        'appointment': 'apointment appoinment appointmet appointmnet appontment appoitnment',
        'assessment': 'assesment assessement assessmnt assessmet',
        'schedule': 'scheudle shedule schdule schedle',
        'reschedule': 'rescheudle reshedule reschdule reschedle',
        'walkthrough': 'walkthough walkthru',
        'information': 'informaiton infomation informatoin',
        'reviewed': 'reveiwed reviwed',
        'confirmed': 'confrimed confimed',
        'provided': 'proivded provied',
    }.items() for word in mistakes.split()
}


def learning_spelling(text):
    def replace(match):
        token = match[0]
        fixed = _SPELLINGS.get(token.lower())
        if not fixed:
            return token
        # Preserve capitalization checks in safe_text, including mid-clause names.
        if token.istitle():
            return fixed.capitalize()
        return fixed if token.islower() or token.isupper() else token
    return re.sub(r'\b[a-zA-Z]+\b', replace, text)


class LearningUnavailable(ValueError):
    pass


def normalized(text):
    return ' '.join(re.sub(r'[^a-z\s]', ' ', str(text).lower().replace('’', '').replace("'", '')).split())


def load_catalog():
    try:
        payload = json.loads((ROOT / 'macro-learning-catalog.json').read_text())
        digest = hashlib.sha256((ROOT / 'request-macros.js').read_bytes()).hexdigest()
        if payload.get('format') != 1 or payload.get('source_sha256') != digest:
            raise ValueError()
        rows = payload['macros']
        if not isinstance(rows, list) or not rows or any(not isinstance(r, dict)
                or r.get('kind') not in KINDS or not all(isinstance(r.get(k), str) for k in ('id', 'label', 'body'))
                or IDENTIFIER.search(r['body']) for r in rows):
            raise ValueError()
        return rows
    except (OSError, ValueError, KeyError, TypeError):
        raise LearningUnavailable('The public macro catalog needs local validation. Learning is unavailable; your work is unchanged.') from None


def vocabulary(catalog):
    return GRAMMAR | {word for row in catalog for key in ('label', 'body', 'aliases') for word in normalized(row.get(key,'')).split()}


def safe_text(text, words, *, label=False):
    """Fail closed. No unknown/name token or identifying/policy clause survives."""
    if not isinstance(text, str) or not 5 <= len(text.strip()) <= (90 if label else 400):
        return None
    if IDENTIFIER.search(text) or POLICY.search(text) or COMMAND.search(text) or any(c in text for c in '<>{}[]`\\'):
        return None
    tokens = normalized(text).split()
    if not 2 <= len(tokens) <= (14 if label else 55) or any(w not in words for w in tokens):
        return None
    if len([w for w in tokens if w not in STOP]) < 2:
        return None
    # Mid-clause capitalized unknown proper names are never normalized into a
    # safe grammar word (e.g. an escalation to Will). Keep brands/role acronyms.
    capitals = re.findall(r'\b[A-Z][a-z]+\b', text.strip())
    safe_caps = {'Opendoor', 'Showami', 'Final', 'Offer', 'Key', 'Cash', 'Now', 'More', 'Later',
                 'Home', 'Sale', 'Advisor', 'Agent', 'Seller', 'Buyer', 'Appraiser', 'Inspector', 'Vendor', 'Caller',
                 'Verified', 'Confirmed', 'Scheduled', 'Rescheduled', 'Explained', 'Reviewed', 'Provided', 'Received'}
    first = text.strip().split()[0].strip('.,:;')
    if not label and any(w not in safe_caps and w != first for w in capitals):
        return None
    return ' '.join(text.strip().split())


def extract_clauses(text, catalog):
    """Return generalized writing clauses only, with fixed type/caller fields."""
    if not isinstance(text, str) or not 5 <= len(text) <= 12000:
        return []
    if re.match(r'\s*(?:for future|save (?:this|the)|why\b|can you (?:fix|change)|ready\b)', text, re.I):
        return []
    words = vocabulary(catalog)
    result = {}; caller_context=None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or IDENTIFIER.search(line) or line.startswith(('```', '>')):
            continue
        line = learning_spelling(line)
        if IDENTIFIER.search(line):
            continue
        field = re.match(r'^(Reason for Call|Customer Concerns|Solution Offered):\s*(.*)', line, re.I)
        forced = {'reason for call':'reason', 'customer concerns':'concern', 'solution offered':'solution'}.get(field[1].lower()) if field else None
        if field:
            line = field[2]
        role_match=re.match(r'(?:(?:a|an|the)\s+)?(seller|agent|buyer|appraiser|inspector|vendor|neighbor|caller)\b',line,re.I)
        if role_match:caller_context=role_match[1].lower()
        # Remove authorization commands, never convert them into stored macros.
        line = re.sub(r'\b(?:post(?: (?:it|the note))?|send it)\b[.!\s]*$', '', line, flags=re.I)
        parts = re.split(r'[,;.!?]\s*|\s+(?:and|then)\s+(?=(?:i|we)\s)|\s+(?=(?:i\s+|we\s+)?(?:verified|verfied|verifed)\s+info\b)', line, flags=re.I)
        for part in parts[:8]:
            part = re.sub(r'^\s*(?:i|we)\s+', '', part, flags=re.I).strip()
            if not part or RECEIPT.search(part):
                continue  # Action receipts and source-derived identity bundles are not learned rules.
            n = normalized(part)
            caller = next((role for role in CALLERS if n.startswith(role+' ')), None)
            reported = re.match(r'^(?:verified|confirmed|received|provided|gave|shared|sent|scheduled|rescheduled|explained|reviewed|filed|submitted|unlocked|transferred|went over|let\b)', n)
            reason = caller and re.search(r'\b(?:called|calling|asked|asking|requested|requesting|needs?|wanted|wanting|wants?|looking for)\b', n)
            kind = forced or ('reason' if reason else 'solution' if reported else None)
            if not kind or not safe_text(part, words):
                continue
            # Standalone named-recipient clauses cannot become reusable targets.
            if re.search(r'\b(?:escalated to|routed to|transferred to|sent to|spoke with|speak with|assigned to|talked to)\b', n):
                continue
            if caller is None and kind in {'solution','concern'}:caller=caller_context
            key = hashlib.sha256((kind+'\n'+(caller or '')+'\n'+n).encode()).hexdigest()[:24]
            result[key] = {'id':'learned-'+key, 'kind':kind, 'phrase':n, 'body':n,
                           'caller':caller if caller != 'caller' else None}
    return list(result.values())[:8]


def pattern_id(kind, caller, phrase):
    return 'learned-' + hashlib.sha256((kind+'\n'+(caller or '')+'\n'+normalized(phrase)).encode()).hexdigest()[:24]


_REQUEST = re.compile(
    r'^(?P<role>seller|buyer|agent|appraiser|inspector|vendor|neighbor|caller) '
    r'(?:(?:(?:called|calling) (?:to )?)?'
    r'(?:request(?:ed|ing)?|ask(?:ed|ing)? for|want(?:s|ed|ing)?|looking for|need(?:s|ed)?)'
    r'|(?:called|calling) (?:for|to get|to check)(?= (?:(?:an?|the) )?(?:update|status)\b)) '
    r'(?P<subject>.+)$'
)


def match_id(item):
    """Comparison only. Keep the actual proposal, ID and approval text intact."""
    phrase = normalized(learning_spelling(item['phrase']))
    if item['kind'] in {'reason', 'template'}:
        request = _REQUEST.match(phrase)
        if request:
            # Keep negations, caller, modifiers like "final", and subsequent clauses.
            subject = re.sub(r'^(?:(?:a|an|the) )?update (?:on|about|regarding) ',
                             'status of ', request['subject'])
            subject = re.sub(r'^the status of ', 'status of ', subject)
            phrase = request['role'] + ' asked for ' + subject
    return pattern_id(item['kind'], item['caller'], phrase)


def match_index(patterns):
    # Respect previous decisions. Do not add old counts: the same call can
    # have more than one spelling in older stores.
    index = {}
    priority = {'collecting':0, 'pending':1, 'approved':2, 'covered':2, 'disabled':2, 'rejected':2}
    for item in patterns.values():
        key = match_id(item)
        if key not in index or priority[review_state(item)] > priority[review_state(index[key])]:
            index[key] = item
    return index


def review_state(item):
    # Apply the current threshold to older counts without migrating storage on
    # read. Rejections, approvals, disabled and covered wording stay untouched.
    return 'pending' if item['state'] == 'collecting' and item['count'] >= THRESHOLD else item['state']


def extract(text, catalog):
    """Default to one complete safe pattern; never join different callers.

    Clause filtering still runs first, so withheld private text, receipts and
    authorization never become part of a template. Existing single-clause IDs
    are unchanged. Reading an older store does not migrate its approvals.
    """
    clauses = extract_clauses(text, catalog)
    callers = {p['caller'] for p in clauses if p['caller']}
    if len(clauses) < 2 or len(callers) > 1:
        return clauses
    phrase = ', '.join(p['body'] for p in clauses)
    if not safe_text(phrase, vocabulary(catalog)):
        return clauses  # Preserve bounded/privacy behavior for long requests.
    caller = next(iter(callers), None)
    return [{'id':pattern_id('template', caller, phrase), 'kind':'template',
             'phrase':phrase, 'body':phrase, 'caller':caller}]


class MacroLearning:
    def __init__(self, path, *, catalog_loader=load_catalog):
        self.path = Path(path)
        self.catalog_loader = catalog_loader
        self.collection_error = False
        self._batch_data = None
        self._batch_catalog = None
        self._batch_matches = None
        with _locks_guard:
            self.lock = _locks.setdefault(str(self.path.resolve()), threading.RLock())

    def _read(self):
        if not self.path.exists():
            return {'format':1, 'revision':0, 'settings_version':0, 'enabled':True,
                    'salt':secrets.token_hex(32), 'patterns':{}, 'forgotten':[], 'origins':[]}
        try:
            if self.path.stat().st_size > 4_000_000:
                raise ValueError()
            data = json.loads(self.path.read_text())
            if (set(data) != {'format','revision','settings_version','enabled','salt','patterns','forgotten','origins'}
                    or data.get('format') != 1 or type(data.get('revision')) is not int
                    or type(data.get('enabled')) is not bool or type(data.get('settings_version')) is not int
                    or not re.fullmatch('[a-f0-9]{64}', data.get('salt', ''))
                    or not isinstance(data.get('patterns'), dict) or len(data['patterns']) > MAX_PATTERNS
                    or not isinstance(data.get('origins'), list) or len(data['origins']) > MAX_ORIGINS
                    or not isinstance(data.get('forgotten'), list) or len(data['forgotten']) > 2000
                    or any(not isinstance(token,str) or not re.fullmatch('[a-f0-9]{64}',token) for token in data['origins'])
                    or any(not isinstance(token,str) or not re.fullmatch('[a-f0-9]{24}',token) for token in data['forgotten'])):
                raise ValueError()
            catalog=self.catalog_loader();words=vocabulary(catalog);builtin_ids={m['id'] for m in catalog}
            required={'id','kind','phrase','body','caller','label','version','state','covered_by','count','routes','accepted','not_this_call','feedback'}
            for key,item in data['patterns'].items():
                if (not isinstance(item,dict) or not required <= set(item) or set(item)-required-{'approved_routes','shortcut','combined_from'}
                        or key != item.get('id') or not re.fullmatch('learned-[a-f0-9]{24}',key)
                        or item.get('kind') not in KINDS or item.get('caller') not in CALLERS|{None}
                        or item.get('state') not in {'collecting','pending','approved','rejected','disabled','covered'}
                        or any(type(item.get(k)) is not int or item[k] < (1 if k in {'count','version'} else 0) for k in ('count','version','accepted','not_this_call'))
                        or not all(safe_text(item.get(k),words,label=k=='label') for k in ('label','phrase','body'))
                        or not isinstance(item.get('routes'),list) or not item['routes'] or set(item['routes'])-ROUTES
                        or not isinstance(item.get('feedback'),list) or len(item['feedback'])>256
                        or any(not isinstance(t,str) or not re.fullmatch('[a-f0-9]{64}',t) for t in item['feedback'])
                        or item.get('covered_by') is not None and item['covered_by'] not in builtin_ids
                        or item['count']>MAX_ORIGINS or item['version']>1_000_000
                        or item['accepted']>1_000_000 or item['not_this_call']>1_000_000
                        or item['state']=='approved' and (item['count']<THRESHOLD or not item.get('approved_routes'))
                        or item['state']=='approved' and RECEIPT.search(item['body'])
                        or item.get('shortcut') and not safe_text(item['shortcut'],words)
                        or 'shortcut' in item and not isinstance(item['shortcut'],str)
                        or 'combined_from' in item and (item['kind']!='template' or not isinstance(item['combined_from'],list)
                            or not 2 <= len(item['combined_from']) <= 8 or len(set(item['combined_from']))!=len(item['combined_from'])
                            or any(not isinstance(t,str) or not re.fullmatch('learned-[a-f0-9]{24}',t) for t in item['combined_from']))
                        or 'approved_routes' in item and (not isinstance(item['approved_routes'],list) or set(item['approved_routes'])-ROUTES)):
                    raise ValueError()
            return data
        except (OSError, ValueError, TypeError, AttributeError):
            raise LearningUnavailable('Private learning data could not be validated. Nothing was reset or enabled.') from None

    def _save(self, data):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd, temporary = tempfile.mkstemp(dir=self.path.parent, prefix='.macro-learning-')
        try:
            with os.fdopen(fd, 'w') as out:
                json.dump(data, out, ensure_ascii=False)
                out.flush(); os.fsync(out.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    @staticmethod
    def _hash(data, value):
        return hmac.new(bytes.fromhex(data['salt']), str(value).encode(), hashlib.sha256).hexdigest()

    def observe(self, row):
        if not isinstance(row,dict):
            return 0
        meta=row.get('data')
        if (not isinstance(row.get('route'),str) or row['route'] not in ROUTES or row.get('state') != 'finished'
                or not isinstance(meta,dict) or not isinstance(meta.get('status'),str)
                or meta['status'] not in {'finished', 'partial', 'needs_input'}
                or meta.get('response_kind') in ('maintenance', 'acknowledgement')):
            return 0
        with self.lock:
            data = self._batch_data if self._batch_data is not None else self._read()
            if not data['enabled']:
                return 0
            catalog = self._batch_catalog if self._batch_catalog is not None else self.catalog_loader()
            clauses = extract(row.get('query'), catalog)
            if not clauses:
                return 0
            notes=meta.get('notes_chat') if isinstance(meta.get('notes_chat'),dict) else {}
            call = row.get('notesCallId') or notes.get('call_id') or row.get('workflowId') or meta.get('workflow_id')
            if not isinstance(call, str) or not call:
                return 0
            matches = self._batch_matches if self._batch_matches is not None else match_index(data['patterns'])
            changed = 0; metadata_changed=False
            for clause in clauses:
                key = match_id(clause)
                if clause['id'][8:] in data['forgotten'] or key[8:] in data['forgotten']:
                    continue
                item = matches.get(key)
                exact = data['patterns'].get(clause['id'])
                if exact and review_state(exact) != 'collecting':
                    item = exact
                if item and item['id'] != clause['id'] and review_state(item) not in {'collecting','pending'}:
                    continue  # Never change reviewed wording, scope or decisions by similarity.
                # Alias retries and handoffs must use the same call/proposal pair.
                target = item['id'] if item else clause['id']
                origin = self._hash(data, call+'\n'+target)
                if origin in data['origins']:
                    if item and row['route'] not in item['routes']:
                        item['routes'].append(row['route']);item['version']+=1;metadata_changed=True
                    continue
                if len(data['origins']) >= MAX_ORIGINS or (item is None and len(data['patterns']) >= MAX_PATTERNS):
                    break  # Bounded collection; no eviction/relearning inflation.
                if item is None:
                    covered = next((m['id'] for m in catalog if m['kind'] == clause['kind'] and normalized(m['body']) == clause['body']), None)
                    label=''
                    for token in [w for w in clause['body'].split() if w not in STOP][:7]:
                        if len(label+' '+token)>80:break
                        label=(label+' '+token).strip()
                    item = {**clause, 'label':label, 'version':1,
                            'state':'covered' if covered else 'collecting', 'covered_by':covered,
                            'count':0, 'routes':[], 'accepted':0, 'not_this_call':0, 'feedback':[]}
                    data['patterns'][clause['id']] = item
                    matches[key] = item
                item['count'] += 1
                if row['route'] not in item['routes']:
                    if item['routes']:item['version']+=1
                    item['routes'].append(row['route'])
                if item['state'] == 'collecting' and item['count'] >= THRESHOLD:
                    item['state'] = 'pending'
                data['origins'].append(origin); changed += 1
            if changed or metadata_changed:
                data['revision'] += 1
                if self._batch_data is None:
                    self._save(data)
            return changed

    def snapshot(self):
        with self.lock:
            catalog = self.catalog_loader()
            words = vocabulary(catalog)
            data = self._read()
            patterns = []
            for item in data['patterns'].values():
                if (not isinstance(item, dict) or item.get('kind') not in KINDS
                        or not re.fullmatch(r'learned-[a-f0-9]{24}', item.get('id', ''))
                        or not all(safe_text(item.get(key), words, label=key=='label') for key in ('phrase', 'body', 'label'))
                        or item.get('state') not in {'collecting','pending','approved','rejected','disabled','covered'}):
                    raise LearningUnavailable('Private learning data needs review. No learned macros were loaded.')
                patterns.append({**{k:copy.deepcopy(v) for k,v in item.items() if k != 'feedback'},
                                 'state':review_state(item)})
            patterns.sort(key=lambda p:(p['state'] != 'pending', -p['count'], p['id']))
            return {'format':1, 'template_learning':True, 'revision':data['revision'], 'settings_version':data['settings_version'],
                    'enabled':data['enabled'], 'threshold':THRESHOLD,
                    'pending_count':sum(p['state']=='pending' for p in patterns),
                    'at_capacity':len(data['patterns'])>=MAX_PATTERNS or len(data['origins'])>=MAX_ORIGINS,
                    'patterns':patterns,
                    'approved':[p for p in patterns if p['state']=='approved'],
                    'privacy':'Generalized allowlisted phrases only. Uncertain clauses are withheld. Submitted phrases are not posting receipts.'}

    def change(self, payload):
        if not isinstance(payload, dict):
            raise ValueError('Choose a learning action.')
        action = payload.get('action')
        with self.lock:
            data = self._read()
            catalog = self.catalog_loader(); words = vocabulary(catalog)
            if action == 'combine':
                fields = {'action','sources','label','phrase','body','shortcut'}
                sources = payload.get('sources')
                if (set(payload)!=fields or not isinstance(sources,list) or not 2 <= len(sources) <= 8
                        or any(not isinstance(s,dict) or set(s)!={'id','expected_version'}
                               or not isinstance(s['id'],str) or type(s['expected_version']) is not int for s in sources)
                        or len({s['id'] for s in sources})!=len(sources)):
                    raise ValueError('Choose two to eight reviewed fragments to combine.')
                selected = [data['patterns'].get(s['id']) for s in sources]
                if any(not p or p['version']!=s['expected_version'] or p['count']<THRESHOLD
                       or review_state(p) not in {'approved','pending'} or p['kind']=='template' for s,p in zip(sources,selected)):
                    raise ValueError('A selected fragment changed. Review the combination again before approving.')
                callers = {p['caller'] for p in selected if p['caller']}
                routes = set.intersection(*(set(p.get('approved_routes',[]) if p['state']=='approved' else p['routes']) for p in selected))
                if len(callers)>1 or not routes:
                    raise ValueError('Combine only fragments for the same caller type and an already shared workflow.')
                if len(data['patterns'])>=MAX_PATTERNS:
                    raise ValueError('Private collection is full. No fragments were changed.')
                caller = next(iter(callers),None)
                item = {'id':pattern_id('template',caller,payload.get('phrase')), 'kind':'template',
                        'caller':caller, 'count':min(p['count'] for p in selected), 'routes':sorted(routes),
                        'state':'pending','version':0,'covered_by':None,'accepted':0,'not_this_call':0,'feedback':[],
                        'combined_from':[p['id'] for p in selected]}
                if item['id'] in data['patterns']:
                    raise ValueError('A complete template already covers this trigger. Review that template instead.')
                self._approve(item,{**payload,'kind':'template'},data,catalog,words)
                item['version']=1
                data['patterns'][item['id']]=item
                # One atomic write after every check; originals remain available
                # for audit/re-approval, but no longer compete as suggestions.
                for p in selected:
                    p['state']='disabled';p['version']+=1
            elif action in {'settings','reset'}:
                fields = {'action','expected_version','enabled'} if action=='settings' else {'action','expected_version','confirm'}
                if set(payload) != fields or type(payload.get('expected_version')) is not int or payload['expected_version'] != data['settings_version']:
                    raise ValueError('Learning settings changed. Reopen the review before saving.')
                if action == 'settings':
                    if type(payload.get('enabled')) is not bool:
                        raise ValueError('Choose whether learning is enabled.')
                    data['enabled'] = payload['enabled']
                else:
                    if payload.get('confirm') != 'DELETE LEARNING DATA':
                        raise ValueError('Confirm deletion of learning data only.')
                    data.update(patterns={}, origins=[], forgotten=[], salt=secrets.token_hex(32), enabled=False)
                data['settings_version'] += 1
            else:
                item = data['patterns'].get(payload.get('id')) if isinstance(payload.get('id'), str) else None
                if not item or type(payload.get('expected_version')) is not int or payload['expected_version'] != item['version']:
                    raise ValueError('This proposal changed or was removed. Reopen it before continuing.')
                common = {'action','id','expected_version'}
                if action == 'approve':
                    if set(payload) not in (common|{'label','body','phrase','kind'},common|{'label','body','phrase','kind','shortcut'}) or review_state(item) not in {'pending','rejected','disabled','approved'} or item['count'] < THRESHOLD:
                        raise ValueError('Choose one pending or disabled proposal to review.')
                    if item.get('combined_from') and payload.get('kind')!='template':
                        raise ValueError('Keep combined wording together as a complete call template.')
                    self._approve(item,payload,data,catalog,words)
                elif action in {'reject','disable','forget'} and set(payload)==common:
                    if action=='forget':
                        forgotten = {item['id'][8:], match_id(item)[8:]} - set(data['forgotten'])
                        if len(data['forgotten']) + len(forgotten)>2000:
                            raise ValueError('The private forget list is full. Clear learning data and pause before collecting again.')
                        data['forgotten'].extend(sorted(forgotten)); del data['patterns'][item['id']]
                    elif action=='disable' and item['state']=='approved':
                        item['state']='disabled'
                    elif action=='reject' and item['state'] in {'pending','collecting','disabled','rejected'}:
                        item['state']='rejected'
                    else:
                        raise ValueError('This proposal is not available for that action.')
                elif action=='feedback' and set(payload)==common|{'event','nonce'}:
                    nonce=payload.get('nonce')
                    if (item['state']!='approved' or payload.get('event') not in {'accepted','not_this_call'}
                            or not isinstance(nonce,str) or not re.fullmatch(r'[a-zA-Z0-9-]{8,80}',nonce)):
                        raise ValueError('This approved macro is no longer available for feedback.')
                    if not data['enabled']:
                        return self.snapshot()
                    token=self._hash(data,nonce)
                    if token in item['feedback']:
                        return self.snapshot()
                    item[payload['event']]=min(item[payload['event']]+1,1_000_000); item['feedback']=(item['feedback']+[token])[-256:]
                else:
                    raise ValueError('Choose a supported learning review action.')
                if action != 'feedback' and action != 'forget':
                    item['version']+=1
            data['revision']+=1
            self._save(data)
            return self.snapshot()

    @staticmethod
    def _approve(item, payload, data, catalog, words):
        shortcut=payload.get('shortcut',item.get('shortcut',''))
        if (payload.get('kind') not in KINDS or not all(safe_text(payload.get(k),words,label=k=='label') for k in ('label','body','phrase'))
                or not isinstance(shortcut,str) or shortcut and not safe_text(shortcut,words)):
            raise ValueError('Use short generalized wording without names, contacts, addresses, numbers, policy rules or commands. Unrecognized details cannot be approved.')
        if RECEIPT.search(payload['body']):
            raise ValueError('Posting, sending, merge and identity outcomes must use their existing verified workflow, not a learned rule.')
        body,phrase=normalized(payload['body']),normalized(payload['phrase'])
        roles={role for text in (phrase,body,normalized(shortcut)) for role in CALLERS if role!='caller' and text.startswith(role+' ')}
        if len(roles)>1 or item['caller'] and roles and roles!={item['caller']}:
            raise ValueError('Keep this proposal with its original caller type. Different caller wording needs its own reviewed pattern.')
        caller=item['caller'] or next(iter(roles),None)
        if any(m['kind']==payload['kind'] and normalized(m['body'])==body for m in catalog):
            raise ValueError('This wording is already in the existing macros. Use that macro rather than adding a duplicate.')
        triggers={phrase,normalized(shortcut)}-{''}
        if any(p['id']!=item['id'] and p['state']=='approved' and p['id'] not in item.get('combined_from',[])
               and (normalized(p['body'])==body or triggers & {normalized(p['phrase']),normalized(p.get('shortcut',''))}) for p in data['patterns'].values()):
            raise ValueError('An approved private macro already covers this wording or trigger.')
        item.update(label=safe_text(payload['label'],words,label=True),body=safe_text(payload['body'],words),
                    phrase=safe_text(payload['phrase'],words),shortcut=safe_text(shortcut,words) if shortcut else '',
                    kind=payload['kind'],state='approved',approved_routes=list(item['routes']),caller=caller)

    def backfill(self, rows):
        if not isinstance(rows, list):
            raise ValueError('Choose saved Notes or Escalations to review.')
        with self.lock:
            data=self._read();revision=data['revision']
            catalog=self.catalog_loader()
            self._batch_data=data;self._batch_catalog=catalog
            try:
                self._batch_matches=match_index(data['patterns'])
                changed=sum(self.observe(row) for row in rows[-1000:])
                if data['revision']!=revision:self._save(data)
            finally:
                self._batch_data=None;self._batch_catalog=None;self._batch_matches=None
            return {**self.snapshot(), 'reviewed_limit':1000, 'new_observations':changed}
