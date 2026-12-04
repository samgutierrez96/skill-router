"""Transport-only audience intent for the exact customer-reply deliverable.

Do not infer contact policy from ticket content, an escalation or a private note.
The workflow owns that decision. Its held/no-reply/operator placeholder must not
be mistaken for a public message. Shared cases keep TicketSubmit in parity.
"""
import re


def _operator_placeholder(text):
    if not text.startswith('['):
        return False
    depth = 0
    for char in text:
        if char == '[':
            depth += 1
        elif char == ']':
            if not depth:
                return False
            depth -= 1
        elif not depth and char.strip():
            return False
    return depth == 0


def reply_intent(value):
    text = re.sub(r'^(?:customer\s+)?(?:reply|response)\s*:\s*', '', str(value or '').strip(), flags=re.I)
    if not text:
        return {'kind':'internal_note', 'reason':'empty'}
    directive = re.sub(r'^\[\s*', '', text)
    if (re.match(r'(?i)^(?:(?:(?:customer|public)\s+)?(?:reply|response)|outbound(?:\s+(?:message|reply))?)\s+(?:(?:is|was|remains)\s+)?(?:held|withheld|on\s+hold|paused|blocked|not\s+(?:sent|approved))\b', directive)
            or re.match(r'(?i)^(?:hold|withhold|pause)\s+(?:off\s+on\s+)?(?:sending\s+)?(?:(?:the|any)\s+)?(?:(?:customer|public|outbound)\s+)?(?:reply|response|message)\b', directive)):
        return {'kind':'internal_note', 'reason':'held'}
    if re.match(r'(?i)^(?:no\s+(?:(?:customer\s+)?(?:reply|response)|outbound(?:\s+(?:message|reply))?|need\s+to\s+(?:reply|respond))|do\s+not\s+(?:reply|respond|send)|not\s+applicable|n/a|(?:private\s+)?internal\s+(?:note|reply)\s+only|internal[ -]only)\b', directive):
        return {'kind':'internal_note', 'reason':'no_reply'}
    if _operator_placeholder(text):
        return {'kind':'internal_note', 'reason':'operator_placeholder'}
    return {'kind':'customer_reply', 'reason':'reply'}
