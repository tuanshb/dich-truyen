import {appSource} from './app-source.mjs';
// node --test tests/qa.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=appSource();
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const ctx=vm.createContext({book:{},expList:x=>x,coverBytes:async()=>null,
  joinCs:()=>'',postProc:x=>x,epubFrom:(...args)=>ctx.output=args,say:()=>{}});
const script=new vm.Script([
  html.match(/^const isTr=.*$/m)[0],
  section('let rhoC=', 'const badChunk='),
  section('const active=', 'const say='),
  section('const qaCjk=', 'function qaText()'),
  section('async function translateAll()', '/* Vẽ lại giao diện'),
  html.match(/^const chapters=.*$/m)[0],
  section('async function exportEpub','function exportTxt'),
  'globalThis.getActive=active'
].join('\n'));
script.runInContext(ctx);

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
  LOG:[],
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
test('Giao dịch đọc một kho trả đúng dữ liệu và báo lỗi khi bị hủy',async()=>{
  let cancel=false;
  const db={transaction(name,mode){
    assert.equal(name,'books');
    assert.equal(mode,'readonly');
    const t={objectStore:()=>({getAll:()=>({result:['A','B']})})};
    queueMicrotask(()=>cancel?t.onabort():t.oncomplete());
    return t;
  }};
  const read=vm.runInNewContext(section('const tx=', '/* ---------- State')+'all',{db});
  assert.deepEqual(await read('books'),['A','B']);
  cancel=true;
  await assert.rejects(read('books'),/IndexedDB/);
});

// Mô phỏng việc IndexedDB chỉ công bố các bản ghi khi toàn bộ giao dịch thành công.
function translationContext({fail,commit=()=>{}}={}){
  const db={transaction(st,mode){
    assert.equal(mode,'readwrite');
    const staged={};
    let aborted=false;
    const t={
      abort(){aborted=true},
      objectStore(name){
        assert.ok([st].flat().includes(name));
        return {put(value){
          if(fail?.(name,value)==='throw')throw new Error('DataCloneError');
          staged[name]=structuredClone(value);
        }};
      }
    };
    queueMicrotask(()=>{
      if(aborted||fail?.('commit',staged)==='abort'){
        t.error=aborted?null:new Error('QuotaExceededError');
        if(!aborted)t.onerror?.();
        t.onabort?.();
      }else{
        commit(staged);
        t.oncomplete();
      }
    });
    return t;
  }};
  const app=vm.createContext({
    db,structuredClone,book:{done:0,total:1,pending:[]},cfg:{threads:3},inflight:0,LOG:[],
    chunks:[{ch:1,idx:0,title:'A',src:'River',tr:'',sum:'cũ',titleTr:'Cũ'}],
    bookText:()=> 'river',backfillSum:async()=>{},capLeft:()=>true,
    say:()=>{},logw:()=>{},renderSoon:()=>{},
    keys:()=>['test'],sleep:async()=>{},abort:new AbortController(),running:true,OV:{},
    glDoc:ctx.glDoc,hanCount:ctx.hanCount,dedupLocal:ctx.dedupLocal,
    alignParas:ctx.alignParas,joinCs:ctx.joinCs,
    parseGl:()=>[],hvFix:x=>x,isHeading:()=>false,parseCharsDoc:()=>({rows:[],pairs:[]})
  });
  vm.runInContext([
    section('const tx=', 'const all='),
    section('function addTerms(', 'const bookText='),
    section('async function pool(', 'const capLeft=')
  ].join('\n'),app);
  script.runInContext(app);
  return app;
}

for(const auto of [false,true]){
  test('Hủy giao dịch rồi dịch tiếp, thuật ngữ '+(auto?'tự động':'thủ công'),async()=>{
    const writes=[],logs=[];
    let abort=true,calls=0;
    const app=translationContext({
      fail:stage=>abort&&stage==='commit'?'abort':null,
      commit:data=>writes.push(data)
    });
    app.cfg={extract:true,auto};
    if(auto)vm.runInContext('autoOf(book)',app);
    app.logw=(kind,msg)=>logs.push(msg);
    app.translateChunk=async()=>{
      calls++;
      return {tr:'Dòng sông',sum:'mới',ttl:'Mới',terms:[{s:'River',t:'Sông'}]};
    };
    const before=structuredClone({book:app.book,chunks:app.chunks});
    await assert.rejects(app.translateAll(),/QuotaExceededError/);
    assert.deepEqual(structuredClone({book:app.book,chunks:app.chunks}),before);
    assert.equal(app.inflight,0);
    assert.equal(writes.length,0);
    assert.equal(logs.length,0);
    assert.equal(app.qaAll().length,0);
    abort=false;
    await app.translateAll();
    assert.equal(calls,2);
    assert.equal(app.book.done,1);
    assert.equal(app.chunks[0].tr,'Dòng sông');
    assert.equal(app.chunks[0].sum,'mới');
    assert.equal(app.chunks[0].titleTr,'Mới');
    if(auto){
      assert.equal(app.book.auto.terms.river.v.t['Sông'].n,1);
      assert.match(app.book.gl,/River = Sông/);
    }else assert.equal(app.book.pending.length,1);
    assert.deepEqual(writes,[structuredClone({chunks:app.chunks[0],books:app.book})]);
    await app.translateAll();
    assert.equal(calls,2);
  });
}
test('Lỗi đồng bộ khi ghi sách hủy cả đoạn đã xếp ghi',async()=>{
  const writes=[];
  const app=translationContext({fail:stage=>stage==='books'?'throw':null,commit:data=>writes.push(data)});
  app.translateChunk=async()=>({tr:'Bản dịch'});
  await assert.rejects(app.translateAll(),/DataCloneError/);
  assert.deepEqual(writes,[]);
  assert.equal(app.chunks[0].tr,'');
  assert.equal(app.book.done,0);
  assert.equal(app.inflight,0);
});

test('Dịch song song gặp lỗi lưu một chương, chỉ dịch lại đoạn chưa lưu',async()=>{
  const calls=[],progress=[];
  let fail=true;
  const app=translationContext({
    fail:(stage,data)=>fail&&stage==='commit'&&data.chunks?.idx===0?'abort':null,
    commit:({books})=>progress.push(books.done)
  });
  app.chunks.push({ch:2,idx:1,title:'B',src:'Hill',tr:''});
  app.book.total=2;
  app.translateChunk=async c=>{
    calls.push(c.idx);
    return {tr:'Dịch '+c.idx};
  };
  await assert.rejects(app.translateAll(),/QuotaExceededError/);
  assert.deepEqual(app.chunks.map(c=>c.tr),['','Dịch 1']);
  assert.equal(app.book.done,1);
  assert.deepEqual(progress,[1]);
  assert.equal(app.inflight,0);
  fail=false;
  await app.translateAll();
  assert.deepEqual(calls,[0,1,0]);
  assert.deepEqual(progress,[1,2]);
  assert.equal(app.book.done,2);
});

test('Dịch song song, bỏ qua mở đầu, lỗi một đoạn và tiếp tục',async()=>{
  const logs=[],progress=[];
  const ctx=translationContext({commit:({books})=>progress.push(books.done)});
  const chunks=ctx.chunks=[{...intro,ch:0},...[1,1,2,2,3].map((ch,idx)=>({
    ch,idx,title:'A',src:'source',tr:idx===0?'đã có':''
  }))];
  ctx.logw=(kind,msg)=>logs.push(msg);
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

const warnings=(src,tr)=>ctx.qaChapter({cs:[{src,tr}]},1,1).warn.join(" ");
test('Cảnh báo khi sai bậc triệu/tỷ hoặc đổi loại tiền',()=>{
  assert.match(warnings('$11 billion','11 triệu USD'),/số tiền/);
  assert.match(warnings('£5 million','5 triệu euro'),/số tiền/);
  assert.equal(warnings('$1.5 billion','1,5 tỷ đô la Mỹ'),'');
  assert.equal(warnings('USD 2 billion','2000 triệu USD'),'');
  assert.equal(warnings('$11 billion','mười một tỷ đô la'),'');
});
test('So đa tập tiền tệ, giữ số lần xuất hiện và cho phép đảo thứ tự',()=>{
  assert.equal(warnings('$3 million, €2 million','2 triệu EUR và 3 triệu USD'),'');
  assert.match(warnings('$3 million, $3 million','3 triệu USD và 5 triệu USD'),/số tiền/);
});
test('Ngày tháng rõ nghĩa, năm nhuận và ngày mơ hồ',()=>{
  assert.equal(warnings('February 29, 2024','ngày 29 tháng 2 năm 2024'),'');
  assert.match(warnings('31 December 2026','2026-12-30'),/ngày tháng/);
  assert.equal(warnings('2026-04-03','03/04/2026'),'');
  assert.equal(warnings('February 29, 2025','2025-02-28'),'');
});
test('Ngoặc và ngoặc kép chỉ báo khi nguyên tác cân bằng',()=>{
  assert.match(warnings('“Hello”','“Chào'),/không cân bằng/);
  assert.match(warnings('A (B)','A (B'),/không cân bằng/);
  assert.equal(warnings('A [B','A [B'),'');
  assert.equal(warnings('A (B)','A (B)'),'');
});

test('Đơn vị quy đổi được, đơn vị sai và số mơ hồ',()=>{
  assert.equal(warnings('1.5 km, 2 kg, 1 hour','60 phút, 2000 g, 1500 mét'),'');
  assert.match(warnings('12 km','12 mét'),/số đo và đơn vị/);
  assert.match(warnings('10 kg','10 lít'),/số đo và đơn vị/);
  assert.equal(warnings('1,500 m','1500 m'),'');
  assert.equal(warnings('5 km','năm cây số'),'');
});
test('Đối chiếu số tiền thông thường và số viết bằng chữ',()=>{
  assert.match(warnings('$25','20 USD'),/số tiền/);
  assert.match(warnings('5 triệu đồng','5 triệu USD'),/số tiền/);
  assert.equal(warnings('€2,000,000','2 triệu euro'),'');
  assert.match(warnings('12 34 56','mười hai, ba mươi tư, năm mươi sáu'),/Xác minh/);
});
test('Phủ định Anh–Việt, ký tự hỏng, thoại và lặp có chủ ý',()=>{
  assert.match(warnings('She never left.','Cô ấy đã đi.'),/phủ định/);
  assert.equal(warnings("She didn't leave.",'Cô ấy không đi.'),'');
  assert.equal(warnings('Not only that.','Hơn thế nữa.'),'');
  assert.match(warnings('Rain','Mư\uFFFDa'),/ký tự ẩn/);
  assert.equal(warnings('“Go!”\n“Stop!”','- Đi!\n- Dừng!'),'');
  assert.match(warnings('“Go!”\n“Stop!”','Đi! Dừng!'),/lời thoại/);
  assert.match(warnings('I went home.','Tôi đã về nhà. Tôi đã về nhà.'),/lặp/);
  assert.equal(warnings('I did go home. I did go home.','Tôi đã về nhà. Tôi đã về nhà.'),'');
});
test('Tên riêng phải là từ đầy đủ, chấp nhận biến thể trong bảng',()=>{
  const app=translationContext();
  Object.assign(app,{window:{},FLAG:false,glDoc:()=>({entries:[{srcs:['Anne'],tr:'An / Anna'}]})});
  vm.runInContext(section('const isCjk=', '/* ----- Bảng thuật ngữ')+html.match(/^const trCands=.*$/m)[0],app);
  const check=tr=>app.qaChapter({cs:[{src:'Anne walked',tr}]},1,1);
  assert.match(check('Anh đi bộ').warn[0],/tên riêng/);
  assert.equal(check('Anna, đi bộ.').level,0);
});
test('Ngoại lệ theo chương, hoàn tác và ghi thất bại',async()=>{
  let fail=false;
  const app=translationContext({fail:stage=>fail&&stage==='commit'?'abort':null});
  app.chunks=[1,2].map(ch=>({ch,title:'Chương '+ch,src:'“Hello”',tr:'“Chào'}));
  const issue=app.qaAll()[0].warn[0];
  await app.qaException(1,issue,true);
  assert.deepEqual(Array.from(app.book.report.rows,x=>x.level),[0,1]);
  const before=structuredClone(app.book);
  fail=true;
  await assert.rejects(app.qaException(1,issue,false),/QuotaExceededError/);
  assert.deepEqual(structuredClone(app.book),before);
  fail=false;
  await app.qaException(1,issue,false);
  assert.deepEqual(Array.from(app.qaAll(),x=>x.level),[1,1]);
});
test('Gộp 2:1 không báo thiếu, vẫn căn đoạn theo từng khối khi chương dài',()=>{
  const app=translationContext();
  vm.runInContext(section('function alignParas(', 'function makeSegs('),app);
  const source='A small boat sailed under the bridge today.';
  const merged={src:source+'\nThe bridge was made of grey stone.',tr:'Một con thuyền nhỏ hôm nay đi dưới cây cầu bằng đá xám.'};
  assert.equal(app.qaChapter({cs:[merged]},1,1).warn.length,0);
  let calls=0;
  app.alignParas=(a,b)=>{calls++;return calls===1?[{r:[0],t:[]}]:[]};
  const cs=Array.from({length:3},()=>({src:(source+'\n').repeat(700),tr:'Thuyền đi.\n'.repeat(700)}));
  assert.match(app.qaChapter({cs},1,1).warn.join(' '),/bỏ sót/);
  assert.equal(calls,3);
});
test('Tìm thay, khôi phục và lỗi lưu không làm lệch tiến độ',async()=>{
  let fail=false;
  const app=translationContext({fail:stage=>fail&&stage==='commit'?'abort':null});
  app.chunks[0].tr='Có';app.sync();
  await app.editChunks(app.chunks,c=>{c.raw=c.tr;c.tr=''});
  assert.equal(app.book.done,0);
  const undo=c=>{c.tr=c.raw;delete c.raw};
  fail=true;
  await assert.rejects(app.editChunks(app.chunks,undo),/QuotaExceededError/);
  assert.equal(app.chunks[0].raw,'Có');
  assert.equal(app.book.done,0);
  fail=false;
  await app.editChunks(app.chunks,undo);
  assert.equal(app.book.done,1);
  assert.equal(app.chunks[0].tr,'Có');
  assert.ok(!('raw' in app.chunks[0]));
});
test('Nhập và khôi phục theo ID tính lại tiến độ, giữ cả đoạn cũ chưa bị ghi đè',async()=>{
  const app=translationContext(),saved=new Map(),store=new Map();
  const list=[{bookId:'b',id:0,title:'Mở đầu',tr:'Có'},{bookId:'b',id:1,title:'A',tr:''}];
  const b={id:'b',done:99,total:99};
  await app.saveBookChunks(b,list);
  assert.deepEqual(b,{id:'b',done:0,total:1});
  store.set(2,{bookId:'b',id:2,title:'B',tr:'Có'});
  app.db.transaction=names=>{
    assert.deepEqual([...names],['chunks','books']);
    const t={objectStore:name=>name==='books'?{put:v=>saved.set(v.id,v)}:{
      put:c=>store.set(c.id,c),
      index:key=>({getAll(id){
        assert.equal(key,'book');
        const request={result:[...store.values()].filter(c=>c.bookId===id)};
        queueMicrotask(()=>request.onsuccess());
        return request;
      }})
    }};
    setImmediate(()=>t.oncomplete());
    return t;
  };
  await app.restoreBooks({books:[b,{id:'empty',done:5}],chunks:list});
  assert.equal(saved.get('b').total,2);
  assert.equal(saved.get('b').done,1);
  assert.equal(saved.get('empty').done,0);
  assert.equal(saved.get('empty').total,0);
});
test('Chia lại thất bại giữ nguyên ID và tiến độ, thành công chỉ chia phần chưa dịch',async()=>{
  let fail=true;
  const app=translationContext({fail:stage=>fail&&stage==='commit'?'abort':null});
  const transaction=app.db.transaction;
  app.db.transaction=(...args)=>{
    const t=transaction(...args),get=t.objectStore;
    t.objectStore=name=>({...get(name),delete(){}});
    return t;
  };
  vm.runInContext(section('const LOW=.85;', '/* ---------- Run ---------- */'),app);
  app.renderAll=()=>{};app.cfg.max=500;app.book.id='abc';
  app.chunks=[
    {bookId:'abc',ch:1,id:'old1',idx:0,title:'A',src:'A',tr:'Xong'},
    {bookId:'abc',ch:1,id:'old2',idx:1,title:'A',src:'Text. '.repeat(190),tr:''}
  ];
  app.sync();
  const old=structuredClone(app.chunks);
  await assert.rejects(app.rechunk(),/QuotaExceededError/);
  assert.deepEqual(app.chunks,old);
  assert.equal(app.book.total,2);
  fail=false;
  await app.rechunk();
  assert.equal(app.book.done,1);
  assert.equal(app.book.total,app.chunks.length);
  assert.ok(app.chunks.length>2);
  assert.equal(app.chunks[0].tr,'Xong');
  assert.equal(new Set(app.chunks.map(c=>c.id)).size,app.chunks.length);
});
test('Dịch lại dùng ngữ cảnh mới, lỗi báo cáo không phục hồi sai bản cũ',async()=>{
  let count=0;
  const app=translationContext({fail:stage=>stage==='commit'&&++count===2?'abort':null});
  Object.assign(app,{running:false,confirm:()=>true,lock(){},unlock(){},renderAll(){},AbortController});
  app.cfg.model='mock';
  vm.runInContext(section('async function redoChapter(', '/* ---------- Chia đoạn'),app);
  app.chunks=[0,1].map(idx=>({idx,ch:1,title:'Một',src:'Source',tr:'Cũ'}));
  app.translateChunk=async(c,_,depth,draft)=>{
    if(c.idx===1){assert.equal(draft[0].tr,'Mới');assert.equal(app.chunks[0].tr,'Cũ')}
    return {tr:'Mới'};
  };
  await app.redoChapter(app.chunks);
  assert.equal(count,2);
  assert.equal(app.book.done,2);
  assert.ok(app.chunks.every(c=>c.tr==='Mới'));
  assert.equal(app.book.report,undefined);
});
test('Bộ đếm trung vị lấy mốc đã lưu, tính lại khi sửa cùng số đoạn',async()=>{
  const app=translationContext();
  app.book.id='book';
  app.chunks=Array.from({length:21},(_,idx)=>({idx,ch:0,title:'A',src:'word '.repeat(60),tr:''}));
  app.translateChunk=async()=>({tr:'từ '.repeat(90)});
  await app.translateAll();
  assert.equal(app.bookRho(),1.5);
  await app.editChunks(app.chunks,c=>{c.tr='từ '.repeat(60)});
  assert.equal(app.bookRho(),1);
});
test('Nâng cache, mở trang và bảng Hán-Việt khi mất mạng, không giữ yêu cầu API',async()=>{
  const worker=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
  const ver=html.match(/const APP_VER="(\d+)"/)[1],name='dich-truyen-v'+ver;
  const origin='https://example.test',events={},stores=new Map();
  for(const key of ['dich-truyen-v40','fonts-v1','covers-v1'])stores.set(key,new Map());
  const caches={
    async open(key){
      if(!stores.has(key))stores.set(key,new Map());
      const add=async path=>stores.get(key).set(path,{ok:true,path});
      return {add,addAll:requests=>Promise.all(requests.map(req=>add(req.path)))};
    },
    async keys(){return [...stores.keys()]},
    async delete(key){return stores.delete(key)},
    async match(req){return stores.get(name)?.get(new URL(req.url).pathname.slice(1))}
  };
  const self={location:{origin,href:origin+"/sw.js"},clients:{claim(){}},skipWaiting(){},addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(worker,{self,caches,URL,Request:class{constructor(path){this.path=path}},setTimeout(){},fetch:async()=>{throw new Error('offline')}});
  for(const key of ['install','activate']){
    let pending;
    events[key]({waitUntil:p=>pending=p});
    await pending;
  }
  assert.ok(!stores.has('dich-truyen-v40')&&stores.has('fonts-v1')&&stores.has('covers-v1'));
  for(const path of ['dich-truyen.html','book-input.js','book-profile.js','book-profile-ui.js','translation-memory.js','api-ops.js','api-ops-ui.js','epub-check.js','epub-publish.js','review-engine.js','review-panel.js','hanviet/hanviet.js','hanviet/chars.json','hanviet/words.json']){
    let response;
    events.fetch({request:{method:'GET',url:origin+'/'+path},respondWith:p=>response=p});
    assert.equal((await response).path,path);
  }
  events.fetch({request:{method:'GET',url:'https://api.example.test/items'},respondWith:()=>assert.fail('API')});
});
