// Export public, customer-free writing fragments for local privacy filtering
// and duplicate detection. Never read runtime/history or owning skill files.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const source=new URL('../request-macros.js',import.meta.url);
const {catalog}=createRequire(import.meta.url)('../request-macros.js');
const data={format:1,source_sha256:createHash('sha256').update(readFileSync(source)).digest('hex'),
  macros:catalog.map(({id,label,starter,aliases,kind,caller})=>({id,label,body:starter,aliases,kind,...(caller?{caller}:{})}))};
for(const macro of data.macros){
  if(!['reason','concern','solution'].includes(macro.kind)||/https?:|@|\b\d{3}\b/.test(macro.body))throw Error('Only public customer-free writing may be exported.');
}
const json=JSON.stringify(data,null,2)+'\n';
if(process.argv.includes('--check')){
  if(readFileSync(new URL('../macro-learning-catalog.json',import.meta.url),'utf8')!==json)throw Error('Rebuild the reviewed macro-learning catalog after changing the public macro source.');
  console.log('PASS: macro-learning catalog matches the current public writing source.');
}else process.stdout.write(json);
