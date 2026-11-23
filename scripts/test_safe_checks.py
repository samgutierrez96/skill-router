"""Prove the safe runner denies production access before any mutation."""
import os
from pathlib import Path
import socket
import subprocess
import sys
import unittest


@unittest.skipUnless(os.environ.get('SKILL_ROUTER_TEST_MODE') == '1', 'Run with scripts/safe_checks.py')
class SafeChecksTests(unittest.TestCase):
    def test_production_storage_cannot_be_written(self):
        target=Path(__file__).resolve().parents[1]/'.runtime'/'synthetic-must-never-exist'
        with self.assertRaises(PermissionError):target.write_text('synthetic')
        self.assertFalse(target.exists())

    def test_live_and_external_network_connections_are_denied(self):
        for target in [('127.0.0.1',4178),('127.0.0.1',9222),('192.0.2.1',443)]:
            with socket.socket() as connection:
                with self.assertRaises(PermissionError):connection.connect(target)

    def test_unreviewed_process_cannot_start(self):
        with self.assertRaises(PermissionError):subprocess.Popen([sys.executable,'-c','raise RuntimeError("must never run")'])
