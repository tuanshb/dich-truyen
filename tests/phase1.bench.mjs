// node tests/phase1.bench.mjs [đường dẫn dich-truyen.html] [số đoạn] [số đoạn đã dịch]
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=readFileSync(process.argv[2]||new URL('../dich-truyen.html',import.meta.url),'utf8');
const count=Number(process.argv[3]??10000),done=Number(process.argv[4]??0);
assert.ok(Number.isInteger(count)&&Number.isInteger(done)&&done>=0&&done<=count);
const part=(a,b)=>{
  const i=html.indexOf(a),j=html.indexOf(b,i);
  assert.ok(i>=0&&j>i,a);
  return html.slice(i,j);
};
const line=a=>html.split('\n').find(s=>s.startsWith(a));
let puts=0,transactions=0;
const db={transaction(){
  transactions++;
  const t={objectStore:()=>({put(value){structuredClone(value);puts++}})};
  queueMicrotask(()=>t.oncomplete());
  return t;
}};
const chunks=Array.from({length:count},(_,idx)=>({
  id:'b:'+idx,idx,bookId:'b',ch:Math.floor(idx/100),title:'Chương '+Math.floor(idx/100),
  src:'He arrived at the station.',tr:idx<done?'Anh đến nhà ga.':''
}));
const app=vm.createContext({db,chunks,book:{id:'b',done,total:count},LOG:[],inflight:0,cfg:{},
  say(){},logw(){},renderSoon(){},capLeft:()=>true,backfillSum:async()=>{},
  translateChunk:async()=>({tr:'Anh đến nhà ga.'}),
  pool:async(queue,fn)=>{for(const list of queue)await fn(list,()=>false)},
  glDoc:()=>({entries:[]}),hanCount:()=>0,dedupLocal:()=>({removed:0}),alignParas:()=>[]
});
vm.runInContext([
  html.includes('function cacheRatio(')?part('let rhoC=', 'const badChunk='):'',
  part('const tx=', 'const all='),line('const isTr='),line('const chapters='),line('const bookText='),
  line('const joinCs='),part(html.includes('const isSkip=')?'const isSkip=':'const active=', 'const say='),part('const qaCjk=', 'function qaText()'),
  part('async function translateAll()', '/* Vẽ lại giao diện')
].join('\n'),app);
const start=performance.now();
await app.translateAll();
await app.qaSave(true);
if(html.includes('await qaSave();const f=book.report.rows'))await app.qaSave();
const ms=performance.now()-start;
assert.equal(app.book.done,count);
assert.equal(app.book.report.rows.length,Math.ceil(count/100));
console.log(JSON.stringify({count,done,ms:+ms.toFixed(1),rssMiB:+(process.resourceUsage().maxRSS/1024).toFixed(1),puts,transactions}));
