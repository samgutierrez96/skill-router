"""Display-only contact evidence from one turn. No lookups or action authority."""
import re

import opshub_messages as contacts
from zendesk_review import decode_result, ReviewUnavailable


CUSTOMER = 'https://opshub.apps.opendoor.com/customers/'
ROUTES = {'xa-notes','xa-admin-account-merge','xa-quick-slack','agent-verification'}


def attach(response, route, request_id):
    """Bind display evidence to the completed request, never an active tab."""
    records = response.pop('_profile_records', None)
    response.pop('profile_review', None)
    state = response.get('workflow') or {}
    call = response.get('notes_chat') or {}
    target = response.get('workflow_id') or response.get('task_workflow_id') or call.get('call_id')
    question = response.get('input_question') or state.get('question')
    if (not records or route not in ROUTES or not request_id or not target or not question
            or response.get('response_kind') in {'review','maintenance'}
            or response.get('status') not in {'finished','partial','needs_input'}
            or (state.get('draft_handoff') or {}).get('action') in ('manual_send','verify_delivery')
            or state.get('posted_note') or state.get('stage') == 'complete'
            or not (response.get('needs_input') or state.get('stage')=='needs_input')):
        return
    # A single linked customer is not automatically a contact review (e.g.
    # a profile link in a status update beside an unrelated question).
    if len(records) == 1 and route != 'xa-admin-account-merge':
        context = re.sub(r'```.*?(?:```|\Z)|(?m:^[ \t]*>[^\n]*)','',response.get('result') or '',flags=re.S)
        if not (re.search(r'\b(?:(?:contact|profile|opshub|phone|email|account) clean[ -]?up|'
                          r'(?:account|profile|admin) merge|merged profile|(?:primary|secondary|saved) (?:phone|number|email)|'
                          r'(?:number|phone|email) is (?:primary|secondary))\b',context,re.I)
                or re.search(r'\b(?:email|phone|number|name|contact|profile|account)\b',question,re.I)
                and re.search(r'\b(?:keep|retain|remove|merge|primary|secondary|correct|replace|consolidate|update)\b',question,re.I)):
            return
    response['profile_review'] = {'version':1,'route':route,'request_id':request_id,
        'workflow_id':target,'question':question,'records':records}


REFERENCE = re.compile(re.escape(CUSTOMER) + r'([a-fA-F0-9-]+)(?=/?(?:[\s)>\],.;]|$))')


def _text(value):
    return value.strip() if isinstance(value, str) and len(value) <= 254 and '\n' not in value else ''


def _phones(values):
    if isinstance(values, str):
        values = re.split(r'[,;/|\n]',values)
    return list(dict.fromkeys(v.strip() for v in values or [] if isinstance(v,str)
        and re.fullmatch(r'\+?[0-9(). -]{7,32}',v.strip()))) if isinstance(values,list) else []


class Candidates:
    """Do not persist a search index, raw result, or unrelated contacts."""
    def __init__(self):
        self.rows = {}
        self.conflicts = set()
        self.groups = []

    def observe(self,item):
        if (item.get('server') != 'opshub' or item.get('status') != 'completed'
                or item.get('error') or item.get('tool') not in ('list_customers','call_operation')):
            return
        args = item.get('arguments')
        if not isinstance(args,dict):
            return
        exact = item['tool']=='call_operation'
        if exact and args.get('operation_name') != 'GetRespondToSmsCustomer':
            return
        try:
            result = decode_result(item.get('result'))
            if not contacts._complete(result) or result.get('ok') is False:
                return
        except (ReviewUnavailable,TypeError,ValueError,AttributeError,RecursionError):
            return
        if exact:
            row = contacts._at(result,'customerService','get','customer')
            if not isinstance(row,dict) or row.get('uuid') != contacts._at(args,'variables','uuid'):
                return
            rows = [row]
        else:
            rows = contacts._at(result,'web','searchCustomers')
        if not isinstance(rows,list) or any(not isinstance(r,dict) or not contacts._uuid(r.get('uuid')) for r in rows):
            return
        group = []
        for row in rows:
            uid = row['uuid']
            if exact:
                name = ' '.join(filter(None,(_text(row.get('firstName')),_text(row.get('lastName'))))) or _text(row.get('name'))
                email = contacts._at(row,'primaryEmail','address','value')
                others = row.get('otherPhoneNumbers') or []
                if not isinstance(others,list):
                    continue
                phones = _phones([contacts._at(row,'primaryPhoneNumber','number','value')]
                                 + [contacts._at(p,'number','value') for p in others])
            else:
                name,email,phones = _text(row.get('full_name')),row.get('email'),_phones(row.get('phone_numbers'))
            record = {'link':CUSTOMER+uid, 'name':name,
                      'email':_text(email) if contacts._email(email) else '', 'phones':phones}
            old = self.rows.get(uid)
            if old and any(old[k] and record[k] and old[k].casefold()!=record[k].casefold() for k in ('name','email')):
                self.conflicts.add(uid)
            if exact or not old:
                self.rows[uid] = record
            group.append(uid)
        # Email-only output can bind a single complete, exact phone group.
        # It cannot promote an incidental name search or a truncated result.
        phone = _text(args.get('phone'))
        if re.fullmatch(r'\d{10}',phone):
            phone = '+1'+phone
        phone = contacts._phone(phone)
        limit = args.get('limit')
        if (not exact and phone and group and isinstance(limit,int) and len(rows)<limit
                and all(contacts._search_phone_matches(self.rows[u]['phones'],phone) for u in group)):
            self.groups.append(tuple(dict.fromkeys(group)))

    def project(self,text):
        if not self.rows or not isinstance(text,str):
            return None
        public = re.sub(r'```.*?(?:```|\Z)|(?m:^[ \t]*>[^\n]*)','',text,flags=re.S)
        references = REFERENCE.findall(public)
        ids = list(dict.fromkeys(references))
        if public.count(CUSTOMER) != len(references) or re.search(
                r'(?im)^[ \t]*(?:earlier|previous|prior|historical|unrelated|quoted|archived) [^:\n]*:',public):
            return None
        if not ids:
            offers = {e.lower() for e in re.findall(r'(?m)^[ \t]*(?:[-*•]|\d+[.)])\s+[^@\n]*?([\w.+-]+@[\w.-]+\.[a-zA-Z]{2,})\s*$',public)}
            matches = {group for group in self.groups if len(offers)==len(group)
                       and offers=={self.rows[u]['email'].lower() for u in group}}
            if len(matches)!=1:
                return None
            ids = list(matches.pop())
        if not ids or any(uid not in self.rows or uid in self.conflicts for uid in ids):
            return None
        if len(ids)==1 and re.search(r'\b(?:both|multiple|several|two|three|four|five|six|[2-9]|\d{2,})\s+(?:customer\s+)?(?:profiles|accounts|records)\b',public,re.I):
            return None
        # Never add contacts to the saved response that the workflow did not
        # disclose. In particular, keep withheld/placeholder addresses hidden.
        exposed = set(re.findall(r'[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}',public.lower()))
        def digits(v):
            return re.sub(r'^1(?=\d{10}$)','',re.sub(r'\D','',v))
        phones = {digits(v) for v in re.findall(r'(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b',
                                                re.sub(r'https?://\S+', '',public))}
        records = []
        for uid in ids:
            row = self.rows[uid]
            name = row['name'] if row['name'] in public else ''
            email = row['email'] if row['email'].lower() in exposed else ''
            numbers = [p for p in row['phones'] if digits(p) in phones]
            if not (name or email or numbers):
                return None
            records.append({'link':row['link'],'name':name,'email':email,'phones':numbers})
        return records
