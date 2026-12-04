"""Owning listing reader with synthetic HTML/HTTP only; no provider or network."""
from email.message import Message
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(next(row['source'] for row in json.loads((ROOT / 'registry.json').read_text())['skills']
                   if row['id'] == 'zendesk'))
PATH = SOURCE.parent / 'scripts/read_public_listing.py'
spec = importlib.util.spec_from_file_location('owned_listing_reader', PATH)
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
URL = 'https://www.opendoor.com/properties/100-Example-St-Tampa-FL-33629/aid_00000000-0000-4000-8000-000000000001'


class ListingReaderTests(unittest.TestCase):
    def fetch(self, html, *, url=URL, content_type='text/html; charset=utf-8'):
        response = io.BytesIO(html.encode())
        response.geturl = lambda: url
        response.headers = Message()
        response.headers['Content-Type'] = content_type
        opener = SimpleNamespace(open=Mock(return_value=response))
        result = reader.read_listing(URL, opener)
        opener.open.assert_called_once()
        request = opener.open.call_args.args[0]
        self.assertEqual(request.get_method(), 'GET')
        self.assertEqual(request.full_url, URL)
        self.assertNotIn('Cookie', request.headers)
        self.assertEqual(opener.open.call_args.kwargs['timeout'], reader.TIMEOUT)
        return result

    def test_one_read_returns_identity_and_public_text_without_scripts(self):
        result = self.fetch('<title>100 Example St | Opendoor</title><style>not facts</style>'
            '<script>secret unrelated payload</script><main>100 Example St, Tampa, FL 33629'
            '<button>Buy with Opendoor</button><p>Contact your licensed agent.</p></main>')
        self.assertEqual(result['title'], '100 Example St | Opendoor')
        self.assertIn('100 Example St', result['visible_text'])
        self.assertIn('Buy with Opendoor', result['visible_text'])
        self.assertIn('Contact your licensed agent.', result['visible_text'])
        self.assertNotIn('unrelated payload', json.dumps(result))
        self.assertNotIn('not facts', result['visible_text'])
        self.assertFalse(result['truncated'])

    def test_special_characters_and_long_pages_keep_coverage_explicit(self):
        result = self.fetch('<p>A &amp; B</p><p>' + 'x' * reader.MAX_TEXT + '</p>')
        self.assertTrue(result['visible_text'].startswith('A & B'))
        self.assertEqual(len(result['visible_text']), reader.MAX_TEXT)
        self.assertTrue(result['truncated'])
        self.assertIn('missing content remains unknown', result['coverage'])

    def test_unsafe_urls_fail_before_a_network_call(self):
        for url in ('http://www.opendoor.com/properties/x',
                    URL.replace('www.opendoor.com', 'evil.example.invalid'),
                    URL.replace('www.opendoor.com', 'www.opendoor.com@evil.example.invalid'),
                    URL.replace('www.opendoor.com', 'www.opendoor.com:443'),
                    URL + '?next=https://evil.example.invalid', URL + '#fragment',
                    URL.replace('/properties/', '/admin/'), URL + '\n'):
            opener = SimpleNamespace(open=Mock())
            with self.subTest(url=url), self.assertRaises(ValueError):
                reader.read_listing(url, opener)
            opener.open.assert_not_called()

    def test_redirects_cannot_leave_the_official_property_route(self):
        redirect = reader.ListingRedirect()
        for target in ('https://evil.example.invalid/', 'https://www.opendoor.com/login'):
            with self.subTest(target=target), self.assertRaises(ValueError):
                redirect.redirect_request(reader.Request(URL), None, 302, 'Found', {}, target)
        self.assertEqual(redirect.redirect_request(reader.Request(URL), None, 302, 'Found', {}, URL).full_url, URL)

    def test_empty_wrong_content_or_oversize_pages_never_look_verified(self):
        for html, content_type in (('<script>only script</script>', 'text/html'),
                                   ('not a page', 'application/json'),
                                   ('x' * (reader.MAX_BYTES + 1), 'text/html')):
            with self.subTest(content_type=content_type), self.assertRaises(ValueError):
                self.fetch(html, content_type=content_type)

    def test_cli_reports_failure_once_without_retry(self):
        output = io.StringIO()
        with patch.object(reader, 'read_listing', side_effect=OSError('Synthetic timeout')) as read, \
             patch('sys.stdout', output):
            self.assertEqual(reader.main(['--url', URL]), 1)
        read.assert_called_once_with(URL)
        self.assertEqual(json.loads(output.getvalue())['status'], 'blocked')
        self.assertIn('No listing facts verified', output.getvalue())

    def test_reader_and_recipe_are_registered_identical_owners(self):
        repository = Path(os.environ.get('SKILL_ROUTER_SKILL_REPOSITORY',
                                         ROOT.parent.parent / 'agent-skills')).resolve()
        inventory = json.loads((repository / 'shared/source-inventory.json').read_text())
        for suffix in ('scripts/read_public_listing.py', 'recipes/buyer-listing.md'):
            dest = 'skills/zendesk-record-retrieval/' + suffix
            record = next(row for row in inventory['files'] if row['destination'] == dest)
            active = Path.home() / record['source']
            self.assertEqual(active.read_bytes(), (repository / dest).read_bytes())
            self.assertEqual(hashlib.sha256(active.read_bytes()).hexdigest(), record['sha256'])


if __name__ == '__main__':
    unittest.main()
