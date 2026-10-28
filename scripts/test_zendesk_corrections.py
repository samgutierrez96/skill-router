"""Verify correction saves against temporary project sources, never live tickets."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import codex_runner
import server
from ticket_chats import TicketChats
import zendesk_corrections as learning

OUTPUT = '```\nCorrected customer reply.\n```\n\n```\nCorrected internal note.\n```'


class ZendeskCorrectionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        self.agents = self.root / 'AGENTS.md'
        self.agents.write_text('# Project\n\nReturn the complete answer.\n')
        self.skill = self.root / 'skills' / 'zendesk-record-retrieval' / 'SKILL.md'
        self.skill.parent.mkdir(parents=True)
        self.skill.write_text('---\nname: zendesk\ndescription: Ticket workflow\n---\nUse verified context.\n')
        self.backups = self.root / 'backups'

    def report(self, status, paths=None, evidence=None, output=OUTPUT):
        return output + '\nROUTER_CORRECTION: ' + json.dumps({'status':status, 'paths':paths or [], 'evidence':evidence or []})

    def test_saved_claim_requires_actual_matching_file_change_and_backup(self):
        before = learning.snapshot(self.root)
        text = self.report('saved', [str(self.agents)])
        _, unverified = learning.verify(self.root, before, text, self.backups)
        self.assertEqual(unverified['status'], 'unverified')
        self.agents.write_text(self.agents.read_text() + '\nAddress every customer question.\n')
        clean, saved = learning.verify(self.root, before, text, self.backups)
        self.assertEqual(clean, OUTPUT)
        self.assertEqual(saved['status'], 'saved')
        self.assertEqual(saved['paths'], [str(self.agents)])
        self.assertEqual(Path(saved['changes'][0]['backup']).read_text(), before[str(self.agents)]['text'])
        self.assertIn('+Address every customer question.', saved['changes'][0]['diff'])

    def test_existing_rule_requires_a_real_source_excerpt(self):
        before = learning.snapshot(self.root)
        _, invalid = learning.verify(self.root, before, self.report('already_covered'), self.backups)
        self.assertEqual(invalid['status'], 'unverified')
        _, covered = learning.verify(self.root, before, self.report('already_covered', evidence=[{
            'path':str(self.agents), 'text':'Return the complete answer.'}]), self.backups)
        self.assertEqual(covered['status'], 'already_covered')
        self.assertEqual(before, learning.snapshot(self.root))

    def test_skill_and_agent_sources_are_verified_without_overriding_ownership(self):
        agent = self.root / '.codex' / 'agents' / 'writer.toml'
        agent.parent.mkdir(parents=True)
        agent.write_text('description = "Draft replies"\n')
        before = learning.snapshot(self.root)
        self.assertIn(str(agent), before)
        self.skill.write_text(self.skill.read_text() + '\nCheck the relevant status.\n')
        agent.write_text('description = "Draft replies and internal notes"\n')
        _, saved = learning.verify(self.root, before, self.report('saved', [str(self.skill),str(agent)]), self.backups)
        self.assertEqual(saved['status'], 'saved')
        self.assertEqual(set(saved['paths']), {str(self.skill),str(agent)})

    def test_receipt_never_strips_customer_content_inside_copy_boxes(self):
        text = '```\nROUTER_CORRECTION: customer text\n```\n\n```\nInternal note.\n```'
        clean, info = learning.verify(self.root, learning.snapshot(self.root), text, self.backups)
        self.assertEqual(text, clean)
        self.assertEqual(info['status'], 'not_applicable')

    def test_native_correction_resumes_ticket_and_retains_two_boxes_and_receipt(self):
        chats = TicketChats(self.root / 'tickets.json')
        chats.execute('5123456', 'original ticket', lambda *a: {'status':'finished','result':OUTPUT,'session_id':'same-ticket'}, request_id='start')
        def native(query, workspace, source, **kwargs):
            self.assertEqual(kwargs['resume_thread'], 'same-ticket')
            self.assertIn('AGENTS.md is the source of truth', kwargs['adapter_context'])
            self.assertIn('Correct & remember', kwargs['adapter_context'])
            self.assertNotIn('Do not edit project instructions', kwargs['adapter_context'])
            self.assertIn('<edited_ticket_output>', kwargs['adapter_context'])
            self.agents.write_text(self.agents.read_text() + '\nKeep every requested topic in the final reply.\n')
            return {'status':'finished','result':self.report('saved',[str(self.agents)]),'thread_id':'same-ticket'}
        with patch.object(server,'_ticket_chats',chats), patch.object(server,'workflow_workspace',return_value=self.root), patch.object(server,'ROOT',self.root), patch.object(server,'run_project',side_effect=native) as run:
            response=server.execute_ticket_chat('Include the missing topic.', '5123456','correction',correction_requested=True,edited_example=OUTPUT)
            self.assertEqual(response['status'],'finished')
            self.assertTrue(server.output_contract_ok('zendesk', response['result']))
            self.assertEqual(response['correction_save']['status'],'saved')
            self.assertNotIn('ROUTER_CORRECTION',response['result'])
            self.assertEqual(chats.open('5123456')['turns'][-1]['correction_save']['status'],'saved')
            server.execute_ticket_chat('Include the missing topic.', '5123456','correction',correction_requested=True,edited_example=OUTPUT)
            self.assertEqual(run.call_count,1,'Replaying the same correction must not edit sources again')

    def test_missing_internal_note_is_not_a_successful_correction(self):
        chats=TicketChats(self.root/'tickets.json')
        chats.execute('5123456','original',lambda *a:{'status':'finished','result':OUTPUT,'session_id':'same'},request_id='start')
        with patch.object(server,'_ticket_chats',chats), patch.object(server,'workflow_workspace',return_value=self.root), patch.object(server,'run_project',return_value={
                'status':'finished','result':self.report('ticket_only',output='```\nOnly one box.\n```'),'thread_id':'same'}):
            response=server.execute_ticket_chat('Revise it.','5123456','fix',correction_requested=True)
            self.assertEqual(response['status'],'contract_error')
            self.assertEqual(response['correction_save']['status'],'ticket_only')

    def test_natural_chat_correction_saves_without_requiring_the_button(self):
        chats=TicketChats(self.root/'tickets.json')
        chats.execute('5123456','original',lambda *a:{'status':'finished','result':OUTPUT,'session_id':'same'},request_id='start')
        def native(*args, **kwargs):
            self.skill.write_text(self.skill.read_text()+'\nKeep all relevant topics in scope.\n')
            return {'status':'finished','result':self.report('saved',[str(self.skill)]),'thread_id':'same'}
        with patch.object(server,'_ticket_chats',chats), patch.object(server,'workflow_workspace',return_value=self.root), patch.object(server,'ROOT',self.root), patch.object(server,'run_project',side_effect=native):
            response=server.execute_ticket_chat("Don't forget the other topic.",'5123456','natural')
            self.assertEqual(response['correction_save']['status'],'saved')
            self.assertEqual(response['correction_save']['paths'],[str(self.skill)])
            self.assertTrue(server.output_contract_ok('zendesk',response['result']))

    def test_blocked_save_keeps_both_corrected_deliverables_without_claiming_save(self):
        before=learning.snapshot(self.root)
        clean, blocked=learning.verify(self.root,before,self.report('blocked'),self.backups)
        self.assertEqual(clean,OUTPUT)
        self.assertEqual(blocked['status'],'blocked')
        self.assertEqual(blocked['paths'],[])
        self.assertEqual(before,learning.snapshot(self.root))

    def test_correction_requires_existing_ticket_context_and_project_rules_win_adapter(self):
        chats=TicketChats(self.root/'tickets.json')
        with patch.object(server,'_ticket_chats',chats), patch.object(server,'run_project') as run:
            with self.assertRaises(ValueError):
                server.execute_ticket_chat('Fix it.','5123456','new',correction_requested=True)
            self.assertFalse(run.called)
        prompt=codex_runner.project_prompt('Correct that draft.',self.root,self.skill)
        self.assertNotIn('Do not edit instructions during this live request',prompt)
        self.assertIn('project instructions govern drafting',prompt)


if __name__ == '__main__':
    unittest.main()
