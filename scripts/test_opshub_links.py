"""Synthetic resolver tests for known-address OpsHub links. No live reads."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import opshub_links as links

CUSTOMER = '00000000-0000-4000-8000-000000000042'
PROPERTY = '00000000-0000-4000-8000-0000000000aa'


def property_result(token=PROPERTY, street='123 Example St', city='Testville', state='CA', postal='90000',
                    engagements=None):
    return {'indextrious': {'searchIndices': {'results': [{'result': {'property': {
        'addressToken': token,
        'address': {'street': street, 'city': city, 'state': state, 'postalCode': postal},
        'propertyEngagements': engagements if engagements is not None else [{'propertyEngagementType': 'DIRECT_LEAD'}],
    }}}]}}}


def no_properties():
    return {'indextrious': {'searchIndices': {'results': []}}}


def customers(rows):
    return {'web': {'searchCustomers': rows}}


def profile(uuid, name):
    return {'customerService': {'get': {'customer': {'uuid': uuid, 'fullName': name}}}}


class ResolverTests(unittest.TestCase):
    def test_exact_address_and_requester_uuid_resolve_links_and_side(self):
        calls = []

        def reader(name, args):
            calls.append((name, args))
            if name == 'list_properties':
                return property_result()
            if name == 'get_customer_profile':
                self.assertEqual(args, {'customer_uuid': CUSTOMER, 'full': False})
                return profile(CUSTOMER, 'Alex Example')
            self.fail('Unexpected read: ' + name)

        result = links.resolve('123 Example St, Testville, CA 90000', customer_uuid=CUSTOMER, opshub_reader=reader)
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['property']['url'], 'https://opshub.apps.opendoor.com/property/' + PROPERTY)
        self.assertEqual(result['customer']['url'], 'https://opshub.apps.opendoor.com/customers/' + CUSTOMER)
        self.assertEqual(result['customer']['label'], 'Alex Example')
        self.assertEqual(result['property']['side'], 'Seller / Acquisition')
        self.assertEqual(result['blockers'], [])
        self.assertEqual([name for name, _ in calls], ['list_properties', 'get_customer_profile'])

    def test_email_contact_is_the_fallback_when_no_uuid_is_bound(self):
        def reader(name, args):
            if name == 'list_properties':
                return property_result()
            if name == 'list_customers':
                self.assertEqual(args, {'email': 'alex@example.invalid', 'limit': 5})
                return customers([{'uuid': CUSTOMER, 'full_name': 'Alex Example', 'email': 'ALEX@example.invalid'}])
            self.fail('Unexpected read: ' + name)

        result = links.resolve('123 Example St, Testville, CA 90000', email='alex@example.invalid', opshub_reader=reader)
        self.assertEqual(result['customer_status'], 'resolved')
        self.assertEqual(result['customer']['uuid'], CUSTOMER)

    def test_address_without_a_complete_city_state_is_a_clear_blocker(self):
        # An incomplete address cannot resolve the property link, but the bound
        # requester's customer link still resolves independently.
        def reader(name, args):
            self.assertEqual(name, 'get_customer_profile')
            return profile(CUSTOMER, 'Alex Example')
        result = links.resolve('123 Example St', customer_uuid=CUSTOMER, opshub_reader=reader)
        self.assertEqual(result['property_status'], 'missing_address')
        self.assertNotIn('property', result)
        self.assertEqual(result['customer_status'], 'resolved')
        self.assertTrue(any('street address' in note for note in result['blockers']))

    def test_unmatched_or_ambiguous_property_never_fabricates_a_link(self):
        for rows, status in ((no_properties(), 'not_matched'),
                             (property_result(token=PROPERTY) | {}, 'resolved')):
            def reader(name, args, rows=rows):
                if name == 'list_properties':
                    return rows
                if name == 'get_customer_profile':
                    return profile(CUSTOMER, 'Alex Example')
                self.fail('Unexpected read: ' + name)
            result = links.resolve('123 Example St, Testville, CA 90000', customer_uuid=CUSTOMER, opshub_reader=reader)
            self.assertEqual(result['property_status'], status)
        # Two exact matches stay ambiguous.
        two = {'indextrious': {'searchIndices': {'results': [
            property_result(token=PROPERTY)['indextrious']['searchIndices']['results'][0],
            property_result(token='00000000-0000-4000-8000-0000000000bb')['indextrious']['searchIndices']['results'][0],
        ]}}}
        def two_reader(name, args):
            if name == 'list_properties':
                return two
            return profile(CUSTOMER, 'Alex Example')
        result = links.resolve('123 Example St, Testville, CA 90000', customer_uuid=CUSTOMER, opshub_reader=two_reader)
        self.assertEqual(result['property_status'], 'ambiguous')
        self.assertNotIn('property', result)

    def test_a_nonmatching_street_is_rejected_even_when_the_city_matches(self):
        def reader(name, args):
            if name == 'list_properties':
                return property_result(street='999 Other St')
            return profile(CUSTOMER, 'Alex Example')
        result = links.resolve('123 Example St, Testville, CA 90000', customer_uuid=CUSTOMER, opshub_reader=reader)
        self.assertEqual(result['property_status'], 'not_matched')
        self.assertNotIn('property', result)

    def test_side_is_only_claimed_when_every_engagement_agrees(self):
        self.assertEqual(links.side_from_engagements([{'propertyEngagementType': 'DIRECT_OFFER'}]), 'Seller / Acquisition')
        self.assertEqual(links.side_from_engagements([{'propertyEngagementType': 'RESALE_OFFER'}]), '')
        self.assertEqual(links.side_from_engagements([
            {'propertyEngagementType': 'DIRECT_LEAD'}, {'propertyEngagementType': 'RESALE_OFFER'}]), '')

    def test_client_allowlist_refuses_anything_beyond_the_scoped_reads(self):
        client = links.LinkReadClient()
        for name, args in (('list_properties', {'address': 'x', 'limit': 5}),
                           ('list_properties', {'address': '123 Example St, Testville, CA 90000', 'limit': 50}),
                           ('list_customers', {'email': 'not-an-email', 'limit': 5}),
                           ('get_customer_profile', {'customer_uuid': 'not-a-uuid', 'full': False}),
                           ('edit_customer', {}), ('get_thread', {})):
            with self.subTest(name=name, args=args):
                with self.assertRaises(links.ReviewUnavailable):
                    client.call(name, args)


if __name__ == '__main__':
    unittest.main()
