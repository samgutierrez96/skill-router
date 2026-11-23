"""Headless-UI fixture only: temporary state, guarded network/process/file access.
Never attaches to a running Router or customer tools. No model or action routes.
"""
from pathlib import Path
import json
import os
import signal
import sys
import tempfile

ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT),str(ROOT/'scripts')]
from safe_checks import install_guards


def main():
    with tempfile.TemporaryDirectory(prefix='router-learning-fixture-',dir='/tmp') as directory:
        install_guards(directory)
        os.environ['SKILL_ROUTER_STATE_DIR']=directory
        import server
        from chat_history import ChatHistory
        from macro_learning import MacroLearning
        server._macro_learning=MacroLearning(Path(directory)/'learning.json')
        history=ChatHistory(Path(directory)/'history.json')
        for i in range(3):
            history.start('earlier-'+str(i),'202-555-0142\n123 Example Lane\nagent called to ask about the showing appointment',{'workflow_route':'xa-notes'})
            history.finish('earlier-'+str(i),{'status':'finished','notes_chat':{'call_id':'earlier-call-'+str(i)}})
        history.on_finish=server.observe_macro_history
        server._chat_history=history
        class Handler(server.Handler):
            def log_message(self,*args):pass
            def do_GET(self):
                if self.path=='/api/runtime':
                    self.send_json({'integration':'codex-project-runtime-v1','private_macro_learning':True,
                                    'zendesk_project_native':True,'xa_notes_project_native':True});return
                if self.path.startswith('/api/') and self.path!='/api/macro-learning':
                    self.send_json({'status':'error','message':'Fixture forbids operational reads/actions.'},400);return
                super().do_GET()
            def do_POST(self):
                if self.path in {'/api/chat-history','/api/ticket-chats','/api/notes-chat'}:
                    self.rfile.read(int(self.headers.get('Content-Length','0')))
                    self.send_json({'status':'finished','runs':[],'preferences':{},'ticket_history':[],'tickets':[],
                                    'notes_chat':{'id':'synthetic-session','call_id':'synthetic-visible-caller','ready':True}});return
                if self.path=='/_fixture/submit':
                    data=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))))
                    number=str(len(history.items))
                    history.start('new-'+number,data['query'],{'workflow_route':data.get('route','xa-notes')})
                    lineage={'workflow_id':'new-workflow-'+number} if data.get('route')=='xa-quick-slack' else {'notes_chat':{'call_id':'new-call-'+number}}
                    history.finish('new-'+number,{'status':'finished',**lineage})
                    self.send_json({'status':'finished'});return
                if self.path!='/api/macro-learning':
                    self.send_json({'status':'error','message':'Fixture forbids all workflow/model/customer actions.'},400);return
                super().do_POST()
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
        signal.signal(signal.SIGTERM,lambda *_:sys.exit(0))
        print(json.dumps({'port':httpd.server_port}),flush=True)
        try:httpd.serve_forever()
        finally:httpd.server_close()


if __name__=='__main__':main()
