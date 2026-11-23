// Isolated visual checks. Never attach to working Chrome or the live service.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const started = performance.now();
const files = new Set(['index.html','theme.js','theme.css','sidebar.css','sidebar.js',
  'ticket-review.css','ticket-review.js','ticket-submit.css','ticket-submit.js',
  'ticket-note-submit.js','history-view.js','conversation-view.js','thread-rail.js','automatic-corrections.js']);
const mutations = [];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let raw=''; for await (const chunk of req) raw+=chunk;
    const payload=raw?JSON.parse(raw):{};
    // Existing startup lookups use POST even though they only read state.
    const lookup = (['/api/ticket-chats','/api/chat-history'].includes(path) && !Object.keys(payload).length)
      || (path === '/api/notes-chat' && payload.action === 'status');
    if (req.method !== 'GET' && !lookup) mutations.push({path,payload});
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',runs:[],preferences:{},ticket_history:[],
      tickets:[],notes_chat:{id:'synthetic-session',ready:true}}));
    return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const origin = `http://127.0.0.1:${server.address().port}`;
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);
  await page.waitForFunction(()=>typeof displayRunResult === 'function');
  const note = 'Property Address: N/A\n\nReason for Call: Synthetic appointment question.\n\nCustomer Concerns: Requested advisor assistance.\n\nSolution Offered: Escalation prepared for review.\n\nFollow Up Link: N/A';
  const slack = 'Synthetic escalation for review. Nothing sent or posted.';
  await page.evaluate(({note,slack})=>{
    chooseWorkspace('xa-quick-slack');
    displayRunResult({status:'partial',route:'xa-quick-slack',workflow_id:'synthetic-flow',
      result:'OpsHub note\n```\n'+note+'\n```\n\nSlack message\n```\n'+slack+'\n```\n\nDraft in #example-escalations — not sent. Connector restriction; OpsHub note remains pending.',
      workflow:{stage:'drafted',draft_id:'synthetic-draft',message:'After sending Slack manually, click Post it.'}},1);
    document.querySelector('#query').value = 'Synthetic unsent follow-up';
  },{note,slack});
  assert.equal(await page.locator('[data-card-type="opshub-note"] > pre').textContent(),note);
  assert.equal(await page.locator('[data-card-type="slack-message"] > pre').textContent(),slack);
  assert.equal(await page.locator('[data-workflow-blocker] .channel-chip').textContent(),'#example-escalations');
  assert.doesNotMatch(await page.locator('[data-workflow-blocker] pre').textContent(),/OpsHub note\n|Slack message\n|\n\n\n/,'Blocker does not repeat empty deliverable headings');
  assert.equal(await page.locator('[data-workflow-blocker] .channel-chip').evaluate(el=>el.tagName),'SPAN','Channel highlights are not invented links/actions');
  assert.equal(await page.locator('#workflow-buttons button').getByText('Post it',{exact:true}).count(),1);
  for (const theme of ['light','dark']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('#theme-toggle').click();
    const checked = await page.evaluate(()=>{
      const style=s=>getComputedStyle(document.querySelector(s));
      const lum=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>n/255)
        .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
      const pairs=[['.channel-chip','.channel-chip'],['[data-workflow-blocker] > strong','[data-workflow-blocker]'],
        ['[data-workflow-blocker] pre','[data-workflow-blocker]'],['#workflow-heading','#workflow-panel'],
        ['#workflow-question','#workflow-panel'],['[data-card-type="opshub-note"] h2','[data-card-type="opshub-note"] .copy-card-header'],
        ['[data-card-type="slack-message"] h2','[data-card-type="slack-message"] .copy-card-header']];
      return {backgrounds:['.workspace','[data-workflow-blocker]','[data-card-type="opshub-note"]','#workflow-panel']
        .map(s=>style(s).backgroundColor),contrast:pairs.map(([fg,bg])=>{
          const [hi,lo]=[lum(style(fg).color),lum(style(bg).backgroundColor)].sort((a,b)=>b-a);
          return {fg,ratio:(hi+.05)/(lo+.05)};
        })};
    });
    assert.equal(new Set(checked.backgrounds).size,4,`${theme}: workspace, warning, note and next step have distinct surfaces`);
    for (const {fg,ratio} of checked.contrast) assert.ok(ratio>=4.5,`${theme}: ${fg} contrast ${ratio.toFixed(2)}:1`);
    for (const width of [1440,780,390,320]) {
      await page.setViewportSize({width,height:1000});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${theme}: no overflow at ${width}px`);
      assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent follow-up');
      if (process.env.HIERARCHY_SCREENSHOT && width===1440) {
        await page.screenshot({path:process.env.HIERARCHY_SCREENSHOT.replace('.png',`-${theme}.png`)});
      }
    }
  }
  await page.evaluate(()=>{
    const body=document.querySelector('[data-workflow-blocker] pre');
    const source='Review #'+ 'a'.repeat(79) +' and #second-channel. <img src=x onerror=alert(1)> https://example.invalid/#not-a-channel';
    body.textContent=source;
    highlightChannelNames(body);
    if(body.textContent!==source) throw new Error('Highlight changed source text');
    highlightChannelNames(body);
    if(body.textContent!==source) throw new Error('Repeated highlight changed source text');
  });
  assert.equal(await page.locator('[data-workflow-blocker] .channel-chip').count(),2);
  assert.equal(await page.locator('[data-workflow-blocker] img').count(),0,'Untrusted output remains literal text');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Long channel wraps on mobile');
  assert.deepEqual(errors,[]);
  assert.deepEqual(mutations,[],'Rendering and resizing cannot send, post or save');
  console.log(`PASS: distinct light/dark surfaces, channel highlight, 4.5:1 contrast, exact draft text, mobile wrapping, unsent follow-up preservation and zero mutations (${((performance.now()-started)/1000).toFixed(1)}s, isolated headless fixture).`);
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
