// Controller tests only. No browser, passwords, native focus or external actions.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const focus = require('../browser-transport/agent360-background-focus.js');
const wrapper = await readFile(new URL('../browser-transport/agent360-background-focus-wrapper.js',import.meta.url),'utf8');

function fixture(options={}) {
  let virtual = false;
  let inputCalls = 0;
  const messages = [];
  const tab = {id:37,windowId:51,active:true,...options.tab};
  const window = {focused:false,state:'normal',...options.window};
  const chrome = {tabs:{get:async()=>({...tab})},windows:{get:async()=>({...window})}};
  const send = async (tabId,method,params) => {
    assert.equal(tabId,37);
    messages.push({method,params});
    if (method==='Runtime.evaluate') {
      if (options.badRead) return {result:{value:{focused:'unknown'}}};
      return {result:{value:{focused:virtual || Boolean(options.alreadyFocused),visible:!options.hidden}}};
    }
    assert.equal(method,'Emulation.setFocusEmulationEnabled','No input/activation command belongs in focus setup');
    virtual = params.enabled;
    if (params.enabled && options.changedTab) tab.windowId=99;
    if (params.enabled && options.raisedWindow) window.focused=true;
    if (params.enabled && options.enableFailure) throw Error('synthetic setup diagnostic');
    if (!params.enabled && options.restoreFailure) throw Error('synthetic cleanup diagnostic');
    return {};
  };
  const original = async (...args) => {
    inputCalls++;
    assert.deepEqual(args,[37,12,18,true]);
    if (options.actionError) throw options.actionError;
    return options.result || {landed:true,fallbackFired:false};
  };
  const sandbox = vm.createContext({RouterBackgroundFocus:focus,chrome,cdpSend:send,
    debuggerAttach:async()=>{},routerDebuggerClickOriginal:original});
  vm.runInContext(wrapper,sandbox);
  return {run:()=>sandbox.debuggerClick(37,12,18,true),chrome,send,messages,
    inputCalls:()=>inputCalls,virtual:()=>virtual};
}

const good=fixture();
const delivered=await good.run();
assert.equal(delivered.landed,true);
assert.equal(delivered.router_background_focus.emulated,true);
assert.equal(delivered.router_background_focus.restored,true);
assert.equal(good.inputCalls(),1);
assert.equal(good.virtual(),false);
assert.deepEqual(good.messages.filter(x=>x.method==='Emulation.setFocusEmulationEnabled').map(x=>x.params.enabled),[true,false]);

for (const options of [{window:{focused:true}},{alreadyFocused:true}]) {
  const current=fixture(options);const result=await current.run();
  assert.equal(result.router_background_focus.emulated,false);
  assert.equal(current.inputCalls(),1);
  assert.equal(current.messages.some(x=>x.method==='Emulation.setFocusEmulationEnabled'),false);
}

for (const options of [{tab:{active:false}},{window:{state:'minimized'}},{badRead:true},
    {hidden:true},{changedTab:true},{raisedWindow:true},{enableFailure:true}]) {
  const current=fixture(options);
  await assert.rejects(current.run(),/setup unverified; no click sent/);
  assert.equal(current.inputCalls(),0,'Failed setup must precede all pointer input');
  assert.equal(current.virtual(),false,'Even an uncertain setup gets cleanup, never a click retry');
}

for (const result of [{landed:null,maybe_landed:true,trykNaaet:false,ingenHaendelse:true},
    {landed:false,blokeret:{tag:'IFRAME'},foerSendt:true},
    {landed:true,detached:true}]) {
  const current=fixture({result});const response=await current.run();
  for(const [key,value] of Object.entries(result)) assert.deepEqual(response[key],value);
  assert.equal(current.inputCalls(),1,'Unknown/blocked/detached never triggers another activation');
}

const sentError=Object.assign(Error('synthetic post-input detach'),{trykSendt:true});
const failed=fixture({actionError:sentError});
await assert.rejects(failed.run(),error=>error===sentError&&error.trykSendt===true);
assert.equal(failed.inputCalls(),1);
assert.equal(failed.virtual(),false);

const busy=fixture();
const lease=await focus.acquire(37,busy);
await assert.rejects(focus.acquire(37,busy),/setup unverified/);
assert.equal(busy.inputCalls(),0);
const restored=await lease.restore();
assert.equal(await lease.restore(),restored,'Repeated cleanup reuses its actual result');
const cleanup=fixture({restoreFailure:true});
const cleanupResult=await cleanup.run();
assert.equal(cleanupResult.landed,true,'Cleanup failure cannot erase an already-delivered click');
assert.equal(cleanupResult.focus_cleanup_required,true);
assert.equal(cleanupResult.router_background_focus.restored,false);
assert.equal(cleanup.inputCalls(),1);
await assert.rejects(focus.acquire(37,cleanup),/setup unverified/,'Unverified cleanup prevents later input on that tab');
console.log('PASS: one guarded click, no foreground API, setup failure before input, exact target scope, original unknown/sent flags, cleanup and no replay. Controller-only; live background delivery NOT verified.');
