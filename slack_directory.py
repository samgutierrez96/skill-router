"""Read-only Opendoor people and channel search. No model turn or roster file."""
import atexit
import json
import os
import re
import shutil
import threading
import time
import unicodedata
from difflib import SequenceMatcher

import app_server


SEARCH = ('codex_apps', 'slack.slack_search_users')
JOINED = ('codex_apps', 'slack.slack_list_user_channels')
CHANNELS = ('codex_apps', 'slack.slack_search_channels')


def channel_fragment(payload):
    if (not isinstance(payload, dict) or set(payload) != {'channel'}
            or not isinstance(payload['channel'], str)
            or not re.fullmatch(r'[a-z0-9_-]{0,80}', payload['channel'])):
        raise ValueError()
    return payload['channel']


def name_parts(payload):
    if not isinstance(payload, dict) or set(payload) != {'name'}:
        raise ValueError()
    name = payload['name']
    if not isinstance(name, str) or not 2 <= len(name) <= 80:
        raise ValueError()
    parts = name.split(' ')
    if len(parts) > 4 or any(not re.fullmatch(r"[^\W\d_][^\W\d_’'-]*(?:[’'-][^\W\d_]+)*", p)
                           for p in parts):
        raise ValueError()
    return [p.lower() for p in parts]


def content(result, key='results'):
    if not isinstance(result, dict) or result.get('isError') or result.get('error'):
        raise RuntimeError()
    payload = result.get('structuredContent') or {}
    if key not in payload:
        payload = json.loads(next(b['text'] for b in result['content'] if b.get('type') == 'text'))
    return payload[key]


def joined_channels(call):
    args = {'types':'public_channel,private_channel', 'exclude_archived':True,
            'shared':'any', 'format':'names_only', 'limit':200}
    names = set()
    for _ in range(5):
        raw = content(call(*JOINED, dict(args)), 'result')
        if not raw.startswith('## My Channels'):
            raise RuntimeError()
        names.update(re.findall(r'(?m)^#([a-z0-9_-]{1,80})$', raw))
        cursor = re.search(r'Use cursor: "([^"]+)"', raw)
        if not cursor:
            break
        args['cursor'] = cursor[1]
    return sorted(names)


def public_channels(call, fragment):
    # Slack can also return description-only hits. Match names locally, and
    # follow cursors for specific searches without paging through broad ones.
    words = re.findall(r'[a-z0-9]+', fragment)
    args = {'keywords':words, 'natural_language_query':'', 'channel_types':'public_channel',
            'include_archived':False, 'limit':20, 'response_format':'concise'}
    names = set()
    for _ in range(5 if len(max(words, key=len)) >= 4 else 1):
        raw = content(call(*CHANNELS, dict(args)))
        if 'No results found.' not in raw and '## Channels' not in raw:
            raise RuntimeError()
        for name in re.findall(r'(?m)^\d+\. #([a-z0-9_-]{1,80}) \(C[A-Z0-9]+\) - public_channel .* - Not Archived\s*$', raw):
            compact = re.sub('[-_]', '', name)
            if all(word in compact for word in words):
                names.add(name)
        cursor = re.search(r'Use cursor: "([^"]+)"', raw)
        if not cursor or cursor[1] == args.get('cursor'):
            break
        args['cursor'] = cursor[1]
    return sorted(names)


def members(result):
    raw = content(result)
    if 'No results found.' in raw and 'User ID:' not in raw:
        return []
    records = re.split(r'(?m)^### Result \d+ of \d+\s*$', raw)[1:]
    if not records:
        raise RuntimeError()
    people = {}
    for record in records:
        fields = re.findall(r'(?m)^(Name|User ID|Title|Email|Permalink):[ \t]*(.*)$', record)
        data = dict(fields)
        uid, name = data.get('User ID', ''), data.get('Name', '')
        if (len(fields) != len(data) or not re.fullmatch(r'[UW][A-Z0-9]{5,19}', uid)
                or not re.fullmatch(r"[^\W\d_][\w .,’'()\-]{0,90}", name)
                or not re.fullmatch(r'[\w.+-]+@opendoor\.com', data.get('Email',''), re.I)
                or ('Permalink' in data and not data['Permalink'].endswith('/team/' + uid + ')'))):
            continue
        person = {'id':uid, 'name':name, 'title':data.get('Title','')[:90],
                  'handle':data['Email'].split('@')[0][:64]}
        if uid in people and person != people[uid]:
            raise RuntimeError()
        people[uid] = person
    return list(people.values())


def fold(text):
    return ''.join(c for c in unicodedata.normalize('NFKD', text.casefold()) if c.isalnum())


def ranked(parts, people):
    """Rank name prefixes before close spellings. Never rank by role or assign a case."""
    matches = []
    for person in people:
        words = [fold(word) for word in person['name'].split()]
        words += [fold(word) for word in re.split(r'[._-]', person['handle'])]
        score = 0
        for part in map(fold, parts):
            if part in words:
                continue
            if any(word.startswith(part) for word in words):
                score += 1
            elif len(part) >= 4 and any(SequenceMatcher(None, part, word[:len(part)+1]).ratio() >= .72
                                        for word in words):
                score += 5
            else:
                break
        else:
            matches.append((score, person))
    return [p for _, p in sorted(matches, key=lambda row:row[0])[:8]]


class Directory:
    """Serialize a dedicated ephemeral search scope, independent of active work."""
    def __init__(self):
        self.lock = threading.Lock()
        self.client = None
        self.scope = None
        self.last_used = 0

    def close(self):
        if self.client:
            self.client.close()
        self.client = self.scope = None

    def channels(self, fragment, workspace):
        if not fragment:
            return self._read(workspace, JOINED, joined_channels)
        if len(fragment)<2 or not re.search('[a-z]',fragment):
            return []
        return self._read(workspace, CHANNELS, lambda call:public_channels(call,fragment))

    def search(self, parts, workspace):
        def people(call):
            def lookup(words):
                return members(call(*SEARCH, {'keywords':words, 'limit':20,
                    'natural_language_query':'', 'response_format':'detailed'}))
            results = ranked(parts, lookup(parts))
            if not results and len(parts[-1]) >= 4:
                # Bound spelling recovery to name fragments, never scan the roster.
                results = ranked(parts, lookup(parts[:-1] or [parts[0][:3]]))
                if not results and len(parts)>1:
                    results = ranked(parts, lookup(parts[-1:]))
            return results
        return self._read(workspace, SEARCH, people)

    def _read(self, workspace, tool, read):
        with self.lock:
            if app_server.permission_settings()['approvalPolicy'] != 'never':
                self.close()
                raise RuntimeError()
            try:
                if (not self.client or time.monotonic() - self.last_used > 300
                        or self.client.workspace != str(workspace) or not self.client.ensure_started()):
                    self.close()
                    binary = os.environ.get('SKILL_ROUTER_CODEX_BIN') or shutil.which('codex')
                    if not binary:
                        raise RuntimeError()
                    self.client = app_server.AppServer(binary, workspace)
                    self.scope = self.client.start_isolated_tools_thread(os.environ['SKILL_ROUTER_CODEX_MODEL'])
                with self.client.direct_tools(self.scope, {tool}, tool_timeouts={tool:8},
                                              wait_for_startup=True) as call:
                    results = read(call)
                    self.last_used = time.monotonic()
                    return results
            except Exception:
                self.close()
                raise


directory = Directory()
atexit.register(directory.close)
