"""Offline synthetic directory, including the local HTTP boundary."""
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch, MagicMock

import slack_directory as directory
import server


def row(name='Avery Example', uid='UFAKE123', domain='opendoor.com'):
    return (f'### Result 1 of 1\nName: {name}\nUser ID: {uid}\nTitle: Test Advisor\n'
            f'Email: avery.example@{domain}\nPermalink: [link](https://example.invalid/team/{uid})\n\n---\n')


def result(text):
    return {'content':[{'type':'text', 'text':json.dumps({'results':text})}]}


class DirectoryTests(unittest.TestCase):
    def test_joined_and_search_are_metadata_only(self):
        call = MagicMock(side_effect=[
            {'structuredContent':{'result':'## My Channels\n#test-one\nUse cursor: "second"'}},
            {'structuredContent':{'result':'## My Channels\n#test-two\n#test-one\n@someone'}}])
        self.assertEqual(directory.joined_channels(call),['test-one','test-two'])
        self.assertEqual(call.call_args.args[:2],directory.JOINED)
        self.assertEqual(call.call_args.args[2],{'types':'public_channel,private_channel','shared':'any',
            'format':'names_only','limit':200,'exclude_archived':True,'cursor':'second'})
        public = MagicMock(return_value=result('## Channels (4 results)\n'
            '1. #test-public (CFAKE1) - public_channel - Creator: Example - Not Archived\n'
            '2. #test-old (CFAKE2) - public_channel - Creator: Example - Archived\n'
            '3. #test-hidden (CFAKE3) - private_channel - Creator: Example - Not Archived\n'
            '4. #unrelated (CFAKE4) - public_channel - Creator: Example - Not Archived\n'))
        self.assertEqual(directory.public_channels(public,'test'),['test-public'])
        self.assertEqual(public.call_args.args[:2],directory.CHANNELS)
        self.assertFalse(public.call_args.args[2]['include_archived'])
        for bad in ('invalid name','name\nmore','<channel>','@user','#test','*'):
            with self.assertRaises(ValueError):
                directory.channel_fragment({'channel':bad})

    def test_channel_words_across_pages(self):
        search = MagicMock(side_effect=[
            result('## Channels\n1. #demo-showami-east (CFAKE1) - public_channel - Creator: Test - Not Archived\nUse cursor: "more"'),
            result('## Channels\n1. #showami_west (CFAKE2) - public_channel - Creator: Test - Not Archived\n'
                   '2. #demo-showami-east (CFAKE1) - public_channel - Creator: Test - Not Archived\n'
                   '3. #demo-other (CFAKE3) - public_channel - Creator: Test - Not Archived\n')])
        self.assertEqual(directory.public_channels(search,'showami'),['demo-showami-east','showami_west'])
        self.assertEqual(search.call_args.args[2]['cursor'],'more')
        self.assertEqual(search.call_args.args[2]['keywords'],['showami'])

    def test_only_employee_profiles_and_specific_fields(self):
        valid = row() + row('Avery Example','WOTHER12')
        invalid = row('Guest Example','UOTHER17','external.invalid') + row('Fake','SFAKE123')
        people = directory.members(result(valid + invalid + row('<@UFAKE111>')))
        self.assertEqual([p['id'] for p in people], ['UFAKE123','WOTHER12'])
        self.assertEqual(set(people[0]), {'id','name','title','handle'})
        self.assertEqual(directory.ranked(['avery','exampel'],people), people)
        self.assertFalse(directory.ranked(['advisor'],people))
        self.assertFalse(directory.members(result('No results found.')))
        with self.assertRaises(RuntimeError):
            directory.members(result(row()+row('Other Person')))
        with self.assertRaises(RuntimeError):
            directory.members({'isError':True})
        self.assertEqual(server.explicit_workflow_route('escalate to <@UFAKE123|Avery Example>'), 'xa-quick-slack')

    def test_bounded_read_only_typo_fallback(self):
        client = MagicMock(workspace='fixture')
        client.workspace = 'fixture'
        invoke = client.direct_tools.return_value.__enter__.return_value
        invoke.side_effect = [result('No results found.'),result(row())]
        with patch.object(directory.app_server,'AppServer',return_value=client), \
                patch.object(directory.app_server,'permission_settings',return_value={'approvalPolicy':'never'}), \
                patch.object(directory.shutil,'which',return_value='fixture'):
            people = directory.Directory().search(['avery','exampel'],'fixture')
        self.assertEqual(people[0]['id'],'UFAKE123')
        self.assertEqual(client.direct_tools.call_args.args[1],{directory.SEARCH})
        self.assertEqual([c.args[2]['keywords'] for c in invoke.call_args_list],[['avery','exampel'],['avery']])
        self.assertTrue(all(c.args[:2]==directory.SEARCH for c in invoke.call_args_list))

    def test_private_endpoint(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        def request(payload, origin=None):
            conn=HTTPConnection('127.0.0.1',httpd.server_port)
            conn.request('POST','/api/employee-search',json.dumps(payload),{
                'Content-Type':'application/json','Origin':origin or f'http://127.0.0.1:{httpd.server_port}'})
            response=conn.getresponse()
            self.assertIn('no-store',response.getheader('Cache-Control'))
            body=response.read()
            conn.close()
            return response.status,body
        with patch.object(directory.directory,'search',return_value=[]) as search:
            self.assertEqual(request({'name':'avery'},'https://example.invalid')[0],403)
            for bad in ('a','*','555-555-0123','Name\nDetails','name@example.invalid','some extra words for search'):
                self.assertEqual(request({'name':bad})[0],400)
            self.assertEqual(request({'name':'avery','draft':'private'})[0],400)
            search.assert_not_called()
            self.assertEqual(request({'name':'Avery Ex'})[0],200)
            self.assertEqual(search.call_args.args[0],['avery','ex'])
            search.side_effect=RuntimeError('private error')
            status,body=request({'name':'Avery Ex'})
            self.assertEqual(status,503)
            self.assertNotIn(b'private error',body)
