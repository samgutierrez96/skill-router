"""Synthetic feedback and recovery tests; no provider or connector execution."""
import copy
import json
from http.client import HTTPConnection
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import workflow_feedback as feedback
from test_support import isolate_app_state


class WorkflowFeedbackTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)

    def test_offered_actions_in_reply_wording_are_not_instructions_to_act(self):
        for query in (
            'Can you confirm availability?\n\nNo need to ask that. Ask them if they want us to schedule this.',
            'What time works for you?\n\nAsk if they would like us to schedule a visit instead.',
            "Don't ask them whether they want us to send another copy.",
            "Don't ask for another time, just ask if they'd like us to schedule it.",
            'Please ask the customer whether they would like us to send a copy.',
            'Ask her if she wants to schedule a visit.',
            'Ask them if they want us to schedule this instead.',
        ):
            with self.subTest(query=query):
                self.assertTrue(feedback.is_ticket_draft_edit(query))
                self.assertTrue(feedback.is_automatic_draft_correction(query))
        offer = 'Ask them if they want us to schedule it.'
        for query in (
            'Schedule it.', 'No need to ask. Schedule it now.',
            'Ask them if they are free and schedule the visit.',
            'Schedule it. ' + offer, offer + ' Then schedule it.',
            offer + ' Send the reply.', offer + ' Post the note.',
            offer + ' Update the record in OpsHub.',
            'Customer said ask them if they want us to schedule it.',
            '“' + offer + '”', '> ' + offer, 'Check for new replies. ' + offer,
        ):
            with self.subTest(query=query):
                self.assertFalse(feedback.is_ticket_draft_edit(query, allow_source_save=True))
                self.assertFalse(feedback.is_automatic_draft_correction(query))
        self.assertTrue(feedback.is_ticket_draft_edit(offer + ' Do not save.'))
        self.assertFalse(feedback.is_automatic_draft_correction(offer + ' Do not save.'))
        self.assertFalse(feedback.is_automatic_draft_correction('Why did you ask them if they want us to schedule it?'))

    def test_point_of_view_is_a_local_edit_not_a_source_save_or_action(self):
        for query in ('We are the team no need for the 3rd person', 'Please use first person.',
                      'Switch to first-person wording.', 'No need to refer to us in the third person.'):
            self.assertTrue(feedback.is_ticket_draft_edit(query),query)
            self.assertFalse(feedback.is_automatic_draft_correction(query),query)
        for query in ('Customer said no need for third person.', '“Use first person.”',
                      'Why did you use third person?', 'No need for a third person to attend.',
                      'Use first person. Post it.', 'Use first person and send it.',
                      'Check for new replies. Use first person.'):
            self.assertFalse(feedback.is_ticket_draft_edit(query),query)

    def test_post_typo_keeps_operational_followup_out_of_source_saves(self):
        for query in (
            "you dont have to mention their name in that thread, just pst the note with that number..",
            "You do not have to mention their name. Just post the note with the number.",
            "Omit the name. Please pst it.",
        ):
            self.assertFalse(feedback.is_automatic_draft_correction(query), query)
            self.assertFalse(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
            with patch.object(server, 'saved_workflow_evidence', return_value=(None, [{
                    'request':'Synthetic retained call', 'answer':'Name unavailable.',
                    'status':'partial', 'correction_save':{}}])):
                for route in ('xa-notes', 'xa-quick-slack', 'xa-admin-account-merge', 'agent-verification'):
                    self.assertFalse(server.source_save_requested(query, route, {
                        'workflow_action':'reply'}), (route, query))
        self.assertIn('5 pm pst', feedback.operator_text('Available at 5 PM PST.'))
        self.assertFalse(feedback.is_note_post_command('The agent said "pst it".'))
        self.assertFalse(feedback.is_note_post_command('Do not pst it.'))
        self.assertTrue(feedback.is_note_post_command('Please pst it.'))
        self.assertTrue(feedback.is_automatic_draft_correction('Omit the redundant heading.'))
        self.assertTrue(feedback.is_source_correction('Save this correction for future use.'))

    def test_pending_escalation_post_typo_continues_original_without_requiring_a_draft(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        query = 'You dont have to mention their name in that thread, just pst the note with that number.'
        with patch.object(server, 'execute_source_correction', side_effect=AssertionError('Source editing invoked')), \
                patch.object(server, 'execute_with_codex', return_value={
                    'status':'partial', 'needs_input':True, 'workflow_id':'original-flow',
                    'result':'Synthetic remaining destination question.'}) as run:
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/run', json.dumps({'query':query,
                'workflow_route':'xa-quick-slack', 'workflow_id':'original-flow',
                'workflow_action':'reply', 'request_id':'operational-followup'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(run.call_count, 1)
        self.assertEqual(run.call_args.kwargs['workflow_id'], 'original-flow')
        self.assertEqual(run.call_args.kwargs['query'], query, 'Submitted wording is preserved')
        self.assertNotEqual(response.get('response_kind'), 'maintenance')
        self.assertNotIn('correction_save', response)

    def test_direct_note_edit_intent_is_not_post_or_repost_authority(self):
        for query in ('fix the note. refreshed the seller’s offer as well',
                      'Please correct the posted note.', 'Could you edit the original OpsHub note?',
                      'Update the note. Seller said they had already completed the assessment.'):
            self.assertTrue(feedback.is_note_update_command(query),query)
            self.assertTrue(feedback.is_notes_correction(query),query)
            self.assertFalse(feedback.is_note_post_command(query),query)
            self.assertFalse(feedback.is_note_repost_command(query),query)
        for query in ('Fix the draft.', 'Fix the note. Draft only.', 'Fix the note but do not post.',
                      'Fix the note without updating OpsHub.', 'Fix the note for future calls.',
                      'Fix the note in the instructions.', 'Fix the note. Ask me before writing.',
                      'Why did you fix the note?', 'Could we fix the note?',
                      'The seller said fix the note.', '"Fix the note."', '> Fix the note.',
                      '```\nFix the note.\n```', 'Fix the note. Wrong customer.',
                      'Fix the note. Just show me the result.'):
            self.assertFalse(feedback.is_note_update_command(query),query)
        for query in ('Fix the note but do not save.', 'Fix the note after I approve it.',
                      'Update the note but wait.', 'Edit the note tomorrow.'):
            self.assertFalse(feedback.is_note_update_command(query),query)

    def test_corrected_deliverable_requests_preserve_combined_save_and_draft_intent(self):
        for request in ('give me the corrected draft', 'provide me a corrected reply',
                        'show me the corrected internal note', 'write the corrected reply',
                        'draft me a corrected response', 'prepare the corrected message'):
            query = "Let's save this moving forward. Save where it needs to be saved. " + request + '.'
            with self.subTest(request=request):
                self.assertTrue(feedback.is_source_correction(query, has_workflow_context=True))
                self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True))
                self.assertTrue(feedback.source_correction_updates_ticket_draft(query))
                for action in ('Send it.', 'Post the note.', 'Update the record in OpsHub.'):
                    self.assertFalse(feedback.is_ticket_draft_edit(query + ' ' + action,
                                                                  allow_source_save=True))
        for query in ('Only save this. Give me the corrected draft.',
                      'Save this. Give me the corrected draft but keep the existing drafts unchanged.',
                      'Customer said give me the corrected draft and save this.',
                      '> Give me the corrected draft. Save this.',
                      '```\nGive me the corrected draft. Save this.\n```',
                      'The customer wrote "Give me the corrected draft and save this."'):
            self.assertFalse(feedback.source_correction_updates_ticket_draft(query), query)

    def test_replacement_wording_is_a_current_draft_correction(self):
        for query in (
            'No, that\'s not the correct thing to say. What you would say here is: '
            '"Please review the instructions in your dashboard." Save where it needs to be saved.',
            'That is not the right wording. Save this correction.',
            'What you should write instead is: "Use the dashboard." Save this.',
            'You should have said "Use the dashboard."',
        ):
            self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
            self.assertTrue(feedback.is_automatic_draft_correction(query), query)
            self.assertTrue(feedback.source_correction_updates_ticket_draft(query), query)
        for query in (
            'Customer said that is not the correct thing to say. Save this.',
            '> What you would say here is: "Use the dashboard."',
            '```\nWhat you would say here is: Use the dashboard.\n```',
            'The customer wrote "What you would say here is: use the dashboard."',
            'What should you say here?',
            'Only save this correction. What you would say here is: "Use the dashboard."',
            'What you would say here is: "Use the dashboard." Keep the current drafts unchanged.',
        ):
            self.assertFalse(feedback.source_correction_updates_ticket_draft(query), query)
        for action in ('Send it.', 'Post the note.', 'Update the record in OpsHub.'):
            query = 'What you would say here is: "Use the dashboard." Save this. ' + action
            self.assertFalse(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
            self.assertTrue(feedback.source_correction_updates_ticket_draft(query), query)

    def test_explain_process_requests_update_drafts_independently_of_source_save(self):
        for query in (
            'No, this is an actual customer inquiry, so explain the process. Save this correction.',
            'They need getting-started guidance. Explain the next steps and save where it belongs.',
            'Please explain to them how to request a review. Save this correction.',
            'Explain how they can get started.',
        ):
            self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
            self.assertTrue(feedback.source_correction_updates_ticket_draft(query), query)
        for query in (
            'Customer said explain the process and save this correction.',
            '> Explain the process. Save this correction.',
            '"Explain the process. Save this correction."',
            'Should we explain the process?',
            'I explained the process.',
            'Do not explain the process. Save this correction.',
            'Explain why you saved it.',
        ):
            self.assertFalse(feedback.source_correction_updates_ticket_draft(query), query)
        for query in (
            'Only save this correction. Explain the process next time.',
            'Explain the process. Save this correction but leave the current drafts unchanged.',
        ):
            self.assertFalse(feedback.source_correction_updates_ticket_draft(query), query)
        for action in ('Send it.', 'Post the note.', 'Update the record in OpsHub.'):
            query = 'Explain the process. Save this correction. ' + action
            self.assertFalse(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
            self.assertTrue(feedback.source_correction_updates_ticket_draft(query), query)

    def test_content_and_save_communication_is_draft_only_not_action_permission(self):
        for query in (
            'let them knwo they can download the document from the website. '
            'send them the property link and save this when its a buyer',
            'Tell the customer where to download it, send them the link and save this correction.',
            'Revise the reply and save this correction. Send it.',
            'The customer reply should include the link. Save this and send the reply.',
            'Include the next step in the reply. Save this correction and send it.',
            'Correct the customer reply. Save this and send it.',
        ):
            self.assertTrue(feedback.source_correction_updates_ticket_draft(query), query)
            self.assertFalse(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
        for query in (
            'Send them the link.', 'Save this efficiency rule for future use.',
            'Only save this correction. Let them know where to download it next time.',
            'Let them know the next step, but do not change the current drafts. Save this.',
            'Customer said let them know the next step and save this.',
            '> Let them know the next step. Send the link and save this.',
            '"Let them know the next step. Send the link and save this."',
            'Let them know the next step and send it. Do not save.',
        ):
            self.assertFalse(feedback.source_correction_updates_ticket_draft(query), query)

    def test_direct_question_wording_corrections_revise_the_current_draft(self):
        for query in (
            'dont ask them if theyd like to continue, explain the next steps. save where this needs to be saved',
            "Don't ask whether they want to proceed. Explain the next step.",
            'Please do not ask that question; explain the process instead.',
            'Never ask them to repeat the information.',
        ):
            self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
            self.assertTrue(feedback.is_automatic_draft_correction(query), query)
        for query in (
            'Customer said dont ask them if theyd like to continue.',
            '> Dont ask them if theyd like to continue.',
            '```\nDont ask them if theyd like to continue.\n```',
            'The customer wrote "dont ask them if theyd like to continue".',
            'Should we stop asking whether they want to continue?',
            'Dont ask that. Send the reply.',
            'Dont ask that. Post the note.',
            'Dont ask that. Update the record in OpsHub.',
        ):
            self.assertFalse(feedback.is_ticket_draft_edit(query, allow_source_save=True), query)
            self.assertFalse(feedback.is_automatic_draft_correction(query), query)
        self.assertFalse(feedback.is_automatic_draft_correction('Dont ask that. Do not save.'))
        self.assertTrue(feedback.is_ticket_draft_edit('Dont ask that. Do not save.'))

    def test_contextual_save_grammar_does_not_require_exact_deictic_spelling(self):
        for query in ('MAKE SURE HTIS IS SAVED WHERE IT NEEDS TO BE SAVED',
                      'Please ensure thsi gets saved in the right place.',
                      'make sure this is corrected and svaed',
                      'Please svae this correction for future use.',
                      'Make certain the lesson from our discussion is remembered.',
                      'That clarification needs to be saved.',
                      'Please save htis where it belongs.',
                      'Save what we just discussed.',
                      'Can you save the lesson for next time?',
                      'Revise the reply and make sure htsi is saved for future use.'):
            self.assertTrue(feedback.is_source_correction(query, has_workflow_context=True), query)
            self.assertFalse(feedback.is_note_post_command(query), query)
        for query in ('MAKE SURE HTIS IS SAVED WHERE IT NEEDS TO BE SAVED',
                      'Please save htis where it belongs.'):
            self.assertFalse(feedback.is_source_correction(query), query)

    def test_contextual_save_grammar_retains_quotes_negations_and_artifact_boundaries(self):
        for query in ('Make sure htis is not saved.', 'Make sure htis is never saved.',
                      'Make sure this is not svaed.', 'Do not svae this correction.',
                      "Make sure htis isn't saved.", 'Make sure no clarification gets saved.',
                      'Do not save htis.', 'Never save htis.',
                      'There is no need to save this for future use.',
                      'Avoid saving this for future use.',
                      'Make sure this draft is saved.', 'Ensure this is saved as a draft.',
                      'Please save my note.', 'Make sure the attachment gets saved.',
                      'Save time by using the original reply.',
                      'I will make sure this gets saved.',
                      'Customer said make sure htis is saved.',
                      '> MAKE SURE HTIS IS SAVED', '```\nMAKE SURE HTIS IS SAVED\n```',
                      'The customer wrote "MAKE SURE HTIS IS SAVED".'):
            self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True), query)

    def test_conversational_current_deliverable_requests_are_draft_only(self):
        for query in ('In this case let them know the final offer is ready.',
                      'Since no one has communicated with them let them know the next step.',
                      'Make sure this is corrected and svaed.'):
            self.assertTrue(feedback.is_ticket_draft_edit(query,allow_source_save=True), query)
        for query in ('Customer said make sure this is corrected.',
                      'I let them know the next step.', '> In this case let them know the next step.',
                      'In this case let them know the next step and send it.'):
            self.assertFalse(feedback.is_ticket_draft_edit(query,allow_source_save=True), query)

    def test_record_write_prohibition_does_not_cancel_explicit_source_save(self):
        for query in ('Save this correction for future use. Do not update customer records.',
                      'Save this correction. Do not send or post or update customer records.',
                      'Save this correction. Do not update the ticket records.',
                      'Do not update records. Save this correction.'):
            self.assertTrue(feedback.is_source_correction(query), query)
        for query in ('Save this correction. Do not save or update customer records.',
                      'Save this correction. Do not update instructions.',
                      'Save this correction. Do not update.',
                      'Save this correction. Do not send or post or save.'):
            self.assertFalse(feedback.is_source_correction(query), query)

    def test_conversational_content_feedback_is_a_draft_edit_even_with_save(self):
        query = ('The public draft is correct but maybe the internal note should let us know '
                 'to include the next step. Save this where it belongs.')
        self.assertTrue(feedback.is_ticket_draft_edit(query, allow_source_save=True))
        self.assertTrue(feedback.is_internal_note_only_edit(query, allow_source_save=True))
        self.assertFalse(feedback.is_ticket_draft_edit(query))
        for text in ('The internal note should mention the next step. Post it.',
                     'The internal note should include context. Update the record in OpsHub.',
                     '> The internal note should mention the next step.',
                     'The customer wrote "the internal note should mention the next step".'):
            self.assertFalse(feedback.is_ticket_draft_edit(text, allow_source_save=True), text)

    def test_natural_selected_correction_saves_are_not_note_posts(self):
        for query in ('Save this, please.', 'Save this.', 'Please save what I just wrote.',
                      'I want you to save that.', 'Can you save the correction?',
                      "The timing line is redundant. Don't mention it unless I specifically say it. Let's save where this needs to be saved.",
                      "Let's save this, please.", 'Save where this belongs.',
                      'Make sure this is saved and updated.'):
            self.assertTrue(feedback.is_source_correction(query, has_workflow_context=True), query)
            self.assertFalse(feedback.is_note_post_command(query), query)
        for query in ('Save this draft.', 'Save my note.', 'Save the attachment.',
                      'Do not save this.', 'Customer said save this.',
                      '> Save this.', 'The customer wrote "save this".'):
            self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True), query)

    def test_only_direct_post_it_authorizes_note_posting(self):
        for query in ('post to opshub with the slack ticket please', 'Please post the note to OpsHub.',
                      'Post on OpsHub with the ticket I submitted in Slack.'):
            self.assertTrue(feedback.is_note_post_command(query), query)
        for query in ('Do not post to OpsHub.', 'Customer said post to OpsHub.',
                      'Should we post to OpsHub?', '"post to opshub with the slack ticket please"'):
            self.assertFalse(feedback.is_note_post_command(query), query)
        for query in ('Post it.', 'POST IT', 'Please post it.', 'Seller called. Post it.', 'send and post it'):
            self.assertTrue(feedback.is_note_post_command(query), query)
        for query in ('post the corrected note please', 'ok thanks. post the corrected note.',
                      'Please post the updated note.', 'Can you post the revised note?'.rstrip('?')):
            self.assertTrue(feedback.is_note_post_command(query), query)
        for query in ('Post', 'posted', 'I sent the Slack message', 'Save this.',
                      'Post the note', 'Do not post it', 'Should we post it?',
                      'They said they would post it', 'The command is "Post it".',
                      'Only when I say post it.', '> Post it', '```\nPost it\n```'):
            self.assertFalse(feedback.is_note_post_command(query), query)

    def test_context_followups_select_caller_without_granting_action_or_save_intent(self):
        for query in (
            'why didnt you attach the issue report that was filed',
            'why didnt you attacth the issue report that was filed',
            "Why didn't you include the ticket I filed?",
            'Why did you not add the report link?',
            'Did you forget to attach the report?',
            'You forgot to link the ticket.',
            'look for it', 'Please look for it.', 'Can you find it?',
            'check that again', 'actually, i scheduled a showing',
            'Actually I already filed the ticket.',
        ):
            self.assertTrue(feedback.is_notes_context_followup(query), query)
            self.assertFalse(feedback.is_note_post_command(query), query)
            self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True), query)
        for query in (
            'Agent called asking why you did not attach the report.',
            'Caller said "look for it".', '"why didnt you attach the report"',
            '> look for it', '```\nlook for it\n```',
            'Find the new caller.', 'Look for a different property.',
            'Actually, the agent called about a showing.',
            '+1 202-555-0123 agent called about a new ticket.',
        ):
            self.assertFalse(feedback.is_notes_context_followup(query), query)

    def test_conversational_corrections_and_corrected_draft_requests_keep_caller(self):
        for query in (
            'Just want to make a correction here, use the appointment confirmation.',
            'I wanted to add another correction: use the revised wording.',
            'Please show me the updated note.',
            'Correct the current note using the saved guidance.',
        ):
            self.assertTrue(feedback.is_notes_correction(query), query)
            self.assertFalse(feedback.is_note_post_command(query), query)
        for query in (
            'Caller said "just want to make a correction here".',
            '> Just want to make a correction here.',
            '```\npost the corrected note\n```',
            'Seller called to make a correction.',
            'Next caller needs a corrected note.',
        ):
            self.assertFalse(feedback.is_notes_correction(query), query)

    def test_corrected_post_prohibitions_and_quoted_commands_stay_non_operational(self):
        for query in ('Do not post the corrected note.', 'Post the corrected note. Draft only.',
                      'Should we post the corrected note?', 'They said post the corrected note please.',
                      'The command is "post the corrected note please".',
                      '> post the corrected note please', '```\npost the corrected note please\n```'):
            self.assertFalse(feedback.is_note_post_command(query),query)

    def test_save_in_the_right_place_for_recurrence_is_source_intent(self):
        for query in (
            "I shouldn't have had to tell you to try again. Save where it needs to be saved so this doesn't happen again.",
            'Please save this wherever it belongs so I do not have to remind you next time.',
            'Save it where it needs to be saved for future lookups.',
        ):
            self.assertTrue(feedback.is_source_correction(query, has_workflow_context=True), query)
            self.assertFalse(feedback.is_source_correction(query), query)
        for query in (
            'Save this note where it belongs so this does not happen again.',
            'Save the attachment wherever it belongs for future use.',
            'Should we save this wherever it belongs so this does not happen again?',
            'Do not save this wherever it belongs so this does not happen again.',
            'Customer said save this wherever it belongs so this does not happen again.',
            '> Save this wherever it belongs so this does not happen again.',
            'The output says "save this wherever it belongs so this does not happen again".',
        ):
            self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True), query)

    def test_draft_reediting_is_not_a_status_check_or_source_save(self):
        for query in (
            'Edit the draft.',
            'Please re-edit the customer reply.',
            "I'm trying to re-edit the draft I got.",
            'Reedit my email message.',
            'No need to say this. Just let them know we have the correct information.',
        ):
            with self.subTest(query=query):
                self.assertTrue(feedback.is_ticket_draft_edit(query))
                self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True))
                self.assertFalse(feedback.is_status_check(query))
        for query in ('Re-edit the draft and send it.', 'Edit the draft and post the note.',
                      'The customer wrote "re-edit the draft".', 'Check for new replies.'):
            self.assertFalse(feedback.is_ticket_draft_edit(query), query)

    def test_natural_future_wording_corrections_require_selected_context(self):
        for query in (
            'For future notice I took "Can we confirm the next step?" part off, let the people in the thread decide that.',
            'For future reference, can you take that extra question out?',
            "Going forward, don't add an unsolicited next-step question.",
            'Next time please leave out that closing question.',
        ):
            self.assertTrue(feedback.is_source_correction(query, has_workflow_context=True), query)
            self.assertFalse(feedback.is_source_correction(query), query)
        for query in (
            'Should we remove that wording next time?',
            'Maybe omit that question in future.',
            'For future notice remove that line and send it.',
            'For future notice remove the note from OpsHub.',
            'For future notice remove that line. Do not save this.',
            'The customer said "for future notice take this out".',
            'Customer asked to remove that line next time.',
            '> For future notice take this out.',
            '```\nFor future notice remove that question.\n```',
            'I took the question out of this draft.',
            'For future notice I will let the people in the thread decide.',
        ):
            self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True), query)

    def test_http_natural_future_correction_bypasses_completed_actions(self):
        self.assert_source_request_bypasses_completed_actions(
            'For future notice I took "Can we confirm the next step?" part off, let the people in the thread decide that.')

    def test_http_save_in_the_right_place_bypasses_completed_actions(self):
        self.assert_source_request_bypasses_completed_actions(
            "I shouldn't have had to tell you to try again. Save where it needs to be saved so this doesn't happen again.")

    def test_http_natural_save_bypasses_completed_actions(self):
        self.assert_source_request_bypasses_completed_actions('Please save what I just wrote.')

    def test_location_save_after_reported_post_is_source_only(self):
        query = ('When a customer calls but their agent is the contact, or vice versa, '
                 "post the note on both customer pages. I already posted on the agent's page "
                 'but save where this needs to be saved moving forward.')
        self.assertTrue(feedback.is_source_correction(query, has_workflow_context=True))
        self.assertFalse(feedback.is_source_correction(query))
        self.assertFalse(feedback.is_note_post_command(query))
        self.assert_source_request_bypasses_completed_actions(query)
        for request in (
            'Save where that belongs from now on.',
            'Please save wherever this should be saved for future escalations.',
        ):
            self.assertTrue(feedback.is_source_correction(request, has_workflow_context=True), request)
        for request in (
            'Should we save where this needs to be saved moving forward?',
            'Do not save where this needs to be saved moving forward.',
            'Save this note where this needs to be saved moving forward.',
            'Caller said save where this needs to be saved moving forward.',
            '> save where this needs to be saved moving forward',
            'The output says "save where this needs to be saved moving forward".',
        ):
            self.assertFalse(feedback.is_source_correction(request, has_workflow_context=True), request)

    def test_http_embedded_save_bypasses_stale_notes_session_and_keeps_caller(self):
        query = "The timing line is redundant. Don't mention it unless I specifically say it. Let's save where this needs to be saved."
        history = server._chat_history
        history.start('original-note', 'Synthetic caller note', {'workflow_route':'xa-notes'})
        history.finish('original-note', {'status':'finished','route':'xa-notes',
            'result':'Synthetic original note','notes_chat':{'id':'session-one','call_id':'call-one'}})
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server, 'preview_source_correction', return_value={
                'edits':[], 'classification':'needs_context', 'save_status':'not_saved',
                'summary':'Synthetic source review.', 'evidence':[]}) as preview, \
                patch.object(server, 'prepare_notes_chat', side_effect=AssertionError('Stale operational session refreshed')), \
                patch.object(server, 'execute_notes_chat', side_effect=AssertionError('Operational session invoked')):
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/run', json.dumps({'query':query,'workflow_route':'xa-notes',
                'notes_chat_enabled':True, 'notes_chat_context':{'id':'session-one','call_id':'call-one','action':'follow_up'},
                'review_context_id':'original-note','request_id':'save-followup'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(response['response_kind'],'maintenance',response)
        self.assertEqual(response['review_conversation_key'],'notes:call-one')
        self.assertIn('Synthetic original note',preview.call_args.args[2])
        self.assertNotIn('post_receipt',response)

    def assert_source_request_bypasses_completed_actions(self, query):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        history = server._chat_history
        history.start('completed', 'Synthetic escalation', {'workflow_route':'xa-quick-slack','workflow_id':'completed-flow'})
        history.finish('completed', {'status':'finished','route':'xa-quick-slack',
            'workflow_id':'completed-flow','workflow':{'stage':'complete'},'result':'Synthetic original output'})
        with patch.object(server, 'preview_source_correction', return_value={
                'edits':[], 'classification':'needs_context', 'save_status':'not_saved',
                'summary':'Synthetic source review.', 'evidence':[]}) as preview, \
                patch.object(server, 'execute_with_codex', side_effect=AssertionError('Operational session invoked')):
            conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            conn.request('POST', '/api/run', json.dumps({'query':query,'workflow_route':'xa-quick-slack',
                'workflow_id':'completed-flow','workflow_action':'reply','review_context_id':'completed',
                'escalation_mode':'send_and_post','request_id':'future-wording'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(response['response_kind'], 'maintenance', response)
        self.assertEqual(preview.call_args.args[1], query)
        self.assertIn('Synthetic original output', preview.call_args.args[2])
        self.assertNotIn('workflow', response)
        self.assertNotIn('post_status', response)
        # Historical misroutes get an instruction-edit retry, never action verification.
        history.start('old-future', query, {'workflow_route':'xa-quick-slack','workflow_id':'completed-flow'})
        history.finish('old-future', {'status':'error','message':'Completed workflow blocked a duplicate note.'})
        old = next(row for row in history.list() if row['id'] == 'old-future')
        self.assertEqual(old['data']['recovery_action'], 'source_save')
        self.assertNotIn('correction_save', old['data'])

    def test_give_me_reply_is_a_draft_edit_even_with_a_separate_future_save(self):
        for request in ('Give me a reply with that email now.',
                        'Please provide me an updated draft with the department email.',
                        'Show me the revised response.'):
            self.assertTrue(feedback.is_ticket_draft_edit(request), request)
            self.assertTrue(feedback.requires_ticket_draft(request, has_session=True), request)
        request = 'Give me a reply with that email next time and now please. Save also the workflow skill.'
        self.assertTrue(feedback.is_ticket_draft_edit(request, allow_source_save=True))
        self.assertFalse(feedback.is_ticket_draft_edit(request))
        self.assertFalse(feedback.is_ticket_draft_edit('Give me a reply and send it.'))
        self.assertFalse(feedback.is_ticket_draft_edit('The customer wrote "give me a reply".'))

    def test_note_requests_are_drafting_not_external_actions(self):
        for query in (
            'Give me an internal note saying I filed the ticket with pricing.',
            'Please provide me an updated internal note.',
            'Show me the revised Zendesk note.',
            'Write an internal note saying I submitted the request.',
            'Can you prepare a note saying I posted the update?',
            'Draft an email reply. Do not send or post.',
            'Give me an internal note saying "I filed the ticket with Pricing".',
        ):
            with self.subTest(query=query):
                self.assertTrue(feedback.is_ticket_draft_edit(query))
                self.assertTrue(feedback.requires_ticket_draft(query, has_session=True))
                self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True))
        for query in (
            'Give me an internal note and post it.',
            'Write a reply and send it.',
            'Draft a note then submit the ticket.',
            'Give me a note and save the rule.',
            'The customer wrote "give me an internal note".',
            '> Write an internal note.',
            '```\nDraft an internal note.\n```',
        ):
            self.assertFalse(feedback.is_ticket_draft_edit(query), query)
        self.assertTrue(feedback.is_internal_note_only_edit('I filed a ticket with pricing, update the internal note.'))
        self.assertTrue(feedback.is_internal_note_only_edit('Give me an internal note saying I filed it.'))
        self.assertFalse(feedback.is_internal_note_only_edit('Update both the customer reply and internal note.'))
        self.assertFalse(feedback.is_internal_note_only_edit('Update the internal note and post it.'))

    def test_operator_owned_future_actions_do_not_discard_note_only_edits(self):
        for own_action in ("I'll close the ticket myself", 'I will close it',
                           'ill go and close this', "I'm going to close it",
                           'I am going to go ahead and close it',
                           "I'll post the note myself", "I'll send it myself"):
            query = 'The profile already reflects the requested preference, so ' + own_action + '. Redraft the internal note please.'
            with self.subTest(own_action=own_action):
                self.assertTrue(feedback.is_ticket_draft_edit(query))
                self.assertTrue(feedback.is_internal_note_only_edit(query))
                self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True))
                for action in (' Close the ticket.', ' And post it.', ' Then send it.',
                               ' You close it.', ' Save this rule.'):
                    self.assertFalse(feedback.is_ticket_draft_edit(query + action), action)
        for query in ('Redraft the internal note and close the ticket.',
                      'I want you to close it. Redraft the internal note.',
                      "I'll ask you to close it. Redraft the internal note.",
                      "I'll have you post it. Redraft the internal note.",
                      "I'll close it and post it. Redraft the internal note.",
                      "I'll save this rule. Redraft the internal note.",
                      'The customer wrote "I will close it. Redraft the internal note."'):
            self.assertFalse(feedback.is_ticket_draft_edit(query), query)

    def test_future_use_save_does_not_require_special_rule_nouns_or_a_prior_save(self):
        for query in (
            'You included an unnecessary heading in the draft, omit that heading there save this for the future',
            'Please omit the redundant heading; save this for future use.',
            'Keep the reply concise, remember this going forward.',
            'Save this from now on: keep the same formatting.',
            'Could you save that for future drafts?',
        ):
            with self.subTest(query=query):
                self.assertTrue(feedback.is_source_correction(query))
                self.assertTrue(server.source_save_requested(query, 'xa-quick-slack', {'workflow_action':'reply'}))
        for query in (
            'Should I save this for the future?', 'Can we save this for future use?',
            'Do not save this for future use.', 'Customer said save this for the future.',
            'Do not send or save this for future use.', "Don't ever save this for future use.",
            'The draft says "save this for future use".',
            '```\nSave this for future use.\n```',
            '> Save this for future use.',
            'Save this ticket.', 'Save this draft.', 'Save this.',
        ):
            self.assertFalse(feedback.is_source_correction(query),query)

    def test_http_future_save_bypasses_completed_escalation_and_retains_context(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        history = server._chat_history
        history.start('completed', 'Synthetic escalation', {'workflow_route':'xa-quick-slack','workflow_id':'completed-flow'})
        history.finish('completed', {'status':'finished','route':'xa-quick-slack',
            'workflow_id':'completed-flow','workflow':{'stage':'complete'},'result':'Synthetic original output'})
        query = 'You included an unnecessary heading in the draft, omit that heading there save this for the future'
        with patch.object(server,'preview_source_correction', return_value={
                'edits':[], 'classification':'execution_issue', 'save_status':'already_covered',
                'summary':'Existing formatting rule verified.', 'evidence':[]}) as preview, \
                patch.object(server,'execute_with_codex', side_effect=AssertionError('Operational session invoked')), \
                patch.object(server,'run_project', side_effect=AssertionError('Operational model invoked')):
            conn = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({'query':query,'workflow_route':'xa-quick-slack',
                'workflow_id':'completed-flow','workflow_action':'reply','review_context_id':'completed',
                'escalation_mode':'send_and_post','request_id':'source-edit'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(response['response_kind'],'maintenance',response)
        self.assertEqual(response['status'],'finished')
        self.assertEqual(response['review_conversation_key'],'workflow:completed-flow')
        self.assertEqual(preview.call_args.args[:2],('xa-quick-slack',query))
        self.assertIn('Synthetic original output',preview.call_args.args[2])
        self.assertNotIn('workflow',response)
        self.assertNotIn('post_status',response)

    def test_legacy_failed_instruction_edit_gets_local_save_recovery_without_replay(self):
        history = server._chat_history
        query = 'Omit the redundant heading in future drafts, save this for the future'
        history.start('old-edit',query,{'workflow_route':'xa-quick-slack','workflow_id':'completed-flow'})
        history.finish('old-edit',{'status':'error','route':'xa-quick-slack',
            'message':'This workflow already has a confirmed OpsHub note. No duplicate was posted.'})
        before = history.path.read_bytes()
        row = history.list()[0]
        self.assertEqual(row['data']['recovery_action'],'source_save')
        self.assertEqual(row['data']['response_kind'],'maintenance')
        self.assertEqual(row['state'],'error','A failed instruction edit is not a verified save')
        self.assertEqual(row['data']['status'],'error')
        self.assertEqual(history.path.read_bytes(),before,'Display recovery must not rewrite history')
        self.assertNotIn('correction_save',row['data'])

    def test_source_edit_failure_stays_source_recovery_not_operational_verification(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0), server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server,'execute_source_correction',side_effect=RuntimeError('Synthetic failure')), \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('Operational session invoked')):
            conn = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({'query':'Omit redundant headings. Save this for future use.',
                'workflow_route':'xa-quick-slack','escalation_mode':'send_and_post','request_id':'source-failure'}))
            response = json.loads(conn.getresponse().read()); conn.close()
        self.assertEqual(response['status'],'error')
        self.assertEqual(response['response_kind'],'maintenance')
        self.assertEqual(response['recovery_action'],'source_save')
        self.assertNotIn('correction_save',response)

    def test_pure_verification_does_not_authorize_source_saves(self):
        self.assertFalse(server.source_save_requested('Save this for future use.', 'xa-quick-slack',
            {'workflow_action':'verify'}))

    def test_contextual_saves_use_selected_evidence_not_a_previous_successful_save(self):
        history = server._chat_history
        history.start('selected-output','Synthetic escalation',{'workflow_route':'xa-quick-slack','workflow_id':'selected-flow'})
        history.finish('selected-output',{'status':'finished','route':'xa-quick-slack',
            'workflow_id':'selected-flow','workflow':{'stage':'complete'},'result':'Synthetic existing draft'})
        for query in (
            'Keep matching thread style, but keep the case identifier for this issue. Save this where it needs to be saved.',
            'Keep the existing style except for that identifier. Save this.',
            'Use the same format. Please save that in the right place.',
            'Remember this exception for the selected issue.',
        ):
            self.assertFalse(feedback.is_source_correction(query),query)
            self.assertTrue(feedback.is_source_correction(query,has_workflow_context=True),query)
            self.assertTrue(server.source_save_requested(query,'xa-quick-slack',
                {'workflow_id':'selected-flow','workflow_action':'reply','review_context_id':'selected-output'}))
            self.assertFalse(server.source_save_requested(query,'xa-quick-slack',{}))
            self.assertFalse(server.source_save_requested(query,'xa-quick-slack',{'workflow_id':'other-flow'}))
        for query in ('Save this draft.', 'Save this as a Slack draft.', 'Save this ticket.',
                      'Should I save this?', 'Do not save this.', 'Customer said save this.',
                      'The reply said "save this where it belongs".'):
            self.assertFalse(feedback.is_source_correction(query,has_workflow_context=True),query)

    def test_http_contextual_save_on_completed_escalation_uses_owning_source_only(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        history = server._chat_history
        history.start('selected-output','Synthetic escalation',{'workflow_route':'xa-quick-slack','workflow_id':'selected-flow'})
        history.finish('selected-output',{'status':'finished','route':'xa-quick-slack','workflow_id':'selected-flow',
            'workflow':{'stage':'complete'},'result':'Synthetic existing output'})
        query = 'Keep matching thread style. Keep the case identifier for this issue. Save this where it needs to be saved.'
        with patch.object(server,'preview_source_correction',return_value={'edits':[],
                'classification':'needs_context','save_status':'not_saved','summary':'Synthetic source review.', 'evidence':[]}) as preview, \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('Operational workflow invoked')):
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps({'query':query,'workflow_route':'xa-quick-slack',
                'workflow_id':'selected-flow','workflow_action':'reply','review_context_id':'selected-output',
                'escalation_mode':'send_and_post','request_id':'contextual-save'}))
            response=json.loads(conn.getresponse().read());conn.close()
        self.assertEqual(response['response_kind'],'maintenance',response)
        self.assertEqual(preview.call_args.args[1],query,'Do not replace the correction with an operational note')
        self.assertIn('Synthetic existing output',preview.call_args.args[2])
        self.assertEqual(response['review_conversation_key'],'workflow:selected-flow')
        self.assertNotIn('post_status',response)
        self.assertNotIn('workflow',response)
        history.start('old-contextual-edit',query,{'workflow_route':'xa-quick-slack','workflow_id':'selected-flow'})
        history.finish('old-contextual-edit',{'status':'error','message':'Completed workflow blocked a duplicate note.'})
        before=history.path.read_bytes()
        recovered=next(row for row in history.list() if row['id']=='old-contextual-edit')
        self.assertEqual(recovered['data']['recovery_action'],'source_save')
        self.assertEqual(history.path.read_bytes(),before)

    def test_process_feedback_is_not_a_new_customer_task(self):
        for query in ('any reason this took as long as it did?', 'Why was this so slow?',
                      'How can we speed up this process?', 'Can we use fewer tokens?',
                      'How do we improve output quality?', 'The outcome was correct; optimize token usage.',
                      'Why did that take 80 seconds?'):
            with self.subTest(query=query):
                self.assertTrue(feedback.is_process_review(query))
                self.assertFalse(feedback.requires_ticket_draft(query, has_session=True))
        for query in ('Seller called says the app is slow', 'agent asked about an access token',
                      'Rewrite the reply to use fewer tokens.', 'Can you rewrite the customer reply to use fewer tokens?',
                      'Ticket #5123456 customer says the app is slow; how do I fix it?', 'post it', 'keep primary@example.invalid'):
            self.assertFalse(feedback.is_process_review(query), query)

    def test_tool_choice_complaint_is_review_not_draft_edit_or_implicit_save(self):
        queries = (
            "Why did you use the browser search, and how come you didn't use OpsHub MCP to search this? It would have been much faster. You took 90 seconds.",
            "Why didn't you use OpsHub MCP?",
            'Why are you using browser search instead of MCP?',
        )
        for query in queries:
            self.assertTrue(feedback.is_process_review(query), query)
            self.assertFalse(feedback.is_ticket_draft_edit(query), query)
            self.assertFalse(feedback.requires_ticket_draft(query, has_session=True), query)
            self.assertFalse(feedback.is_source_correction(query, has_workflow_context=True), query)
        self.assertFalse(feedback.is_process_review('Why use browser? Rewrite the customer reply.'))
        self.assertFalse(feedback.is_process_review('Customer asked why we used the browser.'))
        self.assertFalse(feedback.is_process_review('The customer wrote "Why did you use browser search?"'))

    def test_outcome_review_and_tool_complaint_use_saved_receipts_without_redrafting(self):
        history = server._chat_history
        receipt = {'version':1, 'calls':[{'kind':'mcp', 'server':'opshub', 'tool':'list_properties',
            'outcome':'completed', 'result_check':'no-reported-error', 'duration_ms':150}]}
        history.start('observed', 'Synthetic initial draft', {'workflow_route':'zendesk','ticket_id':'5123456'})
        history.finish('observed', {'status':'finished','route':'zendesk','result':'Synthetic existing draft',
            'tool_receipts':receipt,'timing':{'total_ms':94000}})
        for i in range(5):
            history.start(f'followup-{i}', 'Synthetic discussion', {'workflow_route':'zendesk','ticket_id':'5123456'})
            history.finish(f'followup-{i}', {'status':'finished','route':'zendesk','result':'Discussion only'})
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        for i, query in enumerate(("Why didn't you use OpsHub MCP instead of browser search?",
                                  'Check the outcome of my previous request. Read-only verification only.')):
            with patch.object(server, 'run_project', return_value={'status':'finished','result':'Observed saved tools.'}) as run, \
                    patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Draft replayed')):
                conn = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
                conn.request('POST','/api/run',json.dumps({'query':query,'ticket_id':'5123456',
                    'workflow_route':'zendesk','review_context_id':'followup-4','request_id':f'review-tools-{i}'}))
                response=json.loads(conn.getresponse().read()); conn.close()
            self.assertEqual(response['response_kind'],'review',response)
            self.assertEqual(response['status'],'finished',response)
            self.assertIn('list_properties',run.call_args.args[0])
            self.assertIn('94000',run.call_args.args[0])
        self.assertFalse(feedback.is_saved_outcome_review('Check for new replies on ticket #5123456.'))

    def test_real_drafts_still_require_their_contract(self):
        for query in ('Revise it.', 'Include the missing topic.', "Don't forget the other topic.",
                      'Correct the internal note.', 'Update that reply.', 'Make it shorter.',
                      'Rewrite the reply to use fewer tokens.'):
            self.assertTrue(feedback.requires_ticket_draft(query, has_session=True))
        self.assertTrue(feedback.requires_ticket_draft('Ticket #5123456', has_session=False))
        self.assertTrue(feedback.requires_ticket_draft('Why so slow?', has_session=True, correction_requested=True))
        self.assertTrue(feedback.requires_ticket_draft('Why so slow?', has_session=True, edited_example=True))

    def test_draft_edit_detection_does_not_unlock_actions_or_source_saves(self):
        for query in ('Please include their primary email.', 'Add the missing information to the email.',
                      'Revise the reply.', "Revise the reply, don't send it.",
                      'Make it shorter.', 'This is incorrect, you did not add my details.'):
            self.assertTrue(feedback.is_ticket_draft_edit(query), query)
        for query in ('Send it', 'Add the email and send it', 'Update the customer email in OpsHub',
                      'Save this rule and revise the reply', 'Check for new replies', 'Post the note',
                      'Merge the accounts', 'Please remember this correction'):
            self.assertFalse(feedback.is_ticket_draft_edit(query), query)

    def test_natural_omission_and_confirmation_corrections_request_drafts_not_discussion(self):
        for query in (
            'Where are you seeing the incorrect email?\n\nno need to say this. just let her know we have the correct info attached at this moment',
            'No need to ask that. Just confirm the current information.',
            "You don't have to ask where they see it.",
            "You didn't need to ask that. Just let them know the current details.",
            'Just let them know the current details are correct.',
        ):
            self.assertTrue(feedback.is_ticket_draft_edit(query),query)
            self.assertTrue(feedback.requires_ticket_draft(query,has_session=True),query)
            self.assertFalse(feedback.is_process_review(query),query)
            self.assertFalse(feedback.is_operator_feedback(query),query)
        for query in (
            'No need to ask that. Send it now.',
            'Just confirm the details. Update the profile in OpsHub.',
            'The customer wrote "No need to ask that".',
            '```\nNo need to ask that.\n```',
        ):
            self.assertFalse(feedback.is_ticket_draft_edit(query),query)

    def test_natural_edit_takes_draft_path_before_context_question_path(self):
        query='Where do you see the incorrect email?\n\nNo need to say this. Just let her know the current details are correct.'
        with patch.object(server._ticket_chats,'execute',return_value={'status':'finished'}) as execute:
            server.execute_ticket_chat(query,'5123456','synthetic-natural-correction')
        self.assertTrue(execute.call_args.kwargs['draft_edit'])
        self.assertFalse(execute.call_args.kwargs.get('context_only',False))

    def test_wording_corrections_are_drafts_even_when_replacement_mentions_actions(self):
        for query in ('Don\'t say "if you need help." Say "you can also contact us."',
                      'Do not write "send it now". Use "reply here" instead.',
                      'Replace "first version" with "second version".',
                      "Don't say 'post this'. Say 'draft this' instead."):
            self.assertTrue(feedback.is_ticket_draft_edit(query), query)
            self.assertTrue(feedback.requires_ticket_draft(query, has_session=True), query)
        text = 'Don\'t say "first version". Say "second version". Save this.'
        self.assertFalse(feedback.is_ticket_draft_edit(text))
        self.assertTrue(feedback.is_ticket_draft_edit(text, allow_source_save=True))
        self.assertFalse(feedback.is_ticket_draft_edit(text + ' Then send it.', allow_source_save=True))

    def test_coordinated_action_prohibitions_remain_draft_only(self):
        for prohibition in ('do not send or post', "don't send and post",
                            'never send, post, or merge', 'do not send, post, nor publish'):
            query = 'Revise the customer reply and internal note. Draft only—' + prohibition
            with self.subTest(prohibition=prohibition):
                self.assertTrue(feedback.is_ticket_draft_edit(query))
                self.assertTrue(feedback.requires_ticket_draft(query, has_session=True))
                for action in ('. Then send it.', '; post the note.', ' and then merge the accounts.'):
                    self.assertFalse(feedback.is_ticket_draft_edit(query + action))
        for query in ('Revise the reply. Do not send it and post the note.',
                      'Revise the reply. Do not send, but post the note.',
                      'Revise the reply. Do not send or post. Save this rule.'):
            self.assertFalse(feedback.is_ticket_draft_edit(query), query)

    def test_recovery_is_display_only_and_does_not_bless_invalid_drafts(self):
        raw = {'status':'contract_error', 'result':'The outcome was correct. The retrieval was redundant.',
               'correction_save':{'status':'unverified'}, 'runtime_timing':{'completed_ms':6000}}
        original = copy.deepcopy(raw)
        recovered = feedback.recover_format_error('Why was this slow?', raw)
        self.assertEqual(recovered['status'], 'finished')
        self.assertEqual(recovered['result'], raw['result'])
        self.assertEqual(recovered['correction_save']['status'], 'unverified')
        self.assertNotIn('post_status', recovered)
        self.assertEqual(raw, original)
        for query, metadata in [('Revise the reply.', {}), ('Why was this slow?', {'correction_requested':True}),
                                ('Why was this slow?', {'example_hash':'hash'})]:
            self.assertIsNone(feedback.recover_format_error(query, raw, metadata))
        self.assertIsNone(feedback.recover_format_error('Why was this slow?', {**raw, 'result':''}))

    def test_saved_ticket_recovery_preserves_source_state_and_receipts(self):
        chats = server._ticket_chats
        chats.execute('5123456', 'Ticket #5123456', lambda *a: {
            'status':'finished', 'result':'```\n[No reply recommended. Close ticket.]\n```\n\n```\nAlready addressed.\n```',
            'session_id':'original'}, request_id='first')
        chats.execute('5123456', 'Why was this slow?', lambda *a: {
            'status':'contract_error', 'result':'Focused lookups would reduce overhead.',
            'session_id':'original'}, request_id='review')
        before = chats.path.read_bytes()
        recovered = chats.recorded_response('5123456', 'review')
        self.assertEqual(recovered['status'], 'finished')
        self.assertEqual(chats.open('5123456')['turns'][-1]['status'], 'finished')
        self.assertEqual(chats.path.read_bytes(), before)
        self.assertIsNone(chats.recorded_response('5123456', 'missing'))
        self.assertEqual(chats.items['5123456']['session_id'], 'original')

    def test_history_can_show_an_existing_answer_without_rerunning(self):
        history = server._chat_history
        history.start('old-review', 'Why did this take 80 seconds?', {'workflow_route':'zendesk', 'ticket_id':'5123456'})
        history.finish('old-review', {'status':'contract_error', 'result':'Avoid oversized responses.'})
        before = history.path.read_bytes()
        row = history.list()[0]
        self.assertEqual(row['state'], 'finished')
        self.assertEqual(row['data']['result'], 'Avoid oversized responses.')
        self.assertEqual(history.path.read_bytes(), before)

    def test_review_uses_only_selected_context_and_measured_metadata(self):
        history = server._chat_history
        for request_id, ticket, answer in [('chosen', '5123456', 'Correct no-reply disposition.'),
                                           ('unrelated', '5123457', 'UNRELATED CASE MUST NOT APPEAR')]:
            history.start(request_id, 'Synthetic request', {'workflow_route':'zendesk', 'ticket_id':ticket})
            history.finish(request_id, {'route':'zendesk', 'status':'finished', 'result':answer,
                'timing':{'total_ms':80000}, 'usage':{'total':{'totalTokens':1234}}})
        with patch.object(server, 'run_project', return_value={'status':'finished','result':'Reuse focused evidence.'}) as run:
            result = server.execute_workflow_review('Can we use fewer tokens?', 'zendesk', {'review_context_id':'chosen'})
        prompt = run.call_args.args[0]
        self.assertIn('Correct no-reply disposition.', prompt)
        self.assertIn('80000', prompt)
        self.assertIn('1234', prompt)
        self.assertNotIn('UNRELATED CASE', prompt)
        self.assertIn('unknown, not zero', prompt)
        self.assertIn('do not measure total model tokens', prompt)
        self.assertNotIn('resume_thread', run.call_args.kwargs)
        self.assertNotIn('retain_session', run.call_args.kwargs)
        self.assertEqual(result['response_kind'], 'review')
        self.assertEqual(result['review_anchor_id'], 'chosen')

    def test_ambiguous_context_is_not_inferred_from_last_customer(self):
        server._chat_history.start('other', 'SECRET OTHER CUSTOMER', {'workflow_route':'xa-notes'})
        server._chat_history.finish('other', {'status':'finished', 'result':'PRIVATE OTHER ANSWER'})
        with patch.object(server,'run_project',return_value={'status':'finished','result':'Select a request to review.'}) as run:
            server.execute_workflow_review('How can we use fewer tokens?', 'xa-notes', {})
        self.assertNotIn('PRIVATE OTHER ANSWER', run.call_args.args[0])

    def test_cross_conversation_review_reference_is_rejected(self):
        history = server._chat_history
        history.start('other', 'Synthetic ticket', {'workflow_route':'zendesk','ticket_id':'5123456'})
        history.finish('other', {'status':'finished','route':'zendesk','result':'Private case context.'})
        with patch.object(server,'run_project') as run:
            with self.assertRaisesRegex(ValueError, 'another conversation'):
                server.execute_workflow_review('Why was this slow?', 'zendesk',
                    {'review_context_id':'other','ticket_id':'5123457'})
            run.assert_not_called()

    def test_followup_save_uses_only_verified_same_conversation_receipts(self):
        history=server._chat_history
        receipt={'status':'saved','source_verified':True,'paths':['/synthetic/owner/SKILL.md']}
        history.start('original','Synthetic draft',{'workflow_route':'zendesk','ticket_id':'5123456'})
        history.finish('original',{'route':'zendesk','status':'finished','result':'Original draft'})
        history.start('saved','Save this reusable rule.',{'workflow_route':'zendesk','ticket_id':'5123456'})
        history.finish('saved',{'route':'zendesk','status':'finished','result':'Saved.','correction_save':receipt})
        for i in range(6):
            history.start(f'blocked-{i}','Synthetic blocked turn',{'workflow_route':'zendesk','ticket_id':'5123456'})
            history.finish(f'blocked-{i}',{'route':'zendesk','status':'needs_input','needs_clean_session':True})
        query='Also include the verified secondary identifier... save this'
        payload={'ticket_id':'5123456','review_context_id':'blocked-5','correction_example':'Edited draft'}
        self.assertTrue(server.source_save_requested(query,'zendesk',payload))
        _, context=server.saved_workflow_evidence('zendesk',payload)
        self.assertLessEqual(len(context),5)
        self.assertTrue(any(row['correction_save'].get('source_verified') for row in context))
        self.assertFalse(server.source_save_requested(query,'zendesk',{'ticket_id':'5123457'}))
        self.assertFalse(server.source_save_requested(query,'zendesk',{}))
        self.assertFalse(server.source_save_requested(query,'zendesk',{**payload,'new_chat':True}))
        self.assertFalse(server.source_save_requested(query,'zendesk',{**payload,'notes_chat_context':{'action':'new_call'}}))
        self.assertFalse(server.source_save_requested(query,'zendesk',{**payload,'workflow_action':'send_and_post'}))
        with self.assertRaises(ValueError):
            server.source_save_requested(query,'zendesk',{'ticket_id':'5123457','review_context_id':'saved'})
        for unverified in ({'status':'saved','source_verified':False},{'status':'unverified'}, {'status':'blocked'}):
            history.items['saved']['data']['correction_save']=unverified
            self.assertTrue(server.source_save_requested(query,'zendesk',payload),
                'Selected correction evidence permits a guarded review, never a claim that the earlier save succeeded')

    def test_http_review_bypasses_action_paths_for_every_registered_workflow(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        server._notes_chat.state.update(post_requested=True, needs_input=True, attention=True)
        for entry in server.load_registry():
            route = entry['id']
            if route == 'escalation':
                continue  # Registry reference, not a selectable operational workflow.
            with self.subTest(route=route), patch.object(server, 'run_project', return_value={
                    'status':'finished','result':'The output is correct. Reuse known schemas; actual token savings are not measured.'}) as run, \
                    patch.object(server, 'execute_ticket_chat', side_effect=AssertionError('Operational ticket invoked')), \
                    patch.object(server, 'execute_notes_chat', side_effect=AssertionError('Operational call invoked')), \
                    patch.object(server, 'execute_with_codex', side_effect=AssertionError('Operational workflow invoked')), \
                    patch.object(server, 'prepare_notes_chat', side_effect=AssertionError('Warm-up invoked')):
                pending = copy.deepcopy(server._notes_chat.state)
                payload = {'query':'How can we speed up this process and use fewer tokens?',
                           'workflow_route':route, 'request_id':'review-' + route, 'escalation_mode':'send_and_post'}
                if route == 'xa-notes': payload['notes_chat_enabled'] = True
                if route == 'zendesk': payload['ticket_id'] = '5123456'
                connection = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
                connection.request('POST', '/api/run', json.dumps(payload), {'Content-Type':'application/json'})
                response = json.loads(connection.getresponse().read())
                connection.close()
                self.assertEqual(response['status'], 'finished', response)
                self.assertEqual(response['response_kind'], 'review')
                self.assertNotIn('post_status', response)
                self.assertNotIn('workflow', response)
                self.assertEqual(server._notes_chat.state, pending)
                self.assertEqual(run.call_count, 1)


if __name__ == '__main__':
    unittest.main()
