"""Bounded read-only Glean evidence transport; no agent tools or write methods."""
import json
import os
from pathlib import Path
import re
import urllib.request
import urllib.error
from urllib.parse import urlparse


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def queries(value):
    if not isinstance(value,list) or not 1 <= len(value) <= 2:
        raise ValueError('Knowledge review requires one or two focused business-evidence queries.')
    for query in value:
        if (not isinstance(query,str) or not 3 <= len(query) <= 120
                or re.search(r'[@\r\n]|https?://|\d{5,}|\b\d{3}[- .]\d{3}[- .]\d{4}\b',query)):
            raise ValueError('Knowledge queries must use policy keywords, not customer identifiers or URLs.')
    return value


class Client:
    def __init__(self):
        try:
            config_path=Path(os.environ.get('SKILL_ROUTER_MCP_CONFIG',Path.home()/'.cursor/mcp.json'))
            config=json.loads(config_path.read_text()).get('mcpServers',{}).get('glean',{})
            if not config.get('url'):
                config={'url':json.loads((Path.home()/'.glean/mcp-server-url.json').read_text())['serverUrl'],
                        'headers':{'Authorization':'Bearer '+json.loads((Path.home()/'.glean/mcp-credentials.json').read_text())['tokens']['access_token']}}
            self.url=config['url']
            parsed=urlparse(self.url)
            if parsed.scheme!='https' or not parsed.hostname or parsed.username or parsed.password or parsed.fragment:
                raise ValueError()
            self.headers={**config.get('headers',{}),'Content-Type':'application/json',
                          'Accept':'application/json, text/event-stream'}
            self.opener=urllib.request.build_opener(NoRedirect())
            self.next_id=0
        except (OSError,ValueError,KeyError,TypeError):
            raise ValueError('Read-only Glean research is unavailable. Reconnect the configured Glean connector; no customer action or source save occurred.') from None

    def rpc(self,method,params):
        # The transport itself refuses mutations, even if a planner asks for one.
        if method not in {'initialize','notifications/initialized','tools/list','tools/call'}:
            raise ValueError('Only knowledge discovery and search are supported.')
        if method=='tools/call' and params.get('name') not in {'search','glean_search','glean_opendoor_search'}:
            raise ValueError('Only the allowlisted Glean search tool may be called.')
        self.next_id+=1
        payload={'jsonrpc':'2.0','method':method,'params':params}
        if method!='notifications/initialized':payload['id']=self.next_id
        request=urllib.request.Request(self.url,data=json.dumps(payload).encode(),headers=self.headers,method='POST')
        try:
            with self.opener.open(request,timeout=20) as response:
                session=response.headers.get('Mcp-Session-Id')
                if session:self.headers['Mcp-Session-Id']=session
                raw=response.read(1_000_001)
            if len(raw)>1_000_000:raise ValueError()
            if method=='notifications/initialized':return {}
            text=raw.decode()
            messages=([json.loads(line[5:].strip()) for line in text.splitlines() if line.startswith('data:')]
                      if text.lstrip().startswith(('event:','data:')) else [json.loads(text)])
            message=next(item for item in messages if item.get('id')==payload['id'])
            if message.get('error'):raise ValueError()
            result=message['result']
            if not isinstance(result,dict):raise ValueError()
            return result
        except urllib.error.HTTPError as exc:
            if exc.code in {401,403}:
                raise ValueError('The Router Glean connector requires sign-in. Reconnect Glean for Skill Router; evidence remains unverified and nothing was saved.') from None
            raise ValueError('The read-only Glean evidence request failed. No write or retry was made.') from None
        except (OSError,ValueError,KeyError,StopIteration,TypeError,AttributeError):
            raise ValueError('The read-only Glean evidence request failed or was incomplete. No write or retry was made.') from None

    def search(self,terms):
        terms=queries(terms)
        self.rpc('initialize',{'protocolVersion':'2024-11-05','capabilities':{},
                              'clientInfo':{'name':'skill-router-knowledge-read','version':'1'}})
        self.rpc('notifications/initialized',{})
        tools=self.rpc('tools/list',{}).get('tools',[])
        tool=next((item for item in tools if item.get('name') in {'search','glean_search','glean_opendoor_search'}),None)
        schema=(tool or {}).get('inputSchema',{})
        properties=schema.get('properties',{})
        if not tool or properties.get('query',{}).get('type')!='string' or set(schema.get('required',[]))-{'query','_user_goal'}:
            raise ValueError('The configured Glean search schema is unsupported. Evidence remains unverified; no save was made.')
        evidence=[]
        for term in terms:
            arguments={'query':term}
            if '_user_goal' in properties:arguments['_user_goal']='Verify reusable business guidance for an operator correction.'
            result=self.rpc('tools/call',{'name':tool['name'],'arguments':arguments})
            if result.get('isError'):raise ValueError('Glean did not return verified evidence. No source save was made.')
            content=json.dumps(result,ensure_ascii=False)
            if len(content)>60000:raise ValueError('Knowledge evidence exceeds the bounded review size; refine the policy keywords.')
            evidence.append({'query':term,'tool':tool['name'],'read_only':True,'content':result})
        return evidence


def research(terms):
    return Client().search(terms)
