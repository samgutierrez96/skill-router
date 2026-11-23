// Real browser checks against synthetic history and a fixture-only HTTP server.
// Run with Playwright available through node_modules or NODE_PATH.
import assert from 'node:assert/strict';
import {createServer} from './browser_fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const now = Date.now();
const runs = Array.from({length:24}, (_, i) => ({
  id:`fixture-${i}`, route:i % 2 ? 'xa-notes' : 'auto', state:'finished',
  query:`Example conversation marker${i} at ${i + 10} Example Lane, phone 202-555-0123`,
  data:{status:'finished', result:`Synthetic saved response ${i}.`, route:i % 2 ? 'xa-notes' : 'auto'},
  createdAt:now-i*60000, updatedAt:now-i*60000, seenAt:now,
}));
const mutations = [];
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};
    if (payload.action && !['status','mark_read'].includes(payload.action)
        && !(path === '/api/zendesk-review' && payload.action === 'discover')) mutations.push({path,payload});
    if (path === '/api/run') mutations.push({path,payload});
    const data = path === '/api/chat-history' ? {runs, preferences:{}, ticket_history:[]}
      : path === '/api/notes-chat' ? {notes_chat:{id:'fixture-chat',ready:true}}
      : {tickets:[], zendesk_project_native:true};
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({status:'finished', ...data}));
    return;
  }
  const files = Object.fromEntries(['history-view.js','sidebar.js','sidebar.css','theme.js','theme.css',
    'ticket-review.js','ticket-review.css','ticket-submit.js','ticket-submit.css',
    'ticket-note-submit.js','conversation-view.js','thread-rail.js'].map(file => ['/'+file, file]));
  files['/'] = 'index.html';
  if (!files[path]) {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL(files[path], root)));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = [];
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const media = original(query);
      const add = media.addEventListener.bind(media);
      media.addEventListener = (type, callback, options) => {
        if (type === 'change') window.addEventListener('sidebar-test-resize', () => callback({matches:media.matches, media:query}));
        return add(type, callback, options);
      };
      return media;
    };
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.querySelectorAll('.conversation-row').length === 24);
  const mode = () => page.getAttribute('html', 'data-navigation');
  const layout = async () => {await page.waitForFunction(()=>!document.querySelector('main.app-shell').getAnimations().some(animation=>animation.playState==='running'));return page.evaluate(() => {
    const q = document.querySelector('#query').getBoundingClientRect();
    const s = document.querySelector('#submit').getBoundingClientRect();
    const w = document.querySelector('.workspace').getBoundingClientRect();
    return {width:innerWidth, height:innerHeight, queryTop:q.top, queryBottom:q.bottom,
      submitBottom:s.bottom, workspaceLeft:w.left, overflow:document.documentElement.scrollWidth > innerWidth};
  });};
  assert.equal(await mode(), 'expanded');
  assert.equal((await layout()).workspaceLeft, 260);
  await page.evaluate(() => window.SidebarNavigation.dismiss());
  assert.equal(await mode(), 'expanded', 'Selecting a ticket keeps wide history visible');
  assert.equal(await page.evaluate(() => localStorage.getItem('skill-router-sidebar-collapsed')), null, 'Automatic dismissal does not write a desktop preference');
  await page.locator('#query').fill('Unsent synthetic draft');
  const handle = page.locator('#sidebar-resizer');
  const sidebarWidth = async () => {await page.waitForFunction(()=>!document.querySelector('main.app-shell').getAnimations().some(animation=>animation.playState==='running'));return page.locator('#workspace-sidebar').evaluate(el=>el.getBoundingClientRect().width);};
  async function dragSidebar(delta, finish = true) {
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + delta, box.y + 200, {steps:8});
    if (finish) await page.mouse.up();
  }
  await dragSidebar(100);
  assert.equal(await sidebarWidth(), 360, 'Dragging the edge widens the sidebar');
  assert.equal((await layout()).workspaceLeft, 360, 'Workspace follows the resized edge');
  assert.equal(await handle.getAttribute('aria-valuenow'), '360');
  assert.equal(await page.evaluate(() => localStorage.getItem('skill-router-sidebar-width')), '360');
  assert.equal(await page.locator('#query').inputValue(), 'Unsent synthetic draft');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.navigation === 'expanded');
  assert.equal(await sidebarWidth(), 360, 'Width survives reload');
  await page.locator('#query').fill('Unsent synthetic draft');
  await page.locator('#sidebar-toggle').click();
  assert.equal(await handle.isVisible(), false, 'Rail has no resize handle');
  // Collapsing animates the column instead of swapping panels with display, so
  // both panels stay in flow and only the icon rail is offered.
  const panel = selector => page.locator(selector).evaluate(el => {
    const css = getComputedStyle(el);
    return {display:css.display, visibility:css.visibility, opacity:Number(css.opacity)};
  });
  // Wait for the animation to settle rather than reading a frame mid-fade.
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#workspace-sidebar')).opacity) === 0);
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.sidebar-rail')).opacity) === 1);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('main.app-shell')).gridTemplateColumns.startsWith('60px '));
  assert.deepEqual(await panel('#workspace-sidebar'), {display:'flex', visibility:'visible', opacity:0}, 'The collapsed panel clips out rather than vanishing');
  assert.deepEqual(await panel('.sidebar-rail'), {display:'flex', visibility:'visible', opacity:1}, 'The icon rail takes over the narrowed column');
  const shell = () => page.evaluate(() => {
    const css = getComputedStyle(document.querySelector('main.app-shell'));
    return {columns:css.gridTemplateColumns, transition:css.transitionProperty, duration:css.transitionDuration};
  });
  const collapsed = await shell();
  assert.equal(collapsed.columns.startsWith('60px '), true, 'The collapsed column is only wide enough for the icon rail');
  assert.equal(collapsed.transition, 'grid-template-columns', 'The column animates between the two widths');
  assert.equal(collapsed.duration, '0.2s');
  await page.locator('#rail-toggle').click();
  assert.equal(await sidebarWidth(), 360, 'Width survives collapse and expansion');
  await dragSidebar(1500);
  assert.equal(await sidebarWidth(), 480, 'Dragging beyond the viewport stays capped');
  assert.equal((await layout()).overflow, false);
  await dragSidebar(-1000);
  assert.equal(await sidebarWidth(), 220, 'Dragging left respects the minimum');
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await sidebarWidth(), 230);
  await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await sidebarWidth(), 280);
  await page.keyboard.press('End');
  assert.equal(await sidebarWidth(), 480);
  await page.keyboard.press('Home');
  assert.equal(await sidebarWidth(), 220);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await sidebarWidth(), 220, 'Keyboard resizing respects limits');
  await handle.dblclick();
  assert.equal(await sidebarWidth(), 260, 'Double-click resets the default width');
  await dragSidebar(80, false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await sidebarWidth(), 260, 'Escape cancels an unfinished drag');
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sidebar-resizing')), false);
  await dragSidebar(60, false);
  await handle.dispatchEvent('pointercancel', {pointerId:1});
  await page.mouse.up();
  assert.equal(await sidebarWidth(), 260, 'Pointer cancellation restores the saved width');
  await dragSidebar(60, false);
  await page.setViewportSize({width:980,height:800});
  await page.mouse.up();
  await page.waitForFunction(() => document.documentElement.dataset.navigation === 'rail');
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sidebar-resizing')), false);
  await page.setViewportSize({width:1440,height:900});
  await page.waitForFunction(() => document.documentElement.dataset.navigation === 'expanded');
  assert.equal(await sidebarWidth(), 260, 'Breakpoint change cancels dragging without saving a partial width');
  for (const modifier of ['Meta', 'Control']) {
    await page.locator('#query').focus();
    await page.keyboard.press(`${modifier}+b`);
    assert.equal(await mode(), 'rail', `${modifier}+B collapses wide sidebar while typing`);
    await page.keyboard.press(`${modifier}+b`);
    assert.equal(await mode(), 'expanded', `${modifier}+B expands wide sidebar`);
    assert.equal(await page.locator('#query').inputValue(), 'Unsent synthetic draft');
  }
  await page.keyboard.down('Meta');
  await page.keyboard.down('b');
  assert.equal(await mode(), 'rail');
  await page.keyboard.down('b');
  assert.equal(await mode(), 'rail', 'Key repeat must not toggle again');
  await page.keyboard.up('b');
  await page.keyboard.up('Meta');
  await page.keyboard.press('Meta+b');
  await page.locator('#sidebar-toggle').click();
  assert.equal(await mode(), 'rail');
  await page.evaluate(() => window.SidebarNavigation.dismiss());
  assert.equal(await mode(), 'rail', 'Automatic dismissal respects manual collapse');
  assert.equal(await page.evaluate(() => localStorage.getItem('skill-router-sidebar-collapsed')), 'true');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.navigation === 'rail');
  assert.equal(await page.locator('#workspace-sidebar').evaluate(el => el.inert), true);
  await page.locator('#rail-toggle').click();
  assert.equal(await mode(), 'expanded');
  await page.locator('#history-filters').selectOption('notes');
  assert.equal(await page.locator('.conversation-row').count(), 12);
  await page.locator('#history-filters').selectOption('all');
  await page.locator('#request-list').evaluate(el => el.scrollTop = 300);
  const scroll = await page.locator('#request-list').evaluate(el => el.scrollTop);
  await page.evaluate(() => renderRequestActivity(true));
  assert.equal(await page.locator('#request-list').evaluate(el => el.scrollTop), scroll);
  await page.locator('#query').fill('Keep this draft through resizing');

  for (const [width,height] of [[980,800],[780,650],[640,720],[390,640],[600,480]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(() => document.documentElement.dataset.navigation === 'rail');
    assert.equal(await mode(), 'rail');
    const bounds = await layout();
    assert.equal(bounds.overflow, false, `No horizontal overflow at ${width}×${height}`);
    assert.ok(bounds.queryTop > 0 && bounds.queryBottom <= height && bounds.submitBottom <= height,
      `Composer and Run are visible at ${width}×${height}: ${JSON.stringify(bounds)}`);
    assert.equal(bounds.workspaceLeft, width <= 640 ? 0 : 60);
    if (process.env.SIDEBAR_SCREENSHOT) await page.screenshot({path:process.env.SIDEBAR_SCREENSHOT.replace('.png', `-${width}.png`)});
    assert.equal(await page.locator('#query').inputValue(), 'Keep this draft through resizing');
    for (const modifier of ['Meta', 'Control']) {
      await page.locator('#query').focus();
      await page.keyboard.press(`${modifier}+b`);
      assert.equal(await mode(), 'drawer', `${modifier}+B opens compact history`);
      assert.equal(await handle.isVisible(), false, 'Compact drawer is not draggable');
      // Reproduce a compact media notification delivered after the shortcut.
      await page.evaluate(() => window.dispatchEvent(new Event('sidebar-test-resize')));
      assert.equal(await mode(), 'drawer', 'A delayed compact media event preserves the open drawer');
      await page.keyboard.press(`${modifier}+b`);
      assert.equal(await mode(), 'rail', `${modifier}+B closes compact history`);
      assert.equal(await page.locator('#query').evaluate(el => el === document.activeElement), true, 'Closing returns to the composer');
      assert.equal(await page.locator('#query').inputValue(), 'Keep this draft through resizing');
    }
    await page.keyboard.press('Control+k');
    assert.equal(await mode(), 'drawer');
    assert.equal(await page.locator('#history-search').evaluate(el => el === document.activeElement), true);
    assert.equal(await page.locator('.workspace').evaluate(el => el.inert), true);
    await page.locator('#history-search').fill('marker23');
    assert.equal(await page.locator('.conversation-row').count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await mode(), 'drawer', 'First Escape clears the search');
    assert.equal(await page.locator('#history-search').inputValue(), '');
    const controls = page.locator('#workspace-sidebar');
    await controls.locator('summary').last().focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('.sidebar .brand')), true, 'Tab wraps inside drawer');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await controls.locator('summary').last().evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Escape');
    assert.equal(await mode(), 'rail');
    assert.equal(await page.locator('.workspace').evaluate(el => el.inert), false);
    assert.equal(await page.locator('#query').inputValue(), 'Keep this draft through resizing');
  }
  await page.locator('#mobile-toggle').click();
  await page.locator('#sidebar-backdrop').click({position:{x:580,y:100}});
  assert.equal(await mode(), 'rail');
  await page.locator('#mobile-toggle').click();
  await page.locator('.conversation-open').first().click();
  assert.equal(await mode(), 'rail', 'Selecting a conversation closes the drawer');
  await page.setViewportSize({width:980,height:800});
  await page.locator('#rail-history').click();
  await page.setViewportSize({width:1440,height:900});
  await page.waitForFunction(() => document.documentElement.dataset.navigation === 'expanded');
  assert.equal(await mode(), 'expanded', 'Wide preference survives compact layouts');
  assert.equal(await page.locator('.workspace').evaluate(el => el.inert), false);
  const noStorage = await browser.newPage({viewport:{width:1440,height:900}});
  noStorage.on('pageerror', error => errors.push(error.message));
  await noStorage.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new Error('Storage blocked'); };
    Storage.prototype.setItem = () => { throw new Error('Storage blocked'); };
  });
  await noStorage.goto(page.url());
  await noStorage.waitForFunction(() => document.documentElement.dataset.navigation === 'expanded');
  await noStorage.locator('#sidebar-resizer').focus();
  await noStorage.keyboard.press('ArrowRight');
  await noStorage.waitForFunction(()=>document.querySelector('#workspace-sidebar').getBoundingClientRect().width===270);
  assert.equal(await noStorage.locator('#workspace-sidebar').evaluate(el => el.getBoundingClientRect().width), 270, 'Resizing works with unavailable storage');
  await noStorage.close();
  assert.deepEqual(errors, [], 'No browser errors');
  assert.deepEqual(mutations, [], 'Navigation never runs a workflow or posts externally');
  if (process.env.SIDEBAR_SCREENSHOT) await page.screenshot({path:process.env.SIDEBAR_SCREENSHOT});
  console.log('PASS: Drag/keyboard sidebar resizing, limits, reset, cancellation, width persistence and unavailable storage; Command+B/Control+B toggling and repeat protection; responsive layouts, visible composer, remembered collapse, drawer focus/Escape/backdrop/selection, search/filter, scroll and draft preservation; no live actions.');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
