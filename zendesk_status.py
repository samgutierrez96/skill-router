"""Read-only, batched ticket status for display; never execution evidence."""
import time

from zendesk_notes import DraftReadAPI, NoteAPI
from zendesk_review import ReviewUnavailable, ticket_id

LABELS = {'new':'New', 'open':'Open', 'pending':'Pending', 'hold':'On hold',
          'solved':'Solved', 'closed':'Closed', 'deleted':'Deleted'}


def _actor(api):
    # The pinned constructor already checked the actor for this operation.
    # Legacy sessions still need their own live identity read.
    actor = getattr(api, 'actor_metadata', None)
    if isinstance(actor, dict) and isinstance(getattr(api, 'operator_binding', None), dict):
        return actor
    return api._request('GET', '/api/v2/users/me.json').get('user')


def draft_access(number, *, ticket=None, api_factory=None, solved_note_requester=None):
    """Fresh, exact ownership check for drafting; no names, comments or writes."""
    number = ticket_id(number)
    unknown = {'ownership':'unknown', 'draft_allowed':False,
               'draft_blocker':'Assignment could not be verified. Check Zendesk before drafting.'}
    try:
        api = (api_factory or DraftReadAPI)()
        if ticket is None:
            ticket = api._request('GET', f'/api/v2/tickets/{number}.json').get('ticket')
        if not isinstance(ticket, dict) or ticket_id(ticket.get('id')) != number:
            return unknown
        if solved_note_requester is not None:
            if (type(solved_note_requester) is not int or solved_note_requester <= 0
                    or ticket.get('requester_id') != solved_note_requester or ticket.get('status') != 'solved'):
                return {**unknown,'draft_blocker':'The continuing ticket or requester changed. Review it again before drafting a note.'}
        elif ticket.get('status') not in {'new','open','pending','hold'}:
            return {'ownership':'unknown', 'draft_allowed':False,
                    'draft_blocker':'This ticket is no longer active. No draft was started.'}
        owner = ticket.get('assignee_id')
        if 'assignee_id' in ticket and owner is None:
            return {'ownership':'unassigned', 'draft_allowed':True}
        if type(owner) is not int or owner <= 0:
            return unknown
        actor = _actor(api)
        if (not isinstance(actor, dict) or type(actor.get('id')) is not int or actor['id'] <= 0
                or actor.get('role') not in {'agent','admin'} or actor.get('active') is not True
                or actor.get('suspended') is True):
            return unknown
        if owner != actor['id']:
            blocked={'ownership':'elsewhere', 'draft_allowed':False,
                     'draft_blocker':'Assigned elsewhere · Viewing only. Reply drafting is unavailable while another agent owns this ticket.'}
            # Identity evidence only. This never enables normal drafting or grants write access.
            if (type(ticket.get('requester_id')) is int and ticket['requester_id']>0
                    and type(ticket.get('group_id')) is int and ticket['group_id']>0
                    and isinstance(ticket.get('updated_at'),str) and ticket['updated_at']):
                blocked['note_assignment']={'ticket_id':number,'actor_id':actor['id'],
                    **{key:ticket[key] for key in ('requester_id','assignee_id','group_id','status','updated_at')}}
            return blocked
        return {'ownership':'yours', 'draft_allowed':True}
    except (ReviewUnavailable, TypeError, AttributeError):
        return unknown


def read_ownership(rows, api):
    """Best-effort display metadata; failed ownership reads never hide status."""
    active = {number:row for number,row in rows.items() if row['status'] in {'open','new'}}
    result, assigned = {}, {}
    for number,row in active.items():
        owner = row.get('assignee_id')
        if 'assignee_id' in row and owner is None:
            result[number] = {'ownership':'unassigned'}
        elif type(owner) is int and owner > 0:
            assigned[number] = owner
    if not assigned:
        return result
    try:
        actor = _actor(api)
        if (not isinstance(actor, dict) or type(actor.get('id')) is not int or actor['id'] <= 0
                or actor.get('role') not in {'agent','admin'} or actor.get('active') is not True
                or actor.get('suspended') is True):
            return result
    except (ReviewUnavailable, TypeError, AttributeError):
        return result
    for number,owner in assigned.items():
        result[number] = {'ownership':'yours' if owner == actor['id'] else 'elsewhere'}
    others = sorted(set(assigned.values()) - {actor['id']})
    if others:
        try:
            users = api._request('GET', '/api/v2/users/show_many.json?ids=' + ','.join(map(str, others))).get('users', [])
            names = {user['id']:user['name'].strip()[:100] for user in users
                     if isinstance(user, dict) and type(user.get('id')) is int
                     and user['id'] in others and isinstance(user.get('name'), str) and user['name'].strip()}
            for number,owner in assigned.items():
                if owner in names:
                    result[number]['assignee_name'] = names[owner]
        except (ReviewUnavailable, TypeError, AttributeError):
            pass
    return result


def read_statuses(numbers, api_factory=NoteAPI):
    if not isinstance(numbers, list) or not 1 <= len(numbers) <= 100:
        raise ReviewUnavailable('Choose between 1 and 100 saved tickets.')
    numbers = list(dict.fromkeys(ticket_id(value) for value in numbers))
    api = api_factory()
    # No comments, requester records, form loading, model calls or writes.
    data = api._request('GET', '/api/v2/tickets/show_many.json?ids=' + ','.join(numbers))
    tickets = data.get('tickets')
    if not isinstance(tickets, list):
        raise ReviewUnavailable('Zendesk ticket statuses could not be read.')
    rows = {}
    for ticket in tickets:
        if not isinstance(ticket, dict):
            raise ReviewUnavailable('Zendesk returned an invalid ticket status.')
        number = ticket_id(ticket.get('id'))
        if number not in numbers or number in rows:
            raise ReviewUnavailable('Zendesk returned different ticket statuses.')
        if ticket.get('status') in LABELS:
            rows[number] = ticket
    custom = {}
    if any(row.get('custom_status_id') for row in rows.values()):
        try:
            statuses = api._request('GET', '/api/v2/custom_statuses.json').get('custom_statuses', [])
            custom = {row['id']:row for row in statuses if isinstance(row, dict)
                      and type(row.get('id')) is int and isinstance(row.get('agent_label'), str)}
        except (ReviewUnavailable, TypeError):
            pass  # A verified standard category is still useful without its custom label.
    ownership = read_ownership(rows, api)
    checked = time.time()
    result = []
    for number in numbers:
        row = rows.get(number)
        item = {'ticket_id':number, 'checked_at':checked, 'available':row is not None}
        if row:
            status = row['status']
            option = custom.get(row.get('custom_status_id'), {})
            label = option.get('agent_label', '').strip() if option.get('status_category') == status else ''
            item.update(status=status, label=label[:100] or LABELS[status])
            item['updated_at'] = str(row.get('updated_at') or '')[:60]
            if status in {'open','new'}:
                item.update(ownership.get(number, {'ownership':'unknown'}))
        result.append(item)
    return {'status':'finished', 'tickets':result, 'read_only':True}
