// Actual app UI with fictional tickets and a fixture-only HTTP server.
// No real records, model calls, customer sends/posts or production endpoints.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const requests=[],errors=[];let outcome='confirmed',last=null,saved=[],liveStatus='open',failOptions=false;
const longNote=Array.from({length:65},(_,i)=>`Fictional note detail ${i+1}: preserve the full review text while actions stay reachable.`).join('\n');
const context=id=>({subject:'Fictional appointment question',ticket_status:liveStatus,incoming_id:20,actor:{name:'Test Agent'},
  email:{allowed:true,to:[{email:'alex.example@example.com'}],cc:[],followers:[]},
  schema:{form_name:'Fictional support form',conditions:[],statuses:[{id:700,agent_label:'Solved',status_category:'solved',active:true}],
    fields:Array.from({length:12},(_,i)=>({id:100+i,title:i?'Fictional field '+i:'Disposition contact',editable:true,
      type:'tagger',required:false,options:[{value:'agent',name:'Agent'},{value:'seller',name:'Seller'}]}))}});
const files=new Set(['index.html','sidebar.js','sidebar.css','theme.js','theme.css','history-view.js','conversation-view.js','thread-rail.js',
  'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css','ticket-note-submit.js','automatic-corrections.js']);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.startsWith('/api/')){
    let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};requests.push({path,body});
    let data={status:'finished'};
    if(path==='/api/zendesk-submit'){
      if(body.action==='options'){
        if(failOptions){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Fictional form unavailable'}));return;}
        data={...data,ticket_id:body.ticket_id,context:context(body.ticket_id),values:{},system_values:{status:'open'},saved_actions:saved};
      }else if(body.action==='prepare'){
        data=last={...data,state:'ready',ticket_id:body.ticket_id,approval_id:'fictional-approval',context:context(body.ticket_id),
          mode:body.selection.mode,body:body.selection.body,selection:body.selection,expires_at:Date.now()/1000+300,
          status_change_requested:body.selection.status!=='unchanged',plan:{status:body.selection.status,review_fields:[]}};
      }else if(body.action==='submit')data={...last,state:outcome};
      else if(body.action==='verify')data={...last,state:'confirmed'};
      else data={...data,actions:saved};
    }else if(path==='/api/zendesk-status')data={...data,tickets:body.ticket_ids.map(ticket_id=>({ticket_id,status:liveStatus,label:liveStatus,available:true}))};
    else if(path==='/api/runtime')data={...data,zendesk_project_native:true,xa_notes_project_native:true};
    else if(path==='/api/notes-chat')data={...data,notes_chat:{id:'fictional',ready:true}};
    else if(path==='/api/chat-history')data={...data,runs:[],preferences:{},ticket_history:[]};
    else if(path==='/api/ticket-chats')data={...data,tickets:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  const file=path==='/'?'index.html':path.slice(1);
  if(!files.has(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const count=action=>requests.filter(r=>r.path==='/api/zendesk-submit'&&r.body.action===action).length;
  const render=async(id='5123456')=>{
    await page.evaluate(({id,longNote})=>{
      clearForm();activeTicket=id;workflowMode.value='zendesk';selectedXaRoute=null;syncXaTools();
      output.className='output visible';renderOutput('```\nNo customer reply needed.\n```\n\n```\n'+longNote+'\n```','zendesk');
    },{id,longNote});
    await page.waitForFunction(()=>/^(Ticket details loaded|Outcome uncertain|Could not load ticket details)/.test(document.querySelector('[data-submit-status]')?.textContent||'')&&!document.querySelector('[data-submit-load]').disabled);
  };
  const visible=selector=>page.locator(selector).evaluate(el=>{
    const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight
      &&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
  await render();
  assert.equal(await page.locator('.copy-card .ticket-submit-panel').count(),0);
  assert.equal(await page.locator('.composer-area > .ticket-submit-panel').count(),1);
  assert.equal(await page.locator('#ticket-disposition').evaluate(el=>el.open),false);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true,'Missing form values still block review');
  assert.equal(await page.locator('[data-submit-complete]').count(),0,'No redundant required-fields shortcut in the dock');
  assert.match(await page.locator('[data-submit-review-hint]').textContent(),/Disposition contact/);
  const initialOptions=count('options');
  for(const theme of ['light','dark'])for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    if(process.env.TICKET_DOCK_SCREENSHOT)await page.screenshot({path:process.env.TICKET_DOCK_SCREENSHOT.replace('.png',`-before-${theme}-${width}.png`)});
    for(const p of [0,.5,1]){
      await page.locator('.conversation-body').evaluate((el,p)=>el.scrollTop=(el.scrollHeight-el.clientHeight)*p,p);
      assert(await visible('[data-ticket-disposition]'),`${theme} ${width}×${height}: disposition is reachable`);
      assert(await visible('[data-submit-prepare]'),'Review does not require scrolling');assert(await visible('#query'),'Composer remains visible');
    }
    assert(await page.locator('.conversation-body').evaluate(el=>el.clientHeight>80),`${theme} ${width}×${height}: Dock leaves reading room`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.locator('[data-ticket-disposition]').click();
    assert.equal(await page.locator('[data-submit-complete]').count(),0,'Disposition uses the same single review action without a required-fields shortcut');
    assert(await visible('[data-disposition-close]'));
    assert(await visible('[data-submit-prepare]'),'Same review control is pinned in form footer');
    assert.equal(await page.locator('[data-submit-prepare]').count(),1,'No duplicate review path');
    assert.equal(await page.locator('.ticket-disposition-scroll').evaluate(el=>el.scrollHeight>el.clientHeight),true,'Long form genuinely scrolls');
    await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');
    await page.getByLabel('Ticket status',{exact:true}).selectOption('700');
    assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
    await page.locator('.ticket-disposition-scroll').evaluate(el=>el.scrollTop=el.scrollHeight);
    assert(await visible('[data-submit-prepare]'),'Form scrolling never displaces Review');
    if(process.env.TICKET_DOCK_SCREENSHOT&&width===1463)await page.screenshot({path:process.env.TICKET_DOCK_SCREENSHOT.replace('.png',`-form-${theme}.png`)});
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#ticket-disposition').open);
    assert(await visible('[data-submit-prepare]'),'Review returns to the dock');
    assert.equal(await page.getByLabel('Disposition contact',{exact:true}).inputValue(),'agent','Closing retains form edits');
    assert.equal(await page.locator('[data-submit-prepare]').isEnabled(),true);
    if(process.env.TICKET_DOCK_SCREENSHOT&&(width===1463||width===390)){
      await page.locator('.conversation-body').evaluate(el=>el.scrollTop=0);
      await page.screenshot({path:process.env.TICKET_DOCK_SCREENSHOT.replace('.png',`-${theme}-${width}.png`)});
    }
  }
  assert.equal(count('options'),initialOptions,'Opening and closing never reloads/resets the form');
  assert.equal(count('prepare'),0);assert.equal(count('submit'),0);
  await page.setViewportSize({width:1463,height:697});
  await page.locator('#query').fill('Keep this unsent follow-up');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  assert.equal(await page.locator('#ticket-disposition').evaluate(el=>el.open),false,'Only one modal is open');
  assert.equal(await page.locator('.ticket-submit-modal-message pre').textContent(),longNote);
  await page.getByRole('button',{name:'Back to edit',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#ticket-disposition').open);
  assert.equal(await page.getByLabel('Ticket status',{exact:true}).inputValue(),'700');
  assert.equal(await page.locator('#query').inputValue(),'Keep this unsent follow-up');
  await page.getByLabel('Ticket status',{exact:true}).selectOption('unchanged');
  await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.matches('[data-submit-prepare]'));
  const stalePrepare=await page.locator('[data-submit-prepare]').elementHandle();
  const staleDisposition=await page.locator('[data-ticket-disposition]').elementHandle();
  await render('5123457');const before=count('prepare');
  await stalePrepare.evaluate(el=>el.click());await staleDisposition.evaluate(el=>el.click());
  assert.equal(count('prepare'),before);assert.equal(await page.locator('#ticket-disposition').evaluate(el=>el.open),false,'Detached controls cannot act on a new ticket');
  await page.locator('[data-ticket-disposition]').click();await page.getByLabel('Disposition contact',{exact:true}).selectOption('agent');
  await page.locator('[data-disposition-close]').click();
  outcome='unconfirmed';await page.locator('[data-submit-prepare]').click();await page.locator('[data-submit-approve]').click();
  await page.locator('[data-ticket-verify]').waitFor();
  assert.match(await page.locator('[data-submit-status]').textContent(),/uncertain/);
  assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  assert(await visible('[data-ticket-verify]'),'Verification stays visible without opening disposition');
  const attempts=count('submit');await page.locator('[data-ticket-verify]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.includes('Internal note confirmed'));
  assert.equal(count('submit'),attempts,'Read-only verification never resubmits');
  saved=[{...last,state:'unconfirmed'}];await render('5123457');
  assert.equal(await page.locator('#ticket-disposition').evaluate(el=>el.open),false);
  assert(await visible('[data-ticket-verify]'),'Reopened uncertain attempt stays visibly blocked');
  assert.match(await page.locator('[data-submit-status]').textContent(),/uncertain/);
  saved=[{...last,state:'unconfirmed'}];await render('5123458');
  // This row belongs to the prior ticket, so it cannot lock a new one.
  assert.equal(await page.locator('[data-ticket-verify]').isVisible(),false);
  saved=[];
  liveStatus='solved';await page.evaluate(()=>ticketStatusTracker.refresh([activeTicket],true));
  await page.locator('.ticket-submit-completed').waitFor();
  for(const [width,height] of [[1463,697],[900,720],[640,500],[390,640]]){
    await page.setViewportSize({width,height});
    assert(await visible('[data-next-open]'),'Completed next action remains in the fixed dock');
    assert(await visible('#query'));assert.equal(await page.locator('[data-submit-prepare]').isVisible(),false);
  }
  liveStatus='open';failOptions=true;await render('5123459');
  assert.match(await page.locator('.ticket-submit-dock [data-submit-status]').textContent(),/Could not load ticket details/);
  assert.equal(await page.locator('[data-submit-prepare]').isDisabled(),true);
  await page.locator('[data-ticket-disposition]').click();failOptions=false;
  await page.locator('[data-submit-load]').click();
  await page.waitForFunction(()=>document.querySelector('[data-submit-status]').textContent.startsWith('Ticket details loaded'));
  await page.locator('[data-disposition-close]').click();
  assert.equal(count('submit'),attempts,'Status reads and option recovery never send');
  await page.evaluate(()=>{document.querySelector('#output').replaceChildren();});
  await page.waitForFunction(()=>!document.querySelector('.ticket-submit-dock'));
  assert.equal(await page.locator('#ticket-disposition').count(),0,'Replacing the output removes the old form and dock');
  assert.equal(requests.filter(r=>r.path==='/api/run').length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: docked review/disposition, one retained form/button, long content, light/dark, four sizes, exact review/back, focus, stale controls, uncertainty verification and output cleanup; synthetic HTTP only.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
