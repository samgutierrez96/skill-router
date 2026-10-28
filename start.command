#!/bin/zsh
set -e
cd "$(dirname "$0")"
router_port="${SKILL_ROUTER_PORT:-4178}"

if ! curl -fsS "http://127.0.0.1:$router_port/" >/dev/null 2>&1; then
  SKILL_ROUTER_PORT="$router_port" python3 - <<'PYTHON'
import os
from pathlib import Path
import subprocess
import sys

root = Path.cwd()
with open('/tmp/skill-router.log', 'ab') as log:
    subprocess.Popen([sys.executable, '-u', str(root / 'server.py')], cwd=root,
                     env=os.environ.copy(), stdin=subprocess.DEVNULL,
                     stdout=log, stderr=log, start_new_session=True)
PYTHON
  for _ in {1..20}; do
    curl -fsS "http://127.0.0.1:$router_port/" >/dev/null 2>&1 && break
    sleep 1
  done
fi

open "http://127.0.0.1:$router_port/"
