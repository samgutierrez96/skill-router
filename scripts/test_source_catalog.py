"""Guarded corrections use synthetic owning sources, never customer systems."""
import copy
import hashlib
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import corrections
import server
from source_catalog import SourceCatalog, ROUTES
from test_support import isolate_app_state


class SourceSaveTests(unittest.TestCase):
    def setUp(self):
        isolate_app_state(self)
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.home = self.root / 'home'
        self.repository = self.root / 'distribution'
        self.sources, self.registry, records = {}, [], []
        for route, package in ROUTES.items():
            source = self.home / package / 'SKILL.md'
            source.parent.mkdir(parents=True)
            source.write_text(f'---\nname: {package}\ndescription: Synthetic workflow\n---\nKeep current evidence focused.\n')
            destination = f'skills/{package}/SKILL.md'
            canonical = self.repository / destination
            canonical.parent.mkdir(parents=True)
            canonical.write_text(source.read_text())
            records.append({'source':str(source.relative_to(self.home)), 'destination':destination,
                            'sha256':hashlib.sha256(canonical.read_bytes()).hexdigest()})
            self.sources[route] = source
            self.registry.append({'id':route, 'source':str(source)})
        self.inventory = self.repository / 'shared/source-inventory.json'
        self.inventory.parent.mkdir()
        self.inventory.write_text(json.dumps({'files':records}, indent=2))
        self.backups = self.root / 'backups'

    def catalog(self):
        return SourceCatalog(self.repository, self.home, self.registry)

    def register_support_source(self):
        source=self.sources['zendesk'].parent/'AGENTS.md'
        source.write_text("Opendoor's support number: (202) 555-0124.\n")
        destination='adapters/codex/zendesk-record-retrieval/AGENTS.md'
        canonical=self.repository/destination
        canonical.parent.mkdir(parents=True,exist_ok=True)
        canonical.write_text(source.read_text())
        inventory=json.loads(self.inventory.read_text())
        inventory['files'].append({'source':str(source.relative_to(self.home)), 'destination':destination,
            'sha256':hashlib.sha256(canonical.read_bytes()).hexdigest()})
        self.inventory.write_text(json.dumps(inventory))
        return source

    def plan(self, route='zendesk', **overrides):
        source = self.sources[route]
        value = {'classification':'update', 'summary':'Amend the existing retrieval passage.',
                 'reusable':True, 'conflicts':[], 'checks_explanation':'The related owning passages contain no duplicate or competing rule.',
                 'edits':[{'path':str(source), 'old_text':'Keep current evidence focused.',
                           'new_text':'Reuse verified identifiers when the next step needs no new fact.',
                           'reason':'The workflow skill owns retrieval discipline.'}]}
        value.update(overrides)
        return value

    def preview(self, route='zendesk', plan=None):
        catalog = self.catalog()
        snapshots = catalog.snapshot(route)
        result = corrections.validate_proposal(json.dumps(plan or self.plan(route)), snapshots, guarded=True)
        catalog.attach(result['proposal_id'], snapshots, corrections.PROPOSALS, corrections.LOCK)
        corrections.PROPOSALS[result['proposal_id']]['route']=route
        return result

    def test_exact_source_registry_and_inventory_agree_for_all_five(self):
        for route in ROUTES:
            files = self.catalog().snapshot(route)
            self.assertEqual(set(files), {str(self.sources[route])})
        broken = copy.deepcopy(self.registry)
        broken[0]['source'] = str(self.root/'unknown.md')
        with self.assertRaisesRegex(ValueError, 'disagree'):
            SourceCatalog(self.repository,self.home,broken).snapshot('zendesk')

    def test_shared_lookup_dependency_requires_registered_matching_source_and_hash(self):
        with self.assertRaisesRegex(ValueError, 'not registered'):
            self.catalog().runtime_snapshot('opshub-context')
        source = self.home / 'shared-context' / 'SKILL.md'
        source.parent.mkdir()
        source.write_text('Synthetic exact shared identity guidance')
        destination = 'skills/opshub-context/SKILL.md'
        canonical = self.repository / destination
        canonical.parent.mkdir(parents=True)
        canonical.write_text(source.read_text())
        inventory = json.loads(self.inventory.read_text())
        inventory['files'].append({'source':str(source.relative_to(self.home)), 'destination':destination,
            'sha256':hashlib.sha256(canonical.read_bytes()).hexdigest()})
        self.inventory.write_text(json.dumps(inventory))
        self.assertEqual(self.catalog().runtime_snapshot('opshub-context')[str(source)]['text'], source.read_text())
        canonical.write_text('Conflicting copy')
        with self.assertRaisesRegex(ValueError, 'Conflicting'):
            self.catalog().runtime_snapshot('opshub-context')
        with self.assertRaisesRegex(ValueError, 'Conflicting'):
            self.catalog().runtime_snapshot('opshub-context',draft_lookup=True)
        source.write_text('Conflicting copy')
        with self.assertRaisesRegex(ValueError, 'hash is stale'):
            self.catalog().runtime_snapshot('opshub-context')
        self.assertEqual(self.catalog().runtime_snapshot('opshub-context',draft_lookup=True)[str(source)]['text'],
                         source.read_text())
        with self.assertRaisesRegex(ValueError, 'Only draft lookup'):
            self.catalog().runtime_snapshot('browser-navigation',draft_lookup=True)

    def test_cancel_inventory_wait_before_planning(self):
        fresh = self.seed_draft_first_ticket()
        self.register_support_source()
        inventory = self.catalog().inventory
        inventory['files'][-1]['sha256'] = '0'*64
        self.inventory.write_text(json.dumps(inventory))
        cancelled = threading.Event()
        def progress(event):
            if event.get('label','').startswith('Waiting for the Zendesk skill update'):
                cancelled.set()
        with patch.object(server.request_context, 'cancel_event', cancelled, create=True), \
             patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'execute_ticket_chat', return_value={'status':'finished','result':fresh}), \
             patch.object(server, 'execute_with_codex') as plan, patch.object(server,'apply_source_correction') as save:
            result = server.execute_source_correction('Redraft it and save where it needs to be saved.',
                'zendesk',{'ticket_id':'5123456','request_id':'cancel-wait'},progress,draft_first=True)
        self.assertTrue(cancelled.is_set())
        self.assertEqual(result['correction_save']['status'],'cancelled')
        self.assertEqual(result['result'],fresh)
        plan.assert_not_called()
        save.assert_not_called()

    def test_destination_picker_reads_only_reconciled_registered_channel_directory(self):
        source = self.sources['xa-quick-slack']
        source.write_text('# Synthetic owner\n## Channel IDs\n- `#synthetic-a` `CTEST`\n'
                          '- `#synthetic-b`\n- `#synthetic-a`\n## Slack workflow-ticket channels\n'
                          '- `#synthetic-b` already listed\n- `#synthetic-form` (`CFORM`)\n'
                          'See also `#not-a-choice`\n## Directory\n- `#not-a-destination`\n\n'
                          'Example Advisors:\n- Sydney\n  Sample `UFAKE111`; Morgan Example `WFAKE222`.\n\n'
                          'Coverage:\n- Group `SFAKE123`\n\n## Examples\nSample:\n- Other Person `UFAKE333`.\n')
        destination = self.repository / 'skills/xa-quick-slack/SKILL.md'
        destination.write_text(source.read_text())
        inventory = json.loads(self.inventory.read_text())
        record = next(row for row in inventory['files'] if row['destination'] == 'skills/xa-quick-slack/SKILL.md')
        record['sha256'] = hashlib.sha256(source.read_bytes()).hexdigest()
        self.inventory.write_text(json.dumps(inventory))
        expected = {'destinations':['#synthetic-a','#synthetic-b','#synthetic-form'], 'source_verified':True,
                    'source_revision':record['sha256'], 'channel_labels':{'CTEST':'#synthetic-a'}}
        self.assertEqual(self.catalog().escalation_destinations(), expected)
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                patch.object(server,'run_owned_project',side_effect=AssertionError('Picker never runs a model')):
            connection = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            connection.request('GET','/api/escalation-destinations')
            response = connection.getresponse()
            self.assertEqual(response.status,200)
            self.assertEqual(json.loads(response.read()),expected)
            connection.request('GET','/api/escalation-destinations',headers={'Sec-Fetch-Site':'same-origin'})
            self.assertEqual(json.loads(connection.getresponse().read()),{**expected,'people':[
                {'id':'UFAKE111','title':'Example Advisors','name':'Sydney Sample'},
                {'id':'WFAKE222','title':'Example Advisors','name':'Morgan Example'}]})
            connection.request('GET','/api/escalation-destinations',headers={'Sec-Fetch-Site':'cross-site'})
            self.assertNotIn('people',json.loads(connection.getresponse().read()))
            destination.write_text('Conflicting canonical copy')
            connection.request('GET','/api/escalation-destinations',headers={'Sec-Fetch-Site':'same-origin'})
            response = connection.getresponse()
            self.assertEqual(response.status,409)
            self.assertFalse({'destinations','people'} & json.loads(response.read()).keys())
            connection.close()
        with self.assertRaisesRegex(ValueError,'Conflicting'):
            self.catalog().escalation_destinations()

    def test_destination_picker_has_no_fallback_directory_when_owner_section_missing(self):
        with self.assertRaisesRegex(ValueError,'directory is unavailable'):
            self.catalog().escalation_destinations()

    def test_operator_guide_is_inventory_owned_and_fails_closed(self):
        source = self.sources['zendesk'].parent / 'recipes/ticket-merge.md'
        source.parent.mkdir()
        source.write_text('Private agent instructions.\n<!-- operator-guide:start -->\nSynthetic read-only steps.\n<!-- operator-guide:end -->\nOther instructions.\n')
        destination = 'skills/zendesk-record-retrieval/recipes/ticket-merge.md'
        canonical = self.repository / destination
        canonical.parent.mkdir()
        canonical.write_text(source.read_text())
        inventory = json.loads(self.inventory.read_text())
        inventory['files'].append({'source':str(source.relative_to(self.home)), 'destination':destination,
                                  'sha256':hashlib.sha256(canonical.read_bytes()).hexdigest()})
        self.inventory.write_text(json.dumps(inventory))
        self.assertEqual(self.catalog().operator_guide('zendesk','ticket-merge'),
                         {'guide':'Synthetic read-only steps.', 'source_verified':True})
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'run_owned_project',side_effect=AssertionError('Guide must not run a model')):
            connection = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            connection.request('GET','/api/operator-guide?route=zendesk&guide=ticket-merge')
            response = connection.getresponse()
            self.assertEqual(response.status,200)
            self.assertEqual(json.loads(response.read()),{'guide':'Synthetic read-only steps.','source_verified':True})
            connection.request('GET','/api/operator-guide?route=zendesk&guide=../../secret')
            response = connection.getresponse()
            self.assertEqual(response.status,409)
            self.assertNotIn('guide',json.loads(response.read()))
            connection.close()
        for route, guide in [('xa-notes','ticket-merge'),('zendesk','../../secret')]:
            with self.assertRaises(ValueError):
                self.catalog().operator_guide(route,guide)
        source.write_text(source.read_text()+'Unreconciled change.\n')
        with self.assertRaisesRegex(ValueError,'Conflicting'):
            self.catalog().operator_guide('zendesk','ticket-merge')
        source.write_text(canonical.read_text())
        inventory['files'][-1]['sha256']='stale'
        self.inventory.write_text(json.dumps(inventory))
        with self.assertRaisesRegex(ValueError,'hash is stale'):
            self.catalog().operator_guide('zendesk','ticket-merge')

    def test_shared_browser_runtime_versions_scripts_and_rejects_divergent_copies(self):
        with self.assertRaisesRegex(ValueError, 'ownership is not registered'):
            self.catalog().runtime_snapshot('browser-navigation')
        inventory = json.loads(self.inventory.read_text())
        for name, content in [('SKILL.md', 'Shared browser instructions.'),
                              ('scripts/guard.js', '(() => ({version: 1}))()')]:
            source = self.home / 'browser-navigation' / name
            canonical = self.repository / 'skills/browser-navigation' / name
            source.parent.mkdir(parents=True, exist_ok=True)
            canonical.parent.mkdir(parents=True, exist_ok=True)
            source.write_text(content)
            canonical.write_text(content)
            inventory['files'].append({'source':str(source.relative_to(self.home)),
                'destination':str(canonical.relative_to(self.repository)),
                'sha256':hashlib.sha256(content.encode()).hexdigest()})
        self.inventory.write_text(json.dumps(inventory))
        snapshot = self.catalog().runtime_snapshot('browser-navigation')
        script = self.home / 'browser-navigation/scripts/guard.js'
        self.assertIn(str(script), snapshot)
        self.assertEqual(snapshot[str(script)]['text'], '(() => ({version: 1}))()')
        script.write_text('(() => ({version: 2}))()')
        with self.assertRaisesRegex(ValueError, 'Conflicting'):
            self.catalog().runtime_snapshot('browser-navigation')
        with self.assertRaisesRegex(ValueError, 'Unknown shared runtime'):
            self.catalog().runtime_snapshot('invented-package')

    def test_identical_preview_reuses_model_result_without_writing_sources(self):
        before=self.sources['zendesk'].read_text()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',return_value={
                'status':'finished','result':json.dumps(self.plan())}) as planner:
            first=server.preview_source_correction('zendesk','Save this reusable correction.','Same selected context.')
            second=server.preview_source_correction('zendesk','Save this reusable correction.','Same selected context.')
        self.assertEqual(planner.call_count,1)
        self.assertEqual(first['proposal_id'],second['proposal_id'])
        self.assertEqual(first['planning']['model_calls'],1)
        self.assertEqual(second['planning']['model_calls'],0)
        self.assertTrue(second['planning']['cache_hit'])
        self.assertEqual(self.sources['zendesk'].read_text(),before)

    def test_correction_worker_disables_unrelated_prewarm_without_changing_model(self):
        with patch.dict(os.environ,{},clear=True),patch.object(server,'_worker',None),patch.object(server.subprocess,'Popen') as spawn:
            spawn.return_value.stdout.readline.return_value=json.dumps({'status':'finished','result':'{}'})+'\n'
            result=server.execute_with_codex('Synthetic correction plan.','correction-plan',mode='correction-plan')
            self.assertEqual(result['status'],'finished')
            self.assertEqual(spawn.call_args.kwargs['env']['SKILL_ROUTER_WORKER_PREWARM'],'0')
            payload=json.loads(spawn.return_value.stdin.write.call_args.args[0])
            self.assertEqual(payload['connectors'],[])
            self.assertEqual(payload['mode'],'correction-plan')
            self.assertNotIn('SKILL_ROUTER_MODEL',spawn.call_args.kwargs['env'])

    def test_changed_context_and_changed_sources_invalidate_preview_cache(self):
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',return_value={
                'status':'finished','result':json.dumps(self.plan())}) as planner:
            server.preview_source_correction('zendesk','Save this reusable correction.','First context.')
            server.preview_source_correction('zendesk','Save this reusable correction.','Changed selected context.')
            source=self.sources['zendesk']
            source.write_text(source.read_text()+'\nA separate current user rule.\n')
            canonical=self.repository/'skills/zendesk-record-retrieval/SKILL.md'
            canonical.write_text(source.read_text())
            data=json.loads(self.inventory.read_text());data['files'][0]['sha256']=hashlib.sha256(canonical.read_bytes()).hexdigest()
            self.inventory.write_text(json.dumps(data))
            third=server.preview_source_correction('zendesk','Save this reusable correction.','Changed selected context.')
        self.assertEqual(planner.call_count,3)
        self.assertFalse(third['planning']['cache_hit'])

    def test_expired_preview_cache_replans_and_consumed_preview_cannot_be_reused(self):
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',return_value={
                'status':'finished','result':json.dumps(self.plan())}) as planner:
            first=server.preview_source_correction('zendesk','Save this reusable correction.')
            with corrections.LOCK:
                corrections.PROPOSALS[first['proposal_id']]['created']-=3601
            second=server.preview_source_correction('zendesk','Save this reusable correction.')
        self.assertEqual(planner.call_count,2)
        self.assertNotEqual(first['proposal_id'],second['proposal_id'])
        catalog=self.catalog();snapshots=catalog.snapshot('zendesk')
        key=corrections.preview_fingerprint('zendesk','Save this reusable correction.','',snapshots,catalog.inventory_text)
        corrections.apply_proposal(second['proposal_id'],self.backups)
        self.assertIsNone(corrections.cached_preview(key))

    def test_simultaneous_identical_previews_make_one_model_call(self):
        started=threading.Event();release=threading.Event();results=[]
        def model(*a,**kw):
            started.set();release.wait(3)
            return {'status':'finished','result':json.dumps(self.plan())}
        def run():
            results.append(server.preview_source_correction('zendesk','Save this reusable correction.'))
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',side_effect=model) as planner:
            workers=[threading.Thread(target=run) for _ in range(2)]
            for worker in workers:worker.start()
            try:self.assertTrue(started.wait(2))
            finally:
                release.set()
                for worker in workers:worker.join(4)
        self.assertEqual(planner.call_count,1)
        self.assertEqual(len(results),2)
        self.assertEqual(results[0]['proposal_id'],results[1]['proposal_id'])

    def test_overlapping_source_excerpts_preserve_every_selected_character_once(self):
        lines=[f'Line {index}: '+('context '*15)+(' UNIQUE_NEEDLE' if index in {240,241,242,243} else '')+'\n' for index in range(500)]
        text=''.join(lines);terms={'unique_needle'}
        excerpt=corrections.source_excerpt(text,terms)
        scores=[sum(term in line.lower() for term in terms) for line in lines]
        centers=sorted(range(len(lines)),key=lambda index:scores[index],reverse=True)[:4]
        old_spans=sorted({(max(0,index-10),min(len(lines),index+25)) for index in centers})
        old=text[:2500]+'\n[Excerpt break]\n'+'\n[Excerpt break]\n'.join(''.join(lines[a:b]) for a,b in old_spans)
        self.assertIn(text[:2500],excerpt)
        for a,b in old_spans:self.assertIn(''.join(lines[a:b]),excerpt)
        self.assertLess(len(excerpt),len(old))
        self.assertEqual(excerpt.count('Line 241:'),1)

    def test_ambiguous_duplicate_inventory_owner_is_blocked(self):
        inventory=json.loads(self.inventory.read_text())
        inventory['files'].append(copy.deepcopy(inventory['files'][0]))
        self.inventory.write_text(json.dumps(inventory))
        with self.assertRaisesRegex(ValueError,'Ambiguous duplicate ownership'):
            self.catalog().snapshot('zendesk')

    def test_supporting_context_and_agent_config_refresh_but_runtime_state_does_not(self):
        import codex_runner
        source=self.sources['zendesk'];project=source.parent
        (project/'AGENTS.md').write_text('Use the owning source.')
        (project/'FAST-INDEX.md').write_text('Read the matching card.')
        context=project/'context';context.mkdir()
        reference=context/'guidance.md';reference.write_text('Original reference.')
        before=codex_runner.project_revision(project,source)
        reference.write_text('Updated reference.')
        current=codex_runner.project_revision(project,source)
        self.assertNotEqual(before,current)
        agents=project/'.codex'/'agents';agents.mkdir(parents=True)
        (agents/'writer.toml').write_text('description = "Current writer"')
        newest=codex_runner.project_revision(project,source)
        self.assertNotEqual(current,newest)
        runtime=project/'.runtime';runtime.mkdir()
        (runtime/'AGENTS.md').write_text('Ignored private state, not a workflow rule source.')
        self.assertEqual(newest,codex_runner.project_revision(project,source))

    def test_reviewed_save_updates_source_canonical_hashes_and_receipt(self):
        for route in ROUTES:
            with self.subTest(route=route):
                old = self.sources[route].read_text()
                preview = self.preview(route)
                self.assertEqual(self.sources[route].read_text(), old)
                saved = corrections.apply_proposal(preview['proposal_id'], self.backups)
                self.assertEqual(saved['paths'], [str(self.sources[route])])
                self.assertTrue(saved['source_verified'])
                self.assertEqual(saved['github_status'],'pending_scheduled_sync')
                self.assertTrue(saved['fresh_context_required'])
                self.assertIn('Reuse verified identifiers', self.sources[route].read_text())
                self.assertEqual(len(self.catalog().snapshot(route)),1)
                self.assertEqual((Path(saved['backup'])/'0.md').read_text(),old)
                self.assertEqual(saved['changes'][0]['after_hash'],hashlib.sha256(self.sources[route].read_bytes()).hexdigest())

    def test_divergent_or_stale_canonical_copy_blocks_before_planning(self):
        canonical=self.repository/'skills/zendesk-record-retrieval/SKILL.md'
        original=canonical.read_text()
        canonical.write_text(original+'\nConflicting local work.\n')
        with self.assertRaisesRegex(ValueError,'Conflicting'):
            self.catalog().snapshot('zendesk')
        canonical.write_text(original)
        inventory=json.loads(self.inventory.read_text()); inventory['files'][0]['sha256']='stale'
        self.inventory.write_text(json.dumps(inventory))
        with self.assertRaisesRegex(ValueError,'hash is stale'):
            self.catalog().snapshot('zendesk')

    def test_draft_source_check_tolerates_only_stale_distribution_hash(self):
        inventory = json.loads(self.inventory.read_text())
        inventory['files'][0]['sha256'] = 'stale'
        self.inventory.write_text(json.dumps(inventory))
        before = self.inventory.read_text()
        self.assertIsNone(self.catalog().check_draft_sources('zendesk'))
        self.assertEqual(self.inventory.read_text(), before, 'Draft checks must never repair the inventory')
        with self.assertRaisesRegex(ValueError, 'hash is stale'):
            self.preview()
        canonical = self.repository / inventory['files'][0]['destination']
        canonical.write_text(canonical.read_text() + '\nConflicting local work.\n')
        with self.assertRaisesRegex(ValueError, 'Conflicting'):
            self.catalog().check_draft_sources('zendesk')

    def test_draft_source_check_keeps_registry_and_duplicate_owner_guards(self):
        registry = copy.deepcopy(self.registry)
        registry[0]['source'] = str(self.home / 'unknown.md')
        with self.assertRaisesRegex(ValueError, 'disagree'):
            SourceCatalog(self.repository, self.home, registry).check_draft_sources('zendesk')
        inventory = json.loads(self.inventory.read_text())
        inventory['files'].append(copy.deepcopy(inventory['files'][0]))
        self.inventory.write_text(json.dumps(inventory))
        with self.assertRaisesRegex(ValueError, 'Ambiguous duplicate ownership'):
            self.catalog().check_draft_sources('zendesk')

    def test_draft_source_check_keeps_local_only_hash_guard(self):
        local = self.home / 'local-guidance.md'
        local.write_text('Synthetic local-only guidance.\n')
        inventory = json.loads(self.inventory.read_text())
        inventory['local_files'] = [{'source':'local-guidance.md',
            'owner':'zendesk-record-retrieval', 'sha256':'stale'}]
        self.inventory.write_text(json.dumps(inventory))
        with self.assertRaisesRegex(ValueError, 'Local knowledge ownership/hash'):
            self.catalog().check_draft_sources('zendesk')

    def test_inventory_or_source_change_after_preview_blocks_every_write(self):
        preview=self.preview()
        before=self.sources['zendesk'].read_text()
        self.inventory.write_text(self.inventory.read_text()+'\n')
        with self.assertRaisesRegex(ValueError,'changed after review'):
            corrections.apply_proposal(preview['proposal_id'], self.backups)
        self.assertEqual(self.sources['zendesk'].read_text(),before)

    def test_unrelated_workflow_save_does_not_block_reviewed_save_or_lose_hashes(self):
        first=self.preview('zendesk')
        other=self.preview('xa-notes')
        corrections.apply_proposal(other['proposal_id'],self.backups)
        other_record=copy.deepcopy(json.loads(self.inventory.read_text())['files'][1])
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog):
            saved=server.apply_source_correction(first['proposal_id'])
        self.assertTrue(saved['source_verified'])
        self.assertEqual(json.loads(self.inventory.read_text())['files'][1],other_record)
        for route in ('zendesk','xa-notes'):
            self.assertIn('Reuse verified identifiers',self.sources[route].read_text())
            self.catalog().snapshot(route)

    def test_inventory_refresh_still_rejects_changed_reviewed_owner(self):
        preview=self.preview()
        source=self.sources['zendesk']
        source.write_text(source.read_text()+'\nNew governing rule.\n')
        canonical=self.repository/'skills/zendesk-record-retrieval/SKILL.md'
        canonical.write_text(source.read_text())
        inventory=json.loads(self.inventory.read_text())
        inventory['files'][0]['sha256']=hashlib.sha256(canonical.read_bytes()).hexdigest()
        self.inventory.write_text(json.dumps(inventory))
        before=source.read_text()
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog):
            with self.assertRaisesRegex(ValueError,'owning sources changed'):
                server.apply_source_correction(preview['proposal_id'])
        self.assertEqual(source.read_text(),before)
        self.assertFalse(self.backups.exists())

    def test_inventory_refresh_rejects_changed_ownership_metadata(self):
        preview=self.preview()
        inventory=json.loads(self.inventory.read_text())
        inventory['files'][0]['editable_note']='Ownership review changed.'
        self.inventory.write_text(json.dumps(inventory))
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog):
            with self.assertRaisesRegex(ValueError,'owning sources changed'):
                server.apply_source_correction(preview['proposal_id'])
        self.assertNotIn('Reuse verified identifiers',self.sources['zendesk'].read_text())

    def test_guarded_save_retry_reads_receipt_without_rewriting_sources(self):
        preview=self.preview()
        first=corrections.apply_proposal(preview['proposal_id'],self.backups)
        with patch.object(corrections,'atomic_write',side_effect=AssertionError('A saved correction was replayed')):
            again=corrections.apply_proposal(preview['proposal_id'],self.backups)
        self.assertTrue(again['already_saved'])
        self.assertEqual(first['save_id'],again['save_id'])
        self.sources['zendesk'].write_text('A newer user-owned edit.')
        with self.assertRaisesRegex(ValueError,'changed afterward'):
            corrections.apply_proposal(preview['proposal_id'],self.backups)

    def test_json_yaml_validation_preserves_settings_and_rejects_duplicates(self):
        snapshots={}
        for extension,before,after in [
            ('.json','{"instructions":"Keep it clear","policy":true}','{"instructions":"Keep it concise","policy":true}'),
            ('.yaml','instructions: Keep it clear\npolicy: true\n','instructions: Keep it concise\npolicy: true\n')]:
            corrections.validate_source_update('/synthetic/agent'+extension,before,after,snapshots)
        for updated in ('instructions: First\ninstructions: Second\npolicy: true\n','instructions: Missing prior policy\n'):
            with self.assertRaises(ValueError):
                corrections.validate_source_update('/synthetic/agent.yaml','instructions: Original\npolicy: true\n',updated,{})

    def test_stale_escalation_source_blocks_action_but_allows_receipt_verification(self):
        from escalations import Workflows
        flows=Workflows()
        calls=[]
        def model(*args):
            calls.append(args)
            return {'status':'finished','session_id':'native','result':'Synthetic draft.'}
        first=flows.execute('draft it',model,request_id='start',source_revision='v1')
        original=copy.deepcopy(flows.items[first['workflow_id']]['state'])
        blocked=flows.execute('send and post it',model,workflow_id=first['workflow_id'],request_id='stale',source_revision='v2')
        self.assertTrue(blocked['source_refresh_required'])
        self.assertEqual(len(calls),1)
        self.assertEqual(flows.items[first['workflow_id']]['state'],original)
        flows.execute('',model,workflow_id=first['workflow_id'],request_id='verify',action='verify',source_revision='v2')
        self.assertEqual(len(calls),2)

    def test_unknown_loader_router_and_other_workflow_targets_are_rejected(self):
        for target in (self.root/'server.py',self.root/'rules-overlay.md', self.sources['agent-verification']):
            plan=self.plan(); plan['edits'][0]['path']=str(target)
            with self.assertRaisesRegex(ValueError,'unsupported'):
                self.preview(plan=plan)

    def test_multiple_passages_in_one_owner_save_one_mirror_and_hash(self):
        source = self.sources['xa-notes']
        plan = self.plan('xa-notes')
        plan['edits'] = [
            {'path':str(source),'old_text':'description: Synthetic workflow',
             'new_text':'description: Synthetic note workflow'},
            {'path':str(source),'old_text':'Keep current evidence focused.',
             'new_text':'Keep the verified workflow evidence focused.'}]
        preview = self.preview(route='xa-notes', plan=plan)
        self.assertEqual(len(preview['edits']), 1)
        corrections.apply_proposal(preview['proposal_id'], self.backups)
        snapshot = self.catalog().snapshot('xa-notes')
        self.assertIn('Synthetic note workflow',snapshot[str(source)]['text'])
        self.assertIn('verified workflow evidence',snapshot[str(source)]['canonical_text'])

    def test_semantic_review_and_existing_rule_evidence_are_required(self):
        for overrides in ({'reusable':False}, {'conflicts':['Competing requirement']}, {'checks_explanation':''}):
            with self.assertRaisesRegex(ValueError,'scope and conflict'):
                self.preview(plan=self.plan(**overrides))
        plan={'classification':'execution_issue','edits':[],'summary':'Already covered.'}
        with self.assertRaisesRegex(ValueError,'could not verify'):
            self.preview(plan=plan)
        plan['evidence']=[{'path':str(self.sources['zendesk']),'text':'Keep current evidence focused.'}]
        result=self.preview(plan=plan)
        self.assertEqual(result['save_status'],'already_covered')
        self.assertEqual(result['edits'],[])
        for classification in ('conflict','case_only','needs_context','app_issue'):
            result=self.preview(plan={'classification':classification,'edits':[]})
            self.assertEqual(result['edits'],[])

    def test_missing_evidence_is_repaired_once_against_the_same_known_source(self):
        invalid={'classification':'execution_issue','edits':[],'summary':'Already covered.'}
        valid={**invalid,'evidence':[{'path':str(self.sources['zendesk']),'text':'Keep current evidence focused.'}]}
        before=self.sources['zendesk'].read_text()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',side_effect=[
                {'status':'finished','result':json.dumps(invalid),'usage':{'tokens':10}},
                {'status':'finished','result':json.dumps(valid),'usage':{'tokens':12}}]) as planner:
            result=server.preview_source_correction('zendesk','Save this reusable correction: keep evidence focused.')
        self.assertEqual(result['save_status'],'already_covered')
        self.assertEqual(result['evidence'],valid['evidence'])
        self.assertEqual(planner.call_count,2)
        self.assertIn('ONE PLANNING-ONLY REPAIR',planner.call_args.args[0])
        self.assertIn(str(self.sources['zendesk']),planner.call_args.args[0])
        self.assertEqual(result['planning']['model_calls'],2)
        self.assertEqual(result['planning']['reported_usage_by_call'],[{'tokens':10},{'tokens':12}])
        self.assertEqual(self.sources['zendesk'].read_text(),before)

    def test_source_review_reconciles_matching_integrity_without_running_workflow(self):
        source = self.sources['zendesk']
        server.source_integrity('zendesk', changed=[str(source)], before={}, reason='Prior attribution failed.')
        plan = {'classification':'execution_issue','edits':[],'summary':'Exact existing rule verified.',
                'evidence':[{'path':str(source),'text':'Keep current evidence focused.'}]}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(plan)}), \
                patch.object(server,'run_project',side_effect=AssertionError('Operational workflow ran')):
            result = server.preview_source_correction('zendesk','Save the verified reconciled source correction.')
        self.assertTrue(result['evidence_verified'])
        self.assertNotIn('zendesk',json.loads((server.STATE_ROOT/'source-integrity.json').read_text()))

    def test_source_review_cannot_clear_unregistered_integrity_blocker(self):
        unknown = self.home/'unregistered.md'
        unknown.write_text('Unregistered instructions.\n')
        server.source_integrity('zendesk', changed=[str(unknown)], before={}, reason='Unknown owner.')
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                patch.object(server,'execute_with_codex',side_effect=AssertionError('Review must stop')):
            with self.assertRaisesRegex(ValueError,'ownership/canonical reconciliation'):
                server.preview_source_correction('zendesk','Save the verified reconciled source correction.')
        self.assertIn('zendesk',json.loads((server.STATE_ROOT/'source-integrity.json').read_text()))

    def test_missing_evidence_can_repair_to_a_real_refinement_and_verified_save(self):
        invalid={'classification':'execution_issue','edits':[],'summary':'Same topic.'}
        refinement=self.plan()
        refinement['edits'][0]['new_text']='Keep current evidence focused and include the verified secondary identifier.'
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',side_effect=[
                 {'status':'finished','result':json.dumps(invalid)},
                 {'status':'finished','result':json.dumps(refinement)}]) as planner, \
             patch.object(server,'run_project',side_effect=AssertionError('Operational session started')):
            result=server.execute_source_correction('Save this reusable refinement: include the verified secondary identifier.','zendesk',{})
        self.assertEqual(result['correction_save']['status'],'saved',result)
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertEqual(planner.call_count,2)
        self.assertIn(refinement['edits'][0]['new_text'],self.sources['zendesk'].read_text())
        self.catalog().snapshot('zendesk')  # Active/canonical text and inventory still agree.

    def test_second_invalid_evidence_claim_blocks_without_more_calls_or_writes(self):
        invalid={'classification':'execution_issue','edits':[],'summary':'Already covered.',
                 'evidence':[{'path':str(self.sources['zendesk']),'text':'Invented passage that does not exist.'}]}
        before=self.sources['zendesk'].read_text()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',return_value={
                'status':'finished','result':json.dumps(invalid)}) as planner:
            result=server.execute_source_correction('Save this reusable correction: keep evidence focused.','zendesk',{})
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertEqual(planner.call_count,2)
        self.assertEqual(self.sources['zendesk'].read_text(),before)
        self.assertFalse(result['correction_save'].get('source_verified',False))

    def test_concurrent_source_change_blocks_before_evidence_repair(self):
        invalid={'classification':'execution_issue','edits':[],'summary':'Already covered.'}
        def changed(*args,**kwargs):
            self.sources['zendesk'].write_text('A concurrent user change.')
            return {'status':'finished','result':json.dumps(invalid)}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',side_effect=changed) as planner:
            with self.assertRaises(ValueError):
                server.preview_source_correction('zendesk','Save this reusable correction: keep evidence focused.')
        self.assertEqual(planner.call_count,1)
        self.assertEqual(self.sources['zendesk'].read_text(),'A concurrent user change.')

    def test_duplicate_customer_data_and_credentials_are_not_reusable_rules(self):
        source=self.sources['zendesk']
        source.write_text(source.read_text()+'\nAlways preserve required customer identity and disclosure gates.\n')
        canonical=self.repository/'skills/zendesk-record-retrieval/SKILL.md'
        canonical.write_text(source.read_text())
        data=json.loads(self.inventory.read_text());data['files'][0]['sha256']=hashlib.sha256(canonical.read_bytes()).hexdigest()
        self.inventory.write_text(json.dumps(data))
        for text in ('Always preserve required customer identity and disclosure gates.',
                     'Use ticket #5123456 for this customer.', 'Remember contact person@customer.invalid.',
                     'The caller lives at 123 Example Street.', 'Use phone 202-555-0116 for the caller.'):
            plan=self.plan();plan['edits'][0]['new_text']=text
            with self.subTest(text=text),self.assertRaises(ValueError):
                self.preview(plan=plan)

    def test_failed_mirror_write_rolls_back_without_overwriting_unrelated_work(self):
        preview=self.preview()
        before={path:path.read_text() for path in [self.sources['zendesk'],self.inventory,
            self.repository/'skills/zendesk-record-retrieval/SKILL.md']}
        atomic=corrections.atomic_write
        failed=False
        def write(path,text):
            nonlocal failed
            if path==self.inventory and not failed:
                failed=True
                raise OSError('Synthetic write failure')
            return atomic(path,text)
        with patch.object(corrections,'atomic_write',side_effect=write), self.assertRaises(OSError):
            corrections.apply_proposal(preview['proposal_id'], self.backups)
        self.assertEqual({path:path.read_text() for path in before},before)

    def test_native_changes_are_verified_for_all_five_and_preserve_exact_request(self):
        for route in ROUTES:
            source=self.sources[route]
            query='Apply this reusable correction in its owning source.'
            def model(text,project,path,**kwargs):
                self.assertEqual(text,query)
                source.write_text(source.read_text().replace('Keep current evidence focused.',
                    'Reuse verified identifiers when the next step needs no new fact.'))
                return {'status':'finished','result':'Corrected output.','thread_id':'synthetic',
                        'source_edit_paths':[str(source)]}
            with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'run_project',side_effect=model), patch.object(server,'ROOT',self.root):
                result=server.run_owned_project(query,source.parent,source,owner_route=route,project_native=True)
            self.assertEqual(result['correction_save']['status'],'saved',route)
            self.assertTrue(result['correction_save']['source_verified'])
            self.assertEqual(len(self.catalog().snapshot(route)),1)

    def test_concurrent_source_edit_is_never_a_request_save_receipt(self):
        source = self.sources['xa-notes']
        canonical = self.repository / 'skills/xa-notes/SKILL.md'
        original = canonical.read_text()
        def other_editor(*args, **kwargs):
            source.write_text(source.read_text() + '\nUnrelated local correction.\n')
            return {'status':'error','message':'Source changed during loading.','thread_id':'native'}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                patch.object(server,'run_project',side_effect=other_editor):
            result = server.run_owned_project('Draft the call note.',source.parent,source,owner_route='xa-notes')
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertFalse(result['correction_save']['source_verified'])
        self.assertEqual(canonical.read_text(),original,'Do not silently publish another editor\'s changes')
        self.assertIn('Unrelated local correction.',source.read_text(),'Do not discard the other editor\'s work')

    def test_completed_authorized_self_edit_settles_only_after_guarded_reconciliation(self):
        for route in ('xa-notes', 'xa-quick-slack'):
            source = self.sources[route]
            def model(*args, **kwargs):
                source.write_text(source.read_text().replace('Keep current evidence focused.',
                    'Preserve separate successful action receipts when saving requested guidance.'))
                return {'status':'error', 'source_refresh_required':True, 'recovery_required':True,
                    'turn_submitted':True, 'thread_id':'synthetic-self-edit', 'result':'Synthetic completed response.',
                    'source_edit_paths':[str(source)], '_completed_source_change':[str(source)],
                    'note_receipts':[{'note_id':'retained-synthetic-note'}]}
            with self.subTest(route=route), patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                    patch.object(server,'run_project',side_effect=model) as run:
                result = server.run_owned_project('Save this reusable correction for future calls.',
                    source.parent, source, owner_route=route)
            self.assertEqual(run.call_count, 1)
            self.assertEqual(result['status'], 'finished')
            self.assertTrue(result['correction_save']['source_verified'])
            self.assertTrue(result['source_updated_after_completion'])
            self.assertFalse(result['source_refresh_required'])
            self.assertFalse(result['recovery_required'])
            self.assertEqual(result['note_receipts'], [{'note_id':'retained-synthetic-note'}])
            self.assertNotIn('_completed_source_change', result)
            self.assertNotIn('source_attachment_sha256', result)
            self.catalog().snapshot(route)

    def test_completed_turn_does_not_attest_unattributed_or_unowned_source_changes(self):
        source = self.sources['xa-quick-slack']
        canonical = self.repository / 'skills/xa-quick-slack/SKILL.md'
        before, mirror = source.read_text(), canonical.read_text()
        for observed, changed in (([], [str(source)]), ([str(source)], ['/unowned/shared.md'])):
            def model(*args, **kwargs):
                source.write_text(before + '\nPreserve successful receipts.\n')
                return {'status':'error', 'source_refresh_required':True, 'turn_submitted':True,
                    'result':'Synthetic completed response.', 'source_edit_paths':observed,
                    '_completed_source_change':changed}
            with self.subTest(observed=observed), patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                    patch.object(server,'run_project',side_effect=model):
                result = server.run_owned_project('Save this correction.', source.parent, source,
                    owner_route='xa-quick-slack')
            self.assertEqual(result['status'], 'error')
            self.assertEqual(result['correction_save']['status'], 'blocked')
            self.assertEqual(canonical.read_text(), mirror)
            source.write_text(before)

    def test_authorized_correction_still_needs_runtime_file_change_evidence(self):
        source = self.sources['xa-notes']
        def unproven(*args, **kwargs):
            source.write_text(source.read_text() + '\nUnattributed local correction.\n')
            return {'status':'finished','result':'Saved it.','thread_id':'native'}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                patch.object(server,'run_project',side_effect=unproven):
            result = server.run_owned_project('Save this correction.',source.parent,source,owner_route='xa-notes')
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertFalse(result['correction_save']['source_verified'])

    def test_independently_reconciled_edit_does_not_block_a_finished_draft(self):
        source = self.sources['zendesk']
        def maintenance(*args, **kwargs):
            source.write_text(source.read_text() + '\nIndependently reviewed synthetic update.\n')
            (self.repository / 'skills/zendesk-record-retrieval/SKILL.md').write_text(source.read_text())
            inventory = json.loads(self.inventory.read_text())
            next(row for row in inventory['files'] if row['source'] == str(source.relative_to(self.home)))['sha256'] = hashlib.sha256(source.read_bytes()).hexdigest()
            self.inventory.write_text(json.dumps(inventory))
            return {'status':'finished', 'reply_check':True, 'result':'Synthetic draft pair.'}
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'run_project', side_effect=maintenance):
            result = server.run_owned_project('Check for new replies. Draft only; do not change instructions.',
                source.parent, source, owner_route='zendesk')
        self.assertNotIn('correction_save', result)
        self.assertEqual(result['source_observation']['status'], 'reconciled')
        self.assertFalse((server.STATE_ROOT / 'source-integrity.json').exists())

    def test_post_only_independent_source_update_keeps_manual_delivery_and_note_receipts(self):
        from test_escalation_saved_completion import native
        source = self.sources['xa-quick-slack']
        legacy = source.parent / 'skills' / 'SKILL.md'
        legacy.parent.mkdir()
        legacy.write_text('Synthetic registered local reference.\n')
        inventory = json.loads(self.inventory.read_text())
        inventory['local_files'] = [{'source':str(legacy.relative_to(self.home)),
            'owner':'xa-quick-slack', 'sha256':hashlib.sha256(legacy.read_bytes()).hexdigest()}]
        self.inventory.write_text(json.dumps(inventory))
        def independent(*args, **kwargs):
            source.write_text(source.read_text() + '\nIndependently reviewed source update.\n')
            (self.repository / 'skills/xa-quick-slack/SKILL.md').write_text(source.read_text())
            legacy.write_text(legacy.read_text() + 'Independently reviewed reference update.\n')
            inventory = json.loads(self.inventory.read_text())
            next(row for row in inventory['files'] if row['destination'] == 'skills/xa-quick-slack/SKILL.md')['sha256'] = hashlib.sha256(source.read_bytes()).hexdigest()
            inventory['local_files'][0]['sha256'] = hashlib.sha256(legacy.read_bytes()).hexdigest()
            self.inventory.write_text(json.dumps(inventory))
            return {**native(), 'status':'finished'}
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'run_project', side_effect=independent) as model:
            result = server.run_owned_project('post it\nHistorical context: save the source correction.',
                source.parent, source, owner_route='xa-quick-slack', instruction_intent_query='Post OpsHub note')
        self.assertEqual(model.call_count, 1)
        self.assertNotIn('instruction_intent_query', model.call_args.kwargs)
        self.assertNotIn('correction_save', result)
        self.assertEqual(result['source_observation']['status'], 'reconciled')
        self.assertEqual(set(result['source_observation']['paths']), {str(source), str(legacy)})
        self.assertFalse((server.STATE_ROOT / 'source-integrity.json').exists())
        done = server.escalations.Workflows().execute('Post OpsHub note', lambda *args:result,
            requested='post_note', request_id='synthetic-post')
        self.assertEqual(done['workflow']['stage'], 'complete')
        self.assertTrue(done['workflow']['posted_note'])
        self.assertTrue(done['workflow']['slack_url'])

    def call_post_warning(self):
        from test_note_receipts import NOTE, item
        receipt = server.note_receipts.from_item(item())
        return {'id':'synthetic-post', 'route':'xa-notes', 'state':'finished',
            'notesChatId':'synthetic-session', 'notesCallId':'synthetic-call',
            'query':'202-555-0123\nSeller called about next steps. Answered their question. Post it.',
            'data':{'route':'xa-notes', 'status':'finished', 'task_post_requested':True,
                'notes_chat':{'id':'synthetic-session', 'call_id':'synthetic-call', 'attention':False},
                'result':NOTE + '\nPosted to OpsHub.', 'post_status':'posted', 'post_receipt':receipt,
                'post_link':receipt['customer_url'], 'note_receipts':[receipt.copy()],
                'instruction_refresh_pending':True, 'correction_save':{'status':'blocked',
                    'paths':[str(self.sources['xa-notes'])], 'source_verified':False,
                    'model_edit_observed':False, 'message':'Source changes cannot be attributed to this completed, authorized correction.'}}}

    def test_call_post_after_instruction_refresh_separates_warning_once_receipt_is_bound(self):
        row = self.call_post_warning()
        server._notes_chat.prepare('synthetic-revision', lambda _: {
            'status':'finished', 'result':'Ready when you are.', 'thread_id':'synthetic-thread'})
        state = server._notes_chat.public()
        native = {'status':'error', 'source_refresh_required':True, 'recovery_required':True,
            'thread_id':'synthetic-thread', 'result':row['data']['result'],
            'note_receipts':row['data']['note_receipts'], 'correction_save':row['data']['correction_save']}
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'notes_revision', return_value='synthetic-revision'), \
                patch.object(server, 'run_owned_project', return_value=native) as model:
            result = server.execute_notes_chat(row['query'], {'notes_chat_id':state['id'],
                'notes_call_id':state['call_id'], 'notes_action':'new_call', 'request_id':row['id']})
        model.assert_called_once()
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['post_receipt'], row['data']['post_receipt'])
        self.assertEqual(result['post_status'], 'posted')
        self.assertTrue(result['instruction_refresh_pending'])
        self.assertFalse(result['notes_chat']['attention'])
        self.assertNotIn('correction_save', result)
        self.assertEqual(result['source_observation']['original_warning'], native['correction_save'])

    def test_call_post_history_requires_bound_receipt_and_independent_verified_sources(self):
        row = self.call_post_warning()
        original = copy.deepcopy(row)
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'run_project', side_effect=AssertionError('No model action')), \
                patch.object(server.note_status.client, 'call', side_effect=AssertionError('No live lookup')):
            projected = server.history_source_observation(row)
            self.assertNotIn('correction_save', projected)
            self.assertEqual(projected['source_observation']['kind'], 'independent_update')
            self.assertEqual(projected['source_observation']['original_warning'], row['data']['correction_save'])
            self.assertEqual(row, original)
            for change in ({'state':'running'}, {'notesCallId':'other'}, {'notesChatId':'other'},
                           {'query':'Save this correction and post it'}, {'query':'Post the corrected note'},
                           {'query':'Seller called. Post it and save this for future calls.'}):
                self.assertIs(server.history_source_observation({**row, **change}), row['data'])
            data = row['data']
            for change in ({'post_receipt':None}, {'post_status':'unconfirmed'}, {'post_link':'other'},
                    {'task_post_requested':False}, {'note_receipts':[]}, {'result':data['result'].replace('Seller','Buyer')},
                    {'note_receipts':[dict(data['post_receipt'], note_id='another')]},
                    {'note_receipts':data['note_receipts'] * 2}, {'status':'partial'}, {'needs_input':True},
                    {'note_correction':{'state':'unresolved'}}, {'blockers':['pending']}, {'recovery_required':True},
                    {'source_refresh_required':True}, {'response_kind':'maintenance'},
                    {'correction_save':dict(data['correction_save'], model_edit_observed=True)},
                    {'correction_save':dict(data['correction_save'], message='Different failure')},
                    {'correction_save':dict(data['correction_save'], paths=['unregistered'])}):
                with self.subTest(change=change):
                    changed = {**data, **change}
                    self.assertIs(server.history_source_observation({**row, 'data':changed}), changed)
            self.sources['xa-notes'].write_text('Unreconciled local edit.')
            self.assertIs(server.history_source_observation(row), data)

    def saved_post_source_warning(self):
        from test_note_receipts import BODY
        slack = 'https://example.slack.com/archives/CSYNTHETIC/p1234567890123456'
        customer = 'https://opshub.apps.opendoor.com/customers/synthetic-caller'
        body = BODY.replace('Follow Up Link: N/A', 'Follow Up Link: ' + slack)
        receipt = {'note_id':'synthetic-note', 'customer_url':customer,
            'body':body, 'body_sha256':server.note_receipts.body_hash(body)}
        warning = ('Local source changes were observed, but a guarded reusable save was not confirmed: '
            'Source changes cannot be attributed to this completed, authorized correction. '
            'They may be concurrent edits; use guarded source review before claiming a save. '
            'No conflicting copy was overwritten.')
        state = {'stage':'blocked', 'message':'OpsHub note verified. ' + warning,
            'draft_id':'consumed-edited-draft', 'draft_url':'https://example.slack.com/archives/CSYNTHETIC',
            'posted_note':receipt, 'posted_notes':[receipt], 'note_id':receipt['note_id'], 'customer_url':customer}
        data = {'status':'partial', 'route':'xa-quick-slack', 'workflow_id':'synthetic-flow', 'workflow':state,
            'result':'```\n' + body + '\n```\n\nPosted to the verified caller with the verified Slack link.',
            'message':state['message'], 'post_status':'posted', 'post_receipt':receipt,
            'note_status':{'version':1, 'state':'confirmed', 'source_request_id':'synthetic-post',
                'pending_reason':'workflow_blocker'},
            'correction_save':{'status':'blocked', 'source_verified':False,
                'paths':[str(self.sources['xa-quick-slack'])], 'message':warning}}
        server._chat_history.start('synthetic-post', 'Post OpsHub note', {'workflow_route':'xa-quick-slack',
            'workflow_id':'synthetic-flow'})
        server._chat_history.finish('synthetic-post', data)
        server._chat_history.start('unrelated', 'Unrelated synthetic caller.', {'workflow_route':'xa-notes'})
        server._chat_history.finish('unrelated', {'status':'finished', 'result':'Unsent synthetic note.'})
        server._escalation_workflows.items['synthetic-flow'] = {'running':False, 'mode':'post_note',
            'state':copy.deepcopy(state), 'note_targets':{customer:receipt['body_sha256']},
            'case_links':[customer], 'sent_slack_urls':[], 'slack_urls':[slack],
            'slack_message_keys':['CSYNTHETIC/p1234567890123456']}
        server._escalation_workflows._save()
        return next(row for row in server._chat_history.list() if row['id'] == 'synthetic-post')

    def test_saved_post_source_projection_is_read_only_and_uses_exact_retained_receipts(self):
        row = self.saved_post_source_warning()
        before, flow = copy.deepcopy(server._chat_history.items), copy.deepcopy(server._escalation_workflows.items)
        files = {store.path:store.path.read_bytes() for store in (server._chat_history, server._escalation_workflows)}
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'run_project', side_effect=AssertionError('No model or live action')), \
                patch.object(server, 'read_last_project_turn', side_effect=AssertionError('No new runtime lookup')), \
                patch.object(server.note_status.client, 'call', side_effect=AssertionError('No connector lookup')):
            for _ in range(2):
                projected = server.history_source_observation(row)
                self.assertEqual(projected['status'], 'finished')
                self.assertEqual(projected['workflow']['stage'], 'complete')
                self.assertEqual(projected['note_status']['pending_reason'], 'complete')
                self.assertEqual(projected['source_observation']['original_pending_reason'], 'workflow_blocker')
                self.assertTrue(projected['workflow']['slack_url'])
                self.assertNotIn('draft_id', projected['workflow'])
                self.assertNotIn('correction_save', projected)
                self.assertEqual(projected['source_observation']['original_warning'], row['data']['correction_save'])
                self.assertEqual(projected['result'], row['data']['result'])
                self.assertEqual(projected['post_receipt'], row['data']['post_receipt'])
        self.assertEqual(server._chat_history.items, before)
        self.assertEqual(server._escalation_workflows.items, flow)
        self.assertEqual({path:path.read_bytes() for path in files}, files)

    def test_history_endpoint_projects_source_only_post_warning_without_saving_or_running(self):
        row = self.saved_post_source_warning()
        history = server._chat_history.path.read_bytes()
        workflows = server._escalation_workflows.path.read_bytes()
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'run_project', side_effect=AssertionError('No model or action')), \
                patch.object(server.note_status.client, 'call', side_effect=AssertionError('No live lookup')):
            for _ in range(2):
                connection = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
                connection.request('POST', '/api/chat-history', json.dumps({'action':'list'}),
                    {'Content-Type':'application/json'})
                response = connection.getresponse()
                self.assertEqual(response.status, 200)
                result = json.loads(response.read()); connection.close()
                projected = next(item for item in result['runs'] if item['id'] == row['id'])
                self.assertEqual(projected['data']['workflow']['stage'], 'complete')
                self.assertNotIn('correction_save', projected['data'])
                self.assertEqual(projected['updatedAt'], row['updatedAt'])
                self.assertEqual(projected['query'], row['query'])
                self.assertFalse(result['preferences'], 'No implicit Mark handled')
                unrelated = next(item for item in result['runs'] if item['id'] == 'unrelated')
                self.assertNotIn('source_observation', unrelated['data'])
        self.assertEqual(server._chat_history.path.read_bytes(), history)
        self.assertEqual(server._escalation_workflows.path.read_bytes(), workflows)

    def test_saved_post_source_projection_cannot_hide_independent_or_unproven_outcomes(self):
        original = self.saved_post_source_warning()
        history, workflows = copy.deepcopy(server._chat_history.items), copy.deepcopy(server._escalation_workflows.items)
        cases = ('model-edit','source-save','maintenance','source-refresh','question','blocker','cleanup',
            'missing-note','changed-note','wrong-caller','missing-target','missing-read','other-message',
            'receipt-mismatch','different-workflow','running','changed-workflow','newer-request','stale-request',
            'draft-only','reviewed-draft','pending-recovery','unfinished-checkpoint','wrong-readback')
        for case in cases:
            with self.subTest(case=case):
                server._chat_history.items = copy.deepcopy(history)
                server._escalation_workflows.items = copy.deepcopy(workflows)
                current = server._chat_history.items['synthetic-post']
                data = current['data']
                flow = server._escalation_workflows.items['synthetic-flow']
                if case == 'model-edit': data['correction_save']['model_edit_observed'] = True
                elif case == 'source-save': current['query'] = 'Save this correction for future calls.'
                elif case == 'maintenance': data['response_kind'] = 'maintenance'
                elif case == 'source-refresh': data['source_refresh_required'] = True
                elif case == 'question': data.update(needs_input=True, input_question='Which caller?')
                elif case == 'blocker': data['blockers'] = ['reaction_failed']
                elif case == 'cleanup': data['result'] += '\nCleanup is blocked.'
                elif case == 'missing-note': data['workflow'].pop('posted_notes'); data['workflow'].pop('posted_note')
                elif case == 'changed-note': data['result'] = data['result'].replace('Offer status.', 'Different concern.')
                elif case == 'wrong-caller': flow['case_links'] = ['https://opshub.apps.opendoor.com/customers/other']
                elif case == 'missing-target': flow['note_targets'] = {}
                elif case == 'missing-read': flow['slack_message_keys'] = []
                elif case == 'other-message': flow['slack_message_keys'] = ['CSYNTHETIC/p9999999999999999']
                elif case == 'receipt-mismatch': data['post_receipt'] = {**data['post_receipt'], 'note_id':'other-note'}
                elif case == 'different-workflow': current['workflowId'] = 'other-flow'
                elif case == 'running': flow['running'] = True
                elif case == 'draft-only': flow['mode'] = 'draft'
                elif case == 'reviewed-draft': flow['reviewed_draft'] = 'Pending synthetic revision.'
                elif case == 'pending-recovery': flow['recovery_pending'] = True
                elif case == 'unfinished-checkpoint': data['workflow_checkpoint'] = {'state':'partial'}
                elif case == 'wrong-readback': data['note_status']['source_request_id'] = 'unrelated'
                if case != 'changed-workflow': flow['state'] = copy.deepcopy(data['workflow'])
                else: flow['state']['message'] = 'Concurrent synthetic workflow change.'
                row = copy.deepcopy(current)
                if case == 'stale-request': current['updatedAt'] += 1
                if case == 'newer-request':
                    server._chat_history.items['later'] = {**copy.deepcopy(current), 'id':'later',
                        'createdAt':current['createdAt'] + 1, 'state':'running'}
                frozen = copy.deepcopy(server._chat_history.items), copy.deepcopy(server._escalation_workflows.items)
                with patch.object(server, 'owning_source_catalog', side_effect=self.catalog):
                    self.assertIs(server.history_source_observation(row), row['data'])
                self.assertEqual((server._chat_history.items, server._escalation_workflows.items), frozen)
        server._chat_history.items = history
        server._escalation_workflows.items = workflows
        row = copy.deepcopy(original)
        self.sources['xa-quick-slack'].write_text('Unreconciled synthetic instructions.')
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog):
            self.assertIs(server.history_source_observation(row), row['data'])

    def test_correction_redraft_and_coverage_survive_independent_reconciled_maintenance(self):
        ticket, other = '5123456', '5123457'
        original = '```\nHi Alex. You may keep it—it is yours.\n```\n\n```\nSynthetic internal note.\n```'
        revised = original.replace('keep it—it', 'keep it. It')
        chats = server._ticket_chats
        for number in (ticket, other):
            chats.execute(number, 'Synthetic initial draft', lambda *_: {
                'status':'finished', 'result':original, 'session_id':'old-actions-' + number},
                request_id='initial-' + number, instruction_mode='old', source_revision='old')
        owner = self.register_support_source()
        rule = 'No em dashes in composed customer replies. Preserve verbatim identifiers.'
        owner.write_text(rule + '\n')
        canonical_owner = self.repository / 'adapters/codex/zendesk-record-retrieval/AGENTS.md'
        canonical_owner.write_text(owner.read_text())
        inventory = json.loads(self.inventory.read_text())
        next(row for row in inventory['files'] if row['source'] == str(owner.relative_to(self.home)))['sha256'] = hashlib.sha256(owner.read_bytes()).hexdigest()
        self.inventory.write_text(json.dumps(inventory))
        source = self.sources['zendesk']
        canonical = self.repository / 'skills/zendesk-record-retrieval/SKILL.md'
        source_before, owner_before = source.read_text(), owner.read_text()
        def independent_maintenance(prompt, *args, **kwargs):
            self.assertIn('Read-only Zendesk disposition catalog', prompt)
            self.assertNotIn('instruction_intent_query', kwargs, 'Intent binding is transport metadata, not model input')
            self.assertIsNone(kwargs['resume_thread'], 'Do not resume the old action session')
            source.write_text(source_before + '\nIndependently reviewed synthetic lookup guidance.\n')
            canonical.write_text(source.read_text())
            inventory = json.loads(self.inventory.read_text())
            next(row for row in inventory['files'] if row['source'] == str(source.relative_to(self.home)))['sha256'] = hashlib.sha256(source.read_bytes()).hexdigest()
            self.inventory.write_text(json.dumps(inventory))
            return {'status':'finished', 'result':revised, 'thread_id':'isolated-correction'}
        plan = {'classification':'execution_issue', 'knowledge_scope':'workflow', 'edits':[],
            'summary':'The no-em-dash rule already exists; current drafts corrected.',
            'evidence':[{'path':str(owner), 'text':rule}]}
        query = 'MAKE SURE TO NEVER INCLUDE A DASH LIKE THIS. THIS IS AI SLOP. save where it needs to be saved.'
        with patch.object(server, 'ROOT', self.root), \
                patch.object(server, 'load_registry', return_value=self.registry), \
                patch.object(server, 'workflow_workspace', return_value=source.parent), \
                patch.object(server.zendesk_disposition, 'prepare', return_value={
                    'ticket_id':ticket, 'options':[{'label':'Save this catalog wording for future use.'}]}), \
                patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'project_revision', return_value='frozen-revision'), \
                patch.object(server, 'run_project', side_effect=independent_maintenance) as native, \
                patch.object(server, 'execute_with_codex', return_value={'status':'finished', 'result':json.dumps(plan)}) as planner:
            result = server.execute_source_correction(query, 'zendesk', {
                'ticket_id':ticket, 'request_id':'correction-with-independent-update'}, draft_first=True)
        self.assertEqual(result['status'], 'finished', result)
        self.assertTrue(result['reply_check_draft'], result)
        self.assertEqual(result['correction_save']['status'], 'already_covered', result)
        self.assertTrue(result['correction_save']['evidence_verified'])
        self.assertEqual(result['source_observation']['status'], 'reconciled')
        self.assertNotIn('draft_source_change', result)
        self.assertEqual(native.call_count, 1)
        self.assertEqual(planner.call_count, 1)
        self.assertEqual(server.ticket_chats.latest_draft(chats.open(ticket)['turns'])['text'], revised)
        self.assertEqual(server.ticket_chats.latest_draft(chats.open(other)['turns'])['text'], original)
        self.assertEqual(chats.items[ticket]['session_id'], 'old-actions-' + ticket)
        self.assertEqual(owner.read_text(), owner_before, 'Already-covered guidance is not duplicated')
        self.assertEqual(source.read_text(), canonical.read_text())
        self.assertTrue(self.catalog().snapshot('zendesk'))
        self.assertFalse((server.STATE_ROOT / 'source-integrity.json').exists())

    def test_correction_child_draft_still_blocks_unattributed_conflicting_sources(self):
        source = self.sources['zendesk']
        canonical = self.repository / 'skills/zendesk-record-retrieval/SKILL.md'
        before = canonical.read_text()
        child = server.ticket_chats.correction_draft_query('5123456', 'Remove the dash. Save this correction.')
        envelope = server.ticket_chats.draft_context_query(child, [], edit=True)
        def unattributed(*args, **kwargs):
            source.write_text(before + '\nUnreconciled concurrent instructions.\n')
            return {'status':'finished', 'result':'```\nRevised reply.\n```\n\n```\nOriginal note.\n```'}
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'run_project', side_effect=unattributed):
            result = server.run_owned_project(envelope, source.parent, source, owner_route='zendesk')
        self.assertEqual(result['correction_save']['status'], 'blocked')
        self.assertFalse(result['correction_save']['source_verified'])
        self.assertNotIn('source_observation', result)
        self.assertEqual(canonical.read_text(), before, 'Do not distribute or discard the concurrent edit')
        self.assertIn('Unreconciled concurrent instructions.', source.read_text())
        self.assertIn('zendesk', json.loads((server.STATE_ROOT / 'source-integrity.json').read_text()))

    def test_draft_only_model_source_writes_are_not_independent_maintenance(self):
        source = self.sources['zendesk']
        canonical = self.repository / 'skills/zendesk-record-retrieval/SKILL.md'
        child = server.ticket_chats.correction_draft_query('5123456', 'Remove that dash. Save the lesson separately.')
        def unauthorized_writer(*args, **kwargs):
            source.write_text(source.read_text() + '\nUnauthorized synthetic instruction edit.\n')
            canonical.write_text(source.read_text())
            inventory = json.loads(self.inventory.read_text())
            next(row for row in inventory['files'] if row['source'] == str(source.relative_to(self.home)))['sha256'] = hashlib.sha256(source.read_bytes()).hexdigest()
            self.inventory.write_text(json.dumps(inventory))
            return {'status':'finished', 'result':'Synthetic draft.', 'source_edit_paths':[str(source)]}
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                patch.object(server, 'run_project', side_effect=unauthorized_writer):
            result = server.run_owned_project(child, source.parent, source, owner_route='zendesk')
        self.assertEqual(result['correction_save']['status'], 'blocked')
        self.assertFalse(result['correction_save']['source_verified'])
        self.assertTrue(result['correction_save']['model_edit_observed'])
        self.assertNotIn('source_observation', result, 'Observed model writes cannot be labelled independent, even when mirrors match')
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog):
            self.assertIs(server.source_observation_projection(result, 'Draft only.', 'zendesk'), result,
                'Reopening cannot relabel an observed model write as independent maintenance')

    def test_old_attribution_warning_projects_only_with_current_registered_provenance(self):
        source = self.sources['zendesk']
        receipt = {'status':'blocked', 'paths':[str(source)], 'source_verified':False,
            'message':'Source changes cannot be attributed to this completed, authorized correction.'}
        data = {'status':'finished', 'reply_check':True, 'correction_save':receipt, 'result':'Synthetic draft.'}
        original = copy.deepcopy(data)
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog):
            projected = server.source_observation_projection(data, 'Check for new replies. Draft only.', 'zendesk')
            self.assertNotIn('correction_save', projected)
            self.assertEqual(data, original, 'Never rewrite the saved request or claim this request saved guidance')
            for query, changed in [('Save this correction.', data), ('yes', data), ('', data),
                    ('Draft only.', {**data, 'status':'error'}),
                    ('Draft only.', {**data, 'response_kind':'maintenance'}),
                    ('Draft only.', {**data, 'correction_save':{**receipt, 'paths':[str(source.parent / 'unknown.md')]}})]:
                self.assertIs(server.source_observation_projection(changed, query, 'zendesk'), changed)
            source.write_text(source.read_text() + '\nUnreconciled synthetic edit.\n')
            self.assertIs(server.source_observation_projection(data, 'Draft only.', 'zendesk'), data)

    def test_ticket_projection_is_bound_to_the_original_request_and_keeps_audit_history(self):
        source = self.sources['zendesk']
        receipt = {'status':'blocked', 'paths':[str(source)],
            'message':'Source changes cannot be attributed to this completed, authorized correction.'}
        chat = {'ticket_id':'5123456', 'turns':[
            {'role':'user', 'request_id':'draft', 'text':'Check for new replies. Draft only.'},
            {'role':'assistant', 'request_id':'draft', 'status':'finished', 'correction_save':receipt},
            {'role':'assistant', 'request_id':'different-request', 'status':'finished', 'correction_save':receipt}]}
        before = copy.deepcopy(chat)
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog):
            projected = server.ticket_source_observations(chat)
        self.assertIn('source_observation', projected['turns'][1])
        self.assertIn('correction_save', projected['turns'][2], 'No request binding means no reinterpretation')
        self.assertEqual(chat, before)

    def test_unregistered_native_overlay_is_not_a_verified_save(self):
        source=self.sources['zendesk']
        def model(*a,**kw):
            (source.parent/'AGENTS.md').write_text('An unregistered parallel rule overlay.')
            return {'status':'finished','result':'Saved.'}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'run_project',side_effect=model):
            result=server.run_owned_project('Correct this.',source.parent,source,owner_route='zendesk')
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertFalse(result['correction_save']['source_verified'])
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'run_project') as native:
            stopped=server.run_owned_project('Start another customer task.',source.parent,source,owner_route='zendesk')
            native.assert_not_called()
            self.assertEqual(stopped['status'],'needs_input')
            self.assertFalse(stopped['request_started'])
            self.assertFalse(stopped['turn_submitted'])
            self.assertEqual(stopped['message'], stopped['result'])
        (source.parent/'AGENTS.md').unlink()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'run_project',return_value={'status':'finished','result':'Fresh synthetic result.'}) as native:
            server.run_owned_project('Start a new synthetic task.',source.parent,source,owner_route='zendesk')
            self.assertEqual(native.call_count,1)

    def test_registered_reconciled_reference_clears_integrity_without_running_workflow(self):
        route = 'xa-notes'
        source = self.sources[route].parent / 'context' / 'decisions-and-conventions.md'
        source.parent.mkdir()
        source.write_text('Human reference only; the authoritative skill wins.\n')
        server.source_integrity(route, changed=[str(source)], before={}, reason='Unregistered reference changed.')
        self.assertEqual(server.source_integrity(route, owned=self.catalog().snapshot(route))['status'], 'blocked')
        destination = 'adapters/codex/xa-notes/context/decisions-and-conventions.md'
        canonical = self.repository / destination
        canonical.parent.mkdir(parents=True)
        canonical.write_text(source.read_text())
        inventory = json.loads(self.inventory.read_text())
        inventory['files'].append({'source':str(source.relative_to(self.home)), 'destination':destination,
            'sha256':hashlib.sha256(canonical.read_bytes()).hexdigest()})
        self.inventory.write_text(json.dumps(inventory))
        with patch.object(server, 'run_project', side_effect=AssertionError('Workflow must not run')):
            self.assertIsNone(server.source_integrity(route, owned=self.catalog().snapshot(route)))
        self.assertNotIn(route, json.loads((server.STATE_ROOT / 'source-integrity.json').read_text()))

    def test_http_save_flow_supports_all_five_without_operational_execution(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        def request(endpoint,payload):
            connection=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            connection.request('POST','/api/'+endpoint,json.dumps(payload),{'Content-Type':'application/json'})
            response=json.loads(connection.getresponse().read());connection.close();return response
        for route in ROUTES:
            with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',return_value={
                    'status':'finished','result':json.dumps(self.plan(route))}) as planner,patch.object(server,'run_project',side_effect=AssertionError('Native operation started')):
                preview=request('preview-correction',{'route':route,'text':'Reuse known facts when no new lookup is needed.'})
                self.assertEqual(preview['status'],'preview',preview)
                self.assertEqual(planner.call_args.kwargs['mode'],'correction-plan')
                saved=request('apply-correction',{'proposal_id':preview['proposal_id']})
                self.assertEqual(saved['status'],'saved',saved)
                self.assertTrue(saved['source_verified'])

    def test_explicit_main_composer_save_uses_guarded_source_flow_for_all_five(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        server._notes_chat.state.update(post_requested=True,needs_input=True,attention=True)
        pending=copy.deepcopy(server._notes_chat.state)
        for route in ROUTES:
            payload={'query':'Save this reusable workflow improvement: reuse verified identifiers when no new evidence is needed.',
                     'workflow_route':route,'request_id':'source-save-'+route,'escalation_mode':'send_and_post'}
            if route=='xa-notes':payload['notes_chat_enabled']=True
            with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                    patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(self.plan(route))}) as planner, \
                    patch.object(server,'run_project',side_effect=AssertionError('Operational runtime started')), \
                    patch.object(server,'prepare_notes_chat',side_effect=AssertionError('A new caller was prepared')):
                connection=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
                connection.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
                response=json.loads(connection.getresponse().read());connection.close()
                self.assertEqual(response['status'],'finished',response)
                self.assertEqual(response['response_kind'],'maintenance')
                self.assertTrue(response['correction_save']['source_verified'])
                self.assertNotIn('post_status',response)
                self.assertEqual(planner.call_args.kwargs['mode'],'correction-plan')
                self.assertEqual(server._notes_chat.state,pending)

    def test_source_save_command_detection_does_not_treat_questions_or_customer_quotes_as_permission(self):
        from workflow_feedback import is_source_correction
        for query in ('Save this reusable rule: reuse verified identifiers.',
                      'Please remember this workflow correction.',
                      'Why was this slow? Save the improvement to the skill source.',
                      'Rewrite the reply and save the rule.'):
            self.assertTrue(is_source_correction(query),query)
        for query in ('Why was this slow?', 'Can we use fewer tokens?',
                      'Do not save this correction.', 'Seller said save this workflow correction.',
                      'Rewrite the reply.'):
            self.assertFalse(is_source_correction(query),query)

    def test_contextual_refinement_commands_require_a_verified_save(self):
        from workflow_feedback import is_source_correction
        for query in ('Also include the secondary identifier... save this',
                      'Save this too.', 'Please save the clarification.', 'Also remember that.',
                      'Include the secondary identifier. save this. you should know this by now',
                      'Include the secondary identifier. svae this. please keep that in mind',
                      'Rewrite the reply and save this.'):
            self.assertFalse(is_source_correction(query), query)
            self.assertTrue(is_source_correction(query, has_saved_correction=True), query)
        for query in ('Should I save this?', 'Can we save this?', 'Do not save this.',
                      'Customer said save this.', 'Save this ticket.', 'Save this draft.',
                      'Rewrite the reply.', 'More details would be helpful.',
                      'Save this ticket. Thanks.', 'Do not save this. You should know this by now.'):
            self.assertFalse(is_source_correction(query, has_saved_correction=True), query)

    def test_existing_save_can_be_applied_to_drafts_without_saving_instructions_again(self):
        query = 'Revise the reply and internal note using the current saved instructions. Draft only; do not save instructions again.'
        self.assertFalse(server.source_save_requested(query, 'zendesk', {'ticket_id':'5123456'}))
        self.assertTrue(server.workflow_feedback.is_ticket_draft_edit(query))

    def test_second_typed_save_refines_current_source_without_resuming_stale_ticket(self):
        httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close);self.addCleanup(httpd.shutdown)
        chats=server._ticket_chats
        chats.execute('5123456','Synthetic original draft',lambda *_:{
            'status':'finished','result':'Original draft','session_id':'original-thread'},
            request_id='original',instruction_mode='old-mode',source_revision='old-revision')
        original=copy.deepcopy(chats.items['5123456'])
        first_plan=self.plan()
        prior_text=first_plan['edits'][0]['new_text']
        second_plan=self.plan()
        second_plan['edits'][0].update(old_text=prior_text,
            new_text=prior_text+' Include the verified secondary identifier.')
        def request(query, request_id, **extra):
            payload={'query':query,'workflow_route':'zendesk','ticket_id':'5123456',
                     'request_id':request_id,**extra}
            conn=HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            conn.request('POST','/api/run',json.dumps(payload),{'Content-Type':'application/json'})
            response=conn.getresponse();result=json.loads(response.read());conn.close()
            self.assertEqual(response.status,200,result)
            return result
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',side_effect=[
                 {'status':'finished','result':json.dumps(first_plan)},
                 {'status':'finished','result':json.dumps(second_plan)}]) as planner, \
             patch.object(server,'execute_ticket_chat',side_effect=AssertionError('Stale ticket session resumed')), \
             patch.object(server,'run_project',side_effect=AssertionError('Operational runtime started')):
            first=request('Save this reusable workflow correction: reuse verified identifiers.', 'save-one')
            self.assertTrue(first['correction_save']['source_verified'],first)
            # Even a blocked turn selected after the save must retain that save's context.
            server._chat_history.start('blocked','Synthetic blocked request',{'workflow_route':'zendesk','ticket_id':'5123456'})
            server._chat_history.finish('blocked',{'route':'zendesk','status':'needs_input','needs_clean_session':True})
            second=request('Also include the verified secondary identifier... save this. you should know this by now', 'save-two',
                review_context_id='blocked',correction_example='Synthetic edited draft')
            self.assertTrue(second['correction_save']['source_verified'],second)
            self.assertEqual(second['response_kind'],'maintenance')
            self.assertFalse(second.get('needs_clean_session'))
            self.assertEqual(planner.call_count,2)
            self.assertIn(prior_text,planner.call_args.args[0], 'Refinement must plan against the first saved content')
        self.assertEqual(chats.items['5123456'],original, 'Source saves must not mutate the operational ticket session')
        expected=second_plan['edits'][0]['new_text']
        self.assertIn(expected,self.sources['zendesk'].read_text())
        snapshots=self.catalog().snapshot('zendesk')
        self.assertIn(expected,snapshots[str(self.sources['zendesk'])]['text'])
        for receipt in (first['correction_save'],second['correction_save']):
            self.assertEqual(receipt['status'],'saved')

    def test_save_and_draft_refresh_happen_in_order_without_resuming_stale_actions(self):
        chats=server._ticket_chats
        chats.execute('5123456','Synthetic draft',lambda *_:{'status':'finished','result':'Old draft','session_id':'old-actions'},
            request_id='original',instruction_mode='old-mode',source_revision='old-revision')
        plan=self.plan(draft_refresh='requested',draft_refresh_reason='The operator corrected the current draft.')
        query='Include the verified secondary identifier. Save this. You should know this by now.'
        def native(request,*args,**kwargs):
            self.assertIn(plan['edits'][0]['new_text'],self.sources['zendesk'].read_text(), 'Source save must finish before drafting')
            self.catalog().snapshot('zendesk')
            self.assertIn(query,request)
            self.assertIn('do not send, post, update records',request)
            self.assertIn('source maintenance is separate',request)
            self.assertIsNone(kwargs['resume_thread'])
            return {'status':'finished','result':'```\nUpdated customer reply\n```\n\n```\nUpdated internal note\n```','thread_id':'draft-only'}
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(plan)}), \
             patch.object(server,'project_revision',return_value='after-save'), \
             patch.object(server,'run_owned_project',side_effect=native) as draft:
            result=server.execute_source_correction(query,'zendesk',{'ticket_id':'5123456','request_id':'save-and-draft'})
        self.assertTrue(result['correction_save']['source_verified'],result)
        self.assertTrue(result['source_save_draft'])
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(draft.call_count,1)
        self.assertIn('Updated customer reply',result['result'])
        self.assertIn('Updated internal note',result['result'])
        self.assertEqual(chats.items['5123456']['session_id'],'old-actions')
        self.assertTrue(chats.items['5123456']['turns'][-1]['correction_save']['source_verified'])

    def test_source_only_efficiency_and_company_updates_do_not_generate_drafts(self):
        covered={'classification':'execution_issue','summary':'Covered by the current source.', 'edits':[],
            'evidence':[{'path':str(self.sources['zendesk']),'text':'Keep current evidence focused.'}],
            'draft_refresh':'not_requested','draft_refresh_reason':'Source-only maintenance, not a request for revised output.'}
        for query in ('Save this process correction to minimize delay.', 'Save this general company-information correction.'):
            with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                 patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(covered)}), \
                 patch.object(server,'execute_ticket_chat',side_effect=AssertionError('Unrequested drafts started')):
                result=server.execute_source_correction(query,'zendesk',{'ticket_id':'5123456','request_id':query})
            self.assertEqual(result['correction_save']['status'],'already_covered',result)
            self.assertNotIn('source_save_draft',result)

    def saved_inline_fixture(self, route='zendesk'):
        old = '```\nOriginal synthetic reply.\n```\n\n```\nOriginal synthetic internal note.\n```'
        server._ticket_chats.execute('5123456', 'Synthetic ticket', lambda *_: {
            'status':'finished','result':old,'session_id':'old-actions'}, request_id='inline-original',
            instruction_mode='old-mode', source_revision='old-revision')
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'execute_with_codex', return_value={'status':'finished','result':json.dumps(self.plan(route))}), \
             patch.object(server, 'ROOT', self.root):
            proposal = server.preview_source_correction(route, 'A reusable synthetic wording correction.')
            receipt = server.apply_source_correction(proposal['proposal_id'])
        return receipt, {'ticket_id':'5123456','request_id':'inline-refresh',
            'saved_correction_id':receipt['save_id'], 'saved_correction_text':'Apply the reusable synthetic correction.',
            'saved_correction_example':old}

    def test_inline_saved_receipt_updates_both_drafts_without_replanning_or_resaving(self):
        receipt, payload = self.saved_inline_fixture()
        def native(prompt, *args, **kwargs):
            self.assertIsNone(kwargs['resume_thread'], 'A stale action session must not be resumed')
            self.assertIn('do not send, post, update records', prompt)
            self.assertIn('source maintenance is separate', prompt)
            self.assertIn(payload['saved_correction_example'].splitlines()[1], prompt)
            return {'status':'finished','thread_id':'inline-draft-only',
                'result':'```\nCorrected synthetic reply.\n```\n\n```\nCorrected synthetic internal note.\n```'}
        before = self.sources['zendesk'].read_bytes()
        with patch.object(server, 'ROOT', self.root), patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'project_revision', return_value='saved-revision'), \
             patch.object(server, 'run_owned_project', side_effect=native) as draft, \
             patch.object(server, 'preview_source_correction', side_effect=AssertionError('Source was replanned')), \
             patch.object(server, 'apply_source_correction', side_effect=AssertionError('Source was saved twice')):
            result = server.refresh_saved_correction_draft(payload)
            repeated = server.refresh_saved_correction_draft(payload)
        self.assertEqual(draft.call_count, 1, 'The same refresh request is deduplicated')
        self.assertEqual(result['result'], repeated['result'])
        self.assertTrue(result['reply_check_draft'])
        self.assertTrue(result['source_save_draft'])
        self.assertEqual(result['correction_save']['save_id'], receipt['save_id'])
        self.assertEqual(server._ticket_chats.items['5123456']['session_id'], 'old-actions')
        self.assertEqual(self.sources['zendesk'].read_bytes(), before)
        self.assertIn('Corrected synthetic reply.', server._ticket_chats.items['5123456']['turns'][-1]['text'])

    def test_inline_draft_http_dispatch_bypasses_the_save_classifier(self):
        receipt, payload = self.saved_inline_fixture()
        payload.update(query='Update both drafts. Save this quoted instruction only in the draft.', workflow_route='zendesk')
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server, 'ROOT', self.root), patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'project_revision', return_value='saved-revision'), \
             patch.object(server, 'source_save_requested', side_effect=AssertionError('Save classification was replayed')), \
             patch.object(server, 'execute_source_correction', side_effect=AssertionError('A second source save started')), \
             patch.object(server, 'run_owned_project', return_value={'status':'finished','thread_id':'inline-draft',
                'result':'```\nFresh synthetic reply.\n```\n\n```\nFresh synthetic note.\n```'}):
            connection = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            connection.request('POST', '/api/run', json.dumps(payload), {'Content-Type':'application/json'})
            response = json.loads(connection.getresponse().read()); connection.close()
        self.assertEqual(response['status'], 'finished', response)
        self.assertTrue(response['reply_check_draft'])
        self.assertEqual(response['correction_save']['save_id'], receipt['save_id'])
        self.assertTrue(server._chat_history.items['inline-refresh']['data']['source_save_draft'])

    def test_inline_draft_failure_retains_verified_receipt_and_original_pair(self):
        receipt, payload = self.saved_inline_fixture()
        old = server._ticket_chats.items['5123456']['turns'][-1]['text']
        with patch.object(server, 'ROOT', self.root), patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'project_revision', return_value='saved-revision'), \
             patch.object(server, 'run_owned_project', return_value={'status':'error','message':'Synthetic draft generation failed.'}):
            result = server.refresh_saved_correction_draft(payload)
        self.assertEqual(result['status'], 'error')
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertEqual(result['correction_save']['save_id'], receipt['save_id'])
        self.assertFalse(result['reply_check_draft'])
        self.assertEqual(server.ticket_chats.latest_draft(server._ticket_chats.items['5123456']['turns'])['text'], old)

    def test_inline_draft_requires_unchanged_saved_receipt_and_zendesk_owner(self):
        for route in ('zendesk', 'xa-notes'):
            with self.subTest(route=route):
                receipt, payload = self.saved_inline_fixture(route)
                if route == 'zendesk':
                    self.sources[route].write_text(self.sources[route].read_text()+'\nA newer independent edit.\n')
                with patch.object(server, 'ROOT', self.root), \
                     patch.object(server, 'run_owned_project', side_effect=AssertionError('Unverified receipt used for drafting')):
                    for request in (payload, {**payload, 'saved_correction_id':'not-a-saved-receipt'}):
                        result = server.refresh_saved_correction_draft(request)
                        self.assertEqual(result['status'], 'error')
                        self.assertEqual(result['correction_save']['status'], 'blocked')
                        self.assertNotIn('source_verified', result['correction_save'])

    def covered_inline_fixture(self):
        old = '```\nOriginal synthetic reply.\n```\n\n```\nOriginal synthetic note.\n```'
        server._ticket_chats.execute('5123456', 'Synthetic original', lambda *_: {
            'status':'finished','result':old,'session_id':'old-actions'}, request_id='covered-original',
            instruction_mode='old-mode', source_revision='old-revision')
        plan = {'classification':'execution_issue','summary':'The existing wording instruction already covers this.',
            'edits':[], 'evidence':[{'path':str(self.sources['zendesk']), 'text':'Keep current evidence focused.'}]}
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'execute_with_codex', return_value={'status':'finished','result':json.dumps(plan)}):
            preview = server.preview_source_correction('zendesk', 'Use the current wording rule in this draft.', old)
        return preview, {'ticket_id':'5123456','request_id':'covered-refresh',
            'reviewed_correction_id':preview['proposal_id'], 'saved_correction_text':'Apply the existing wording rule to both current drafts.',
            'saved_correction_example':old}

    def test_existing_rule_review_updates_drafts_without_any_source_save(self):
        preview, payload = self.covered_inline_fixture()
        paths = [self.sources['zendesk'], self.repository/'skills/zendesk-record-retrieval/SKILL.md', self.inventory]
        before = {path:path.read_bytes() for path in paths}
        with patch.object(server, 'ROOT', self.root), patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'project_revision', return_value='unchanged-source'), \
             patch.object(server, 'preview_source_correction', side_effect=AssertionError('Existing rule was replanned')), \
             patch.object(server, 'apply_source_correction', side_effect=AssertionError('A duplicate rule was saved')), \
             patch.object(server, 'run_owned_project', return_value={'status':'finished','thread_id':'covered-only-draft',
                 'result':'```\nCorrected existing-rule reply.\n```\n\n```\nCorrected existing-rule note.\n```'}) as draft:
            result = server.refresh_saved_correction_draft(payload)
            repeated = server.refresh_saved_correction_draft(payload)
        self.assertEqual(preview['edits'], [])
        self.assertEqual(result['status'], 'finished', result)
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['correction_save']['status'], 'already_covered')
        self.assertTrue(result['correction_save']['evidence_verified'])
        self.assertNotIn('source_verified', result['correction_save'])
        self.assertEqual(draft.call_count, 1)
        self.assertEqual(repeated['result'], result['result'])
        self.assertIn(payload['saved_correction_text'], draft.call_args.args[0])
        self.assertIsNone(draft.call_args.kwargs['resume_thread'])
        self.assertEqual({path:path.read_bytes() for path in paths}, before)
        self.assertFalse((self.root/'.runtime/correction-backups').exists())

    def test_existing_rule_review_http_route_skips_save_classification(self):
        _, payload = self.covered_inline_fixture()
        payload.update(query='Apply this existing correction to the drafts.', workflow_route='zendesk')
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'source_save_requested', side_effect=AssertionError('Source-save classifier ran')), \
             patch.object(server, 'project_revision', return_value='unchanged-source'), \
             patch.object(server, 'run_owned_project', return_value={'status':'finished',
                 'result':'```\nFresh existing-rule reply.\n```\n\n```\nFresh existing-rule note.\n```'}):
            connection = HTTPConnection('127.0.0.1', httpd.server_port, timeout=5)
            connection.request('POST', '/api/run', json.dumps(payload), {'Content-Type':'application/json'})
            result = json.loads(connection.getresponse().read()); connection.close()
        self.assertEqual(result['status'], 'finished', result)
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['correction_save']['status'], 'already_covered')

    def test_changed_source_canonical_inventory_and_expired_coverage_block_drafts(self):
        paths = [self.sources['zendesk'], self.repository/'skills/zendesk-record-retrieval/SKILL.md', self.inventory]
        for path in paths:
            with self.subTest(path=path.name):
                preview, payload = self.covered_inline_fixture()
                original = path.read_bytes()
                path.write_bytes(original+b'\nChanged after source review.\n')
                with patch.object(server, 'run_owned_project', side_effect=AssertionError('Stale evidence used for drafting')):
                    result = server.refresh_saved_correction_draft(payload)
                self.assertEqual(result['correction_save']['status'], 'blocked')
                self.assertNotIn('evidence_verified', result['correction_save'])
                path.write_bytes(original)
        preview, payload = self.covered_inline_fixture()
        with corrections.LOCK:
            corrections.PROPOSALS[preview['proposal_id']]['created'] -= 3601
        with patch.object(server, 'run_owned_project', side_effect=AssertionError('Expired review used for drafts')):
            result = server.refresh_saved_correction_draft(payload)
        self.assertEqual(result['correction_save']['status'], 'blocked')

    def test_uncovered_unknown_and_mixed_review_identifiers_cannot_authorize_drafts(self):
        preview, payload = self.covered_inline_fixture()
        update = self.preview()
        for value in ('not-a-review', update['proposal_id']):
            with patch.object(server, 'run_owned_project', side_effect=AssertionError('Unverified review used')):
                result = server.refresh_saved_correction_draft({**payload, 'reviewed_correction_id':value})
            self.assertEqual(result['correction_save']['status'], 'blocked')
        with self.assertRaises(ValueError):
            server.refresh_saved_correction_draft({**payload, 'saved_correction_id':'a'*32})

    def test_wording_save_updates_both_drafts_even_if_planner_says_source_only(self):
        chats = server._ticket_chats
        old = '```\nOriginal customer draft.\n```\n\n```\nOriginal internal note.\n```'
        chats.execute('5123456', 'Synthetic ticket', lambda *_: {
            'status':'finished','result':old,'session_id':'stale-actions'}, request_id='original')
        query = 'Don\'t say "first version". Say "second version". Save this.'
        self.assertTrue(server.source_save_requested(query, 'zendesk', {'ticket_id':'5123456'}),
                        'First explicit wording save must not depend on an earlier save receipt')
        plan = self.plan(draft_refresh='not_requested')
        with patch.object(server, 'ROOT', self.root), patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'execute_with_codex', return_value={'status':'finished','result':json.dumps(plan)}) as planner, \
             patch.object(server, 'project_revision', return_value='after-save'), \
             patch.object(server, 'run_owned_project', return_value={'status':'finished',
                 'result':'```\nSecond version customer reply.\n```\n\n```\nSecond version internal note.\n```',
                 'thread_id':'draft-only'}) as draft:
            result = server.execute_source_correction(query, 'zendesk', {'ticket_id':'5123456','request_id':'single-save'})
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertTrue(result['source_save_draft'])
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(planner.call_count, 1)
        self.assertEqual(draft.call_count, 1)
        self.assertIn('not a request to check for new replies', draft.call_args.args[0])
        self.assertIsNone(draft.call_args.kwargs['resume_thread'])
        self.assertIn('Original customer draft.', planner.call_args.args[0])
        self.assertEqual(chats.items['5123456']['session_id'], 'stale-actions')
        # Retrying the same draft-generation request must return its saved result.
        self.assertEqual(chats.open('5123456')['turn_count'], 4)

    def test_focused_source_review_expands_once_without_operator_round_trip(self):
        needs = {'classification':'needs_context','summary':'Need another owning passage.','edits':[]}
        example = json.dumps([{'selected_ticket_draft':'A selected draft.'}])
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'execute_with_codex', side_effect=[
                 {'status':'finished','result':json.dumps(needs)},
                 {'status':'finished','result':json.dumps(self.plan())}]) as planner:
            result = server.preview_source_correction('zendesk', 'Replace the first wording with the second wording. Save this.', example)
        self.assertEqual(result['classification'], 'update')
        self.assertEqual(planner.call_count, 2)
        self.assertEqual(result['planning']['context_expansion_repair_calls'], 1)
        self.assertIn('Keep current evidence focused.', self.sources['zendesk'].read_text(), 'Preview must not write')

    def test_draft_failure_retains_the_verified_save_without_another_save_or_retry(self):
        plan=self.plan(draft_refresh='requested')
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(plan)}) as planner, \
             patch.object(server,'project_revision',return_value='after-save'), \
             patch.object(server,'run_owned_project',return_value={'status':'error','message':'Synthetic draft lookup failed'}) as draft:
            result=server.execute_source_correction('Save this correction and update the draft.','zendesk',{'ticket_id':'5123456','request_id':'failed-draft'})
        self.assertEqual(result['status'],'error')
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertTrue(result['source_save_draft'])
        self.assertFalse(result['reply_check_draft'])
        self.assertEqual(planner.call_count,1)
        self.assertEqual(draft.call_count,1)

    def test_missing_reusable_context_does_not_suppress_requested_ticket_draft(self):
        old = '```\nOriginal synthetic reply\n```\n\n```\nOriginal internal note\n```'
        chats = server._ticket_chats
        chats.execute('5123456', 'Synthetic draft', lambda *_: {
            'status':'finished', 'result':old, 'session_id':'old-actions'},
            request_id='original', instruction_mode='old', source_revision='old')
        query = 'Give me a reply with that department email now. Save this workflow correction.'
        for classification in ('needs_context', 'case_only'):
            plan = {'classification':classification, 'summary':'Reusable context is incomplete.',
                'edits':[], 'draft_refresh':'not_requested'}
            before = self.inventory.read_bytes()
            def native(request, *args, **kwargs):
                self.assertIsNone(kwargs['resume_thread'])
                self.assertIn('do not send, post, update records', request)
                self.assertIn('save the correction again', request)
                self.assertIn('does not mean it was saved', request)
                self.assertIn(query, request)
                return {'status':'finished', 'thread_id':'draft-' + classification,
                    'result':'```\nRevised synthetic reply\n```\n\n```\nRevised internal note\n```'}
            with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
                 patch.object(server, 'execute_with_codex', return_value={'status':'finished','result':json.dumps(plan)}), \
                 patch.object(server, 'project_revision', return_value=classification), \
                 patch.object(server, 'run_owned_project', side_effect=native) as draft:
                result = server.execute_source_correction(query, 'zendesk',
                    {'ticket_id':'5123456','request_id':'draft-' + classification})
            self.assertEqual(draft.call_count, 1, result)
            self.assertTrue(result['reply_check_draft'], result)
            self.assertFalse(server.verified_correction_save(result['correction_save']))
            self.assertTrue(result['correction_save']['draft_only'])
            self.assertIn('Revised synthetic reply', result['result'])
            self.assertEqual(chats.items['5123456']['session_id'], 'old-actions')
            self.assertEqual(before, self.inventory.read_bytes())

    def test_semantic_conflict_blocks_save_but_allows_requested_read_only_draft(self):
        plan={'classification':'conflict','summary':'Resolve conflicting source guidance.','edits':[],'draft_refresh':'requested'}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(plan)}), \
             patch.object(server,'execute_ticket_chat',return_value={'status':'finished',
                 'result':'```\nSupported facts only.\n```\n\n```\nPolicy conflict requires clarification.\n```'}) as draft:
            result=server.execute_source_correction('Save this correction and update the draft.','zendesk',{'ticket_id':'5123456','request_id':'blocked-save'})
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertTrue(result['source_save_draft'])
        self.assertTrue(draft.call_args.kwargs['source_receipt']['draft_only'])
        self.assertEqual(draft.call_args.kwargs['source_receipt']['classification'], 'conflict')
        self.assertIn('do not send, post, update records', draft.call_args.args[0])

    def test_registered_support_destination_can_be_reused_without_allowing_customer_contacts(self):
        self.register_support_source()
        plan=self.plan()
        plan['edits'][0]['new_text']='Keep current evidence focused. For assistance, call Opendoor support at +1 (202) 555-0124.'
        preview=self.preview(plan=plan)
        self.assertEqual(preview['classification'],'update')
        wrapped=self.plan()
        wrapped['edits'][0]['new_text']='Keep current evidence focused. For assistance, call Opendoor support at\n+1 (202) 555-0124.'
        self.assertEqual(self.preview(plan=wrapped)['classification'],'update')
        for text in ('For assistance, call support at 202-555-0125.',
                     'Store the caller phone 202-555-0124.',
                     'Store the customer phone 202-555-0126.',
                     'Opendoor support number: 202-555-0127.'):
            plan=self.plan();plan['edits'][0]['new_text']=text
            with self.subTest(text=text),self.assertRaisesRegex(ValueError,'phone/address'):
                self.preview(plan=plan)

    def test_unregistered_or_newly_proposed_support_number_cannot_whitelist_itself(self):
        plan=self.plan()
        plan['edits'][0]['new_text']="Opendoor's support number: (202) 555-0124."
        with self.assertRaisesRegex(ValueError,'phone/address'):
            self.preview(plan=plan)
        snapshots=self.catalog().snapshot('zendesk')
        snapshots['/unregistered/AGENTS.md']={'text':"Opendoor's support number: (202) 555-0124."}
        with self.assertRaisesRegex(ValueError,'phone/address'):
            corrections.validate_proposal(json.dumps(plan),snapshots,guarded=True)

    def test_support_source_dependency_must_remain_unchanged_after_preview(self):
        support=self.register_support_source()
        plan=self.plan();plan['edits'][0]['new_text']='Keep current evidence focused. Call support at 202-555-0124 for assistance.'
        preview=self.preview(plan=plan)
        support.write_text("Opendoor's support number changed during review.\n")
        with self.assertRaises(ValueError):
            corrections.apply_proposal(preview['proposal_id'],self.backups)
        self.assertNotIn('202-555-0124',self.sources['zendesk'].read_text())

    def test_verified_support_contact_refinement_saves_then_returns_both_drafts(self):
        self.register_support_source()
        plan=self.plan(draft_refresh='requested')
        plan['edits'][0]['new_text']='Keep current evidence focused. Include the verified secondary identifier; offer phone assistance via Opendoor support at 202-555-0124.'
        def native(*args,**kwargs):
            self.assertIn(plan['edits'][0]['new_text'],self.sources['zendesk'].read_text())
            self.catalog().snapshot('zendesk')
            return {'status':'finished','result':'```\nCorrected customer reply with phone assistance.\n```\n\n```\nCorrected internal note.\n```','thread_id':'corrected-draft'}
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(plan)}), \
             patch.object(server,'project_revision',return_value='after-save'), \
             patch.object(server,'run_owned_project',side_effect=native) as draft:
            result=server.execute_source_correction('Save this correction and revise the customer reply and internal note.','zendesk',
                {'ticket_id':'5123456','request_id':'support-refinement'})
        self.assertTrue(result['correction_save']['source_verified'],result)
        self.assertTrue(result['reply_check_draft'])
        self.assertIn('Corrected customer reply',result['result'])
        self.assertIn('Corrected internal note',result['result'])
        self.assertEqual(draft.call_count,1)

    def test_misquoted_replacement_is_repaired_once_against_exact_current_source(self):
        invalid=self.plan();invalid['edits'][0]['old_text']='Invented old passage.'
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',side_effect=[
                {'status':'finished','result':json.dumps(invalid)},
                {'status':'finished','result':json.dumps(self.plan())}]) as planner:
            result=server.preview_source_correction('zendesk','Save this reusable correction: focus the evidence.')
        self.assertEqual(planner.call_count,2)
        self.assertEqual(result['planning']['source_match_repair_calls'],1)
        self.assertEqual(result['classification'],'update')
        self.assertIn('Copy the actual old_text',planner.call_args.args[0])
        self.assertIn('Keep current evidence focused.',self.sources['zendesk'].read_text())

    def test_invalid_json_review_repairs_once_without_writes_or_operational_tools(self):
        before = self.sources['zendesk'].read_text()
        for invalid in ('', 'Not JSON', 'null', '[]', '{"classification":null}'):
            with self.subTest(invalid=invalid), patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                 patch.object(server,'execute_with_codex',side_effect=[
                    {'status':'finished','result':invalid},
                    {'status':'finished','result':json.dumps(self.plan())}]) as planner:
                result = server.preview_source_correction('zendesk', 'Synthetic format repair ' + repr(invalid))
            self.assertEqual(planner.call_count,2)
            self.assertEqual(result['planning']['format_repair_calls'],1)
            self.assertIn('FORMAT REPAIR',planner.call_args.args[0])
            self.assertTrue(all(call.kwargs.get('mode') == 'correction-plan' for call in planner.call_args_list))
        self.assertEqual(self.sources['zendesk'].read_text(),before)

    def test_repeated_invalid_json_has_friendly_failure_and_no_cached_success(self):
        before = self.sources['zendesk'].read_text()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':''}) as planner:
            for _ in range(2):
                with self.assertRaisesRegex(ValueError, "Couldn't verify existing instructions.*Nothing was saved") as caught:
                    server.preview_source_correction('zendesk','Synthetic repeated format failure.')
                self.assertNotIn('line 1 column',str(caught.exception))
        self.assertEqual(planner.call_count,4,'One repair per explicit review; no unbounded retry or cached failure')
        self.assertEqual(self.sources['zendesk'].read_text(),before)

    def test_verified_coverage_survives_restart_but_not_new_context_or_source_changes(self):
        plan = self.plan(classification='execution_issue',edits=[],
            evidence=[{'path':str(self.sources['zendesk']),'text':'Keep current evidence focused.'}])
        text = 'Use the existing evidence rule. Do not save instructions again.'
        example = json.dumps([{'selected_ticket_draft':'Private synthetic draft, not a reusable instruction.'}])
        before = self.sources['zendesk'].read_text()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(plan)}) as planner:
            first = server.preview_source_correction('zendesk',text,example)
            corrections.PREVIEW_CACHE.clear()
            corrections.PROPOSALS.clear()  # Simulate service restart: no in-memory proof remains.
            reopened = server.preview_source_correction('zendesk',text,example)
            self.assertEqual(planner.call_count,1)
            self.assertTrue(reopened['evidence_verified'])
            self.assertTrue(reopened['planning']['coverage_restored'])
            receipt = corrections.reviewed_coverage_receipt(reopened['proposal_id'])
            self.assertEqual(receipt['status'],'already_covered')
            self.assertNotEqual(first['proposal_id'],reopened['proposal_id'])
            server.preview_source_correction('zendesk',text,example + ' ')
            self.assertEqual(planner.call_count,2,'Changed selected context requires a fresh check')
            updated = before + '\nAdditional governing instruction.\n'
            self.sources['zendesk'].write_text(updated)
            canonical = self.repository/'skills/zendesk-record-retrieval/SKILL.md'
            canonical.write_text(updated)
            inventory = json.loads(self.inventory.read_text())
            next(row for row in inventory['files'] if row['destination'] == 'skills/zendesk-record-retrieval/SKILL.md')['sha256'] = hashlib.sha256(updated.encode()).hexdigest()
            self.inventory.write_text(json.dumps(inventory))
            server.preview_source_correction('zendesk',text,example)
            self.assertEqual(planner.call_count,3,'Changed governing source invalidates coverage')
        receipts = list((server.STATE_ROOT/'correction-reviews').glob('*.json'))
        self.assertTrue(receipts)
        self.assertTrue(all('Private synthetic draft' not in path.read_text() for path in receipts))

    def test_corrupt_coverage_receipt_falls_back_to_review_not_success(self):
        plan = self.plan(classification='execution_issue',edits=[],
            evidence=[{'path':str(self.sources['zendesk']),'text':'Keep current evidence focused.'}])
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(plan)}) as planner:
            server.preview_source_correction('zendesk','Synthetic corrupt receipt check.')
            for path in (server.STATE_ROOT/'correction-reviews').glob('*.json'):
                path.write_text('not json')
            corrections.PREVIEW_CACHE.clear()
            server.preview_source_correction('zendesk','Synthetic corrupt receipt check.')
            self.assertEqual(planner.call_count,2)

    def test_historical_saved_receipt_does_not_establish_current_coverage(self):
        example = json.dumps([{'correction_save':{'status':'saved','source_verified':True,
            'paths':[str(self.sources['zendesk'])]}, 'selected_ticket_draft':'Synthetic correct output.'}])
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(self.plan())}) as planner:
            result = server.preview_source_correction('zendesk','Add a genuinely new reusable qualification.',example)
        self.assertEqual(planner.call_count,1,'A past receipt is an owner hint, not current semantic proof')
        self.assertEqual(result['classification'],'update')
        self.assertNotIn('evidence_verified',result)
        self.assertIn('Keep current evidence focused.',self.sources['zendesk'].read_text())

    def test_http_invalid_review_returns_verification_failure_without_a_save_action(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        self.addCleanup(httpd.server_close); self.addCleanup(httpd.shutdown)
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':''}) as planner:
            connection = HTTPConnection('127.0.0.1',httpd.server_port,timeout=5)
            connection.request('POST','/api/preview-correction',json.dumps({
                'route':'zendesk','text':'Verify this synthetic correction.'}),{'Content-Type':'application/json'})
            response = connection.getresponse()
            result = json.loads(response.read()); connection.close()
        self.assertEqual(response.status,400)
        self.assertEqual(result['review_status'],'verification_failed')
        self.assertEqual(planner.call_count,2)
        self.assertNotIn('proposal_id',result)
        self.assertNotIn('line 1 column',result['message'])
        self.assertFalse((server.STATE_ROOT/'correction-reviews').exists())

    def test_repeated_misquoted_replacement_remains_blocked_without_writes(self):
        invalid=self.plan();invalid['edits'][0]['old_text']='Invented old passage.'
        before=self.sources['zendesk'].read_text()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog),patch.object(server,'execute_with_codex',return_value={
                'status':'finished','result':json.dumps(invalid)}) as planner:
            result=server.execute_source_correction('Save this reusable correction: focus the evidence.','zendesk',{})
        self.assertEqual(planner.call_count,2)
        self.assertEqual(result['correction_save']['status'],'blocked')
        self.assertEqual(self.sources['zendesk'].read_text(),before)


    def register_company_sources(self):
        data = json.loads(self.inventory.read_text())
        self.company = self.home / '.codex/skills/company-knowledge-update/SKILL.md'
        self.company.parent.mkdir(parents=True)
        self.company.write_text('---\nname: company-knowledge-update\ndescription: Synthetic knowledge maintenance\n---\nShared evidence.\n')
        data['local_files'] = [{'source':str(self.company.relative_to(self.home)),
            'owner':'company-knowledge-update', 'sha256':hashlib.sha256(self.company.read_bytes()).hexdigest()}]
        kb = self.home / '.codex/skills/kb-answer-for-callers/SKILL.md'
        kb.parent.mkdir(parents=True)
        kb.write_text('---\nname: kb-answer-for-callers\ndescription: Synthetic evidence retrieval\n---\nRead current evidence.\n')
        destination = 'skills/kb-answer-for-callers/SKILL.md'
        copy = self.repository / destination
        copy.parent.mkdir(parents=True); copy.write_text(kb.read_text())
        data['files'].append({'source':str(kb.relative_to(self.home)), 'destination':destination,
            'sha256':hashlib.sha256(copy.read_bytes()).hexdigest()})
        self.inventory.write_text(json.dumps(data, indent=2))

    def test_registered_references_are_loaded_not_requested_from_operator(self):
        self.register_company_sources()
        reference=self.company.parent/'references'/'synthetic-policy.md'
        reference.parent.mkdir();reference.write_text('Synthetic full evidence passage.\n')
        self.company.write_text(self.company.read_text()+'\n[Policy](references/synthetic-policy.md)\n')
        inventory=json.loads(self.inventory.read_text())
        inventory['local_files'][0]['sha256']=hashlib.sha256(self.company.read_bytes()).hexdigest()
        inventory['local_files'].append({'source':str(reference.relative_to(self.home)),
            'owner':'company-knowledge-update','sha256':hashlib.sha256(reference.read_bytes()).hexdigest()})
        self.inventory.write_text(json.dumps(inventory))
        snapshots=self.catalog().company_snapshot('xa-notes')
        prompt,_=corrections.prepare_prompt(
            {'xa-notes':self.sources['xa-notes'].parent},'xa-notes','Save the correction.',files=snapshots,guarded=True)
        self.assertIn('FILE: '+str(reference)+'\nSynthetic full evidence passage.',prompt)

    def test_company_evidence_research_is_read_only_bounded_and_rechecked(self):
        self.register_company_sources()
        initial={'knowledge_scope':'company','classification':'needs_context','edits':[],'summary':'Load shared owners.'}
        research={**initial,'research_queries':['Synthetic policy portal']}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server.knowledge_research,'research',return_value={'reads':[{'read_only':True,'content':'Synthetic observed policy evidence.'}], 'available_read_tools':{}}) as reader, \
             patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(plan)}
                 for plan in (initial,research,self.company_plan())]) as model:
            preview=server.preview_source_correction('zendesk','Save this accepted business correction.')
        reader.assert_called_once_with(['Synthetic policy portal'], workspace=server.workflow_workspace('zendesk'),
            requests=None, evidence=unittest.mock.ANY, cancel_event=unittest.mock.ANY)
        self.assertIn('Synthetic observed policy evidence.',model.call_args.args[0])
        self.assertEqual(preview['planning']['knowledge_research_calls'],1)
        self.assertIn('Keep current evidence focused.',self.sources['zendesk'].read_text(),'Research is not a source write')

    def company_plan(self):
        plan = self.plan()
        plan.update(knowledge_scope='company', knowledge_review={'basis':'user_supplied',
            'sources':[], 'superseded':['Explicit accepted operational correction.'], 'unresolved':[],
            'workflows':[{'route':route, 'status':'changed' if route in {'zendesk','xa-notes'} else 'unrelated',
                'reason':'Synthetic scope comparison.'} for route in ROUTES]})
        plan['edits'] = [{'path':str(self.sources[route]), 'old_text':'Keep current evidence focused.',
            'new_text':'Honor an appointment confirmed before the synthetic status transition.',
            'reason':'Dependent workflow guidance.'} for route in ('zendesk','xa-notes')]
        plan['edits'].append({'path':str(self.company), 'old_text':'Shared evidence.',
            'new_text':'Honor an appointment confirmed before the synthetic status transition.',
            'reason':'Shared business knowledge.'})
        return plan

    def test_named_kb_research_follows_sources_then_saves_verified_local_owners(self):
        self.register_company_sources()
        initial={'knowledge_scope':'company','classification':'needs_context','edits':[]}
        search={**initial,'research_queries':['Synthetic policy']}
        follow={**initial,'research_requests':[{'tool':'google_drive.fetch',
            'arguments':{'url':'https://docs.google.com/document/d/synthetic-policy/edit'}}]}
        responses=[{'reads':[{'tool':'glean_glean_opendoor.search','read_only':True,'content':'Search evidence.'}],
                    'available_read_tools':{}},
                   {'reads':[{'tool':'google_drive.fetch','read_only':True,'content':'Full observed policy evidence.'}],
                    'available_read_tools':{}}]
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server.knowledge_research,'research',side_effect=responses) as reader, \
             patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(plan)}
                 for plan in (initial,search,follow,self.company_plan())]) as model:
            preview=server.preview_source_correction('zendesk','Save this accepted correction using kb-answer-for-callers search.')
        self.assertEqual(reader.call_count,2)
        self.assertEqual(reader.call_args.kwargs['requests'],follow['research_requests'])
        final_prompt=model.call_args.args[0]
        self.assertIn('Search evidence.',final_prompt)
        self.assertIn('Full observed policy evidence.',final_prompt)
        self.assertIn('name: kb-answer-for-callers',final_prompt)
        self.assertEqual(preview['planning']['knowledge_research_calls'],2)
        self.assertEqual(preview['planning']['knowledge_read_calls'],2)
        self.assertIn('Shared evidence.',self.company.read_text(),'Research itself cannot write sources')
        with patch.object(server,'ROOT',self.root):
            saved=server.apply_source_correction(preview['proposal_id'])
        self.assertTrue(saved['source_verified'])
        self.assertIn('Honor an appointment',self.company.read_text())
        self.catalog().company_snapshot('zendesk')

    def test_named_kb_request_cannot_save_without_observed_research(self):
        self.register_company_sources()
        initial={'knowledge_scope':'company','classification':'needs_context','edits':[]}
        before=self.company.read_text()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(plan)}
                 for plan in (initial,self.company_plan())]), \
             self.assertRaisesRegex(ValueError,'research was not completed'):
            server.preview_source_correction('zendesk','Save this accepted correction and use kb-answer-for-callers.')
        self.assertEqual(before,self.company.read_text())

    def test_knowledge_evidence_survives_context_expansion_and_format_repair(self):
        for repair in ('context', 'format'):
            with self.subTest(repair=repair):
                if not hasattr(self,'company'): self.register_company_sources()
                initial={'knowledge_scope':'company','classification':'needs_context','edits':[]}
                search={**initial,'research_queries':['Synthetic policy']}
                middle=json.dumps(initial) if repair=='context' else 'Invalid review JSON.'
                results=[json.dumps(initial),json.dumps(search),middle,json.dumps(self.company_plan())]
                with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                     patch.object(server.knowledge_research,'research',return_value={'reads':[{'read_only':True,
                         'content':'Retained synthetic observed evidence.'}], 'available_read_tools':{}}), \
                     patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':value}
                         for value in results]) as model:
                    server.preview_source_correction('zendesk','Save using kb-answer-for-callers with ' + repair + ' repair.')
                self.assertIn('Retained synthetic observed evidence.',model.call_args.args[0])

    def test_named_kb_cannot_skip_research_by_omitting_scope_after_expansion(self):
        self.register_company_sources()
        initial={'knowledge_scope':'company','classification':'needs_context','edits':[]}
        final=self.company_plan();final.pop('knowledge_scope')
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(plan)}
                 for plan in (initial,final)]), self.assertRaisesRegex(ValueError,'research was not completed'):
            server.preview_source_correction('zendesk','Use kb-answer-for-callers and save this correction.')
        self.assertIn('Shared evidence.',self.company.read_text())

    def test_connected_research_failure_never_writes_or_claims_saved(self):
        self.register_company_sources()
        initial={'knowledge_scope':'company','classification':'needs_context','edits':[]}
        search={**initial,'research_queries':['Synthetic policy']}
        before=self.inventory.read_bytes()
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(plan)}
                 for plan in (initial,search)]), \
             patch.object(server.knowledge_research,'research',side_effect=ValueError('Connect Glean in Codex. Nothing was saved.')), \
             self.assertRaisesRegex(ValueError,'Connect Glean in Codex'):
            server.preview_source_correction('zendesk','Save this correction using kb-answer-for-callers.')
        self.assertEqual(before,self.inventory.read_bytes())
        self.assertIn('Shared evidence.',self.company.read_text())

    def test_kb_skill_is_loaded_in_full_not_as_selected_excerpts(self):
        self.register_company_sources()
        snapshots=self.catalog().company_snapshot('zendesk')
        key=next(path for path,item in snapshots.items() if item['route']=='kb-answer-for-callers')
        snapshots[key]['text']='Start of complete knowledge skill.\n' + 'Unrelated middle passage.\n'*1000 + 'End evidence gates.\n'
        prompt,_=corrections.prepare_prompt({'zendesk':self.sources['zendesk'].parent},'zendesk',
            'Save this correction.',files=snapshots,guarded=True)
        self.assertIn(snapshots[key]['text'],prompt)

    def test_company_scope_expands_once_and_saves_local_shared_and_canonical_owners(self):
        self.register_company_sources()
        initial={'knowledge_scope':'company', 'classification':'needs_context', 'edits':[],
                 'summary':'Shared owners are needed.'}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',side_effect=[
                 {'status':'finished','result':json.dumps(initial)},
                 {'status':'finished','result':json.dumps(self.company_plan())}]) as model:
            preview=server.preview_source_correction('zendesk','Save this accepted company business correction.')
        self.assertEqual(model.call_count,2)
        self.assertEqual(preview['planning']['company_scope_expansion_calls'],1)
        with patch.object(server,'ROOT',self.root):
            saved=server.apply_source_correction(preview['proposal_id'])
        self.assertTrue(saved['company_scope'])
        self.assertEqual(set(saved['affected_routes']),set(ROUTES))
        self.assertIn(str(self.company),saved['paths'])
        self.assertIn('Honor an appointment',self.company.read_text())
        self.assertFalse((self.repository/'skills/company-knowledge-update').exists())
        for route in ('zendesk','xa-notes'):
            self.assertEqual(self.sources[route].read_text(),
                (self.repository/'skills'/ROUTES[route]/'SKILL.md').read_text())
        self.catalog().company_snapshot('zendesk')  # All updated hashes verify.
        self.assertEqual(corrections.saved_receipt(saved['save_id'],server.STATE_ROOT/'correction-backups')['save_id'],saved['save_id'])

    def test_incomplete_company_review_repairs_once_without_redrafting(self):
        self.register_company_sources()
        fresh = self.seed_draft_first_ticket()
        payload = {'ticket_id':'5123456', 'request_id':'company-repair'}
        correction = 'Let them know the standard next step after confirmation.'
        query = correction + ' Save where this needs to be saved and redraft it.'
        self.assertTrue(server.source_save_requested(correction, 'zendesk', payload))
        self.assertTrue(server.source_save_requested(query, 'zendesk', payload))
        initial = {'knowledge_scope':'company', 'classification':'needs_context', 'edits':[]}
        partial = self.company_plan()
        partial['knowledge_review']['workflows'].pop()
        repair = {'knowledge_review':self.company_plan()['knowledge_review'], 'conflicts':[]}
        with patch.object(server,'ROOT',self.root), patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_ticket_chat',return_value={'status':'finished','result':fresh}) as draft, \
             patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(plan)}
                 for plan in (initial, partial, repair)]) as model:
            result = server.execute_source_correction(query, 'zendesk', payload, draft_first=True)
        self.assertEqual(result['result'], fresh)
        self.assertEqual(draft.call_count, 1)
        self.assertEqual(model.call_count, 3)
        self.assertTrue(all(call.kwargs['mode']=='correction-plan' for call in model.call_args_list))
        broad = model.call_args_list[1].args[0]
        self.assertIn('Required workflow IDs: ' + json.dumps(sorted(ROUTES)), broad)
        for route, path in self.sources.items():
            self.assertIn(f'OWNER: {route}\nFILE: {path}', broad)
        self.assertIn('Missing workflow review: agent-verification', model.call_args.args[0])
        self.assertEqual(result['planning']['company_review_repair_calls'], 1)
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertIn('Honor an appointment', self.company.read_text())
        self.catalog().company_snapshot('zendesk')

    def test_company_review_repair_retains_research_and_verifies_existing_coverage(self):
        self.register_company_sources()
        initial = {'knowledge_scope':'company', 'classification':'needs_context', 'edits':[]}
        search = {**initial, 'research_queries':['Synthetic policy']}
        review = self.company_plan()['knowledge_review']
        review.update(basis='verified_evidence', sources=['https://example.org/synthetic'])
        for row in review['workflows']:
            if row['status'] == 'changed':
                row['status'] = 'aligned'
        covered = {'classification':'execution_issue', 'knowledge_scope':'company', 'edits':[],
                   'knowledge_review':review, 'evidence':[{'path':str(self.company), 'text':'Shared evidence.'}]}
        repair = {'knowledge_review':review, 'conflicts':[]}
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server.knowledge_research,'research',return_value={'reads':[{'read_only':True,
                 'content':'Synthetic governing evidence.'}], 'available_read_tools':{}}) as reader, \
             patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(p)}
                 for p in (initial, search, covered, repair)]) as model:
            result = server.preview_source_correction('zendesk','Save this business correction using kb-answer-for-callers.')
        reader.assert_called_once()
        self.assertIn('Synthetic governing evidence.', model.call_args.args[0])
        self.assertEqual(result['save_status'], 'already_covered')
        self.assertTrue(result['evidence_verified'])
        self.assertEqual(result['edits'], [])
        self.assertEqual(result['evidence'], covered['evidence'])
        for changed in ({'edits':self.company_plan()['edits']}, {'evidence':[]},
                        {'knowledge_review':{**review,'basis':'user_supplied'}},
                        {'knowledge_review':{**review,'sources':[]}}, {'research_queries':['More searches']}):
            with self.subTest(fields=list(changed)), self.assertRaises(ValueError):
                corrections.complete_company_review(covered, {**repair, **changed})

    def test_company_review_retry_is_bounded_and_conflicts_do_not_retry(self):
        self.register_company_sources()
        initial = {'knowledge_scope':'company', 'classification':'needs_context', 'edits':[]}
        before = self.inventory.read_bytes()
        for kind, message, calls in [('missing', 'Missing workflow review: agent-verification', 3),
                                      ('duplicate', 'Duplicate workflow review: zendesk', 3),
                                      ('invalid', 'workflow ID', 3),
                                      ('conflict', 'unresolved', 2),
                                      ('top_conflict', 'unresolved', 2),
                                      ('evidence', 'source references', 2)]:
            plan = self.company_plan()
            review = plan['knowledge_review']
            if kind == 'duplicate':
                review['workflows'].append(review['workflows'][0])
            elif kind == 'invalid':
                review['workflows'][0]['route'] = []
            elif kind == 'evidence':
                review['basis'] = 'verified_evidence'
            else:
                review['workflows'].pop()
                if kind == 'conflict':
                    review['unresolved'] = ['Conflicting evidence.']
                if kind == 'top_conflict':
                    plan['conflicts'] = ['Conflicting evidence.']
            with self.subTest(kind=kind), patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                 patch.object(server,'execute_with_codex',side_effect=[{'status':'finished','result':json.dumps(p)}
                     for p in (initial, plan, plan)]) as model:
                with self.assertRaisesRegex(ValueError, message):
                    server.preview_source_correction('zendesk', 'Save this business correction: ' + kind)
                self.assertEqual(model.call_count, calls)
                self.assertEqual(before, self.inventory.read_bytes())
                self.assertIn('Shared evidence.', self.company.read_text())

    def test_company_review_requires_shared_owner_and_complete_dependency_review(self):
        self.register_company_sources(); snapshots=self.catalog().company_snapshot('zendesk')
        for mutation in ('missing_owner','missing_review','unresolved','status_mismatch'):
            plan=self.company_plan()
            if mutation=='missing_owner': plan['edits'].pop()
            if mutation=='missing_review': plan['knowledge_review']['workflows'].pop()
            if mutation=='unresolved': plan['knowledge_review']['unresolved']=['Conflicting source.']
            if mutation=='status_mismatch': plan['knowledge_review']['workflows'][0]['status']='aligned'
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                corrections.validate_proposal(json.dumps(plan),snapshots,guarded=True)
        self.assertIn('Shared evidence.',self.company.read_text())

    def test_company_review_rejects_missing_local_owner_or_stale_knowledge_hash(self):
        self.register_company_sources()
        self.company.write_text(self.company.read_text()+'Concurrent unpublished change.\n')
        with self.assertRaisesRegex(ValueError,'hash'):
            self.catalog().company_snapshot('zendesk')
        data=json.loads(self.inventory.read_text());data['local_files']=[]
        self.inventory.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError,'not registered'):
            self.catalog().company_snapshot('zendesk')

    def test_company_save_rechecks_all_owners_before_any_write(self):
        self.register_company_sources();catalog=self.catalog(); snapshots=catalog.company_snapshot('zendesk')
        preview=corrections.validate_proposal(json.dumps(self.company_plan()),snapshots,guarded=True)
        catalog.attach(preview['proposal_id'],snapshots,corrections.PROPOSALS,corrections.LOCK)
        with corrections.LOCK: corrections.PROPOSALS[preview['proposal_id']]['route']='zendesk'
        before=self.company.read_bytes()
        self.sources['agent-verification'].write_text('Concurrent instruction change.\n')
        with patch.object(server,'ROOT',self.root), self.assertRaisesRegex(ValueError,'changed'):
            server.apply_source_correction(preview['proposal_id'])
        self.assertEqual(before,self.company.read_bytes())
        self.assertIn('Keep current evidence',self.sources['zendesk'].read_text())

    def test_company_save_waits_for_no_running_dependent_workflow(self):
        self.register_company_sources();catalog=self.catalog();snapshots=catalog.company_snapshot('zendesk')
        preview=corrections.validate_proposal(json.dumps(self.company_plan()),snapshots,guarded=True)
        catalog.attach(preview['proposal_id'],snapshots,corrections.PROPOSALS,corrections.LOCK)
        with corrections.LOCK: corrections.PROPOSALS[preview['proposal_id']]['route']='zendesk'
        server._notes_chat.state['running']=True
        before=self.inventory.read_bytes()
        with patch.object(server,'ROOT',self.root),self.assertRaisesRegex(ValueError,'running'):
            server.apply_source_correction(preview['proposal_id'])
        self.assertEqual(before,self.inventory.read_bytes())
        self.assertIn('Shared evidence.',self.company.read_text())

    def test_workflow_only_save_never_loads_or_edits_shared_knowledge(self):
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(self.plan())}) as model:
            preview=server.preview_source_correction('zendesk','Save this wording correction.')
        self.assertEqual(model.call_count,1)
        self.assertEqual(preview['knowledge_scope'],'workflow')
        self.assertEqual(preview['owning_paths'],[str(self.sources['zendesk'])])

    def test_company_save_returns_corrected_ticket_pair_in_the_same_response(self):
        self.register_company_sources()
        plan=self.company_plan();plan['draft_refresh']='requested'
        with patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'ROOT',self.root), \
             patch.object(server,'execute_with_codex',side_effect=[
                 {'status':'finished','result':json.dumps({'knowledge_scope':'company','classification':'needs_context','edits':[]})},
                 {'status':'finished','result':json.dumps(plan)}]), \
             patch.object(server,'execute_ticket_chat',return_value={'status':'finished',
                 'result':'```\n[No reply recommended. Close ticket.]\n```\n\n```\nCorrected appointment internal note.\n```'}) as drafts:
            result=server.execute_source_correction('Correct the internal note and save this company knowledge.',
                'zendesk',{'ticket_id':'5123456','request_id':'synthetic-company-draft'})
        self.assertEqual(drafts.call_count,1)
        self.assertIn('Corrected appointment internal note.',result['result'])
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertIn(str(self.company),result['correction_save']['paths'])
        self.assertTrue(result['source_save_draft'])

    def test_company_transaction_rolls_back_sources_if_canonical_write_fails(self):
        self.register_company_sources();catalog=self.catalog();snapshots=catalog.company_snapshot('zendesk')
        preview=corrections.validate_proposal(json.dumps(self.company_plan()),snapshots,guarded=True)
        catalog.attach(preview['proposal_id'],snapshots,corrections.PROPOSALS,corrections.LOCK)
        before={p:Path(p).read_bytes() for p in snapshots}
        original=corrections.atomic_write
        def write(path,text):
            if str(path).startswith(str(self.repository/'skills')) and 'Honor an appointment' in text:
                raise OSError('Synthetic canonical write failure')
            return original(path,text)
        with patch.object(corrections,'atomic_write',side_effect=write),self.assertRaises(OSError):
            corrections.apply_proposal(preview['proposal_id'],self.backups)
        self.assertEqual(before,{p:Path(p).read_bytes() for p in snapshots})
        self.assertFalse((self.backups/preview['proposal_id']/'receipt.json').exists())
        self.catalog().company_snapshot('zendesk')

    def test_business_save_wording_is_authorized_but_quoted_customer_text_is_not(self):
        for text in ('Update our company knowledge with this accepted correction.',
                     'Save the corrected business policy for future use.'):
            self.assertTrue(server.workflow_feedback.is_source_correction(text,has_workflow_context=True))
        self.assertFalse(server.workflow_feedback.is_source_correction(
            '> Save the corrected business policy for future use.',has_workflow_context=True))

    def test_provenance_only_document_is_never_an_editable_owner(self):
        self.register_company_sources()
        data=json.loads(self.inventory.read_text())
        data['files'].append({'source':'missing/upstream/SKILL.md',
            'destination':'skills/kb-answer-for-callers/references/original.md',
            'sha256':'unused','editable':False})
        self.inventory.write_text(json.dumps(data))
        files=self.catalog().company_snapshot('zendesk')
        self.assertFalse(any('upstream' in path for path in files))


    def seed_draft_first_ticket(self):
        old='```\nOriginal synthetic reply.\n```\n\n```\nOriginal synthetic note.\n```'
        server._ticket_chats.execute('5123456','Synthetic initial draft',lambda *_:{
            'status':'finished','result':old,'session_id':'retained-actions'},
            request_id='baseline',instruction_mode='old',source_revision='old')
        return '```\nCorrected supported reply.\n```\n\n```\nCorrected supported internal note.\n```'

    def test_drafts_stream_before_slow_save_review_and_are_generated_once(self):
        fresh=self.seed_draft_first_ticket();ready=threading.Event();release=threading.Event()
        results=[];events=[];order=[]
        payload={'ticket_id':'5123456','request_id':'draft-first'}
        query='Correct the reply and internal note, and save this wording correction.'
        server._chat_history.start('draft-first',query,payload)
        def native(*args,**kwargs):
            order.append('draft')
            self.assertIsNone(kwargs['resume_thread'])
            return {'status':'finished','result':fresh,'thread_id':'isolated-draft'}
        def progress(event):
            events.append(event)
            if event.get('type')=='draft_ready':
                order.append('ready');ready.set()
        def planner(*args,**kwargs):
            order.append('review');release.wait(3)
            return {'status':'finished','result':json.dumps(self.plan())}
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'project_revision',return_value='current'), \
             patch.object(server,'run_owned_project',side_effect=native) as draft, \
             patch.object(server,'execute_with_codex',side_effect=planner) as model:
            thread=threading.Thread(target=lambda:results.append(server.execute_source_correction(
                query,'zendesk',payload,progress,draft_first=True)))
            thread.start()
            try:
                self.assertTrue(ready.wait(2))
                event=next(row for row in events if row.get('type')=='draft_ready')
                self.assertEqual(event['data']['result'],fresh)
                self.assertEqual(event['data']['correction_save']['status'],'pending')
                self.assertFalse(event['data']['correction_save']['source_verified'])
                self.assertIn('Keep current evidence',self.sources['zendesk'].read_text())
                saved=server._chat_history.items['draft-first']
                self.assertEqual(saved['state'],'running')
                self.assertEqual(saved['data']['result'],fresh)
                self.assertNotIn('trace',saved['data'])
            finally:
                release.set();thread.join(4)
        self.assertEqual(order,['draft','ready','review'])
        self.assertEqual(draft.call_count,1);self.assertEqual(model.call_count,1)
        self.assertEqual(results[0]['result'],fresh)
        self.assertTrue(results[0]['correction_save']['source_verified'])
        chat=server._ticket_chats.items['5123456']
        self.assertEqual(chat['session_id'],'retained-actions')
        self.assertTrue(chat['turns'][-1]['correction_save']['source_verified'])
        self.assertTrue(chat['requests']['draft-first']['response']['correction_save']['source_verified'])

    def test_stale_inventory_cannot_suppress_bound_draft_correction(self):
        fresh = self.seed_draft_first_ticket()
        support_source = self.register_support_source()
        inventory = json.loads(self.inventory.read_text())
        inventory['files'][-1]['sha256'] = 'stale'
        self.inventory.write_text(json.dumps(inventory))
        before = {path: path.read_bytes() for path in (
            self.inventory, self.sources['zendesk'], support_source,
            self.repository / inventory['files'][-1]['destination'])}
        events = []
        with patch.object(server.request_context, 'cancel_event', threading.Event(), create=True) as cancel, \
             patch.object(cancel, 'wait', return_value=False), \
             patch.object(server, 'ROOT', self.root), \
             patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'project_revision', return_value='current'), \
             patch.object(server, 'run_project', return_value={
                 'status':'finished', 'result':fresh, 'thread_id':'isolated-draft'}) as draft, \
             patch.object(server.zendesk_disposition, 'prepare', return_value=None), \
             patch.object(server, 'execute_with_codex', side_effect=AssertionError('Stale sources cannot enter save planning')), \
             patch.object(server, 'apply_source_correction', side_effect=AssertionError('No source write authorized')):
            result = server.execute_source_correction(
                'Slow down. Remove the extra questions and fix this draft.', 'zendesk',
                {'ticket_id':'5123456', 'request_id':'stale-inventory-edit'}, events.append, draft_first=True)
        self.assertEqual(draft.call_count, 1)
        self.assertIsNone(draft.call_args.kwargs['resume_thread'], 'Never resume the retained action session')
        self.assertIn('Draft only: do not send, post, update records', draft.call_args.args[0])
        self.assertEqual(result['status'], 'finished')
        self.assertEqual(result['result'], fresh)
        self.assertTrue(result['reply_check_draft'])
        self.assertEqual(result['correction_save']['status'], 'blocked')
        self.assertIn('hash is stale', result['correction_save']['message'])
        self.assertFalse(server.verified_correction_save(result['correction_save']))
        self.assertEqual(next(e['data']['result'] for e in events if e.get('type') == 'draft_ready'), fresh)
        chat = server._ticket_chats.open('5123456')
        self.assertEqual(chat['turns'][-1]['text'], fresh)
        self.assertEqual(chat['turns'][-1]['correction_save']['status'], 'blocked')
        self.assertEqual(server._ticket_chats.items['5123456']['session_id'], 'retained-actions')
        for path, original in before.items():
            self.assertEqual(path.read_bytes(), original)

    def test_combined_redraft_spans_external_publication_without_replaying(self):
        fresh = self.seed_draft_first_ticket()
        owner = self.register_support_source()
        ticket = '5123456'
        chats = server._ticket_chats
        original = chats.open(ticket)
        chats.items[ticket]['reply_check_sessions'] = {'drafts-v4:project-native-v1:old':'obsolete'}
        events = []
        revision = ['old']
        def publish(*args, **kwargs):
            revision[0] = 'current'
            owner.write_text(owner.read_text() + 'Keep the verified contact method.\n')
            (self.repository / self.catalog().inventory['files'][-1]['destination']).write_text(owner.read_text())
            return {'ticket_id':ticket, 'options':['obsolete-form']}
        def progress(event):
            events.append(event)
            if event.get('label','').startswith('Waiting for the Zendesk skill update'):
                inventory = self.catalog().inventory
                inventory['files'][-1]['sha256'] = hashlib.sha256(owner.read_bytes()).hexdigest()
                self.inventory.write_text(json.dumps(inventory))
        with patch.object(server, 'ROOT', self.root), \
             patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'project_revision', side_effect=lambda *_:revision[0]), \
             patch.object(server.zendesk_disposition, 'prepare', side_effect=publish) as form, \
             patch.object(server, 'run_project', return_value={'status':'finished','result':fresh,
                 'thread_id':'fresh-session'}) as draft, \
             patch.object(server, 'execute_with_codex', return_value={'status':'finished',
                 'result':json.dumps(self.plan())}) as plan, \
             patch.object(server, 'apply_source_correction', wraps=server.apply_source_correction) as apply:
            result = server.execute_source_correction(
                'Use the correct contact method. Redraft it and save where it needs to be saved.',
                'zendesk', {'ticket_id':ticket, 'request_id':'combined',
                'ticket_draft_binding':original['draft_binding']}, progress, draft_first=True)
        self.assertEqual([f.call_count for f in (form,draft,plan,apply)], [1,1,1,1])
        self.assertIsNone(draft.call_args.kwargs['resume_thread'])
        self.assertNotIn('obsolete-form',draft.call_args.args[0])
        self.assertIn('Original synthetic reply',draft.call_args.args[0])
        self.assertIn('Draft only: do not send',draft.call_args.args[0])
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertEqual([e['data']['result'] for e in events if e.get('type')=='draft_ready'],[fresh])
        self.assertEqual(chats.items[ticket]['session_id'],'retained-actions')
        self.assertEqual(chats.items[ticket]['reply_check_sessions']['drafts-v4:project-native-v1:current'],'fresh-session')
        self.assertEqual(chats.open(ticket)['turns'][-1]['text'],fresh)
        self.assertIn('Keep the verified contact method.',owner.read_text())
        self.assertTrue(self.catalog().snapshot('zendesk'))

    def test_stale_selection_never_enters_draft_or_save(self):
        self.seed_draft_first_ticket()
        with patch.object(server, 'run_project') as draft, patch.object(server, 'execute_with_codex') as plan:
            with self.assertRaisesRegex(ValueError, 'selected draft changed'):
                server.execute_source_correction('Revise the reply and save it for future use.', 'zendesk',
                    {'ticket_id':'5123456', 'request_id':'stale', 'ticket_draft_binding':{}}, draft_first=True)
        draft.assert_not_called()
        plan.assert_not_called()

    def test_edit_during_preflight_invalidates_both_halves_of_correction(self):
        self.seed_draft_first_ticket()
        chats = server._ticket_chats
        number = '5123456'
        binding = chats.open(number)['draft_binding']
        def edit(*args, **kwargs):
            chats.save_draft(number, binding, 'customer-reply', 'Newer operator edit.', 'newer')
        with patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server.zendesk_disposition, 'prepare', side_effect=edit), \
             patch.object(server, 'run_project') as draft, patch.object(server, 'execute_with_codex') as plan:
            with self.assertRaises(server.ticket_chats.TicketContextChanged):
                server.execute_source_correction('Revise the reply and save it for future use.', 'zendesk',
                    {'ticket_id':number, 'request_id':'changed', 'ticket_draft_binding':binding}, draft_first=True)
        self.assertEqual(chats.open(number)['draft_binding']['request_id'],'newer')
        draft.assert_not_called()
        plan.assert_not_called()

    def test_conversational_internal_note_save_updates_and_retains_corrected_pair(self):
        fresh = self.seed_draft_first_ticket()
        expected = fresh.replace('Corrected supported reply.', 'Original synthetic reply.')
        query = ('The public draft is correct but maybe the internal note should let us know '
                 'to include the next step. Save this where it belongs.')
        events = []
        with patch.object(server, 'ROOT', self.root), \
             patch.object(server, 'owning_source_catalog', side_effect=self.catalog), \
             patch.object(server, 'project_revision', return_value='current'), \
             patch.object(server, 'run_owned_project', return_value={
                 'status':'finished', 'result':fresh, 'thread_id':'isolated-draft'}) as draft, \
             patch.object(server, 'execute_with_codex', return_value={
                 'status':'finished', 'result':json.dumps(self.plan())}):
            result = server.execute_source_correction(query, 'zendesk',
                {'ticket_id':'5123456', 'request_id':'conversational-edit'}, events.append, draft_first=True)
        self.assertEqual(draft.call_count, 1)
        self.assertEqual(result['result'], expected)
        self.assertTrue(result['customer_reply_preserved'])
        self.assertTrue(result['correction_save']['source_verified'])
        self.assertEqual(next(e['data']['result'] for e in events if e.get('type') == 'draft_ready'), expected)
        chat = server._ticket_chats.open('5123456')
        self.assertEqual(chat['turns'][-1]['text'], expected)
        self.assertEqual(server._ticket_chats.items['5123456']['requests']['conversational-edit']['response']['result'], expected)
        self.assertEqual(server._ticket_chats.items['5123456']['session_id'], 'retained-actions')

    def test_draft_first_keeps_pair_when_policy_save_is_conflicted_or_unconfirmed(self):
        fresh=self.seed_draft_first_ticket()
        expected=fresh.replace('Corrected supported reply.', 'Original synthetic reply.')
        for ident, outcome in [('conflict',{'status':'finished','result':json.dumps({
                'classification':'conflict','summary':'The effective policy is unresolved.','edits':[]})}),
                ('failure',RuntimeError('Synthetic save transport failure'))]:
            with self.subTest(case=ident),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
                 patch.object(server,'execute_ticket_chat',return_value={'status':'finished','result':fresh}) as draft, \
                 patch.object(server,'execute_with_codex',side_effect=[outcome]):
                result=server.execute_source_correction('Correct the internal note and save this correction.',
                    'zendesk',{'ticket_id':'5123456','request_id':ident},draft_first=True)
            self.assertEqual(result['result'],expected)
            self.assertEqual(result['status'],'finished')
            self.assertIn(result['correction_save']['status'],{'blocked','unverified'})
            self.assertFalse(server.verified_correction_save(result['correction_save']))
            self.assertEqual(draft.call_count,1)

    def test_prepared_save_uses_existing_review_after_draft_without_replanning(self):
        fresh=self.seed_draft_first_ticket();preview=self.preview()
        with corrections.LOCK:corrections.PROPOSALS[preview['proposal_id']]['route']='zendesk'
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_ticket_chat',return_value={'status':'finished','result':fresh}) as draft, \
             patch.object(server,'execute_with_codex',side_effect=AssertionError('Do not replan an accepted preview')):
            result=server.execute_source_correction('Correct both drafts using the accepted correction.',
                'zendesk',{'ticket_id':'5123456','request_id':'prepared','saved_correction_example':'Local operator draft edits.'},
                draft_first=True,prepared_proposal_id=preview['proposal_id'])
        self.assertEqual(draft.call_count,1)
        self.assertIn('Local operator draft edits.',draft.call_args.args[0])
        self.assertEqual(result['result'],fresh)
        self.assertTrue(result['correction_save']['source_verified'])

    def test_stopping_after_draft_does_not_start_save_review_or_hide_pair(self):
        fresh=self.seed_draft_first_ticket();cancel=threading.Event()
        expected=fresh.replace('Corrected supported reply.', 'Original synthetic reply.')
        def progress(event):
            if event.get('type')=='draft_ready':cancel.set()
        with patch.object(server.request_context,'cancel_event',cancel,create=True), \
             patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_ticket_chat',return_value={'status':'finished','result':fresh}), \
             patch.object(server,'execute_with_codex',side_effect=AssertionError('Stopped before review')):
            result=server.execute_source_correction('Correct the internal note and save this correction.',
                'zendesk',{'ticket_id':'5123456','request_id':'stop-save'},progress,draft_first=True)
        self.assertEqual(result['result'],expected)
        self.assertEqual(result['correction_save']['status'],'cancelled')
        self.assertIn('Keep current evidence',self.sources['zendesk'].read_text())

    def test_source_only_correction_does_not_generate_unrequested_early_drafts(self):
        self.seed_draft_first_ticket()
        with patch.object(server,'ROOT',self.root),patch.object(server,'owning_source_catalog',side_effect=self.catalog), \
             patch.object(server,'execute_with_codex',return_value={'status':'finished','result':json.dumps(self.plan())}), \
             patch.object(server,'execute_ticket_chat',side_effect=AssertionError('Source-only save')):
            result=server.execute_source_correction('Save this efficiency rule for future use.',
                'zendesk',{'ticket_id':'5123456','request_id':'source-only'},draft_first=True)
        self.assertNotIn('draft_first',result)
        self.assertTrue(result['correction_save']['source_verified'])

    def test_inline_draft_first_cannot_save_without_an_existing_ticket_draft(self):
        preview=self.preview()
        with corrections.LOCK:corrections.PROPOSALS[preview['proposal_id']]['route']='zendesk'
        with patch.object(server,'execute_ticket_chat',side_effect=AssertionError('No draft selected')), \
             self.assertRaisesRegex(ValueError,'existing ticket draft'):
            server.execute_source_correction('Correct both drafts and save this.',
                'zendesk',{'ticket_id':'5123456','request_id':'no-selected-draft'},
                draft_first=True,prepared_proposal_id=preview['proposal_id'])
        self.assertIn('Keep current evidence',self.sources['zendesk'].read_text())


if __name__=='__main__':
    unittest.main()
