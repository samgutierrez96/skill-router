"""Read-only, batched ticket status for display; never execution evidence."""
import time

from zendesk_notes import NoteAPI
from zendesk_review import ReviewUnavailable, ticket_id

LABELS = {'new':'New', 'open':'Open', 'pending':'Pending', 'hold':'On hold',
          'solved':'Solved', 'closed':'Closed', 'deleted':'Deleted'}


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
        result.append(item)
    return {'status':'finished', 'tickets':result, 'read_only':True}
