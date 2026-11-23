// Real browser theme/contrast checks, served only with synthetic API responses.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const files = new Set(['index.html','theme.js','theme.css','sidebar.css','sidebar.js',
  'ticket-review.css','ticket-review.js','ticket-submit.css','ticket-submit.js',
  'ticket-note-submit.js','history-view.js','conversation-view.js','thread-rail.js']);
const runs = [];
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    if (path === '/api/run') runs.push(path);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({status:'finished', runs:[], preferences:{}, ticket_history:[],
      tickets:[], notes_chat:{id:'fixture',ready:true}}));
    return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(file)) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL(file, root)));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({headless:true});
try {
  const context = await browser.newContext({colorScheme:'light', viewport:{width:1440,height:1000}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.address().port}/`;
  await page.goto(url);
  const theme = () => page.getAttribute('html', 'data-theme');
  const toggle = page.getByRole('button', {name:'Dark mode', exact:true});
  assert.equal(await theme(), 'light', 'Fresh page follows the OS');
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await toggle.click();
  assert.equal(await theme(), 'light');
  await page.reload();
  assert.equal(await theme(), 'light', 'Explicit light choice persists over a dark OS');
  await page.locator('#query').fill('Synthetic unsent draft');
  await toggle.focus();
  await page.keyboard.press('Space');
  assert.equal(await theme(), 'dark', 'Keyboard toggling works');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.equal(await toggle.getAttribute('title'), 'Switch to light mode');
  assert.equal(await page.locator('#query').inputValue(), 'Synthetic unsent draft');
  await page.emulateMedia({colorScheme:'light'});
  assert.equal(await theme(), 'dark', 'OS changes cannot override an explicit choice');
  await page.reload();
  assert.equal(await theme(), 'dark', 'Dark choice persists across reloads');
  const other = await context.newPage();
  await other.goto(url);
  assert.equal(await other.getAttribute('html','data-theme'), 'dark', 'New tabs share the preference');
  await other.locator('#theme-toggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await toggle.click();
  await other.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await other.close();

  await page.evaluate(() => {
    document.querySelector('#workspace-empty').hidden = true;
    renderOutput('```\nHi Alex, this is a synthetic reply for review. Nothing has been sent.\n```\n\n```\nSynthetic internal note.\n```', 'zendesk');
    document.querySelector('#output').classList.add('visible');
    const fixture = document.createElement('section');
    fixture.id = 'theme-fixture';
    fixture.innerHTML = '<div class="ticket-review-identity"><h3 class="ticket-review-subject">Synthetic ticket</h3><p class="ticket-review-help">Review details</p></div><div class="private-note-panel"><pre>Synthetic note</pre></div><div class="ticket-submit-panel"><h3>Review submission</h3><label>Status<select><option>Pending</option></select></label><p class="ticket-submit-hint">Nothing will be posted</p></div><div class="correction-panel"><select><option>Synthetic correction</option></select></div><div class="output error">Synthetic warning</div>';
    document.querySelector('.conversation-body').append(fixture);
  });
  const pairs = [
    ['#workspace-title','.workspace-header'],['.sidebar-footer','.sidebar'],
    ['.copy-card pre','.copy-card'],['.copy-card-header h2','.copy-card-header'],
    ['#query','.search'],['.hint','.workspace'],['#theme-toggle','#theme-toggle'],
    ['.ticket-review-subject','.ticket-review-identity'],
    ['.ticket-review-help','.ticket-review-identity'],['.private-note-panel pre','.private-note-panel pre'],
    ['.ticket-submit-hint','.ticket-submit-panel'],['.ticket-submit-panel h3','.ticket-submit-panel'],
    ['.ticket-submit-panel select','.ticket-submit-panel select'],
    ['.correction-panel select','.correction-panel select'],['.output.error','.output.error'],
  ];
  async function checkContrast() {
    return page.evaluate(pairs => {
      const style = selector => getComputedStyle(document.querySelector(selector));
      const lum = rgb => rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(n => {
        const v=n/255; return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
      }).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
      return pairs.map(([text,bg]) => {
        const values = [lum(style(text).color),lum(style(bg).backgroundColor)].sort((a,b)=>b-a);
        return {text,ratio:(values[0]+.05)/(values[1]+.05)};
      });
    }, pairs);
  }
  for (const selected of ['dark','light']) {
    if (await theme() !== selected) await toggle.click();
    for (const item of await checkContrast()) assert.ok(item.ratio >= 4.5, `${selected}: ${item.text} contrast ${item.ratio.toFixed(2)}:1`);
    await page.locator('#composer-guide-open').click();
    const dialog = await page.locator('#composer-guide').evaluate(el => {
      const s=getComputedStyle(el); return {bg:s.backgroundColor,color:s.color};
    });
    assert.notEqual(dialog.bg, dialog.color, 'Dialog text and surface are distinct');
    if (selected === 'dark') assert.equal(dialog.bg, 'rgb(40, 39, 38)', 'Dialogs use dark surfaces');
    await page.locator('#composer-guide-close').click();
    for (const width of [1440,780,390,320]) {
      await page.setViewportSize({width,height:900});
      await toggle.click(); await toggle.click();
      assert.equal(await theme(), selected);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `No ${selected} overflow at ${width}px`);
      if (process.env.THEME_SCREENSHOT && [1440,390].includes(width)) {
        await page.locator('#theme-fixture').evaluate(el => el.hidden=true);
        await page.screenshot({path:process.env.THEME_SCREENSHOT.replace('.png',`-${selected}-${width}.png`)});
        await page.locator('#theme-fixture').evaluate(el => el.hidden=false);
      }
    }
  }
  assert.deepEqual(errors, [], 'No browser errors');
  await context.close();

  const blocked = await browser.newContext({colorScheme:'dark'});
  await blocked.addInitScript(() => {
    const original=Storage.prototype.getItem;
    Storage.prototype.getItem=function(key) {
      if(key==='skill-router-theme') throw new DOMException('Storage disabled','SecurityError');
      return original.call(this,key);
    };
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if(key==='skill-router-theme') throw new DOMException('Storage disabled','SecurityError');
      return set.call(this,key,value);
    };
  });
  const privatePage = await blocked.newPage();
  await privatePage.goto(url);
  assert.equal(await privatePage.getAttribute('html','data-theme'), 'dark');
  await privatePage.locator('#theme-toggle').click();
  assert.equal(await privatePage.getAttribute('html','data-theme'), 'light', 'Works even if preference storage is unavailable');
  await blocked.close();
  assert.deepEqual(runs, [], 'Changing themes never starts a workflow');
  console.log('PASS: OS theme, keyboard toggle, saved choice, cross-tab sync, blocked storage, draft preservation, light/dark contrast, dialogs and desktop/mobile layouts. Synthetic fixtures only.');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
