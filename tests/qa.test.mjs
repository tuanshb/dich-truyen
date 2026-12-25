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
  section('const qaCjk=', 'function qaText()'),
  section('async function translateAll()', '/* Vẽ lại giao diện'),
  html.match(/^const chapters=.*$/m)[0],
  html.match(/^const isSkip=.*$/m)[0],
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
  assert.deepEqual([...ctx.qaMissingNumbers('12000 35000 99 99','12.000 35,000').gone],['99']);
  assert.equal(ctx.qaMissingNumbers('abc','').gone.length,0);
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

Object.assign(ctx,{
  glDoc:()=>({entries:[]}),hanCount:()=>0,dedupLocal:()=>({removed:0}),
  alignParas:()=>[],joinCs:(cs,key)=>cs.map(c=>c[key]).join('\n'),
  bookText:()=>'',backfillSum:async()=>{},cfg:{},capLeft:()=>true,
  inflight:0,renderSoon:()=>{},LOG:[],
  pool:async(lists,fn)=>Promise.all(lists.map(l=>fn(l,()=>false))),
});
test('Chạy qua báo cáo chương khi thiếu ba số và giữ ngưỡng quá nửa',()=>{
  const check=tr=>ctx.qaChapter({cs:[{src:'12 34 56 78 90 11',tr}]},1,1).warn;
  assert.equal(check('78 90 11').length,0);
  assert.match(check('2012 90 11')[0],/12, 34, 56, 78/);
  assert.equal(ctx.qaMissingNumbers('1,200,000 30.000','1200000 30\u202f000').gone.length,0);
});
test('qaChapter cảnh báo khi thiếu đúng 3/5 số phân biệt, bỏ qua số lặp',()=>{
  const check=(src,tr)=>ctx.qaChapter({cs:[{src,tr}]},1,1);
  const row=check('12 34 56 78 90 12','78 90');
  assert.deepEqual([...row.warn],['Thiếu số liệu: 12, 34, 56']);
  assert.equal(row.level,1);
  assert.equal(check('12 34 56','56').level,0);
});
test('qaSave lưu một lần, ghi đúng mức tổng kết và tiếp tục sau chương thiếu số',async t=>{
  const {book,chunks,LOG,logw,put}=ctx;
  t.after(()=>Object.assign(ctx,{book,chunks,LOG,logw,put}));
  const saved=[];
  ctx.book={};
  ctx.LOG=[];
  ctx.logw=(kind,msg)=>ctx.LOG.push({t:'12:00',kind,msg});
  ctx.put=async(store,b)=>{
    assert.equal(store,'books');
    saved.push(structuredClone(b.report));
  };
  ctx.chunks=[
    {ch:0,title:'Một',src:'12 34 56 78',tr:'78'},
    {ch:1,title:'Hai',src:'Book 90',tr:'Sách 90'}
  ];
  await ctx.qaSave(true);
  assert.equal(saved.length,1);
  assert.deepEqual(saved[0].rows.map(r=>r.level),[1,0]);
  assert.match(saved[0].log.at(-1),/\[wr\] Báo cáo đối chiếu: 2 chương, 1 chương cần xem \(1\)/);
  ctx.chunks[0].tr='Đủ 12 34 56 78';
  await ctx.qaSave(true);
  assert.equal(saved.length,2);
  assert.match(saved[1].log.at(-1),/\[ok\] Báo cáo đối chiếu: 2 chương, 0 chương cần xem/);
});
test('Trung vị tăng dần khớp tính lại, kể cả trước mốc tám đoạn',()=>{
  const r=[];
  ctx.chunks=[intro];
  for(const n of [18,12,44,77,33,88,33,50,92,11,70]){
    const c={title:'A',src:'word '.repeat(55),tr:'từ '.repeat(n)};
    ctx.chunks.push(c);
    ctx.qaAddRatio(r,c,true);
    assert.equal(ctx.qaMedian(r),ctx.qaRho());
    assert.deepEqual(r,[...r].sort((a,b)=>a-b));
  }
});
test('Dịch song song, bỏ qua mở đầu, lỗi một đoạn và tiếp tục',async()=>{
  const logs=[],progress=[];
  const chunks=ctx.chunks=[{...intro,ch:0},...[1,1,2,2,3].map((ch,idx)=>({
    ch,idx,title:'A',src:'source',tr:idx===0?'đã có':''
  }))];
  ctx.logw=(kind,msg)=>logs.push(msg);
  ctx.put=async store=>{if(store==='books')progress.push(ctx.book.done)};
  ctx.translateChunk=async c=>{
    if(c.idx===2)throw {badOutput:true,message:'thử lỗi'};
    return {tr:'đã dịch',ttl:'Chương mới'};
  };
  await assert.rejects(ctx.translateAll(),/1 đoạn chưa dịch/);
  assert.deepEqual(progress,[2,3,4]);
  assert.equal(ctx.book.total,5);
  assert.equal(logs.filter(x=>x.startsWith('Đối chiếu chương')).length,2);
  assert.ok(!logs.some(x=>x.startsWith('Đối chiếu chương 3:')));
  ctx.translateChunk=async()=>({tr:'đã dịch'});
  await ctx.translateAll();
  assert.equal(ctx.book.done,5);
  assert.equal(chunks[1].tr,'đã có');
  assert.equal(ctx.inflight,0);
  await ctx.qaSave(true);
  assert.equal(ctx.book.report.rows.length,3);
  assert.equal(ctx.book.report.total,3);
  assert.match(logs.at(-1),/Báo cáo đối chiếu: 3 chương/);
});
