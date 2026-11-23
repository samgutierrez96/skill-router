// Headless-only protocol experiment: fresh isolated Chromium, synthetic data only.
// Never connects to working Chrome, a retained profile or a customer website.
// Headless focus is not desktop-window focus: this cannot certify a live fix.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, sep} from 'node:path';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
assert.equal(process.argv.length,2,'This diagnostic is headless-only; no visible-window mode');

async function measure(emulate) {
  const profile = await mkdtemp(join(tmpdir(), 'router-focus-probe-'));
  const process = spawn(chromium.executablePath(), [
    '--headless=new', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
    '--password-store=basic', '--use-mock-keychain',
    '--disable-background-networking', '--disable-component-update', '--disable-extensions',
    '--no-startup-window', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
    '--user-data-dir=' + profile,
  ], {stdio:['ignore','ignore','pipe']});
  let socket;
  const pending = new Map();
  let sequence = 0;
  try {
    const endpoint = await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('Isolated browser startup timeout')), 10000);
      let output = '';
      process.stderr.on('data', chunk => {
        output += chunk;
        const match = output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:[^\s]+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      process.once('exit', () => { clearTimeout(timer); reject(Error('Isolated browser exited')); });
    });
    socket = new WebSocket(endpoint);
    await new Promise((resolve,reject) => { socket.addEventListener('open',resolve,{once:true}); socket.addEventListener('error',reject,{once:true}); });
    socket.addEventListener('message', event => {
      const data = JSON.parse(event.data);
      const target = pending.get(data.id);
      if (!target) return;
      pending.delete(data.id);
      clearTimeout(target.timer);
      if (data.error) target.reject(Error(data.error.message)); else target.resolve(data.result);
    });
    const call = (method,params = {},sessionId) => new Promise((resolve,reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => { pending.delete(id); reject(Error('Protocol timeout: '+method)); }, 2000);
      pending.set(id,{resolve,reject,timer});
      socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
    });
    const page = async (html, background = false) => {
      const {targetId} = await call('Target.createTarget',{url:'data:text/html,'+encodeURIComponent(html),newWindow:true,background});
      const {sessionId} = await call('Target.attachToTarget',{targetId,flatten:true});
      await call('Runtime.enable',{},sessionId);
      return {targetId,sessionId};
    };
    const read = async (session,expression) => {
      const result = await call('Runtime.evaluate',{expression,returnByValue:true},session.sessionId);
      if (result.exceptionDetails) throw Error('Synthetic page evaluation failed');
      return result.result.value;
    };
    const target = await page('<button id="confirm">Confirm synthetic action</button><script>window.count=0;document.querySelector("button").onclick=()=>{window.count++;document.querySelector("button").disabled=true;};</script>');
    const sentinel = await page('<input id="operator" value="Unsent synthetic work">');
    await call('Target.activateTarget',{targetId:sentinel.targetId});
    const before = await read(target,'document.hasFocus()');
    if (emulate) await call('Emulation.setFocusEmulationEnabled',{enabled:true},target.sessionId);
    const box = await read(target,'(()=>{const r=document.querySelector("button").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
    let delivery = 'completed';
    try {
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',...box},target.sessionId);
      await call('Input.dispatchMouseEvent',{type:'mousePressed',...box,button:'left',buttons:1,clickCount:1},target.sessionId);
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',...box,button:'left',buttons:0,clickCount:1},target.sessionId);
    } catch { delivery = 'timeout-or-error'; }
    const after = await read(target,'({count:window.count,focused:document.hasFocus()})');
    if (emulate) await call('Emulation.setFocusEmulationEnabled',{enabled:false},target.sessionId);
    const result = {synthetic_only:true,headless_only:true,live_fix_verified:false,emulate,before,delivery,after,
      restored:await read(target,'document.hasFocus()'),
      sentinelFocused:await read(sentinel,'document.hasFocus()'),
      sentinelValue:await read(sentinel,'document.querySelector("input").value')};
    assert.equal(result.sentinelValue,'Unsent synthetic work');
    assert.ok(result.after.count<=1,'Never generate a second activation');
    return result;
  } finally {
    for (const value of pending.values()) clearTimeout(value.timer);
    socket?.close();
    process.kill('SIGTERM');
    if (process.exitCode===null) await new Promise(resolve=>process.once('exit',resolve));
    assert.ok(profile.startsWith(tmpdir()+sep+'router-focus-probe-'));
    await rm(profile,{recursive:true,force:true});
  }
}

for (const emulate of [false,true]) console.log(JSON.stringify(await measure(emulate)));
