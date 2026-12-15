"""Fixed-host transport; shared local pacing and bounded read/rejection retries.

No initialization I/O, credential logging, background sends or retries of an
ambiguous write. This cannot reserve capacity used by other Zendesk clients.
"""
import base64
from contextlib import contextmanager
from email.utils import parsedate_to_datetime
import hashlib
import http.client
import json
import math
import os
from pathlib import Path
import random
import re
import socket
import sqlite3
import ssl
import stat
import time
import urllib.error

from zendesk_review import ReviewUnavailable, ReviewSignInRequired

HOST = 'https://opendoor.zendesk.com'
ROOT = Path(__file__).resolve().parent


class RateLimited(ReviewUnavailable):
    code = 'rate_limited'

    def __init__(self, seconds):
        self.retry_after = max(1, math.ceil(seconds))
        super().__init__(f'Zendesk capacity is low. Wait at least {self.retry_after} seconds, then refresh and review again. No automatic background retry is scheduled.')


class WriteApprovalExpired(ReviewUnavailable):
    pass


def private_text(path):
    """Local files only. Never evaluate shell syntax or echo invalid content."""
    path = Path(path).expanduser().resolve(strict=True)
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_size > 65536:
        raise ValueError('An owner-only local configuration file is required.')
    return path.read_text()


def api_credentials():
    import zendesk_operator
    binding = zendesk_operator.settings()
    if binding:
        return zendesk_operator.credentials(binding)
    activation_enabled = False
    state = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', ROOT/'.runtime'))
    activation = state/'zendesk-api.json'
    if 'SKILL_ROUTER_ZENDESK_ENV_FILE' not in os.environ and activation.exists():
        try:
            settings = json.loads(private_text(activation))
            if not isinstance(settings,dict) or type(settings.get('enabled')) is not bool:
                raise ValueError()
            if settings['enabled'] is False:
                return None  # Staged credentials must not replace the working session.
            activation_enabled = True
        except (OSError,ValueError,TypeError):
            raise ReviewSignInRequired('The local Zendesk API activation setting is invalid. Check the owner-only configuration.') from None
    path = Path(os.environ.get('SKILL_ROUTER_ZENDESK_ENV_FILE', state/'zendesk.env'))
    return token_credentials(path, required=activation_enabled or 'SKILL_ROUTER_ZENDESK_ENV_FILE' in os.environ)


def token_credentials(path, *, email=None, required=True):
    """Explicit token snapshot; does not activate or change the global session.

    The SMS connection may authenticate the independently verified operator's
    email. Its caller must verify /users/me matches that operator before use.
    """
    path = Path(path)
    if not path.exists() and not required:
        return None  # Preserve the existing session when API auth is not configured.
    try:
        values = {}
        for line in private_text(path).splitlines():
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            key, value = line.split('=', 1)
            if key.strip() in values:
                raise ValueError()
            values[key.strip()] = value.strip().strip('\"\'')
        token = values.get('ZENDESK_API_TOKEN','')
        if not token and not required:
            return None  # An unfilled template must not disable the current session.
        email = values['ZENDESK_EMAIL'] if email is None else email
        if (values.get('ZENDESK_SUBDOMAIN') != 'opendoor' or not re.fullmatch(r'[^\s:@/]+@[^\s:/]+', email)
                or not re.fullmatch(r'[A-Za-z0-9_-]{16,256}', token)):
            raise ValueError()
        raw = f'{email}/token:{token}'.encode()
        return {'Authorization':'Basic '+base64.b64encode(raw).decode()}, hashlib.sha256(raw).hexdigest()
    except (OSError, ValueError, KeyError, UnicodeError):
        raise ReviewSignInRequired('Complete the owner-only Zendesk API credentials file with the Opendoor subdomain, agent email and API token. Credentials were not displayed or sent.') from None


def seconds(value, fallback=60):
    try:
        result = float(value)
        return max(0, result) if math.isfinite(result) else fallback
    except (ValueError, TypeError):
        return fallback


# Zendesk reports the account ceiling on every response (700/min here). A fixed
# 0.5s local gate held Router to 120/min and added seconds to every multi-step
# send while the account sat near a tenth of its quota, so pace against the
# reported ceiling with headroom and keep the header-driven brake below.
ACCOUNT_FALLBACK_LIMIT = 700.0
ACCOUNT_HEADROOM = 0.5
ACCOUNT_MIN_INTERVAL = 0.1
ACCOUNT_MAX_INTERVAL = 0.5


def account_interval(limit, remaining):
    """Seconds between account-wide calls from the last reported headroom."""
    try:
        limit = float(limit)
    except (TypeError, ValueError):
        limit = 0.0
    if not math.isfinite(limit) or limit <= 0:
        limit = ACCOUNT_FALLBACK_LIMIT
    interval = 60.0 / (limit * ACCOUNT_HEADROOM)
    try:
        remaining = float(remaining)
    except (TypeError, ValueError):
        remaining = limit
    # Other Opendoor clients share this account, so ease off well before the
    # header brake has to stop a send.
    if math.isfinite(remaining) and remaining / limit < 0.25:
        interval *= 2
    return min(ACCOUNT_MAX_INTERVAL, max(ACCOUNT_MIN_INTERVAL, interval))


def retry_delay(value, now):
    if value is None:
        return 30.0
    try:
        return max(1, parsedate_to_datetime(value).timestamp()-now)
    except (ValueError, TypeError, OverflowError):
        return max(1, seconds(value, 30))


class Budget:
    """Across Router threads/processes/restarts; contains no customer payloads.

    The per-ticket bucket uses a digest, never a plaintext ticket identifier.
    Account pacing follows the ceiling Zendesk reports with each response while
    the per-ticket and update ceilings stay deliberately below their caps.
    """
    def __init__(self, path=None, clock=time.time):
        state = Path(os.environ.get('SKILL_ROUTER_STATE_DIR', ROOT/'.runtime'))
        self.path, self.clock = Path(path) if path else state/'zendesk-budget.sqlite3', clock

    @contextmanager
    def db(self):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR | getattr(os, 'O_NOFOLLOW', 0), 0o600)
        os.close(fd)
        os.chmod(self.path, 0o600)
        db = sqlite3.connect(self.path, timeout=5)
        try:
            db.execute('CREATE TABLE IF NOT EXISTS buckets (name TEXT PRIMARY KEY, next REAL NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS metrics (name TEXT PRIMARY KEY, value REAL NOT NULL)')
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        finally:
            db.close()

    @staticmethod
    def metric(db, name, value=1, minimum=False):
        operation = 'min(value, excluded.value)' if minimum else 'value + excluded.value'
        db.execute(f'INSERT INTO metrics VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value={operation}', (name, value))

    def reserve(self, method, path):
        now = self.clock()
        write = method == 'PUT' and re.fullmatch(r'/api/v2/tickets/[1-9][0-9]*\.json', path)
        with self.db() as db:
            db.execute("DELETE FROM buckets WHERE name LIKE 'ticket:%' AND next < ?", (now-600,))
            limits = dict(db.execute('SELECT name,next FROM buckets'))
            reported = dict(db.execute(
                "SELECT name,value FROM metrics WHERE name IN ('account_limit','account_remaining')"))
            slots = {'account':account_interval(reported.get('account_limit'), reported.get('account_remaining'))}
            if write:
                slots.update(updates=3.0)  # <=20/min locally, versus 100/min account cap.
                key = hashlib.sha256(path.encode()).hexdigest()
                slots['ticket:'+key] = 21.0  # Below 30 attempts/10 min even across users.
            wait = max([0, limits.get('blocked:account', 0)-now,
                        *(limits.get(key, 0)-now for key in slots),
                        *(([limits.get('blocked:updates', 0)-now]) if write else [])])
            if wait > 0:
                return wait
            for key, interval in slots.items():
                db.execute('INSERT OR REPLACE INTO buckets VALUES (?,?)', (key, now+interval))
            self.metric(db, 'calls')
            if write:
                self.metric(db, 'ticket_updates')
        return 0

    def observe(self, headers, status, method, path):
        headers = {key.lower():value for key,value in headers.items()}
        now = self.clock()
        cooldowns = {}
        remaining = headers.get('ratelimit-remaining', headers.get('x-rate-limit-remaining'))
        endpoint = []
        for key, value in headers.items():
            if key.startswith(('zendesk-ratelimit-', 'zendesk-rate-limit-')):
                try:
                    parts = dict(part.strip().split('=', 1) for part in value.split(';'))
                    endpoint.append(parts)
                except (ValueError, AttributeError):
                    continue
        with self.db() as db:
            if remaining is not None:
                count = seconds(remaining, 0)
                self.metric(db, 'account_min_remaining', count, minimum=True)
                # The last observed headroom, not the running minimum, chooses
                # the account pacing interval for the next call.
                db.execute('INSERT OR REPLACE INTO metrics VALUES (?,?)', ('account_remaining', count))
                limit = headers.get('ratelimit-limit', headers.get('x-rate-limit'))
                if limit is not None:
                    db.execute('INSERT OR REPLACE INTO metrics VALUES (?,?)', ('account_limit', seconds(limit, 0)))
                if count <= 20:
                    cooldowns['blocked:account'] = seconds(headers.get('ratelimit-reset'), 60)+1
            for parts in endpoint:
                count = seconds(parts.get('remaining'), 0)
                self.metric(db, 'endpoint_min_remaining', count, minimum=True)
                if count <= 5:
                    # Conservatively pause all calls for unknown endpoint headers;
                    # update headers pause only PUTs, so audit readback can proceed.
                    key = 'blocked:updates' if method == 'PUT' and '/tickets/' in path else 'blocked:account'
                    cooldowns[key] = max(cooldowns.get(key, 0), seconds(parts.get('resets'), 60)+1)
            if status == 429:
                self.metric(db, 'rejections')
                cooldowns['blocked:account'] = max(cooldowns.get('blocked:account', 0), retry_delay(headers.get('retry-after'), now))
            for key, delay in cooldowns.items():
                db.execute('INSERT INTO buckets VALUES (?,?) ON CONFLICT(name) DO UPDATE SET next=max(next,excluded.next)', (key, now+delay))
            self.metric(db, 'responses')

    def snapshot(self):
        with self.db() as db:
            return dict(db.execute('SELECT name,value FROM metrics'))


def _transient_read_error(exc):
    reason = exc.reason if isinstance(exc, urllib.error.URLError) else exc
    return (isinstance(reason, (ConnectionError, TimeoutError, http.client.IncompleteRead,
                                ssl.SSLEOFError, json.JSONDecodeError, UnicodeDecodeError))
            or isinstance(reason, socket.gaierror) and reason.errno == socket.EAI_AGAIN)


def open_response(api, request, *, timeout=20, limit=5_000_000):
    """Every local HTTP call uses this chokepoint AFTER its endpoint allowlist.

    Only explicit 429 rejections can retry writes. Preview/access GETs may also
    recover one interrupted first read within the same attempt and pacing caps.
    A long cooldown returns to the operator, never a queue.
    """
    if not request.full_url.startswith(HOST+'/api/v2/'):
        raise ReviewUnavailable('Unsupported Zendesk destination.')
    budget = getattr(api, 'budget', None)
    if budget is None:
        api.budget = budget = Budget()
    method, path = request.get_method(), request.full_url[len(HOST):]
    draft_read = method == 'GET' and request.data is None and getattr(api, 'draft_read', False) is True
    started = time.monotonic()
    slept = 0
    for attempt in range(4):
        while True:
            wait = budget.reserve(method, path)
            if wait <= 0:
                break
            # A bounded catalog batch already queues its independent GETs at
            # the shared atomic reservation gate. Large random wake-up jitter
            # just leaves the available slot idle, then makes sibling readers
            # collide and wait again. Keep a small positive spread for these
            # GETs only; every wake still rechecks the unchanged persisted
            # account/cooldown limits. Writes retain their original backoff.
            spread = (0.005, 0.025) if method == 'GET' and getattr(api, 'parallel_read', False) else (0.05, 0.25)
            delay = wait+random.uniform(*spread)
            if slept+delay > 35:
                raise RateLimited(wait)
            time.sleep(delay)
            slept += delay
        try:
            deadline = getattr(api, 'write_not_after', None)
            if method != 'GET' and deadline is not None and time.time() >= deadline:
                raise WriteApprovalExpired('This approval expired while waiting. Refresh the ticket and review again.')
            with api.opener.open(request, timeout=timeout) as response:
                budget.observe(response.headers, response.status, method, path)
                raw = response.read(limit+1)
            if len(raw) > limit:
                if draft_read:
                    raise ReviewUnavailable('The Zendesk response was too large to verify. Open the ticket in Zendesk.')
                raise ValueError('Oversized Zendesk response.')
            value = json.loads(raw)
            if not isinstance(value, dict):
                if draft_read:
                    raise ReviewUnavailable('Zendesk returned an unexpected response. The ticket could not be verified.')
                raise ValueError('Invalid Zendesk response.')
            return value
        except urllib.error.HTTPError as exc:
            budget.observe(exc.headers or {}, exc.code, method, path)
            headers = {key.lower():value for key,value in (exc.headers or {}).items()}
            delay = retry_delay(headers.get('retry-after'), time.time())
            exc.close()
            if exc.code != 429:
                raise
            if attempt == 3 or slept+delay+0.25 > 35:
                raise RateLimited(delay) from None
            # The next reservation observes the persisted shared cooldown.
        except (OSError, http.client.IncompleteRead, json.JSONDecodeError, UnicodeDecodeError) as exc:
            if not draft_read:
                raise
            # Never re-run the preview, draft, or a successful sibling request.
            # Re-enter reserve() for the same GET and honor any new cooldown.
            if attempt == 0 and _transient_read_error(exc) and time.monotonic() - started < 10:
                timeout = min(timeout, 5)
                continue
            if isinstance(exc, (json.JSONDecodeError, UnicodeDecodeError)):
                raise ReviewUnavailable('Zendesk returned unreadable ticket data. Refresh the ticket and try again.') from None
            raise ReviewUnavailable('The connection was interrupted while reading Zendesk. Refresh the ticket and try again.') from None
    raise RateLimited(30)
