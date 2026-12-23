"""Loopback-only Router with an interrupted manual thread reply. No live tools."""
import json
import signal
import sys
import tempfile
import time
from pathlib import Path

from safe_checks import install_guards

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
ROUTE = 'xa-quick-slack'
BASE = 'https://example.slack.com/archives/CTEST/p'
PARENT, REPLY = BASE+'1234567890123456', BASE+'1234567890654321'
CALLER = '00000000-0000-4000-8000-000000000042'


def main():
    with tempfile.TemporaryDirectory(prefix='router-thread-post-', dir='/tmp') as folder:
        install_guards(folder)
        import server
        import codex_runner
        from test_escalation_saved_completion import thread

        history, flows = server._chat_history, server._escalation_workflows
        original = '+1 202-555-0142\n123 Example St\nFind the existing thread about a replacement agent.'
        preview = ('[Existing Example thread]('+PARENT+') verified. No prior reply.\n\n'
                   '```text\nPlease assign another agent.\n```\n\n'
                   "I couldn't independently check existing unsent drafts, so I held off on creating one to avoid duplication. "
                   "Nothing was sent or posted.")
        starting = flows.execute(original, lambda *_:dict(status='finished',session_id='fictional',result=preview),
            request_id='prepare',provider_id='codex-'+server.PROJECT_NATIVE_MODE,
            source_revision=server.workflow_source_revision(ROUTE))
        handle = starting['workflow_id']
        flow = flows.items[handle]
        history.start('compare',original,{'workflow_route':ROUTE})
        history.finish('compare',dict(route=ROUTE,workflow_id=handle,status='partial',
            workflow=dict(stage='needs_input',question='Who called?'),
            profile_review=dict(version=1,request_id='compare',route=ROUTE,workflow_id=handle,
                records=[dict(link='https://opshub.apps.opendoor.com/customers/'+uid,
                              name=name,email='',phones=['202-555-0142'])
                         for uid,name in ((CALLER,'Riley Example'),(CALLER[:-1]+'3','Other Example'))])))
        history.start('prepare','Regarding “Who called?”: Riley Example',dict(workflow_route=ROUTE,workflow_id=handle))
        thread_read = dict(kind='mcp',server='codex_apps',tool='slack.slack_read_thread',
                           outcome='completed',result_check='no-reported-error')
        history.finish('prepare',dict(starting,route=ROUTE,status='partial',has_note=False,draft_revision=True,
            tool_receipts=dict(version=1,truncated=False,calls=[thread_read])))
        state = dict(stage='uncertain')
        flow.update(state=state,mode='post_note',case_links=['https://opshub.apps.opendoor.com/customers/'+CALLER])
        flows._save()
        check = dict(status='partial',result='Slack: Confirmed. [Your reply]('+REPLY+') still exists.\n'
                     'OpsHub: Unverified. Access permissions blocked the note lookup. No changes were made.',
                     workflow=state,turn_submitted=True,tool_receipts=dict(version=1,truncated=False,calls=[
                         dict(thread_read,outcome='failed',result_check='reported-error'),thread_read,
                         dict(kind='mcp',server='opendoor-opshub',tool='opshub_execute_action',
                              outcome='completed',result_check='no-reported-error'),
                         dict(kind='mcp',server='opendoor-opshub',tool='flip_note_search',outcome='failed',
                              result_check='not-visible')]))
        for key,query,data in [
            ('cancel','Post OpsHub note',dict(status='cancelled',result='',turn_submitted=False,
                request_started=False,workflow=state,tool_receipts=dict(version=1,calls=[],truncated=False))),
            ('check','Verify current escalation',check)]:
            history.start(key,query,dict(workflow_route=ROUTE,workflow_id=handle))
            history.finish(key,dict(data,workflow_id=handle,route=ROUTE))
        calls = []
        notes = []

        def project(prompt,*args,**kwargs):
            assert prompt.lower().startswith('post it'), prompt
            assert kwargs.get('resume_thread')=='fictional' or original.splitlines()[0] in prompt
            calls.append('post_note')
            time.sleep(.45)  # Keep Stop visible across the simulated second click.
            if len(calls)==1:
                return dict(status='finished',thread_id='fictional',turn_submitted=True,
                    result=check['result'],tool_receipts=check['tool_receipts'])
            assert not notes, 'duplicate create'
            read = thread()
            read['result']['content'][0]['text'] = json.dumps(dict(messages=(
                'Channel: #synthetic (CTEST)\n\n=== THREAD PARENT MESSAGE ===\nFrom: Example\n'
                'Time: 2009-02-13 12:00:00\nMessage TS: 1234567890.123456\n> Existing ticket\n'
                '--- Reply 1 of 1 ---\nFrom: Operator\nTime: 2009-02-13 12:01:00\n'
                'Message TS: 1234567890.654321\n> Please assign another agent.\n')))
            body = ('Property Address: 123 Example St\n\nReason for Call: Seller called.\n\n'
                'Customer Concerns: Scheduling issue.\n\nSolution Offered: Requested another agent.\n\n'
                'Follow Up Link: '+REPLY)
            def hosted(tool,arguments,data):
                return dict(type='mcp_tool_call',server='opendoor-opshub',tool=tool,
                    arguments=arguments,status='completed',result={'content':[{'type':'text',
                    'text':json.dumps(dict(tool=tool,environment='production',data=data))}]})
            search = hosted('flip_note_search',dict(contextType='CONTACT',contextIdentifiers=[CALLER]),
                            dict(notes=[],truncated=False))
            add = hosted('flip_note_add',dict(contextType='CONTACT',contextIdentifier=CALLER,
                body=body,idempotencyKey='synthetic-key'),dict(id='synthetic-note'))
            notes.append(add['arguments'])
            events = [read,search,add,dict(type='agent_message',text='```text\n'+body+'\n```')]
            parsed = codex_runner.parse_events('\n'.join(json.dumps(dict(type='item.completed',item=e)) for e in events))
            return dict(parsed,status='finished',thread_id='fictional',turn_submitted=True)
        server.run_owned_project = project

        class Handler(server.Handler):
            def log_message(self,*_):
                pass

            def do_GET(self):
                if self.path=='/_fixture':
                    return self.send_json(dict(notes=notes,calls=calls,handle=handle,runs=history.list()))
                if self.path=='/api/runtime':
                    return self.send_json(dict(integration='codex-project-runtime-v1',selected_chat_continuity=True,
                        zendesk_project_native=True,escalation_shared_phone_guard=True,bound_pending_escalation_resume=1))
                if self.path.startswith('/api/'):
                    return self.send_json(dict(status='finished',tickets=[],source_verified=True,
                        channel_labels={'CTEST':'#synthetic'}))
                super().do_GET()

            def do_POST(self):
                if self.path in {'/api/run','/api/chat-history','/api/stop'}:
                    return super().do_POST()
                self.rfile.read(int(self.headers.get('Content-Length',0)))
                self.send_json(dict(status='finished',tickets=[],notes_chat=server._notes_chat.public()))

        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
        server.PORT = httpd.server_port
        signal.signal(signal.SIGTERM,lambda *_:sys.exit(0))
        print(httpd.server_port,flush=True)
        try:
            httpd.serve_forever()
        finally:
            httpd.server_close()


if __name__=='__main__':
    main()
