"""Isolated receipt-to-display checks. No reads of saved customer data."""
import json
import unittest

import codex_runner
import profile_evidence


def record(n):
    return {'uuid':f'00000000-0000-0000-0000-{n:012d}','full_name':'Alex Example',
            'phone_numbers':'202-555-0110','email':f'contact{n}@example.invalid','private':'excluded'}


def parse(rows, result, *, failed=False, incomplete=False):
    data={'web':{'searchCustomers':rows},'truncated':incomplete}
    item={'type':'mcp_tool_call','server':'opshub','tool':'list_customers',
          'arguments':{'phone':'2025550110','limit':len(rows)+1},'status':'failed' if failed else 'completed',
          'result':{'content':[{'type':'text','text':json.dumps(data)}]}}
    return codex_runner.parse_events('\n'.join(json.dumps({'type':'item.completed','item':value})
        for value in (item,{'type':'agent_message','text':result})))['profile_records']


class ProfileEvidenceTests(unittest.TestCase):
    def test_single_profile_cleanup_with_one_email_and_secondary_phone(self):
        row=record(1)
        row['phone_numbers']='202-555-0101 / 202-555-0110'
        question='Which email should I keep?\n- '+row['email']+'\n- Enter a different email'
        linked='[Alex Example]('+profile_evidence.CUSTOMER+row['uuid']+')'
        text=linked+' has two saved phone numbers. The caller’s number is secondary.\n\n'+question
        records=parse([row],text)
        self.assertEqual(parse([row],text.replace(linked,'Alex Example')),records)
        self.assertEqual(records,[{'name':'Alex Example','email':row['email'],'phones':[],
                                   'link':profile_evidence.CUSTOMER+row['uuid']}])
        for route in profile_evidence.ROUTES:
            response={'status':'partial','result':text,'_profile_records':records,
                      'workflow':{'stage':'needs_input','question':question},'workflow_id':'original'}
            profile_evidence.attach(response,route,'request')
            self.assertEqual(response['profile_review']['records'],records)
            self.assertNotIn('202-555',json.dumps(response['profile_review']))
            self.assertNotIn('posted_note',response)
        self.assertIsNone(parse([row],'Two profiles:\n'+text))
        self.assertIsNone(parse([row],text.replace(linked,'Alex Example').replace(row['email'],'else@example.invalid')))
        self.assertIsNone(parse([row],text,failed=True))
        unrelated={'_profile_records':records,'result':linked+'\nWhich appointment?', 'workflow_id':'original',
                   'status':'partial','needs_input':True,'input_question':'Which appointment?'}
        profile_evidence.attach(unrelated,'xa-quick-slack','request')
        self.assertNotIn('profile_review',unrelated)

    def test_read_data_not_headings_or_row_order_drives_the_comparison(self):
        rows=[record(i) for i in range(4)]
        question='Which address should stay?\n- contact2@example.invalid\n- contact1@example.invalid'
        links=[profile_evidence.CUSTOMER+row['uuid'] for row in rows[1:]]
        result='Alex Example / 202-555-0110. '+ ' and '.join(links)+'\n'+question
        cards=parse(list(reversed(rows)),result)
        self.assertEqual([r['link'] for r in cards],links)
        self.assertEqual(cards[-1]['email'],'')
        self.assertNotIn('excluded',json.dumps(cards))
        self.assertNotIn('contact0',json.dumps(cards))
        self.assertNotIn('contact3',json.dumps(cards))
        for route in profile_evidence.ROUTES:
            response={'_profile_records':cards,'status':'partial','input_question':question,
                      'needs_input':True,'workflow_id':'retained'}
            profile_evidence.attach(response,route,'test')
            self.assertEqual(response['profile_review']['request_id'],'test')
            self.assertEqual(response['profile_review']['records'],cards)
            self.assertNotIn('_profile_records',response)
            self.assertNotIn('posted_note',response)

    def test_unlinked_exact_group_no_leaked_extras_or_partial_cards(self):
        rows=[record(i) for i in range(201)]
        q='Choose the primary email?\n'+'\n'.join('- '+r['email'] for r in rows)
        self.assertEqual(len(parse(rows,q)),201)
        self.assertIsNone(parse(rows+[record(201)],q))
        self.assertIsNone(parse(rows,q,failed=True))
        self.assertIsNone(parse(rows,q,incomplete=True))
        self.assertIsNone(parse(rows,'```\n'+q+'\n```'))
        self.assertIsNone(parse(rows+[dict(rows[0],email='conflict@example.invalid')],q))
        self.assertIsNone(parse(rows,'\n'.join('> '+line for line in q.splitlines())))
        self.assertIsNone(parse(rows,q+'\n'+profile_evidence.CUSTOMER+record(250)['uuid']))
