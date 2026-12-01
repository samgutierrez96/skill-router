"""Bounded, read-only history from requester-verified linked Zendesk tickets.

Saved links are lookup hints, never message, identity, merge or delivery evidence.
Closed tickets remain readable; this path has no workflow or submission access.
"""
import time

from opshub_messages import _email, _phone
from zendesk_review import ReviewUnavailable, client, summary, ticket_id


def _record(data):
    if not isinstance(data, dict) or any(data.get(key) for key in ('error','errors','_error','isError','_dry_run')):
        raise ReviewUnavailable('The linked ticket response could not be verified.')
    return data


def _requester(ticket, number):
    if not isinstance(ticket, dict) or ticket_id(ticket.get('id')) != number:
        raise ReviewUnavailable('The linked history did not match the requested ticket.')
    requester = ticket.get('requester')
    identity = ticket.get('requester_id')
    if (type(identity) is not int or identity <= 0 or not isinstance(requester, dict)
            or ('id' in requester and (type(requester['id']) is not int or requester['id'] != identity))):
        raise ReviewUnavailable('The ticket requester could not be verified. Linked history was not connected.')
    return identity, _email(requester.get('email')), _phone(requester.get('phone'))


def _same_requester(current, related):
    # Never match on names, properties or message prose. Conflicting current
    # contacts fail closed even when a different contact happens to match.
    a, email, phone = current
    b, other_email, other_phone = related
    if (email and other_email and email != other_email) or (phone and other_phone and phone != other_phone):
        return False
    return a == b or bool(email and email == other_email) or bool(phone and phone == other_phone)


def read_threads(number, related_numbers, reader=None):
    number = ticket_id(number)
    if not isinstance(related_numbers, list) or not 1 <= len(related_numbers) <= 3:
        raise ReviewUnavailable('Choose one to three linked tickets for conversation history.')
    numbers = list(dict.fromkeys(ticket_id(value) for value in related_numbers))
    if number in numbers:
        raise ReviewUnavailable('Linked history must be separate from the selected ticket.')
    read = reader or client.call
    record = _record(read('get_ticket', {'ticket_id':int(number)}))
    current = _requester(record.get('ticket', record), number)
    histories, unavailable = [], []
    for linked in numbers:
        try:
            record = _record(read('get_ticket', {'ticket_id':int(linked)}))
            ticket = record.get('ticket', record)
            identity = _requester(ticket, linked)
            if not _same_requester(current, identity):
                unavailable.append({'ticket_id':linked, 'message':'Requester match could not be verified; history was not connected.'})
                continue
            thread = _record(read('get_ticket_comments', {'ticket_id':int(linked), 'full':True}))
            if thread.get('ticket_id') is not None and ticket_id(thread['ticket_id']) != linked:
                raise ReviewUnavailable('The conversation belongs to another linked ticket.')
            rows = thread.get('comments')
            if not isinstance(rows, list):
                raise ReviewUnavailable('The linked conversation could not be read.')
            public = [row for row in rows if isinstance(row, dict) and row.get('public') is True
                and type(row.get('author_id')) is int and row['author_id'] > 0]
            comments, seen, remaining = [], set(), 24000
            for row in reversed(public):
                ident = row.get('id')
                if type(ident) is not int or ident <= 0 or ident in seen:
                    continue
                if len(comments) >= 12 or remaining <= 0:
                    break
                seen.add(ident)
                body = str(row.get('body') or '')
                clipped = body[:min(6000, remaining)]
                comments.append({'id':ident, 'public':True, 'author_id':row['author_id'],
                    'created_at':str(row.get('created_at') or '')[:60], 'body':clipped,
                    'truncated':len(clipped) < len(body)})
                remaining -= len(clipped)
            comments.reverse()
            partial = any(thread.get(key) for key in ('next_page','next_cursor','has_more','hasMore','truncated','_truncated'))
            partial = partial or any(isinstance(thread.get(key), dict) and any(thread[key].get(flag)
                for flag in ('next_page','next_cursor','has_more','hasMore')) for key in ('meta','pagination'))
            partial = partial or (type(thread.get('count')) is int and thread['count'] > len(rows))
            histories.append({**summary(ticket), 'comments':comments, 'customer_author_ids':[identity[0]],
                'omitted_comments':max(0, len(public)-len(comments)), 'partial':bool(partial), 'read_only':True})
        except ReviewUnavailable:
            unavailable.append({'ticket_id':linked, 'message':'Linked ticket history is unavailable. No ticket was changed.'})
    return {'status':'finished', 'ticket_id':number, 'requester_id':current[0],
        'requester_email':current[1], 'requester_phone':current[2], 'related_ticket_ids':numbers,
        'tickets':histories, 'unavailable':unavailable, 'checked_at':time.time(), 'read_only':True}
