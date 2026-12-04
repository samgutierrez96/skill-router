"""Display-only progress metadata from the owning workflow's public commentary.

No tool payloads, reasoning, lookups, identity inference or action receipts.
The HTTP layer additionally binds this envelope to its original ticket/request.
"""
import re


FIELDS = {'opshub customer', 'opshub property', 'transaction side', 'current stage',
          'contact role', 'caller role', 'caller type', 'customer role',
          'stage checked', 'stage evidence', 'stage tag scope', 'stage pe type', 'stage tag'}


def from_event(event):
    item = event.get('item') or {}
    if (event.get('type') != 'item.completed' or item.get('type') != 'agent_message'
            or item.get('phase') != 'commentary'):
        return None
    text = item.get('text')
    if not isinstance(text, str) or len(text) > 8000:
        return None
    match = re.fullmatch(r'\s*<opshub-record-context ticket="([0-9]{5,15})">\r?\n'
                         r'([\s\S]+?)\r?\n</opshub-record-context>\s*', text)
    if not match:
        return None
    fields = set()
    lines = []
    for line in match[2].splitlines():
        key, separator, value = line.partition(':')
        key = key.strip().lower()
        if (not separator or key not in FIELDS or key in fields or not value.strip()
                or len(value) > 1200 or any(ord(char) < 32 for char in line)):
            return None
        fields.add(key)
        lines.append(line.strip())
    if not fields.intersection({'opshub customer', 'opshub property'}):
        return None
    return {'type':'record_context', 'ticket_id':match[1], 'context_text':'\n'.join(lines)}


def bind(entry, ticket_id, request_id):
    """Never route a preview by whichever ticket happens to be open now."""
    if (entry.get('type') != 'record_context' or not ticket_id
            or entry.get('ticket_id') != ticket_id or not request_id):
        return None
    # Revalidate the small envelope even when an alternate adapter emits it.
    checked = from_event({'type':'item.completed', 'item':{'type':'agent_message',
        'phase':'commentary', 'text':f'<opshub-record-context ticket="{ticket_id}">\n'
            + str(entry.get('context_text', '')) + '\n</opshub-record-context>'}})
    return {**checked, 'request_id':request_id, 'route':'zendesk'} if checked else None
