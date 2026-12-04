"""The same synthetic transport-intent contract used by the browser parser."""
import json
from pathlib import Path
import unittest

from reply_intent import reply_intent


class ReplyIntentTests(unittest.TestCase):
    def test_shared_intent_cases(self):
        cases = json.loads((Path(__file__).parent / 'fixtures/reply-intents.json').read_text())
        for case in cases:
            with self.subTest(text=case['text']):
                self.assertEqual(reply_intent(case['text']), {key:case[key] for key in ('kind','reason')})
