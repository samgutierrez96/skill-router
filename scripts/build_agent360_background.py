#!/usr/bin/env python3
"""Stage an opt-in extension candidate; never modify/install/reload live software.

The vendor is an input, not a canonical editable owner. Only the small Router
adapter sources are maintained here. Builds stay in ignored local runtime state.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_VERSION = '1.31.0'
EXPECTED_BACKGROUND = '621182a937c32c073bdf103624ee9bb77165b3c91bd016aa17411b723ee78cd0'


def stage(package, output):
    package, output = Path(package).resolve(), Path(output).resolve()
    if not output.is_relative_to(ROOT / '.runtime') or output.exists():
        raise ValueError('Choose a new staging directory under .runtime; existing files are never overwritten')
    metadata = json.loads((package / 'package.json').read_text())
    if (metadata.get('name') != '@agent360/browser-mcp' or metadata.get('version') != EXPECTED_VERSION
            or metadata.get('repository', {}).get('url') != 'https://github.com/Agent360dk/browser-mcp.git'):
        raise ValueError('Vendor package provenance/version differs; review before rebuilding')
    source = (package / 'extension/background.js').read_bytes()
    if hashlib.sha256(source).hexdigest() != EXPECTED_BACKGROUND:
        raise ValueError('Vendor background source differs; no candidate built')
    text = source.decode()
    signature = 'async function debuggerClick(tabId, x, y, bundet = false) {'
    if text.count(signature) != 1:
        raise ValueError('Unexpected click entry point; no candidate built')
    adapter = ROOT / 'browser-transport'
    helper = (adapter / 'agent360-background-focus.js').read_text()
    wrapper = (adapter / 'agent360-background-focus-wrapper.js').read_text()
    manifest = json.loads((package / 'extension/manifest.json').read_text())
    if manifest.get('background') != {'service_worker':'background.js'}:
        raise ValueError('Unsupported extension entry point')
    # Copy into a NEW ignored build. Source/installed vendor files stay untouched.
    output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(package / 'extension', output)
    (output / 'router-background-focus.js').write_text(helper)
    (output / 'background.js').write_text(
        'importScripts("router-background-focus.js");\n'
        + text.replace(signature,signature.replace('debuggerClick','routerDebuggerClickOriginal'))
        + '\n' + wrapper)
    manifest['version_name'] = EXPECTED_VERSION + ' Router focus candidate (not live-validated)'
    (output / 'manifest.json').write_text(json.dumps(manifest,indent=2) + '\n')
    assert json.loads((output / 'manifest.json').read_text()).get('permissions') == manifest.get('permissions')
    return {'staged':True,'installed':False,'live_fix_verified':False,
            'directory':str(output),'upstream_version':EXPECTED_VERSION,
            'upstream_sha256':EXPECTED_BACKGROUND,'permissions_changed':False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package-dir',required=True)
    parser.add_argument('--output',required=True)
    args = parser.parse_args()
    print(json.dumps(stage(args.package_dir,args.output)))


if __name__ == '__main__':
    main()
