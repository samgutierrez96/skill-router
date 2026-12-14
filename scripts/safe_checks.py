#!/usr/bin/env python3
"""Run provider-free checks with isolation established BEFORE application imports.

Usage: python3 scripts/safe_checks.py [unittest|regression|benchmark|draft-benchmark|reuse-benchmark|submit-benchmark] [arguments]
Not an OS sandbox: these are fail-closed safeguards for this trusted test suite.
Browser fixture tests must use their own headless browser, never attach to Chrome.
"""
import ipaddress
import os
from pathlib import Path
import runpy
import sys
import tempfile
import weakref

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / 'scripts'


def install_guards(temporary):
    # Ignore inherited production paths. Only the selected temporary state may
    # be used by these checks; fixture TemporaryDirectories are also permitted.
    temporary = Path(temporary).resolve()
    tempfile.tempdir = str(temporary)
    os.environ['SKILL_ROUTER_STATE_DIR'] = str(temporary)
    os.environ['SKILL_ROUTER_TEST_MODE'] = '1'
    os.environ['SKILL_ROUTER_PORT'] = '0'
    roots = (temporary,)
    fixture_sockets = weakref.WeakSet()

    def writable(path):
        if path is None or isinstance(path, int):
            return
        target = Path(os.fsdecode(path)).resolve()
        if target == Path(os.devnull):
            return  # Synthetic child stderr sink; no persisted data.
        if not any(target == root or root in target.parents for root in roots):
            raise PermissionError('Safe checks blocked a write outside temporary storage.')

    def loopback(address):
        if not isinstance(address, tuple):
            raise PermissionError('Safe checks blocked a non-fixture connection.')
        host, port = address[:2]
        if host == 'localhost':
            host = '127.0.0.1'
        try:
            allowed = ipaddress.ip_address(host).is_loopback
        except ValueError:
            allowed = False
        if not allowed or port == 4178:
            raise PermissionError('Safe checks blocked a production or external connection.')
        return port

    def audit(event, args):
        if event == 'open':
            path, mode, flags = args
            if not isinstance(path, int):
                target = Path(os.fsdecode(path)).resolve()
                live = ROOT / '.runtime'
                if target == live or live in target.parents:
                    raise PermissionError('Safe checks blocked production runtime storage.')
            if (isinstance(mode, str) and any(char in mode for char in 'wax+')) or flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC):
                writable(path)
        elif event in {'os.remove','os.rmdir','os.mkdir','os.chmod','os.truncate'}:
            writable(args[0])
        elif event in {'os.rename','os.link','os.symlink'}:
            writable(args[0]); writable(args[1])
        elif event == 'socket.bind':
            if loopback(args[1]) != 0:
                raise PermissionError('Safe checks require an automatically allocated fixture port.')
            fixture_sockets.add(args[0])
        elif event == 'socket.connect':
            port = loopback(args[1])
            allowed = set()
            for fixture in list(fixture_sockets):
                try:allowed.add(fixture.getsockname()[1])
                except OSError:pass
            if port not in allowed:
                raise PermissionError('Safe checks may connect only to fixtures started by this process.')
        elif event == 'socket.getaddrinfo':
            host = args[0]
            try:allowed = host == 'localhost' or ipaddress.ip_address(host).is_loopback
            except ValueError:allowed = False
            if not allowed:raise PermissionError('Safe checks blocked external name resolution.')
        elif event == 'subprocess.Popen':
            executable, argv = args[:2]
            fixture = next((Path(arg).resolve() for arg in argv[1:]
                if isinstance(arg, str) and arg.endswith('.py')), None) if isinstance(argv, (list, tuple)) else None
            if (Path(executable).resolve() != Path(sys.executable).resolve() or fixture is None
                    or fixture.parent != SCRIPTS or not fixture.name.startswith('fake_')):
                raise PermissionError('Safe checks permit only the bundled synthetic connector processes.')
        elif event in {'os.system','os.posix_spawn','pty.spawn'}:
            raise PermissionError('Safe checks blocked an unreviewed process.')
    sys.addaudithook(audit)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'unittest'
    rest = sys.argv[2:]
    if mode not in {'unittest','regression','benchmark','draft-benchmark','reuse-benchmark','submit-benchmark'}:
        raise SystemExit('Choose unittest, regression, benchmark, draft-benchmark, reuse-benchmark or submit-benchmark.')
    sys.path[:0] = [str(ROOT), str(SCRIPTS)]
    with tempfile.TemporaryDirectory(prefix='router-safe-checks-', dir='/tmp') as folder:
        install_guards(folder)
        if mode == 'unittest':
            sys.argv = ['unittest', *(rest or ['discover','-s',str(SCRIPTS),'-p','test_*.py'])]
            runpy.run_module('unittest', run_name='__main__')
        else:
            script = SCRIPTS / {'regression':'run_regression.py','benchmark':'benchmark_zendesk.py',
                                'draft-benchmark':'benchmark_direct_edits.py',
                                'reuse-benchmark':'benchmark_ticket_reuse.py',
                                'submit-benchmark':'benchmark_submission_reads.py'}[mode]
            sys.argv = [str(script), *rest]
            runpy.run_path(str(script), run_name='__main__')


if __name__ == '__main__':
    main()
