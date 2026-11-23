"""Synthetic MCP stdio fixture; no credentials, network or mutations."""
import json
import sys

for line in sys.stdin:
    message=json.loads(line)
    if 'id' not in message:continue
    method=message.get('method')
    if method=='initialize':
        result={'protocolVersion':message['params']['protocolVersion'],
                'capabilities':{'tools':{}},'serverInfo':{'name':'synthetic-merge','version':'1'}}
    elif method=='tools/list':
        result={'tools':[{'name':name,'description':'Synthetic tool',
            'inputSchema':{'type':'object','additionalProperties':True}}
            for name in ('merge_tickets','get_merge_status')]}
    elif method=='tools/call':
        args=message['params'].get('arguments',{})
        payload={'status':'preview' if message['params']['name']=='merge_tickets' else 'pending',
                 'synthetic':True,'confirmed':args.get('confirmed',False)}
        result={'content':[{'type':'text','text':json.dumps(payload)}],'isError':False}
    elif method=='ping':result={}
    else:result={}
    print(json.dumps({'jsonrpc':'2.0','id':message['id'],'result':result}),flush=True)
