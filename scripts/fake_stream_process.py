"""Synthetic transport event/timer fixture. No files, connectors or network."""
import json
import sys
import time

if sys.argv[1:] == ['wait']:
    time.sleep(10)
else:
    sys.stdin.read()
    print(json.dumps({'type':'item.started','item':{'type':'mcp_tool_call','tool':'private name','arguments':'secret'}}),flush=True)
    time.sleep(.05)
    print(json.dumps({'type':'turn.completed'}),flush=True)
