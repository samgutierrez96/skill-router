"""Synthetic owner preflight tests. No models, customer data, network or sends."""
import contextlib
import io
import json
from pathlib import Path
import re
import sys
import types
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class SlackMentionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sources = server.owning_source_catalog().completion_snapshot('xa-quick-slack')
        matches = [row for row in sources.values()
                   if row['record'].get('destination') == 'skills/xa-quick-slack/scripts/slack_mentions.py']
        if len(matches) != 1:
            raise AssertionError('The mention preflight must have one verified owner.')
        cls.owner = types.ModuleType('_synthetic_slack_mentions')
        exec(compile(matches[0]['text'], matches[0]['record']['source'], 'exec'), cls.owner.__dict__)
        cls.skill = next(row['text'] for row in sources.values()
                         if row['record'].get('destination') == 'skills/xa-quick-slack/SKILL.md')

    def setUp(self):
        self.group = {'kind': 'group', 'id': 'SFAKE1', 'handle': 'synthetic-team'}
        self.user = {'kind': 'user', 'id': 'UFAKE2'}
        self.body = (' [123 Example St, Test City, VA 22000]'
                     '(https://opshub.apps.opendoor.com/property/synthetic-property)\n'
                     'Caller <https://opshub.apps.opendoor.com/customers/synthetic-caller|Synthetic Caller>'
                     ' reported a utility issue.')

    def check(self, prefix, recipients):
        message = prefix + self.body
        self.assertEqual(self.owner.validate_message(message, recipients), message)

    def test_valid_person_group_and_additive_coverage_preserve_exact_body(self):
        for tag in ('<!subteam^SFAKE1|@synthetic-team>', '<!subteam^SFAKE1|synthetic-team>',
                    '<!subteam^SFAKE1>'):
            with self.subTest(tag=tag):
                self.check(tag, [self.group])
                self.check('<@UFAKE2|Synthetic Advisor> ' + tag, [self.user, self.group])
        self.check('<@WFAKE3>', [{'kind': 'user', 'id': 'WFAKE3'}])
        self.check('', [])

    def test_wrong_type_missing_encoded_code_and_plain_tags_are_blocked(self):
        for tag in ('<@SFAKE1|synthetic-team>', '<@SFAKE1>', '<!subteam^UFAKE2|@synthetic-team>',
                    '@synthetic-team', 'SFAKE1', '&lt;!subteam^SFAKE1&gt;',
                    '`<!subteam^SFAKE1>`', '```\n<!subteam^SFAKE1>\n```',
                    '<!subteam^SFAKE1', '<!subteam^SFAKE1|@wrong-team>'):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                self.owner.validate_message(tag + self.body, [self.group])

    def test_required_cover_cannot_be_dropped_or_an_unrelated_tag_added(self):
        for tag, recipients in (
                ('<@UFAKE2>', [self.user, self.group]),
                ('<!subteam^SFAKE1>', [self.user, self.group]),
                ('<!subteam^SOTHER>', [self.group]),
                ('<!subteam^SFAKE1> <@UOTHER>', [self.group]),
                ('<!subteam^SFAKE1>', [])):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                self.owner.validate_message(tag + self.body, recipients)

    def test_identity_evidence_must_be_typed_unambiguous_and_complete(self):
        for recipients in (None, [self.group, self.group], [{'kind': 'user', 'id': 'SFAKE1'}],
                           [{'kind': 'group', 'id': 'UFAKE2', 'handle': 'synthetic-team'}],
                           [{'kind': 'group', 'id': 'SFAKE1'}],
                           [{'kind': 'group', 'id': 'SFAKE1', 'handle': 'synthetic-team', 'extra': True}]):
            with self.subTest(recipients=recipients), self.assertRaises(ValueError):
                self.owner.validate_message('<!subteam^SFAKE1>' + self.body, recipients)

    def test_all_canonical_group_examples_keep_group_semantics(self):
        groups = re.findall(r'<!subteam\^(S[A-Z0-9]+)(?:\|@?([A-Za-z0-9_.-]+))?>', self.skill)
        self.assertGreaterEqual(len(groups), 8)
        for identity, handle in groups:
            recipient = {'kind': 'group', 'id': identity, 'handle': handle or 'synthetic-team'}
            with self.subTest(identity=identity):
                self.check('<!subteam^' + identity + '>', [recipient])
                with self.assertRaises(ValueError):
                    self.owner.validate_message('<@' + identity + '>' + self.body, [recipient])

    def test_advisor_coverage_accepts_one_verified_group_and_rejects_mixed_routes(self):
        teams = [{'kind': 'group', 'id': identity, 'handle': handle} for identity, handle in
                 [('S0BL6JZH1S5', 'mia-asap'), ('S0BL1DC2XBP', 'phx-asap'),
                  ('STQT96KV4', 'agent-acq-eps')]]
        for team in teams:
            tag = '<!subteam^' + team['id'] + '|@' + team['handle'] + '>'
            self.assertIn(tag, self.skill)
            self.check('<@UFAKE2> ' + tag, [self.user, team])
            self.check('<!subteam^' + team['id'] + '>', [team])
            with self.assertRaises(ValueError):
                self.owner.validate_message('@' + team['handle'] + ' ' + self.body, [])
            for other in teams:
                if other == team:
                    continue
                with self.subTest(team=team, other=other), self.assertRaises(ValueError):
                    self.owner.validate_message(tag + ' <!subteam^' + other['id'] + '>' + self.body,
                                                [team, other])
                with self.assertRaises(ValueError):
                    self.owner.validate_message('<!subteam^' + team['id'] + '>' + self.body,
                                                [{**team, 'handle': other['handle']}])
        for row in ({**self.group, 'handle': 'agent-acq-eps'}, {**self.group, 'id': 'STQT96KV4'},
                    {**self.group, 'handle': 'phoenix-asap'}):
            with self.assertRaises(ValueError):
                self.owner.validate_message('<!subteam^' + row['id'] + '>' + self.body, [row])

    def test_cli_failure_is_safe_and_never_reaches_the_synthetic_send(self):
        calls = []
        for tag, expected in (('<@SFAKE1>', 2), ('<!subteam^SFAKE1>', 0)):
            payload = {'message': tag + self.body, 'recipients': [self.group]}
            output = io.StringIO()
            with patch.object(sys, 'stdin', io.StringIO(json.dumps(payload))), contextlib.redirect_stdout(output):
                code = self.owner.main()
            result = json.loads(output.getvalue())
            self.assertEqual(code, expected)
            if code == 0 and result.get('ok') is True:
                calls.append(result['message'])
            else:
                self.assertNotIn('Synthetic Caller', output.getvalue())
                self.assertNotIn('synthetic-property', output.getvalue())
        self.assertEqual(calls, ['<!subteam^SFAKE1>' + self.body])


if __name__ == '__main__':
    unittest.main()
