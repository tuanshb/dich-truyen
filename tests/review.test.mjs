import {score} from './review.bench.mjs';
import {appSource} from './app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../review-engine.js';
import '../book-profile.js';
import '../api-ops.js';
const R=globalThis.ReviewEngine;
const row=(tr='Cô bước chậm.',src='She walked slowly.',idx=0)=>({id:'b:'+idx,bookId:'b',idx,ch:idx,tr,src,title:'Chương '+(idx+1)});
const change=(before='bước',after='đi',kind='style',line=1)=>({line,before,after,kind,reason:'Sát nghĩa hơn'});
function config(list,mode='smart',verdict='yes',adjudication='yes'){
  const calls=[];
  return {job:mode,mode,ai:true,calls,async ask(stage,sys,input){
    calls.push(stage);
    const {revision,proposals,source}=JSON.parse(input);
    if(proposals)return JSON.stringify({revision,checks:proposals.map(p=>({id:p.id,
      decision:stage==='judge'?adjudication:verdict,evidence:source,reason:'Có trong câu nguồn'}))});
    const patches=Array.isArray(list)?(stage==='compare'?list:[]):list[stage]||[];
    return JSON.stringify({revision,patches});
  }};
}
const offline={job:'offline',ai:false};
const resume=(c,q)=>({...c,tr:q.head,review:q});
test('Kỹ thuật giữ số, lề, xuống dòng, mốc ban đầu và đảo ngược đầy đủ',async()=>{
  const c=row('\ufeffCô  bước !  \n  Chờ 10  000 đồng.\n\tNày,  bạn.');
  const q=await R.process(c,offline);
  assert.equal(q.head,'Cô bước!\n  Chờ 10  000 đồng.\n\tNày,  bạn.');
  assert.equal(q.log.length,4);assert.ok(q.log.every(x=>x.inverse));
  assert.equal(R.snapshot(q,0),c.tr);assert.equal(R.snapshot(q,q.rev),q.head);
  assert.equal(await R.process(resume(c,q),offline),null);
  assert.deepEqual(R.undo(q,()=>true),{count:4,skipped:0});
  assert.equal(q.head,c.tr);assert.equal(R.snapshot(q,q.rev),c.tr);
});
test('Thận trọng chỉ tự sửa kỹ thuật, người dùng có thể duyệt, sửa tay hoặc bác',async()=>{
  for(const action of ['approve','edit','reject']){
    const ctx=config([change()],'careful'),q=await R.process(row('Cô  bước chậm.'),ctx);
    assert.deepEqual(ctx.calls,['compare','literary']);assert.equal(q.pending.length,1);
    assert.equal(q.head,'Cô bước chậm.');
    R.decide(q,q.pending[0].id,action,ctx,'rảo bước');
    assert.equal(q.head,{approve:'Cô đi chậm.',edit:'Cô rảo bước chậm.',reject:'Cô bước chậm.'}[action]);
    assert.equal(q.pending.length,0);
    assert.throws(()=>R.decide(q,1,'approve',ctx),/thay đổi/);
    assert.equal(R.snapshot(q,q.rev),q.head);
  }
});
test('Thông minh đối chiếu trước, biên tập sau, xác minh riêng từng lô rồi lưu mốc',async()=>{
  const ctx=config({compare:[change('bước','đi','meaning')],literary:[change('chậm','chậm rãi')]});
  const q=await R.process(row(),ctx);
  assert.deepEqual(ctx.calls,['compare','verify','literary','verify']);
  assert.deepEqual(q.marks.map(m=>R.snapshot(q,m.rev)),['Cô bước chậm.','Cô đi chậm.','Cô đi chậm rãi.']);
  assert.ok(q.log.every(e=>e.check.evidence&&e.inverse));
  assert.equal(q.pending.length,0);
  assert.equal(await R.process(resume(row(),q),ctx),null);
});
test('Bất đồng chỉ phân xử ở mức tối đa, chưa rõ không tự sửa',async()=>{
  for(const [mode,first,last,applied,n] of [['smart','no','yes',false,0],['max','no','yes',true,1],['max','no','no',false,1],['max','unsure','yes',false,0]]){
    const ctx=config([change('bước','đi','meaning')],mode,first,last);
    const q=await R.process(row(),ctx);
    assert.equal(ctx.calls.filter(x=>x==='judge').length,n);
    assert.equal(q.head===row().tr,!applied);assert.equal(q.pending.length,Number(!applied));
  }
});
test('Bản vá cần dòng, phiên bản, chuỗi duy nhất và không chồng lấn',()=>{
  const q=R.begin(row('đi đi\nCô bước chậm.'));
  const parse=(patches,revision=0)=>R.decode(q,JSON.stringify({revision,patches}));
  assert.throws(()=>parse([change('đi','bước')]),/duy nhất/);
  assert.throws(()=>parse([change()],1),/Phiên bản/);
  assert.throws(()=>parse([{...change(),line:0}]));
  assert.throws(()=>parse([change('bước','đi','style',2),change('bước chậm','dừng','style',2)]),/chồng lấn/);
  assert.throws(()=>parse([change('bước','đi\nkhỏi','style',2)]));
  assert.equal(parse([change('bước','đi','style',2)])[0].at,9);
});
test('Từ chối thay đổi số, phủ định, người nói, tên, dạng khóa và ngoại lệ mơ hồ',async()=>{
  for(const [tr,before,after,extra,kind] of [
    ['Giá 12 đồng.','12','21'],['Cô không đi.','không đi','đi'],['Paul nói.','Paul','Bart'],
    ['“Chào!”','“Chào!”','Chào!'],['anh gọi em','anh gọi em','em gọi anh',{},'address'],
    ['anh gọi em','em','nàng',{protected:['em']},'address'],
    ['anh gọi em','gọi','mời',{ambiguous:true}],['anh gọi em','gọi','mời',{locked:()=>['vi phạm']}]
  ]){
    const ctx=Object.assign(config([change(before,after,kind)],'max'),extra);
    const q=await R.process(row(tr),ctx);
    assert.equal(q.head,tr);assert.ok(q.pending[0].block);
    assert.ok(!ctx.calls.includes('verify'));assert.throws(()=>R.decide(q,q.pending[0].id,'approve',ctx));
  }
});
test('JSON hỏng, thiếu bằng chứng hoặc mạng lỗi không ghi đè bản dịch, chạy lại từ bước còn thiếu',async()=>{
  for(const type of ['json','evidence','network']){
    const ctx=config({literary:[change()]}),ask=ctx.ask;
    ctx.ask=async(stage,...args)=>{
      if(stage!=='verify')return ask(stage,...args);
      if(type==='json')return '{broken';
      if(type==='network')throw Error('network');
      return JSON.stringify({revision:0,checks:[{id:0,decision:'yes',reason:'Đồng ý',evidence:'nội dung tự bịa'}]});
    };
    const c=row(),q=await R.process(c,ctx);
    assert.equal(q.head,c.tr);assert.equal(q.error,'literary');
    assert.deepEqual(q.done,['technical','compare']);
    const retry=config({literary:[change()]}),r=await R.process(resume(c,q),retry);
    assert.deepEqual(retry.calls,['literary','verify']);assert.equal(r.head,'Cô đi chậm.');
  }
});
test('Duyệt nhiều vị trí cùng đoạn cập nhật chỉ số, hoàn tác riêng không xóa phần sau',async()=>{
  const ctx=config([change(),change('chậm','thật chậm')],'careful');
  const q=await R.process(row(),ctx);
  const a=q.pending.find(x=>x.before==='bước'),b=q.pending.find(x=>x.before==='chậm');
  R.decide(q,a.id,'approve',ctx);R.decide(q,b.id,'edit',ctx,'thật chậm');
  assert.equal(q.head,'Cô đi thật chậm.');
  assert.equal(R.undo(q,x=>x.rev===1).count,1);assert.equal(q.head,'Cô bước thật chậm.');
  assert.equal(R.undo(q,()=>true).count,0);assert.equal(q.head,'Cô bước thật chậm.');
  assert.equal(R.undo(q,()=>true,true).count,1);assert.equal(q.head,row().tr);
});
test('Hoàn tác bỏ qua chỗ người dùng đã sửa sau đó, không áp dụng đề xuất cũ',async()=>{
  const ctx=config([change()]),q=await R.process(row(),ctx);
  const edited=R.begin({...row('Cô đi nhanh.'),review:q});
  assert.equal(edited.log.at(-1).kind,'external');
  assert.deepEqual(R.undo(edited,()=>true),{count:0,skipped:1});
  assert.equal(edited.head,'Cô đi nhanh.');
  assert.throws(()=>R.begin({...row(undefined,'Another source'),review:q}),/Nguyên tác/);
});
test('Ghi nhớ không vượt khóa, vẫn xác minh diễn đạt và không tự duyệt mơ hồ',async()=>{
  for(const action of ['approve','reject','conflict']){
    const p=change(),ctx=config([p],'careful');ctx.memory=new Map([[R.key(p),action]]);
    const q=await R.process(row(),ctx);
    assert.equal(q.pending.length,Number(action==='conflict'));assert.equal(ctx.calls.includes('verify'),action==='approve');
    assert.equal(q.head===row().tr,action!=='approve');
  }
});
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const html=appSource();
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const line=a=>html.split('\n').find(x=>x.startsWith(a));
const code=[section('const tx=', 'const all='),section('const SEP_LINE=', 'function appendGlossary('),
  section('const STOPN=', '/* ----- Mẫu, nhập file'),line('const HAN='),line('const qaCjk='),line('const qaUnits='),
  section('function qaNumbers(', 'function qaChapter('),line('const isTr='),read('review-panel.js')].join('\n');
const options={scope:'offline',mode:'smart',choices:[],series:'',autoRun:false};
function setup(rows=[row('Cô  bước chậm.')]){
  const book={id:'b',tl:'Tiếng Việt',report:{at:1}},db={data:{books:{b:structuredClone(book)},chunks:Object.fromEntries(rows.map(c=>[c.id,structuredClone(c)]))},writes:0,
    transaction(st,mode){
      assert.equal(mode,'readwrite');assert.deepEqual([...st],['books','chunks']);
      const reads=[],draft=structuredClone(db.data);
      let aborted=false;
      const t={abort(){aborted=true},objectStore(name){return {
        get(id){const req={transaction:t};reads.push(()=>{req.result=draft[name][id];req.onsuccess()});return req},
        put(value){if(db.fail===name)throw Error('DataCloneError');draft[name][value.id]=structuredClone(value)}
      }}};
      queueMicrotask(()=>{
        for(const next of reads)if(!aborted)next();
        if(aborted||db.fail==='commit'){t.error=new Error('QuotaExceededError');t.onabort()}
        else{db.data=draft;db.writes++;t.oncomplete()}
      });
      return t;
    }};
  const app=vm.createContext({book,db,books:[book],chunks:rows,active:()=>rows,ReviewEngine:R,BookProfile,ApiOps,
    cfg:{model:'first',delay:0},fbList:()=>['second'],rhoC:{b:'b'},abort:new AbortController(),keys:()=>['dummy'],
    tlCjk:()=>false,capLeft:()=>true,say(){},running:false,navigator:{},AbortController,DOMException,
    el:(tag,props,...children)=>({tag,...props,children,append(...a){children.push(...a)}})});
  vm.runInContext(code,app);
  app.run=opt=>app.ReviewPanel.run(book,{...options,...opt});
  return app;
}
test('IndexedDB lưu bản sửa, mốc và bản đảo cùng giao dịch, chạy lại không ghi trùng',async()=>{
  const a=setup();a.chunks[0].sum='cũ';
  await a.run();
  assert.equal(a.db.data.chunks['b:0'].tr,'Cô bước chậm.');
  assert.equal(a.db.data.chunks['b:0'].review.log[0].inverse.after,'  ');
  assert.equal(a.db.data.books.b.report,undefined);assert.equal(a.chunks[0].sum,undefined);
  assert.equal(a.db.writes,1);await a.run();assert.equal(a.db.writes,1);
});
test('Lỗi lưu và thay đổi từ tab khác hủy cả giao dịch trước khi cập nhật giao diện',async()=>{
  for(const fault of ['books','chunks','commit','tr','revision','rules']){
    const a=setup(),old=structuredClone(a.chunks);
    a.db.fail=fault;
    if(fault==='tr')a.db.data.chunks['b:0'].tr='Vừa sửa tay';
    if(fault==='revision')a.db.data.chunks['b:0'].review={stamp:33};
    if(fault==='rules')a.db.data.books.b.gl='Đã sửa';
    const before=structuredClone(a.db.data);
    await assert.rejects(a.run(),/DataClone|Quota|thay đổi/);
    assert.deepEqual(a.db.data,before);assert.deepEqual(a.chunks,old);assert.equal(a.book.report.at,1);
  }
});
test('Kiểm tra dung lượng, giới hạn lượt gọi và dừng trước khi ghi',async()=>{
  for(const fault of ['storage','cap','stop']){
    const a=setup();
    if(fault==='storage')a.navigator.storage={estimate:async()=>({usage:95,quota:100})};
    if(fault==='cap')a.capLeft=()=>false;
    if(fault==='stop')a.abort.abort();
    await assert.rejects(a.run({scope:'all'}));assert.equal(a.db.writes,0);
  }
});
test('Lỗi chương đầu không chặn chương sau, tự xác minh bằng model dự phòng',async()=>{
  const a=setup([row(),row(undefined,undefined,1)]),calls=[];
  a.ask=async(sys,user,sg,mdl)=>{
    calls.push(mdl);
    if(calls.length===1)throw Error('network');
    const d=JSON.parse(user);
    if(d.proposals)return JSON.stringify({revision:d.revision,checks:[{id:0,decision:'yes',reason:'Đúng',evidence:d.source}]});
    return JSON.stringify({revision:d.revision,patches:d.revision?[]:[change()]});
  };
  await a.run({scope:'all'});
  assert.deepEqual(calls,['first','first','second','first']);
  assert.equal(a.chunks[0].review.error,'compare');assert.equal(a.chunks[1].tr,'Cô đi chậm.');
  await a.run({scope:'all'});assert.equal(calls.length,7);assert.equal(a.chunks[0].tr,'Cô đi chậm.');
});
test('Chỉ gửi đoạn có cảnh báo và không chấp nhận đổi tiền hoặc đơn vị',async()=>{
  const a=setup([row(),row('Giá 13 USD.','Price 12 USD.',1)]);
  a.ask=async(sys,user)=>{
    const data=JSON.parse(user);
    assert.equal(data.source,'Price 12 USD.');
    return JSON.stringify({revision:data.revision,patches:[change('USD','EUR')]});
  };
  await a.run({scope:'suspect'});
  assert.equal(a.chunks[0].review,undefined);
  assert.ok(a.chunks[1].review.pending[0].block);
  assert.equal(a.chunks[1].tr,'Giá 13 USD.');
  assert.ok(a.chunks[1].review.alerts.length);
});
test('Chỉ dùng quyết định theo bộ khi đã chọn, không dùng khi sách bật từ điển riêng',()=>{
  const a=setup(),opt={...options,series:'Bộ A'};
  a.books.push({id:'c',reviewPrefs:{series:'Bộ A',choices:[{scope:'series',key:'x',action:'reject'},{scope:'book',key:'y',action:'approve'}]}});
  assert.equal(a.ReviewPanel.choices(a.book,options).size,0);
  assert.deepEqual(structuredClone([...a.ReviewPanel.choices(a.book,opt)]),[['x','reject']]);
  a.book.ownGl=true;assert.equal(a.ReviewPanel.choices(a.book,opt).size,0);
});
test('Giao diện chỉ hiện hàng đợi trước, giữ chế độ cũ khi chưa bật',async()=>{
  const a=setup(),flatten=x=>x?.tag?[x,...x.children.flatMap(flatten)]:[];
  await a.run();
  const ui=flatten(a.ReviewPanel.section(a.book));
  assert.ok(ui.some(x=>x.selected&&x.value==='smart'));
  assert.ok(ui.some(x=>x.selected&&x.value==='suspect'));
  assert.ok(ui.some(x=>x.type==='checkbox'&&!x.checked));
  assert.ok(ui.some(x=>x.textContent==='Mở toàn bộ lịch sử'));
  assert.equal(a.book.reviewPrefs,undefined);
});
test('Duyệt nhóm qua giao diện, tách ngoại lệ, ghi nhớ và hoàn tác trong lịch sử',async()=>{
  const a=setup([row(),row(undefined,undefined,1)]);
  a.ask=async(sys,user)=>JSON.stringify({revision:JSON.parse(user).revision,patches:[change()]});
  await a.run({scope:'all',mode:'careful'});
  const widgets=root=>root?.tag?[root,...root.children.flatMap(widgets)]:[];
  let tree;
  const render=()=>{tree=a.ReviewPanel.section(a.book)};
  Object.assign(a,{renderWs:render,renderAll:render,lock(){},unlock(){},confirm:()=>true});
  render();
  const group=widgets(tree).find(x=>x.tag==='details'&&x.children[0].textContent.includes('2 vị trí'));
  assert.ok(group);group.open=true;group.ontoggle();
  const fields=widgets(group);
  fields.find(x=>x.tag==='select').value='book';
  fields.filter(x=>x.type==='checkbox')[1].checked=false;
  await fields.find(x=>x.textContent==='Duyệt các vị trí đã chọn').on.click();
  assert.equal(a.chunks[0].tr,'Cô đi chậm.');assert.equal(a.chunks[1].tr,row().tr);
  assert.equal(a.db.data.books.b.reviewPrefs.choices[0].scope,'book');
  assert.equal(a.db.data.chunks['b:1'].review.pending.length,1);
  widgets(tree).find(x=>x.textContent==='Mở toàn bộ lịch sử').on.click();
  await widgets(tree).find(x=>x.textContent==='Hoàn tác #1').on.click();
  assert.equal(a.chunks[0].tr,row().tr);assert.equal(a.db.data.chunks['b:0'].review.log.at(-1).undoOf,1);
});
test('Đoạn đang chờ xác minh không được ghi đè sửa tay trong bộ nhớ',async()=>{
  const a=setup();a.ask=async()=>{a.chunks[0].tr='Bản vừa sửa';return '{"revision":1,"patches":[]}'};
  await assert.rejects(a.run({scope:'all'}),/thay đổi/);
  assert.equal(a.db.writes,0);assert.equal(a.chunks[0].tr,'Bản vừa sửa');
});
test('Khóa thay đổi buộc đối chiếu lại. Sửa tay chỉ khôi phục số trùng nguồn',async()=>{
  const c=row('Giá 14 USD.','Price 12 USD.'),ctx=config([change('14','12','meaning')]);
  ctx.rules='old';
  const q=await R.process(c,ctx),id=q.pending[0].id;
  assert.throws(()=>R.decide(q,id,'edit',{...ctx,rules:'new'},'12'),/Quy ước/);
  assert.throws(()=>R.decide(q,id,'approve',ctx),/số/);
  assert.throws(()=>R.decide(q,id,'edit',ctx,'11'),/số/);
  R.decide(q,id,'edit',ctx,'12');assert.equal(q.head,'Giá 12 USD.');
});
test('Nhận diện chuỗi nhiễu và tên đã khóa, không gạt cảnh báo hoặc dừng chương khác',async()=>{
  const a=setup([row('�'),row('Ân  nói.','Anne said.',1)]);
  a.book.profile={names:[{source:'Anne',preferred:'An',rejected:['Ân'],status:'locked'}]};
  a.db.data.books.b.profile=structuredClone(a.book.profile);
  await a.run();
  assert.ok(a.chunks[0].review.alerts.length);
  assert.match(a.chunks[1].review.alerts.join(' '),/tên khóa/);
  assert.equal(a.chunks[1].tr,'Ân nói.');
});
test('Không nhận thay đổi người nói do AI gắn nhãn xưng hô',async()=>{
  const q=await R.process(row('“Chào”, anh nói.'),config([change('anh','em','address')]));
  assert.equal(q.head,'“Chào”, anh nói.');assert.match(q.pending[0].block,/người nói/);
});
test('Xét lại theo yêu cầu mới gọi lại hai bước AI trên đoạn đã hoàn tất',async()=>{
  const a=setup([row()]);let calls=0;
  a.ask=async()=>{calls++;return '{"revision":0,"patches":[]}'};
  const opt={...options,scope:'all'};
  await a.run(opt);await a.run(opt);assert.equal(calls,2);
  await a.ReviewPanel.run(a.book,opt,true);assert.equal(calls,4);
});
test('Câu rất ngắn vẫn cần xác minh, phân biệt thay một từ và mất cả cụm',async()=>{
  const good=config([change('đóng','mở','meaning')]),c=row('Cửa đóng.','The door opened.');
  assert.equal((await R.process(c,good)).head,'Cửa mở.');
  assert.ok(good.calls.includes('verify'));
  const dropped=await R.process(row('Cửa đóng rồi.'),config([change('đóng rồi','mở')]));
  assert.match(dropped.pending[0].block,/Độ dài/);
});
test('Không tự sửa khi phát sinh cảnh báo sau thay đổi',async()=>{
  const ctx=config([change()]);ctx.scan=t=>t.includes(' đi ')?['Cảnh báo mới']:[];
  const q=await R.process(row(),ctx);
  assert.equal(q.head,row().tr);assert.match(q.pending[0].block,/cảnh báo/);
});
test('Bốn gói dùng chung mức duyệt, chỉ Xuất bản kiểm định và liệt kê ngoại lệ',async()=>{
  for(const [plan,total] of [['economy',0],['standard',0],['quality',2],['publish',3]]){
    const a=setup([row()]);a.cfg.ops={enabled:true,plan};
    const calls=[];
    a.ask=async(sys,user,sg,m,opt)=>{
      calls.push(opt.task);
      const d=JSON.parse(user);
      if(opt.task==='audit')return JSON.stringify({revision:d.revision,issues:[{line:1,quote:'chậm',reason:'Xem lại sắc thái'}]});
      return JSON.stringify({revision:d.revision,patches:[]});
    };
    const prefs={...options,mode:'careful'};
    assert.equal(a.ReviewPanel.planOptions(prefs).mode,'careful');
    await a.run(prefs);assert.equal(calls.length,total);
    await a.run(prefs);assert.equal(calls.length,total);
    if(plan==='publish'){
      const report=a.ReviewPanel.report(a.chunks);
      assert.match(report,/1\/1/);assert.match(report,/Xem lại sắc thái/);
      a.chunks[0].tr='Bản sửa mới';assert.match(a.ReviewPanel.report(a.chunks),/0\/1/);
    }
  }
});
test('Không vượt trần để phân xử, khi tiếp tục không lặp bước đã lưu',async()=>{
  const a=setup([row()]),calls=[];
  a.cfg.ops={enabled:true,plan:'quality'};
  let allowed=false;
  a.ask=async(sys,user,sg,m,opt)=>{
    const {revision}=JSON.parse(user);
    if(opt.task==='judge'&&!allowed)throw ApiOps.stop('Không đủ ngân sách');
    calls.push(opt.task);
    if(opt.task==='judge'||opt.task==='verify')return JSON.stringify({revision,checks:[{id:0,decision:opt.task==='judge'?'yes':'no',reason:'Kiểm tra',evidence:row().src}]});
    return JSON.stringify({revision,patches:opt.task==='literary'?[change()]:[]});
  };
  await assert.rejects(a.run({mode:'max'}),/ngân sách/);
  assert.equal(a.chunks[0].tr,row().tr);assert.equal(a.chunks[0].review.error,'literary');
  assert.deepEqual(calls,['compare','literary','verify']);allowed=true;
  await a.run({mode:'max'});
  assert.equal(calls.filter(x=>x==='compare').length,1);assert.equal(a.chunks[0].tr,'Cô đi chậm.');
});
test('Kiểm định lỗi dữ liệu không công nhận hoàn tất, chỉ thử lại bước cuối',async()=>{
  const a=setup([row()]);a.cfg.ops={enabled:true,plan:'publish'};
  let n=0;
  a.ask=async(sys,user,sg,m,opt)=>{
    n++;
    if(opt.task==='audit')return n===3?'{"revision":0,"issues":[{"line":2,"reason":"Sai","quote":"không có"}]}':'{"revision":0,"issues":[]}';
    return '{"revision":0,"patches":[]}';
  };
  await a.run();assert.equal(a.chunks[0].review.error,'audit');assert.match(a.ReviewPanel.report(a.chunks),/0\/1/);
  await a.run();assert.equal(n,4);assert.match(a.ReviewPanel.report(a.chunks),/1\/1/);
});

test('Tỷ lệ chờ duyệt tính cả kiểm định đã cũ và lỗi chưa duyệt, mỗi mẫu chỉ tính một lần',()=>{
  const issue={line:1,quote:'Mưa',reason:'Cần đối chiếu'};
  const samples=[{issues:[issue,issue]},{stale:true,issues:[]},{checked:1,issues:[issue]},{issues:[]}]
    .map(audit=>({src:'Rain',tr:'Mưa',expected:'Mưa',q:{pending:[],alerts:[],audit}}));
  const result=score(samples);
  assert.equal(result.pending,2);
  assert.equal(result.pendingPct,50);
  assert.equal(result.unchangedCorrect,2);
  samples[0].q.pending.push({});
  assert.equal(score(samples).pending,2);
});
