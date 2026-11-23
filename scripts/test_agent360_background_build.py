"""Synthetic staged build provenance; never reads/replaces a live extension."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import build_agent360_background as build


class BackgroundBuildTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.vendor = self.root / 'vendor'
        extension = self.vendor / 'extension'
        extension.mkdir(parents=True)
        (self.vendor / 'package.json').write_text(json.dumps({
            'name':'@agent360/browser-mcp','version':'1.31.0',
            'repository':{'url':'https://github.com/Agent360dk/browser-mcp.git'}}))
        self.original = 'async function debuggerClick(tabId, x, y, bundet = false) { return {landed:null}; }\n'
        (extension / 'background.js').write_text(self.original)
        self.manifest = {'version':'1.31.0','background':{'service_worker':'background.js'},
                         'permissions':['debugger','tabs'], 'host_permissions':['https://example.invalid/*']}
        (extension / 'manifest.json').write_text(json.dumps(self.manifest))
        adapter = self.root / 'browser-transport'
        adapter.mkdir()
        for name in ('agent360-background-focus.js','agent360-background-focus-wrapper.js'):
            (adapter / name).write_text('// Synthetic adapter\n')
        for name,value in [('ROOT',self.root),('EXPECTED_BACKGROUND',hashlib.sha256(self.original.encode()).hexdigest())]:
            p=patch.object(build,name,value);p.start();self.addCleanup(p.stop)
        self.output = self.root / '.runtime/candidate/extension'

    def test_new_staged_copy_preserves_vendor_and_permissions(self):
        before = {str(p.relative_to(self.vendor)):p.read_bytes() for p in self.vendor.rglob('*') if p.is_file()}
        result = build.stage(self.vendor,self.output)
        self.assertFalse(result['installed'])
        self.assertFalse(result['live_fix_verified'])
        self.assertEqual(before,{str(p.relative_to(self.vendor)):p.read_bytes() for p in self.vendor.rglob('*') if p.is_file()})
        manifest=json.loads((self.output/'manifest.json').read_text())
        self.assertEqual(manifest['permissions'],self.manifest['permissions'])
        self.assertEqual(manifest['host_permissions'],self.manifest['host_permissions'])
        self.assertIn('routerDebuggerClickOriginal',(self.output/'background.js').read_text())

    def test_unknown_source_or_owner_cannot_build(self):
        (self.vendor/'extension/background.js').write_text('Unreviewed source')
        with self.assertRaisesRegex(ValueError,'source differs'):build.stage(self.vendor,self.output)
        self.assertFalse(self.output.exists())

    def test_existing_output_and_external_path_cannot_be_overwritten(self):
        self.output.mkdir(parents=True)
        for path in (self.output,self.root/'not-runtime'):
            with self.assertRaises(ValueError):build.stage(self.vendor,path)

    def test_other_package_owner_is_not_treated_as_reviewed_vendor(self):
        path=self.vendor/'package.json'
        data=json.loads(path.read_text())
        data['repository']['url']='https://example.invalid/another-owner.git'
        path.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError,'provenance/version'):build.stage(self.vendor,self.output)
        self.assertFalse(self.output.exists())
