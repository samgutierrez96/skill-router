#!/bin/zsh
set -e
cd "$(dirname "$0")"

if ! curl -fsS http://127.0.0.1:4174/ >/dev/null 2>&1; then
  nohup python3 server.py >/tmp/skill-router.log 2>&1 &
  sleep 1
fi

open http://127.0.0.1:4174/
