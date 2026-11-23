// Fixture-only visual/contrast checks; no real server, customer data or connectors.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({status:'finished', runs:[], preferences:{}, ticket_history:[],
      tickets:[], notes_chat:{id:'fixture',ready:true}}));
    return;
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!['index.html','sidebar.css','ticket-review.css','sidebar.js','ticket-review.js',
    'history-view.js','conversation-view.js','thread-rail.js','ticket-note-submit.js'].includes(file)) {
    res.writeHead(404); res.end(); return;
  }
  res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(await readFile(new URL(file, root)));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => typeof renderOutput === 'function');
  await page.evaluate(() => {
    document.querySelector('#workspace-empty').hidden = true;
    renderOutput('```\nHi Alex, thank you for reaching out. Your synthetic request is ready for review.\n```\n\n```\nAlex requested an update for 123 Example Lane. Draft prepared for review; nothing has been sent or posted.\n```', 'zendesk');
    document.querySelector('#output').classList.add('visible');
    document.querySelector('#workspace-title').textContent = 'Example conversation';
  });
  const result = await page.evaluate(() => {
    const style = selector => getComputedStyle(document.querySelector(selector));
    const luminance = rgb => {
      const channels = rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(n => {
        const value = n / 255;
        return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
      });
      return channels[0]*.2126 + channels[1]*.7152 + channels[2]*.0722;
    };
    const ratio = (foreground, background) => {
      const values = [luminance(foreground), luminance(background)].sort((a,b) => b-a);
      return (values[0]+.05)/(values[1]+.05);
    };
    return {
      backgrounds:['.workspace','.sidebar','.copy-card','.copy-card-header'].map(s => style(s).backgroundColor),
      contrast:[
        ratio(style('.copy-card pre').color, style('.copy-card').backgroundColor),
        ratio(style('.copy-card-header h2').color, style('.copy-card-header').backgroundColor),
        ratio(style('.sidebar-footer').color, style('.sidebar').backgroundColor),
        ratio(style('.hint').color, style('.workspace').backgroundColor),
        ratio(getComputedStyle(document.querySelector('#query'),'::placeholder').color, style('.search').backgroundColor),
      ],
      fontSize:parseFloat(style('.copy-card pre').fontSize),
    };
  });
  assert.notEqual(result.backgrounds[0], result.backgrounds[1], 'Navigation and workspace have separate shades');
  assert.notEqual(result.backgrounds[0], result.backgrounds[2], 'Drafts stand out from the workspace');
  assert.notEqual(result.backgrounds[2], result.backgrounds[3], 'Card headers have their own shading');
  for (const contrast of result.contrast) assert.ok(contrast >= 4.5, `Readable text contrast: ${contrast.toFixed(2)}:1`);
  assert.ok(result.fontSize >= 15);
  for (const width of [1440,780,390]) {
    await page.setViewportSize({width,height:1000});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `No horizontal overflow at ${width}px`);
    if (process.env.READABILITY_SCREENSHOT) await page.screenshot({path:process.env.READABILITY_SCREENSHOT.replace('.png', `-${width}.png`),fullPage:true});
  }
  assert.deepEqual(errors, []);
  console.log(`Readability checks passed; minimum checked text contrast ${Math.min(...result.contrast).toFixed(2)}:1.`);
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
