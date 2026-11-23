// Shared synthetic HTTP transport. Never routes to a running app or connector.
import {createServer as httpServer} from 'node:http';
import {readFileSync, readdirSync, lstatSync} from 'node:fs';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const assets=new Set(readdirSync(root).filter(name=>/^[a-z-]+\.(?:js|css)$/.test(name)
  && lstatSync(join(root,name)).isFile()));

export function createServer(...args) {
  const index=typeof args[0]==='function'?0:1, listener=args[index];
  if(typeof listener==='function') args[index]=function(req,res) {
    const name=new URL(req.url,'http://localhost').pathname.slice(1);
    // Old fixture whitelists must not silently drop a stylesheet or script
    // referenced by the actual page. Existing responses and every API mock win.
    if(req.method==='GET'&&assets.has(name)) {
      const writeHead=res.writeHead.bind(res), end=res.end.bind(res);
      let missing=false;
      res.writeHead=function(status,...rest) {
        if(status===404) {missing=true;return res;}
        return writeHead(status,...rest);
      };
      res.end=function(...rest) {
        if(missing||res.statusCode===404) {
          res.removeHeader('Content-Length');
          res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':'text/css');
          writeHead(200);return end(readFileSync(join(root,name)));
        }
        return end(...rest);
      };
    }
    return listener.call(this,req,res);
  };
  return httpServer(...args);
}

let artifactRoot;
export async function artifactPath(name) {
  if(!name||basename(name)!==name) throw Error('Fixture artifacts require a plain filename.');
  artifactRoot ||= mkdtemp(join(tmpdir(),'router-browser-fixture-'));
  return join(await artifactRoot,name);
}
