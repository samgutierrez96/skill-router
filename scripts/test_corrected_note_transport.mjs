// Corrected notes now run only through Router's guarded official transport.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const source=fs.readFileSync(new URL('../agent-worker.mjs',import.meta.url),'utf8');
assert.doesNotMatch(source,/configured\.opshub|opshubClient|runOpshubPost/);
const suite=spawnSync('python3',['scripts/safe_checks.py','unittest','test_hosted_transport','test_note_confirmation','test_note_correction_retry','test_notes_corrections'],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8'});
assert.equal(suite.status,0,suite.stderr);
console.log('PASS: official preview, exact approval, corrections, reconciliation and replay guards.');
