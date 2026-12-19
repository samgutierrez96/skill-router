"""Real Router HTTP handlers; synthetic caller, draft worker and action receipts."""
import json
from pathlib import Path
import signal
import sys
import tempfile
from types import SimpleNamespace

from safe_checks import install_guards

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main():
    with tempfile.TemporaryDirectory(prefix='router-pending-note-', dir='/tmp') as directory:
        install_guards(directory)
        import server
        project = Path(directory)
        skill = project / 'SKILL.md'
        skill.write_text('# Synthetic notes\nUse the five-field note format.')
        server.load_registry = lambda: [dict(id='xa-notes', name='Call notes', triggers=['called'],
            source=str(skill), contract='Synthetic note')]
        server.workflow_workspace = lambda route: project
        server.notes_revision = lambda: 'fixture'
        server.lookup_runtime_sources = lambda **kw: {}
        server.owning_source_catalog = lambda: SimpleNamespace(snapshot=lambda route:{
            str(skill):{'route':'xa-notes','text':skill.read_text()}})
        chat = server._notes_chat
        chat.state.update(id='session',call_id='call',call_count=1,thread_id='thread',revision='fixture',
                          post_requested=True,needs_input=True,requests=['original'])
        chat.verified = True
        chat._save()
        question = 'Which name should I keep on the merged profile?\n- Alex Morgan\n- Alex Example'
        note = ('```\nProperty Address: N/A\n\nReason for Call: Agent asked how to get started.\n\n'
                'Customer Concerns: How to be added to the property.\n\n'
                'Solution Offered: Explained the process.\n\nFollow Up Link: N/A\n```')
        revised = note.replace('the process.', 'the process. Advised the agent to email the listing agreement.')
        history = server._chat_history
        history.start('original','+1 202-555-0112 Agent called about getting started. Post it.',
                      {'workflow_route':'xa-notes'})
        history.finish('original', dict(status='finished', route='xa-notes', input_question=question,
            result=note+'\n\nAccount merge and posting pending.\n\n'+question,
            needs_input=True, notes_chat=chat.public(), task_post_requested=True))
        older = dict(id='older-session',call_id='older-call',ready=False)
        history.start('older','+1 202-555-0113 Synthetic saved request.',{'workflow_route':'xa-notes'})
        history.finish('older',dict(status='finished',route='xa-notes',notes_chat=older,
            needs_input=True, input_question=question, result=note+'\n\n'+question))
        history.start('older-edit','I also explained the process.',{'workflow_route':'xa-notes',
            'notes_chat_context':{**older,'action':'follow_up'}})
        history.finish('older-edit',dict(status='partial',route='xa-notes',notes_chat=older,
            task_post_requested=True,result=revised+'\n\nMerge and posting still pending the name selection.'))
        calls = []

        def draft(text, route, **kwargs):
            calls.append('draft')
            assert route == kwargs['mode'] == 'correction-plan'
            assert 'listing agreement' in text and 'Explained the process.' in text
            return dict(status='finished', result=revised+'\n\nMerge and posting still pending the name selection.')

        def resume(text, *args, **kwargs):
            calls.append('resume')
            assert calls == ['draft','resume'] and kwargs['resume_thread'] == 'thread'
            assert 'email the listing agreement' in text and text.rstrip().endswith('Alex Morgan'), text
            url = 'https://opshub.apps.opendoor.com/customers/fixture'
            receipt = dict(note_id='fixture',customer_url=url,
                body_sha256=server.note_receipts.body_hash(server.notes_corrections.body(revised)))
            return dict(status='finished',result=revised+'\nROUTER_MERGE: '+json.dumps(
                dict(status='completed',customer_url=url)),thread_id='thread',note_receipts=[receipt])

        server.execute_with_codex = draft
        server.run_owned_project = resume

        class Handler(server.Handler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                if self.path == '/api/runtime':
                    return self.send_json(dict(selected_chat_continuity=True,zendesk_project_native=True,
                                               xa_notes_project_native=True,xa_saved_note_status=True,
                                               xa_automatic_note_status=True))
                if self.path == '/_fixture':
                    return self.send_json(dict(calls=calls,runs=history.list(),chat=chat.public()))
                if self.path.startswith('/api/'):
                    return self.send_json(dict(status='finished', tickets=[]))
                super().do_GET()

            def do_POST(self):
                if self.path in {'/api/run','/api/chat-history'}:
                    return super().do_POST()
                raw = self.rfile.read(int(self.headers.get('Content-Length',0)))
                if self.path == '/api/note-status':
                    return self.send_json({**json.loads(raw),'read_only':True,'state':'unconfirmed',
                        'message':'No matching note found. Nothing was retried.'})
                self.send_json(dict(status='finished',tickets=[],notes_chat=chat.public()))

        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
        server.PORT = httpd.server_port
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
        print(httpd.server_port,flush=True)
        try:
            httpd.serve_forever()
        finally:
            httpd.server_close()


if __name__ == '__main__':
    main()
