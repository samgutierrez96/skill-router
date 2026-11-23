// Isolated synthetic UI only; never uses the operator's browser or real APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const files = new Set(['index.html','theme.js','theme.css','sidebar.js','sidebar.css',
  'ticket-review.css','ticket-review.js','ticket-submit.css','ticket-submit.js',
  'ticket-note-submit.js','history-view.js','conversation-view.js','thread-rail.js']);
const actions = [];
let connection = {state:'expired',browser_verified:false,message:'Synthetic expired worker connection. Refreshing this page alone is not a fix.'};
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    if (['/api/run','/api/execute'].includes(path)) actions.push(path);
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({status:'finished',runs:[],preferences:{},ticket_history:[],
      tickets:[],notes_chat:{id:'synthetic',ready:true},native_browser_connection:connection}));
    return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(new URL('../'+file,import.meta.url)));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const notice = page.locator('#native-connection-notice');
  await notice.waitFor({state:'visible'});
  assert.match(await notice.textContent(),/expired worker connection/);
  assert.match(await notice.textContent(),/Connector-only workflows remain available/);
  assert.doesNotMatch(await notice.textContent(),/Agent 360 stays disabled/);
  await page.locator('#query').fill('Synthetic unsent draft');
  connection = {state:'work_settings',browser_verified:false,message:'Synthetic worker browser access is disabled in Work settings.'};
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(()=>document.querySelector('#native-connection-message').textContent.includes('Work settings'));
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent draft');
  connection = {state:'unverified',browser_verified:false,message:''};
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await notice.waitFor({state:'hidden'});
  connection = {state:'agent360_configured',browser_verified:false,agent360_fallback:true,message:''};
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(()=>document.querySelector('#native-connection-message').textContent==='');
  assert.equal(await notice.isVisible(),false,'Re-enabled Agent 360 must not retain an obsolete native-browser blocker');
  assert.equal(await page.locator('#query').inputValue(),'Synthetic unsent draft');
  assert.deepEqual(actions,[],'Health refresh must not start a workflow, model turn, or customer action');
  assert.deepEqual(errors,[]);
  console.log('PASS: expired/denied worker notices, unverified channel state, unsent draft preservation, no workflow replay.');
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
