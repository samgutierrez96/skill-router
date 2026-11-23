"""Verified Zendesk assignment catalogs and exact reviewed assignment changes.

No routing rules or model calls: the owning workflow supplies recommendations.
Catalog reads are bounded and never follow remote pagination URLs.
"""
from zendesk_review import ReviewUnavailable


def positive_id(value):
    return type(value) is int and value > 0


def validate_choice(value):
    if (not isinstance(value, dict) or set(value) != {'group_id', 'assignee_id'}
            or not positive_id(value['group_id'])
            or value['assignee_id'] is not None and not positive_id(value['assignee_id'])):
        raise ReviewUnavailable('Choose a verified group and assignee, or explicitly choose Unassigned.')


def catalog(api, selected=None):
    # Options need the complete directory. Review/submit need fresh evidence
    # only for the exact chosen pair, not every other employee and membership.
    if selected is not None:
        validate_choice(selected)
    def pages(path, key, stop=None):
        rows = []
        for page in range(1, 21):
            data = api._request('GET', f'{path}?per_page=100&page={page}')
            batch = data.get(key)
            if not isinstance(batch, list) or any(not isinstance(v, dict) for v in batch):
                raise ReviewUnavailable('Assignment choices could not be verified. Keep the current assignment or use Zendesk.')
            rows.extend(batch)
            if (stop is not None and any(stop(row) for row in batch)) or not data.get('next_page'):
                return rows
        raise ReviewUnavailable('Assignment choices were incomplete. Keep the current assignment or use Zendesk.')

    groups = {v['id']: {'id': v['id'], 'name': v['name']}
              for v in pages('/api/v2/groups.json', 'groups',
                             (lambda row: row.get('id') == selected['group_id']) if selected else None)
              if positive_id(v.get('id')) and isinstance(v.get('name'), str) and v['name'].strip()
              and v.get('deleted') is not True and (selected is None or v['id'] == selected['group_id'])}
    matches = lambda row: (positive_id(row.get('group_id')) and positive_id(row.get('user_id'))
                           and row['group_id'] == selected['group_id'] and row['user_id'] == selected['assignee_id'])
    memberships = ([] if selected is not None and selected['assignee_id'] is None else
                   pages('/api/v2/group_memberships/assignable.json', 'group_memberships', matches if selected else None))
    pairs = {(v.get('group_id'), v.get('user_id')) for v in memberships
             if positive_id(v.get('group_id')) and positive_id(v.get('user_id')) and v['group_id'] in groups
             and (selected is None or matches(v))}
    user_ids = sorted({user for _, user in pairs})
    users = {}
    for start in range(0, len(user_ids), 100):
        chunk = user_ids[start:start + 100]
        data = api._request('GET', '/api/v2/users/show_many.json?ids=' + ','.join(map(str, chunk)))
        if not isinstance(data.get('users'), list):
            raise ReviewUnavailable('Assignees could not be verified. Keep the current assignment or use Zendesk.')
        for user in data['users']:
            if (not isinstance(user, dict) or not positive_id(user.get('id')) or user['id'] not in chunk):
                raise ReviewUnavailable('Zendesk returned an unexpected assignee.')
            if (user.get('role') in {'agent', 'admin'} and user.get('active') is True
                    and user.get('suspended') is not True and isinstance(user.get('name'), str) and user['name'].strip()):
                users[user['id']] = {'id': user['id'], 'name': user['name'],
                                     'email': user.get('email') or '',
                                     'group_ids': sorted(group for group, ident in pairs if ident == user['id'])}
    return {'available': True, 'groups': sorted(groups.values(), key=lambda v: (v['name'].casefold(), v['id'])),
            'users': sorted(users.values(), key=lambda v: (v['name'].casefold(), v['id']))}


def plan(context, selection):
    value = selection.get('assignment')
    if value is None:
        return None
    validate_choice(value)
    choices = context.get('assignment', {})
    if choices.get('available') is not True:
        raise ReviewUnavailable('Assignment choices are unavailable. Keep the current assignment or use Zendesk.')
    group = next((v for v in choices['groups'] if v['id'] == value['group_id']), None)
    user = next((v for v in choices['users'] if v['id'] == value['assignee_id']), None)
    if group is None or value['assignee_id'] is not None and (user is None or group['id'] not in user['group_ids']):
        raise ReviewUnavailable('Choose an active assignable agent in the selected Zendesk group.')
    ticket = context['ticket']
    if all(ticket.get(key) == value[key] for key in ('group_id', 'assignee_id')):
        return None
    return {**value, 'group_name': group['name'], 'assignee_name': user['name'] if user else 'Unassigned'}
