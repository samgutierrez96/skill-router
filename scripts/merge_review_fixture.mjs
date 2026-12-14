// Isolated, synthetic Router preview. No application import, persisted state,
// credentials, model or external connector. All mutations fail closed.
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export const current='5123456', related='5123457';
export const draft=(note,appendix='')=>'```\nHi Alex,\n\nWe are unable to move forward with an offer at this time.\n```\n\n```\n'+note+'\n```'+(appendix?'\n\n'+appendix:'');
export const missedDraft=draft('Customer asks about the offer decision. Their related request for updated-photo instructions remains unanswered at https://opendoor.zendesk.com/agent/tickets/'+related+' and is not resolved by this reply.');

export async function createMergeReviewFixture(){
  const now=Date.now()/1000;
  const chat=(id,text,subject)=>({ticket_id:id,has_session:true,context_version:'a'.repeat(20),
    instruction_mode:'project-native-v1',updated:now,running:false,
    inbox_summary:{subject,status:'open',created_at:id===current?'2026-12-02T12:00:00Z':'2026-12-01T12:00:00Z'},
    turns:[{role:'user',text:'Review this synthetic support request.',at:now-10},
      {role:'assistant',status:'finished',text,at:now,request_id:'fixture-'+id}]});
  const chats=[chat(current,missedDraft,'Synthetic offer follow-up · related photos request'),
    chat(related,draft('Updated-photo question remains pending.'),'Synthetic updated-photo instructions'),
    chat('5123458',draft('The resolved conversation is documented.','Possible ticket merge: #5123458 → #5123459. Same verified requester, property and continuing support case. Exact-direction approval is required. No merge was performed.'),'Synthetic confirmed split conversation'),
    chat('5123460',draft('No related issue. No merge needed.'),'Synthetic unrelated conversation')];
  const calls=[],blocked=[];
  const server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    if(path.startsWith('/api/')){
      let raw='';for await(const chunk of req)raw+=chunk;
      const payload=raw?JSON.parse(raw):{};calls.push({path,payload});
      let data={status:'finished'};
      const reply=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
      if(path==='/api/runtime')Object.assign(data,{zendesk_project_native:true,zendesk_merge_followup:true,zendesk_merge_review:3});
      else if(path==='/api/notes-chat'&&(!payload.action||payload.action==='status'))data.notes_chat={id:'synthetic',ready:true};
      else if(path==='/api/chat-history'&&!payload.action)Object.assign(data,{runs:[],preferences:{},ticket_history:chats});
      else if(path==='/api/ticket-chats'&&(!payload.action||payload.action==='list'))Object.assign(data,{tickets:chats,ticket_chat:chats.find(chat=>chat.ticket_id===payload.ticket_id)});
      else if(path==='/api/zendesk-status')data.tickets=(payload.ticket_ids||[]).map(ticket_id=>({ticket_id,status:'open',label:'Open',ownership:'yours',available:true}));
      else if(path==='/api/zendesk-review'&&payload.action==='discover')Object.assign(data,{tickets:[],saved_tickets:chats,has_more:false});
      else if(path==='/api/zendesk-review'&&payload.action==='activity')data.tickets=[];
      else if(path==='/api/zendesk-review'&&payload.action==='related-threads')Object.assign(data,{
        read_only:true,ticket_id:payload.ticket_id,requester_id:42,requester_email:'',requester_phone:'',
        related_ticket_ids:payload.related_ticket_ids,unavailable:[],
        tickets:payload.related_ticket_ids.map(ticket_id=>({ticket_id,status:'closed',read_only:true,
          requester_id:42,requester_name:'Alex Example',customer_author_ids:[42],comments:[]}))});
      else if(path==='/api/zendesk-review'&&payload.action==='read')data.ticket={ticket_id:payload.ticket_id,status:'open',channel:'email',
        requester_id:42,requester_name:'Alex Example',ownership:'yours',draft_allowed:true,checked_at:Date.now(),
        latest_customer_message:{id:101,author_id:42,body:'Synthetic customer message: could you explain the offer decision?',created_at:new Date().toISOString()}};
      else if(path==='/api/zendesk-submit'&&payload.action==='receipts')Object.assign(data,{ticket_id:payload.ticket_id,actions:[]});
      else if(path==='/api/zendesk-submit'&&payload.action==='options')Object.assign(data,{ticket_id:payload.ticket_id,values:{},system_values:{status:'open'},saved_actions:[],context:{ticket_status:'open',email:{allowed:false,reason:'Isolated demo: live submissions are disabled.'},schema:{fields:[],conditions:[],statuses:[]}}});
      else if(path==='/api/zendesk-merge'&&payload.action==='preview'){
        const {action,flow_version,draft,prefer_newer,...selection}=payload;
        Object.assign(data,{state:'ready',approval_id:'b'.repeat(32),selection,expires_at:Date.now()/1000+600,
          message:'Synthetic comparison only. No real tickets are connected; merge submission is disabled.',
          preview:{errors:[],source:{id:selection.source_ticket_id,status:'open',requester_id:42,subject:'Synthetic source conversation'},
            target:{id:selection.target_ticket_id,status:'open',requester_id:42,subject:'Synthetic continuing conversation'},
            conversation:{source:{coverage:'Synthetic example only.',comments:[{public:true,body:'Why can we no longer proceed with the offer?'}]},
              target:{coverage:'Synthetic example only.',comments:[{public:true,body:'How do I provide updated photos for this same offer review?'}]}}}});
      }else if(path==='/api/zendesk-merge'&&payload.action==='gate')data.gate=null;
      else{blocked.push({path,payload});reply({status:'error',message:'Isolated demo: generation, saves and all customer actions are disabled.'},409);return;}
      reply(data);return;
    }
    const name=path==='/'?'index.html':path.slice(1);
    if(!/^(?:index\.html|[a-z][a-z-]*\.(?:js|css))$/.test(name)){res.writeHead(404);res.end();return;}
    try{
      let body=await readFile(new URL('../'+name,import.meta.url));
      if(name==='index.html')body=body.toString().replace('<title>Skill Router</title>','<title>Skill Router · Isolated merge review demo</title>')
        .replace('</head>','<style>main.app-shell{height:calc(100dvh - 24px);margin-top:24px}</style></head>')
        .replace('<main ', '<div role="note" style="position:fixed;top:0;left:0;right:0;height:24px;box-sizing:border-box;z-index:9999;background:#0040E6;color:white;text-align:center;font:12px/24px sans-serif;pointer-events:none">ISOLATED MERGE REVIEW DEMO · Synthetic tickets · No live actions</div><main ');
      res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(body);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server,chats,calls,blocked,origin:`http://127.0.0.1:${server.address().port}`};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const fixture=await createMergeReviewFixture();console.log(fixture.origin);
}
