"""Publication phone checks use synthetic input; no customer or service access."""
import hashlib
from pathlib import Path
import json
import unittest

from check_publication import REVIEWED_REFERENCE_NUMBER, nonfictional_phone_matches


def formatted(digits):
    return '-'.join((digits[:3], digits[3:6], digits[6:]))


def reference():
    phone = '1-' + formatted(REVIEWED_REFERENCE_NUMBER)
    context = ('**Never send a vendor to partnerships@opendoor.com, ' + phone
               + ',\nsupport@opendoor.com, the customer service line, or the executive experience\ninbox.**'
               + ' All wrong for this call. Use the two contacts above.')
    return {'format':1, 'source':{'route':'xa-notes'}, 'entries':[{
        'id':'ba8172c8dca34d3b',
        'title':'Vendors and partnership solicitations (vendor, partnership)',
        'context':context, 'section_sha256':hashlib.sha256(context.encode()).hexdigest()}]}


class PublicationPhoneTests(unittest.TestCase):
    def flagged(self, data, filename='call-wording.json'):
        return nonfictional_phone_matches(filename, json.dumps(data, indent=2, ensure_ascii=False))

    def test_only_reviewed_support_template_and_its_exact_quoted_wording(self):
        data = json.loads((Path(__file__).resolve().parents[1] / 'call-wording.json').read_text())
        entry, = (e for e in data['entries'] if e['id'] == 'd5401f2c9dd4d10d')
        data['entries'] = [entry]
        self.assertEqual(self.flagged(data), [])
        self.assertEqual(len(self.flagged(data, 'other.json')), 2)
        self.assertEqual(len(self.flagged(dict(data, caller=formatted('8883527075')))), 1)
        self.assertEqual(len(self.flagged(dict(data, entries=[entry, entry]))), 4)
        entry['wording'][0] += ' changed'
        self.assertEqual(len(self.flagged(data)), 2)
        entry['wording'][0] = entry['wording'][0][:-8]
        entry['context'] += ' changed'
        entry['section_sha256'] = hashlib.sha256(entry['context'].encode()).hexdigest()
        self.assertEqual(len(self.flagged(data)), 2)

    def test_exact_reviewed_business_warning_is_not_a_caller_fixture(self):
        self.assertEqual(self.flagged(reference()), [])

    def test_same_number_outside_the_warning_remains_blocked(self):
        data = reference()
        data['caller_phone'] = formatted(REVIEWED_REFERENCE_NUMBER)
        self.assertEqual(len(self.flagged(data)), 1)

    def test_same_warning_in_another_file_is_not_exempt(self):
        self.assertEqual(len(self.flagged(reference(), 'scripts/test_example.py')), 1)

    def test_changed_warning_or_number_is_not_exempt(self):
        for before, after in [('Never send', 'Send'),
                              (formatted(REVIEWED_REFERENCE_NUMBER), formatted('2022120100'))]:
            data = reference()
            entry = data['entries'][0]
            entry['context'] = entry['context'].replace(before, after)
            entry['section_sha256'] = hashlib.sha256(entry['context'].encode()).hexdigest()
            with self.subTest(change=before):
                self.assertEqual(len(self.flagged(data)), 1)

    def test_changed_identity_or_stale_context_hash_is_not_exempt(self):
        for field in ['id', 'title', 'section_sha256']:
            data = reference()
            data['entries'][0][field] = 'unreviewed'
            with self.subTest(field=field):
                self.assertEqual(len(self.flagged(data)), 1)

    def test_wrong_source_or_format_is_not_exempt(self):
        for field in ['source', 'format']:
            data = reference()
            data[field] = {'route':'unreviewed'} if field == 'source' else 2
            with self.subTest(field=field):
                self.assertEqual(len(self.flagged(data)), 1)

    def test_duplicate_contexts_are_not_exempt(self):
        data = reference()
        data['other_context'] = data['entries'][0]['context']
        self.assertEqual(len(self.flagged(data)), 2)

    def test_extra_number_in_the_reviewed_context_remains_blocked(self):
        data = reference()
        entry = data['entries'][0]
        entry['context'] += ' Caller: ' + formatted('2022120100')
        entry['section_sha256'] = hashlib.sha256(entry['context'].encode()).hexdigest()
        self.assertEqual(len(self.flagged(data)), 1)

    def test_reserved_synthetic_phone_is_allowed_and_other_fixture_is_not(self):
        self.assertEqual(nonfictional_phone_matches('scripts/test_example.py', '+1 202-555-0123'), [])
        self.assertEqual(len(nonfictional_phone_matches('scripts/test_example.py', formatted('2022120100'))), 1)

    def test_invalid_reference_data_fails_closed(self):
        for data in [None, [], {'format':1,'source':None}, {'format':1,'source':{'route':'xa-notes'},'entries':[None]}]:
            with self.subTest(data=data):
                self.assertEqual(len(self.flagged({'invalid':data,'phone':formatted(REVIEWED_REFERENCE_NUMBER)})), 1)
                self.assertIsInstance(nonfictional_phone_matches('call-wording.json', json.dumps(data)), list)
        invalid = 'not JSON ' + formatted(REVIEWED_REFERENCE_NUMBER)
        self.assertEqual(len(nonfictional_phone_matches('call-wording.json', invalid)), 1)


if __name__ == '__main__':
    unittest.main()
