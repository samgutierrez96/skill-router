"""Synthetic stdio read connector for ticket-review transport tests only."""
import json
import os
import sys

for line in sys.stdin:
    message = json.loads(line)
    if 'id' not in message:
        continue
    if message['method'] == 'initialize':
        result = {'protocolVersion':'2024-11-05', 'capabilities':{},
                  'serverInfo':{'name':'synthetic-read-connector', 'version':'1.0'}}
    elif message['method'] == 'tools/call':
        if os.environ.get('REVIEW_FAKE_DISCONNECT'):
            sys.exit(0)
        result = {'content':[{'type':'text', 'text':json.dumps({'tickets':[],
            'tool':message['params']['name'], 'process':os.getpid()})}]}
    else:
        result = {}
    print(json.dumps({'jsonrpc':'2.0','id':message['id'],'result':result}), flush=True)
