// node --test tests/qa.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../dich-truyen.html',import.meta.url),'utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const ctx=vm.createContext({book:{},expList:x=>x,coverBytes:async()=>null,
  joinCs:()=>'',postProc:x=>x,epubFrom:(...args)=>ctx.output=args,say:()=>{}});
vm.runInContext([
  html.match(/^const isTr=.*$/m)[0],
  section('const active=','function sync(){'),
  section('function sync(){','\n}')+'\n}',
  section('function qaMissingNumbers','function qaChapter'),
  section('async function exportEpub','function exportTxt'),
  'globalThis.getActive=active'
].join('\n'),ctx);

test('Cú pháp script nội tuyến',()=>{
  for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
});
const intro={title:'Mở đầu',tr:'ok'}, blank={title:'A',tr:'(trống)'},done={title:'B',tr:'ok'};
for(const chunks of [[],[intro],[intro,{title:'Mở đầu'}],[intro,blank,done],[blank,done],Array(10000).fill(intro).concat(done)]){
  test('Tiến độ với '+chunks.length+' đoạn, đầu sách '+(chunks[0]?.title??''),()=>{
    ctx.chunks=chunks;
    ctx.sync();
    const expected=chunks.some(x=>x.title!=='Mở đầu')?chunks.filter(x=>x.title!=='Mở đầu'):chunks;
    assert.deepEqual([...ctx.getActive()],expected);
    assert.equal(ctx.book.total,expected.length);
    assert.equal(ctx.book.done,expected.filter(c=>c.tr&&c.tr!=='(trống)').length);
  });
}
test('So số liệu giữ ngưỡng và cách chuẩn hóa cũ',()=>{
  assert.deepEqual([...ctx.qaMissingNumbers('12000 35000 99 99','12.000 35,000')],['99']);
  assert.equal(ctx.qaMissingNumbers('abc','').length,0);
});
test('EPUB đủ, thiếu, theo phạm vi và chưa có chương nào',async()=>{
  const list=[{cs:[done]},{cs:[done,blank]}];
  await ctx.exportEpub({},list);
  assert.equal(ctx.output[2].length,1);
  assert.match(ctx.output[4],/nháp - 1 trên 2/);
  await ctx.exportEpub({},list,{from:1,to:1});
  assert.equal(ctx.output[4],' (chương 1-1)');
  await ctx.exportEpub({},list.slice(0,1));
  assert.equal(ctx.output[4],'');
  ctx.output=null;
  await ctx.exportEpub({},list.slice(1));
  assert.equal(ctx.output,null);
});
