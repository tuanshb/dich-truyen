import {appSource} from './app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../api-ops.js';
const A=globalThis.ApiOps;
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const html=appSource(),section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const line=a=>html.split('\n').find(x=>x.startsWith(a));
const settings=opt=>A.settings({enabled:true,output:128,...opt});
const req=(extra={})=>({day:'today',sys:'S',user:'U',meta:{},model:'m',...extra});
// Tuần tự hóa giao dịch như IndexedDB, kể cả khi có hai tab.
function storage(){
  const rows=new Map();let queue=Promise.resolve();
  const db={transaction(name){
    assert.equal(name,'kv');
    let ended=false,write,request,key;
    const t={abort(){ended=true},objectStore:()=>({
      get(id){key=id;request={};return request},
      put(row){write=structuredClone(row)}
    })};
    queue=queue.then(()=>{
      request.result=structuredClone(rows.get(key));request.onsuccess();
      if(ended||db.fail){t.onabort();return}
      if(write)rows.set(key,write);
      t.oncomplete();
    });
    return t;
  }};
  return {db,rows,store:A.database(()=>db)};
}
test('Bốn cấu hình độc lập mức duyệt và phân tuyến giữ model chỉ định',()=>{
  const p=settings({easy:'light',hard:'pro'});
  assert.deepEqual(Object.keys(A.plans).map(A.scope),['offline','suspect','all','all']);
  assert.equal(A.route(p,'main',{task:'translate'}),'light');
  assert.equal(A.route(p,'main',{task:'translate',hard:true}),'pro');
  assert.equal(A.route(p,'second',{task:'verify',independent:true}),'second');
  assert.equal(A.route(p,'main',{task:'judge'}),'pro');
  assert.equal(A.route(p,'test',{task:'translate',explicit:true}),'test');
  assert.equal(A.route(p,'main',{}),'main');
  for(const bad of [{attempts:0},{parallel:1.5},{cost:-1},{timeout:0},{plan:'off'},{cost:1},{prices:'m|1|-1'},{prices:'m|1|2\nm|2|3'}]){
    assert.throws(()=>settings(bad),e=>e.budget);
  }
});
test('Hai tab cùng đặt chỗ chỉ được gửi lượt vừa trần, đối soát và mở ngày mới',async()=>{
  const {store}=storage(),a=A.create(store),b=A.create(store),p=settings({tokens:400});
  let release;
  const one=req(),gate=new Promise(done=>release=done);
  const job=a.meter(p,one,async()=>{await gate;one.meta.u={i:10,o:2};return 'OK'});
  await assert.rejects(b.meter(p,req(),()=>assert.fail()),/token/);
  assert.equal((await b.read('today')).tokens,386);
  release();assert.equal(await job,'OK');
  assert.equal((await b.read('today')).tokens,12);
  await b.meter(p,req(),()=>1);
  assert.equal((await b.read('today')).tokens,398);
  assert.equal((await b.read('tomorrow')).tokens,0);
});
test('Tính giá riêng cho model dự phòng, chặn thiếu giá và thiếu tiền trước khi gửi',async()=>{
  const m=A.create(storage().store),p=settings({prices:'m|1|2\npro|20|50',cost:.001});
  for(const model of ['pro','m,pro','other'])await assert.rejects(m.meter(p,req({model}),()=>assert.fail()),/tiền|đơn giá/);
  const r=req();await m.meter(p,r,()=>{r.meta.u={i:13,o:5,c:6}});
  const d=await m.read('today');assert.equal(d.micro,23);assert.equal(d.calls,1);assert.equal(d.tokens,18);
});
test('Mất mạng, thiếu usage và dừng sau gửi giữ dự phòng. HTTP 429 chỉ tính lượt',async()=>{
  const m=A.create(storage().store),p=settings();
  for(const status of [429,503,0])await assert.rejects(m.meter(p,req(),async()=>{throw Object.assign(Error('fail'),{status})}));
  const ac=new AbortController();
  await assert.rejects(m.meter(p,req({signal:ac.signal}),()=>{ac.abort();return 'no'}),{name:'AbortError'});
  await m.meter(p,req(),()=>1);
  const d=await m.read('today');
  assert.equal(d.calls,5);assert.equal(d.tokens,4*386);assert.equal(d.unknown,4);assert.equal(d.active,0);
  await assert.rejects(m.meter(p,req({cap:5}),()=>assert.fail()),/lượt/);
  await assert.rejects(m.meter(settings({cost:1,prices:'m|1|2'}),req(),()=>assert.fail()),/chưa định giá/);
});
test('Không có sổ ghi được thì không phát sinh yêu cầu',async()=>{
  const {store,db}=storage();db.fail=true;
  await assert.rejects(A.create(store).meter(settings(),req(),()=>assert.fail()),/ngân sách/);
});
test('Đặt giới hạn đồng thời và hủy riêng tác vụ còn xếp hàng',async()=>{
  const m=A.create(storage().store);let active=0,peak=0,n=0;
  const jobs=Array.from({length:10},()=>m.slot(2,null,async()=>{
    active++;n++;peak=Math.max(peak,active);await new Promise(ok=>setTimeout(ok,2));active--;
  }));
  const ac=new AbortController(),canceled=m.slot(2,ac.signal,()=>assert.fail());
  ac.abort();await assert.rejects(canceled,{name:'AbortError'});await Promise.all(jobs);
  assert.equal(peak,2);assert.equal(n,10);
});
test('Hết thời gian khi đang gửi, ngân sách không tự hoàn lại',async()=>{
  const m=A.create(storage().store);
  await assert.rejects(m.meter(settings({timeout:1}),req(),signal=>new Promise((ok,no)=>{
    signal.addEventListener('abort',()=>no(signal.reason));
  })),{name:'TimeoutError'});
  assert.equal((await m.read('today')).unknown,1);
});
test('Ô cache trùng tiền tố không dùng nhầm phản hồi và cache hết hạn được thay thế',async()=>{
  const {rows,store}=storage(),m=A.create(store);
  let calls=0;
  const load=key=>m.cached(key,async write=>{const out='V'+(++calls);await write(out);return {out}});
  assert.equal((await load('001')).out,'V1');assert.equal((await load('001')).hit,true);
  assert.equal((await load('002')).out,'V2');
  rows.get('ops-cache:00').v.until=0;assert.equal((await load('002')).out,'V3');
});
const program=[
  line('const estTok='),section('const fail=', '/* allKeys:'),
  section('const LOG=', 'function logPanel('),section('const OV=', '/* Cách đưa bảng thuật ngữ'),
  'globalThis.logs=LOG;globalThis.overload=OV;',read('api-ops-ui.js')
].join('\n');
function appContext(options={},mock=async()=>({})){
  const {db,rows}=storage(),calls=[],secret='private-key-123456';
  const a=vm.createContext({ApiOps:A,db,AbortController,AbortSignal,DOMException,performance,setTimeout,clearTimeout,
    cfg:{model:'m',model2:'pro',tmo:3,cap:0,prov:'openai',base:'https://example.invalid',ops:settings(options)},
    book:{id:'b'},APP_VER:'39',keys:()=>[secret],allKeys:()=>[secret],pickKey:()=>secret,
    today:()=>'today',usage:()=>({n:calls.length}),bump(){},kCount(){},abort:new AbortController(),
    TK:{i:0,o:0,c:0},lat:{},busyN:{},cool:{},kId:(k,m)=>m,isBusy:()=>false,lockedTo:()=>0,
    quotaOf:()=>({kind:'rpm'}),noteKey(){},noteErr(){},rateOk(){},setStat(){},learnRpm(){},retryMs:()=>0,
    $:()=>null,sleep:async()=>{},rpmGate:async()=>null,capLeft:()=>true,lastTrunc:false,
    fetch:async(url,init)=>{
      const body=JSON.parse(init.body);calls.push(body);
      const result=await mock(body,calls.length);
      if(result.status)return {ok:false,status:result.status,json:async()=>({error:{message:secret+' HTTP error'}})};
      return {ok:true,json:async()=>({choices:[{message:{content:result.out??'Bản dịch'},finish_reason:result.stop||'stop'}],
        usage:{prompt_tokens:20,completion_tokens:10}})};
    }});
  vm.runInContext(program,a);
  const ask=(extra={},src='source')=>a.ask('rules',src,null,null,{meta:{maxOut:1000},task:'translate',accept:()=>true,...extra});
  return {a,calls,rows,ask,secret};
}
test('HTTP 429 lặp lại dừng đúng giới hạn dù bộ đếm cũ được lùi, khóa không vào log',async()=>{
  const {a,ask,secret,calls,rows}=appContext({attempts:2},async()=>({status:429}));
  await assert.rejects(ask(),/hết số lần gửi/);
  assert.equal(calls.length,2);assert.equal(rows.get('ops-day:today').v.tokens,0);
  assert.ok(!JSON.stringify(a.logs).includes(secret));assert.ok(!JSON.stringify([...rows]).includes(secret));
});
test('Lượt thành công sau 429 được đối soát. Cache đồng thời chỉ gọi một lần',async()=>{
  const {a,ask,rows,calls}=appContext({easy:'small',hard:'large'},async(_,n)=>n===1?{status:429}:{});
  const values=await Promise.all([ask(),ask(),ask()]);
  assert.equal(calls.length,2);assert.equal(calls[1].model,'small');assert.equal(calls[1].max_tokens,128);
  assert.deepEqual(values,['Bản dịch','Bản dịch','Bản dịch']);assert.equal(rows.get('ops-day:today').v.tokens,30);
  assert.equal(a.TK.i,20);assert.equal(a.TK.o,10);
  a.cfg.cap=2;
  assert.equal(await ask(),'Bản dịch');await assert.rejects(ask({hard:true}),/lượt/);
  assert.equal(calls.length,2);
});
test('Đổi nguồn, bản dịch, ngữ cảnh, model, phiên bản hoặc quy ước phải bỏ cache',async()=>{
  const {a,ask,calls}=appContext({hard:'large'});
  const base={context:['tr','context']};
  await ask(base);await ask(base);assert.equal(calls.length,1);
  await ask(base,'another');await ask({context:['edit','context']});await ask({context:['tr','next']});
  await ask({...base,hard:true});a.APP_VER='40';await ask(base);a.book.profileRevision=1;await ask(base);
  assert.equal(calls.length,7);assert.equal(calls[4].model,'large');
});
test('Không lưu phản hồi bị cắt, lỗi kiểm tra hoặc yêu cầu xét lại',async()=>{
  const {ask,calls}=appContext({},async(_,n)=>n===1?{stop:'length'}:{});
  await ask();await ask({accept:()=>false});await ask({accept:()=>{throw Error('JSON')}});await ask();
  await ask({force:true});assert.equal(calls.length,5);
});
test('Model dự phòng cũng cần đơn giá. Tắt cấu hình giữ cách gọi cũ',async()=>{
  const {a,calls,ask,rows}=appContext({prices:'m|1|1',cost:1});
  a.overload.fb=1;a.overload.fbUntil=Date.now()+10000;
  await assert.rejects(ask(),/đơn giá/);assert.equal(calls.length,0);
  a.cfg.ops.enabled=false;await ask();await ask();
  assert.equal(calls[0].max_tokens,undefined);assert.equal(calls.length,2);assert.equal(rows.size,0);
});
test('Gemini đặt trần đầu ra và tính cả token suy luận, cache không tăng phí',async()=>{
  const {a,ask,rows}=appContext({output:256,prices:'m|2|5',cost:1});
  a.cfg.prov='gemini';let count=0;
  a.fetch=async(url,init)=>{
    count++;
    const body=JSON.parse(init.body);
    assert.equal(body.generationConfig.maxOutputTokens,256);
    return {ok:true,json:async()=>({usageMetadata:{promptTokenCount:100,candidatesTokenCount:40,thoughtsTokenCount:10,cachedContentTokenCount:35},
      candidates:[{finishReason:'STOP',content:{parts:[{text:'Tốt'}]}}]})};
  };
  assert.equal(await ask(),'Tốt');assert.equal(await ask(),'Tốt');assert.equal(count,1);
  const day=rows.get('ops-day:today').v;
  assert.equal(day.tokens,150);assert.equal(day.micro,450);assert.equal(a.TK.c,35);
});
test('Đổi nhà cung cấp và danh sách nhiều model không tái dùng nhầm kết quả',async()=>{
  const {a,ask,calls}=appContext();await ask();
  a.cfg.base='https://another.invalid';await ask();
  a.cfg.prov='openrouter';a.cfg.model='m,pro';await ask();await ask();
  assert.equal(calls.length,4);
});
test('Màn hình API giữ cấu hình cũ khi nhập sai, áp dụng sau khi sửa',async()=>{
  const {a}=appContext();
  const elements=[],panel={append(){}};
  Object.assign(a,{running:false,edRunning:false,checking:false,mdBusy:false,renderWs(){},$:()=>panel,localStorage:{setItem(){}},
    el:(tag,props,...children)=>{
      const obj={tag,...props,children,checkValidity:()=>true};
      elements.push(obj);return obj;
    }});
  a.ApiOpsUI.mount();
  for(const e of elements)if(e.type==="number")e.value=String(e.value);
  const cost=elements.find(x=>x.children[0]?.startsWith?.('Trần tiền')).children[1];
  const prices=elements.find(x=>x.tag==='textarea'),apply=elements.find(x=>x.textContent==='Áp dụng').on.click;
  cost.value='2.5';apply();assert.equal(a.cfg.ops.cost,0);
  prices.value='m | 3 | 10';apply();assert.equal(a.cfg.ops.cost,2.5);
  a.running=true;cost.value='3.5';apply();assert.equal(a.cfg.ops.cost,2.5);
});
test('Kiểm tra model có sinh nội dung cũng phải giữ chỗ trước khi gọi',async()=>{
  const {a,rows}=appContext({tokens:1});
  let calls=0;
  const send=async()=>{calls++;return new Response(JSON.stringify({usage:{prompt_tokens:10,completion_tokens:4}}))};
  await assert.rejects(a.ApiOpsUI.probe('m',a.abort.signal,send),/token/);
  assert.equal(calls,0);
  a.cfg.ops.tokens=500;await a.ApiOpsUI.probe('m',a.abort.signal,send);
  assert.equal(rows.get('ops-day:today').v.tokens,14);assert.equal(calls,1);
});
test('Dịch lại chủ động bỏ qua cache, phản hồi có thuật ngữ lỗi không được lưu',async()=>{
  const {fixture}=await import('./prompt.bench.mjs');
  const a=fixture(0),c=a.chunks[0],seen=[];
  a.ask=async(sys,user,sg,m,opt)=>{seen.push(opt);return 'Elaine vẫn có quyền kháng cáo trong 14 ngày.'};
  await a.translateOnce(c);
  await a.translateOnce(c,null,0,false,null,a.chunks.slice());
  await a.translateOnce(c,null,0,false,'m');
  assert.deepEqual(seen.map(o=>o.force),[false,true,true]);
  assert.throws(()=>seen[0].accept('Dịch\n===TERMS===[{hỏng}'));
  assert.equal(seen[0].accept('Elaine vẫn có quyền kháng cáo trong 14 ngày.\n===TERMS===[]'),true);
});
test('Số token trả về không đầy đủ giữ nguyên phần dự phòng',async()=>{
  const {a,ask,rows}=appContext();
  a.fetch=async()=>({ok:true,json:async()=>({choices:[{message:{content:'Bản dịch'}}],usage:{prompt_tokens:3}})});
  await ask();
  const d=rows.get('ops-day:today').v;
  assert.equal(d.unknown,1);assert.equal(d.tokens,256+5+6+128);
});
test('Không dùng lại dữ liệu cache hỏng dù mã tra cứu còn đúng',async()=>{
  const {ask,rows,calls}=appContext();
  const opt={accept:out=>out==='Bản dịch'};
  await ask(opt);
  const entry=[...rows.values()].find(r=>r.id.startsWith('ops-cache:'));
  entry.v.out='hỏng';
  assert.equal(await ask(opt),'Bản dịch');assert.equal(calls.length,2);
});
