// Synthetic fixture transport checks; no browser or operational service.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer,artifactPath} from './browser_fixture.mjs';
const server=createServer((req,res)=>{
  if(req.url==='/theme.js') {res.end('synthetic asset override');return;}
  res.writeHead(404);res.end('synthetic missing route');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try {
  const base=`http://127.0.0.1:${server.address().port}`;
  const css=await fetch(base+'/sidebar.css');
  assert.equal(css.status,200);
  assert.equal(await css.text(),await readFile(new URL('../sidebar.css',import.meta.url),'utf8'));
  assert.equal(await (await fetch(base+'/theme.js')).text(),'synthetic asset override');
  for(const endpoint of ['/api/runtime','/registry.json','/.runtime/state.json','/not-an-asset.css']) {
    assert.equal((await fetch(base+endpoint)).status,404,`${endpoint}: only known static assets may fall back`);
  }
  assert.equal((await fetch(base+'/sidebar.css',{method:'POST'})).status,404,'POST cannot load an asset through the fallback');
  const artifact=await artifactPath('synthetic.png');
  assert(!artifact.includes('/.runtime/'));
  assert.equal(await artifactPath('synthetic.png'),artifact);
  await assert.rejects(artifactPath('../escape.png'),/plain filename/);
  console.log('PASS: complete local fixture assets, preserved overrides/API boundaries, GET-only fallback and isolated artifact paths.');
} finally {await new Promise(resolve=>server.close(resolve));}
