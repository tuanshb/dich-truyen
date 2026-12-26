import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,readdirSync} from 'node:fs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const page=read('dich-truyen.html'),worker=read('sw.js');
const scripts=Array.from(page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g),([,attrs,body])=>{
  const file=attrs.match(/src="([^"]+)"/)?.[1];
  return {file,defer:attrs.includes('defer'),body:file?read(file):body};
});
const parts=scripts.filter(x=>x.defer).map(x=>x.file);
const origin='https://example.test/dich-truyen/';
test('Trang nạp đủ script theo thứ tự, mỗi tệp đúng một lần và có trong SHELL',()=>{
  const paths=scripts.map(x=>x.file).filter(Boolean);
  assert.equal(paths.length,new Set(paths).size);
  assert.deepEqual(parts.slice().sort(),readdirSync(new URL('../translation/',import.meta.url)).map(x=>'translation/'+x).sort());
  const shell=JSON.parse(worker.match(/^const SHELL = (.*);$/m)[1]);
  for(const file of paths)assert.ok(shell.includes(file),file);
  assert.equal(shell.length,new Set(shell).size);
  assert.ok(parts.indexOf('translation/storage.js')<parts.indexOf('translation/queue.js'));
  assert.ok(parts.indexOf('translation/qa.js')<parts.indexOf('translation/workspace.js'));
  for(const s of scripts)new vm.Script(s.body,{filename:s.file||'dich-truyen.html'});
});

// Bản sao dữ liệu giả dùng chung giữa các lần khởi động. Không mở hồ sơ người dùng.
function database({onTransaction=()=>{},abortStore}={}){
  const stores={books:[{id:'b',title:'Bến cũ',tl:'Tiếng Việt',sl:'Anh',total:1,done:1,gl:'',chars:''}],
    chunks:[{bookId:'b',id:'b:000000',idx:0,ch:0,title:'Một',src:'Rain',tr:'Mưa'}],
    styles:[{id:'s',name:'Mẫu',prompt:'Giữ nguyên tên'}],eds:[],edch:[],kv:[]};
  const transaction=(names,mode)=>{
    onTransaction([names].flat(),mode);
    const jobs=[],staged=structuredClone(stores);
    function request(result){
      const req={result:structuredClone(result)};
      jobs.push(()=>req.onsuccess?.({target:req}));
      return req;
    }
    const t={objectStore(name){
      assert.ok([names].flat().includes(name));
      const rows=staged[name];
      return {
        getAll:()=>request(rows),get:id=>request(rows.find(r=>r.id===id)),
        index:key=>({getAll:id=>request(rows.filter(r=>r[key==='book'?'bookId':key]===id))}),
        put(value){
          assert.equal(mode,'readwrite');
          if(name===abortStore)jobs.push(()=>{
            t.error=new Error('QuotaExceededError');
            t.cancelled=true;
          });
          const i=rows.findIndex(x=>x.id===value.id);
          rows[i<0?rows.length:i]=structuredClone(value);
          return request(value.id);
        }
      };
    },abort(){t.cancelled=true}};
    queueMicrotask(()=>{
      for(const job of jobs){
        if(t.cancelled)break;
        job();
      }
      if(t.cancelled){t.onabort();return}
      if(mode==='readwrite')for(const key of [names].flat())stores[key]=staged[key];
      t.oncomplete();
    });
    return t;
  };
  return {stores,open(name,version){
    assert.equal(name,'dichtruyen');assert.equal(version,3);
    const req={result:{transaction}};
    queueMicrotask(()=>req.onsuccess());return req;
  }};
}
async function launch({missing,db=database(),width=1280,expectFailure=false}={}){
  const fields=new Map(),listeners={},saved=[],alerts=[],storage=new Map(),timers=[];
  const listen=(name,fn)=>(listeners[name]??=[]).push(fn);
  function createElement(tagName){
    return {tagName:tagName.toUpperCase(),style:{setProperty(){}},dataset:{},value:'',children:[],
      set textContent(text){this.label=text;this.children=[]},get textContent(){return this.label||''},
      append(...args){this.children.push(...args);for(const item of args)if(item?.id)fields.set(item.id,item)},
      appendChild(item){this.append(item);return item},after(){},remove(){},get childNodes(){return this.children},getAttribute(k){return this[k]??null},setAttribute(k,v){this[k]=v},addEventListener(){},querySelectorAll(){return []},
      classList:{toggle(){},add(){},remove(){}},click(){},focus(){}};
  }
  for(const [,tag,id] of page.matchAll(/<(\w+)[^>]*?\sid="([^"]+)"/g)){
    if(!fields.has(id))fields.set(id,Object.assign(createElement(tag),{id}));
  }
  const panels=['tabTr','tabEd','tabBt','tabSc'].map(id=>fields.get(id));
  const document={getElementById:id=>fields.get(id)||null,createElement,addEventListener:listen,
    querySelectorAll:selector=>selector.startsWith('main,')?panels:[],documentElement:createElement('html'),
    head:createElement('head'),body:createElement('body'),readyState:'interactive'};
  const ctx=vm.createContext({document,URL,TextDecoder,TextEncoder,Blob,Uint8Array,structuredClone,crypto,
    console,AbortController,DOMException,innerWidth:width,location:new URL('dich-truyen.html',origin),
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    navigator:{},indexedDB:db,addEventListener:listen,removeEventListener(){},
    alert:m=>alerts.push(m),confirm:()=>true,setTimeout(fn){timers.push(fn.name)},clearTimeout(){},setInterval(fn){timers.push(fn.name)},
    fetch:async()=>{throw Error('offline')},saved});
  ctx.window=ctx;ctx.self=ctx;
  const run=code=>vm.runInContext(code,ctx);
  for(const {file,body} of scripts){
    document.currentScript={src:file?origin+file:''};
    if(file&&file===missing){
      for(const fn of listeners.error)fn({target:document.currentScript});
      continue;
    }
    vm.runInContext(body,ctx,{filename:file||'dich-truyen.html'});
  }
  for(const fn of listeners.DOMContentLoaded)await fn();
  run('save=(blob,name)=>saved.push({blob,name})');
  if(!missing&&!expectFailure)assert.equal(fields.get('appBoot').hidden,true,fields.get('bootStatus').textContent);
  return {fields,panels,run,db,saved,alerts,timers};
}
test('Mất tệp lúc nạp trang thì tạm khóa thao tác, cho tải lại và không ghi dữ liệu',async()=>{
  const db=database(),before=structuredClone(db.stores);
  const {fields,panels,timers}=await launch({missing:'translation/qa.js',db});
  assert.ok(panels.every(p=>p.inert));
  assert.ok(!timers.includes("mdAuto"));
  assert.match(fields.get('bootStatus').textContent,/qa\.js/);
  assert.equal(fields.get('bootRetry').hidden,false);
  assert.deepEqual(db.stores,before);
});
test('Mở bản sao v41, đọc truyện, xuất TXT và EPUB, sao lưu, khôi phục rồi mở lại',async()=>{
  const db=database(),before=structuredClone(db.stores);
  const {fields,run,saved,alerts,panels}=await launch({db});
  assert.ok(panels.every(p=>!p.inert));
  assert.deepEqual(db.stores,before);
  await run('openBook("b")');
  assert.equal(run('qaAll().length'),1);
  run('exportTxt();exportBi()');
  assert.match(await saved[0].blob.text(),/Một\n\nMưa/);
  assert.match(await saved[1].blob.text(),/Rain.*Mưa/s);
  await run('exportEpub()');
  assert.equal(saved[2].blob.type,'application/epub+zip');
  await fields.get('bk').onclick();
  const backup=saved.at(-1).blob;
  const copy=JSON.parse(await backup.text());
  assert.deepEqual(copy.chunks,before.chunks);
  assert.ok(!('keys' in copy));
  db.stores.chunks[0].tr='Sửa';
  await fields.get('rsFile').onchange({target:{files:[backup]}});
  assert.match(alerts.at(-1),/khôi phục xong/i);
  const again=await launch({db,width:390});
  await again.run('openBook("b")');
  assert.equal(again.run('chunks[0].tr'),'Mưa');
  assert.equal(again.run('book.done'),1);
});

test('Nhập chương, dịch bằng phản hồi mẫu, quét QA và chuyển sang hai giao diện biên tập',async()=>{
  const {fields,run,db,saved}=await launch({width:390});
  const imported=await run('importChapters({title:"Sách",chapters:[{title:"Chương 1",lines:["Rain fell."]}]})');
  assert.equal(imported.chapters,1);
  run('Object.assign(cfg,{key:"mock",delay:0,threads:1,extract:false});abort=new AbortController();ask=async()=>"Mưa rơi."');
  await run('translateAll()');
  assert.equal(run('book.done'),1);
  assert.equal(db.stores.chunks.at(-1).tr,'Mưa rơi.');
  assert.equal(run('qaScan().rows.length'),1);
  let opened;
  fields.get('btFrame').contentWindow={bientap:{openBook:o=>{opened=o}}};
  await run('toEditor(book)');
  assert.match(opened.tr,/Mưa rơi/);assert.match(opened.src,/Rain fell/);
  await run('localStorage.setItem("dichtruyen:edold","1");toEditor(book)');
  assert.equal(db.stores.edch.length,1);
  run('edTxt()');
  assert.match(await saved.at(-1).blob.text(),/Mưa rơi/);
  await run('edEpub()');
  assert.equal(saved.at(-1).blob.type,'application/epub+zip');
});

function service({failure,optionalFailure}={}){
  const old='dich-truyen-v42',current='dich-truyen-v43';
  const events={},stores=new Map([old,'unrelated','covers-v1','fonts-v1'].map(key=>[key,new Map()]));
  const path=req=>new URL(req.url||req,origin).pathname.slice('/dich-truyen/'.length);
  let skipped=false,claimed=false,network=0;
  class Request{constructor(url,opts){this.url=new URL(url,origin).href;Object.assign(this,opts)}}
  const caches={
    keys:async()=>[...stores.keys()],delete:async key=>stores.delete(key),
    match:async req=>stores.get(current)?.get(path(req)),
    async open(name){
      if(!stores.has(name))stores.set(name,new Map());
      const files=stores.get(name);
      return {
        async addAll(reqs){
          assert.ok(reqs.every(r=>r.cache==='reload'));
          if(reqs.some(r=>path(r)===failure))throw Error('missing '+failure);
          for(const r of reqs)files.set(path(r),{ok:true,path:path(r)});
        },
        async add(url){
          if(url===optionalFailure)throw Error(url);
          files.set(path(url),{ok:true,path:path(url)});
        },
        match:async req=>files.get(path(req))
      };
    }
  };
  const self={location:new URL('sw.js',origin),clients:{claim(){claimed=true}},skipWaiting(){skipped=true},
    addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(worker,{URL,Request,Response,self,caches,setTimeout(){},fetch:async req=>{
    network++;
    if(req.simulate404)return {ok:false,status:404};
    throw Error('offline');
  }});
  function fire(name,request){
    let pending;
    events[name]({request,waitUntil:p=>pending=p,respondWith:p=>pending=p});
    return pending;
  }
  return {fire,stores,current,old,requests:()=>network,skipped:()=>skipped,claimed:()=>claimed};
}
test('Không thay phiên bản đang dùng nếu thiếu một tệp bắt buộc khi cài',async()=>{
  for(const failure of ['dich-truyen.html',...scripts.map(x=>x.file).filter(Boolean)]){
    const s=service({failure});
    await assert.rejects(s.fire('install'),/missing/);
    assert.equal(s.skipped(),false);
    assert.ok(s.stores.has(s.old));assert.equal(s.stores.get(s.current).size,0);
  }
});
test('Nâng từ cache v42, mở lại ngoại tuyến từ thư mục con, giữ cache khác và loại trừ API',async()=>{
  const s=service({optionalFailure:'cover-template.jpg'});
  await s.fire('install');await s.fire('activate');
  assert.ok(s.skipped()&&s.claimed());assert.ok(!s.stores.has(s.old));
  for(const name of ['fonts-v1','covers-v1','unrelated'])assert.ok(s.stores.has(name));
  for(const file of ['dich-truyen.html',...scripts.map(x=>x.file).filter(Boolean)]){
    const req={method:'GET',url:origin+file,destination:file.endsWith('.js')?'script':'document'};
    assert.equal((await s.fire('fetch',req)).path,file);
    if(req.destination==='script')assert.equal((await s.fire('fetch',{...req,simulate404:true})).path,file);
  }
  assert.equal(s.requests(),0);
  assert.equal(s.fire('fetch',{method:'GET',url:'https://provider.example/api'}),undefined);
  assert.equal(s.fire('fetch',{method:'POST',url:origin+'api'}),undefined);
  assert.equal((await s.fire('fetch',{method:'GET',url:origin+'missing.js',destination:'script'})).type,'error');
});

test('IndexedDB từ chối mở thì giữ dữ liệu, không chạy kiểm tra model nền và cho phép thử lại',async()=>{
  const db=database(),before=structuredClone(db.stores);
  db.open=()=>{
    const req={error:new Error('Không có quyền lưu')};
    queueMicrotask(()=>req.onerror());
    return req;
  };
  const {fields,panels,timers}=await launch({db,expectFailure:true});
  assert.ok(panels.every(p=>p.inert));
  assert.equal(fields.get('bootRetry').hidden,false);
  assert.match(fields.get('bootStatus').textContent,/Không có quyền lưu/);
  assert.deepEqual(db.stores,before);
  assert.ok(!timers.includes('mdAuto'));
});

test('Lỗi ghi chương biên tập không được khôi phục dở dang truyện, văn phong hoặc dự án',async()=>{
  const db=database({abortStore:'edch'}),old=structuredClone(db.stores);
  const {fields,alerts}=await launch({db});
  const data={books:[{...old.books[0],title:'Tên mới'}],chunks:[{...old.chunks[0],tr:'Mới'}],
    styles:[{id:'s',name:'Văn phong mới'}],eds:[{id:'p'}],edch:[{id:'p:0',pid:'p'}]};
  await fields.get('rsFile').onchange({target:{files:[new Blob([JSON.stringify(data)])]}});
  assert.match(alerts.at(-1),/QuotaExceededError/);
  assert.deepEqual(db.stores,old);
});

test('Sao lưu lấy cùng một ảnh chụp dữ liệu cho cả năm kho, không đưa kho kv vào tệp',async()=>{
  const calls=[],db=database({onTransaction:(names,mode)=>calls.push([names,mode])});
  const {fields,saved}=await launch({db});
  calls.length=0;
  await fields.get('bk').onclick();
  assert.equal(calls.length,1);
  assert.equal(calls[0][1],'readonly');
  assert.deepEqual(calls[0][0].sort(),['books','chunks','edch','eds','styles']);
  assert.ok(!('kv' in JSON.parse(await saved[0].blob.text())));
});

test('Không khôi phục đè dữ liệu nếu bắt đầu biên tập trong thời gian đọc tệp',async()=>{
  const {fields,run,db,alerts}=await launch(),old=structuredClone(db.stores);
  const file={async text(){
    run('edRunning=true');
    return JSON.stringify({books:[{id:'x',title:'Khác'}],chunks:[]});
  }};
  await fields.get('rsFile').onchange({target:{files:[file]}});
  assert.match(alerts.at(-1),/biên tập/i);
  assert.deepEqual(db.stores,old);
});

test('Khôi phục đủ năm kho trong một giao dịch và giữ khả năng đọc bản sao chỉ có sách, đoạn',async()=>{
  const writes=[],db=database({onTransaction:(names,mode)=>{if(mode==='readwrite')writes.push(names)}});
  const {fields,panels,alerts}=await launch({db});
  const restore=data=>fields.get('rsFile').onchange({target:{files:[new Blob([JSON.stringify(data)])]}});
  const data={books:[{...db.stores.books[0],done:0}],chunks:[{...db.stores.chunks[0],tr:'Cơn mưa'}],
    styles:[{...db.stores.styles[0],name:'Văn phong mới'}],eds:[{id:'p',title:'Dự án'}],
    edch:[{id:'p:0',pid:'p',idx:0,tr:'Sửa lần cuối'}]};
  await restore(data);
  assert.match(alerts.at(-1),/khôi phục xong/i);
  assert.deepEqual(writes,[['chunks','books','styles','eds','edch']]);
  assert.equal(db.stores.books[0].done,1);
  for(const key of ['chunks','styles','eds','edch'])assert.deepEqual(db.stores[key],data[key]);
  await restore({books:data.books,chunks:[{...data.chunks[0],tr:'Mưa'}]});
  assert.match(alerts.at(-1),/khôi phục xong/i);
  assert.deepEqual(writes[1],['chunks','books']);
  assert.equal(db.stores.chunks[0].tr,'Mưa');
  for(const key of ['styles','eds','edch'])assert.deepEqual(db.stores[key],data[key]);
  assert.ok(panels.every(p=>!p.inert));
});

test('Tệp có kho phụ sai định dạng bị từ chối trước khi ghi',async()=>{
  const {fields,db,alerts}=await launch(),old=structuredClone(db.stores);
  const data={books:[{id:'x',title:'Bổ sung'}],chunks:[],eds:'hỏng'};
  await fields.get('rsFile').onchange({target:{files:[new Blob([JSON.stringify(data)])]}});
  assert.match(alerts.at(-1),/định dạng/);
  assert.deepEqual(db.stores,old);
});

const restoreStores=['books','chunks','styles','eds','edch'];
function sampleLibrary(db,count){
  const {stores}=db;
  stores.books[0].total=count;
  stores.books[0].done=count/2;
  stores.chunks=Array.from({length:count},(_,idx)=>({
    id:'b:'+String(idx).padStart(6,'0'),bookId:'b',idx,ch:Math.floor(idx/100),
    src:'Chapter excerpt '+idx+' — It was a rainy day.',title:'Chương '+(Math.floor(idx/100)+1),
    tr:idx%2?'Ngày mưa, đoạn '+idx+'.':'',...(idx%2?{sum:'Tóm tắt '+idx}:{})
  }));
  stores.eds.push({id:'p',title:'Bản sửa',n:100,done:50});
  stores.edch=Array.from({length:100},(_,idx)=>({
    id:'p:'+idx,pid:'p',idx,tr:'Gió và mưa '+idx,out:'Gió cùng mưa '+idx
  }));
  stores.kv.push({id:'reserved-test',v:'not-in-backup'});
}

test('Sao lưu 10.000 đoạn và 100 chương biên tập, tính lại tiến độ khi khôi phục rồi mở lại',async()=>{
  const db=database();
  sampleLibrary(db,10000);
  const original=structuredClone(db.stores);
  const source=await launch({db});
  source.run('cfg.key="SAMPLE_NOT_REAL_42"');
  await source.fields.get('bk').onclick();
  const text=await source.saved.at(-1).blob.text();
  assert.doesNotMatch(text,/SAMPLE_NOT_REAL_42|not-in-backup/);
  const data=JSON.parse(text);
  for(const key of restoreStores)assert.deepEqual(data[key],original[key]);

  const other=database();
  other.stores.kv.push({id:'untouched',v:42});
  const target=await launch({db:other});
  data.books[0].done=73; // Tiến độ trong tệp cũ có thể khác với số đoạn thực sự đã dịch.
  await target.fields.get('rsFile').onchange({target:{files:[new Blob([JSON.stringify(data)])]}});
  assert.match(target.alerts.at(-1),/khôi phục xong/i);
  for(const key of restoreStores)assert.deepEqual(other.stores[key],original[key]);
  assert.deepEqual(other.stores.kv,[{id:'untouched',v:42}]);
  const reopened=await launch({db:other,width:390});
  await reopened.run('openBook("b")');
  assert.equal(reopened.run('book.done'),5000);
  assert.equal(reopened.run('book.total'),10000);
  assert.equal(reopened.run('chunks.at(-1).tr'),'Ngày mưa, đoạn 9999.');
});

for(const abortStore of restoreStores){
  test('Giữ nguyên cả dữ liệu và khóa API nếu giao dịch ghi '+abortStore+' bị hủy',async()=>{
    const db=database({abortStore});
    const {fields,run,alerts,panels}=await launch({db});
    const baseline=structuredClone(db.stores);
    run('cfg.key="SAMPLE_OLD"');
    const incoming=database();
    sampleLibrary(incoming,24);
    incoming.stores.books[0].title='Mới';
    const payload={...incoming.stores,keys:['SAMPLE_NEW']};
    await fields.get('rsFile').onchange({target:{files:[new Blob([JSON.stringify(payload)])]}});
    assert.match(alerts.at(-1),/QuotaExceeded/);
    assert.deepEqual(db.stores,baseline);
    assert.equal(run('cfg.key'),'SAMPLE_OLD');
    assert.ok(panels.every(p=>!p.inert));
  });
}

test('Nạp EPUB, đổi bố cục và lưu phạm vi theo mục, không ghi đè sách cũ',async()=>{
  const {fields,run,db,alerts}=await launch();
  const old=structuredClone(db.stores.books[0]);
  run(`readSource=async()=>({format:'epub',title:'Mẫu',warnings:[],
    text:'# Mẫu\\n## Mục 1 · Gió\\nOne\\n## Mục 2 · Gió\\nTwo',
    byFile:'# Mẫu\\n## Gió\\n1\\nOne\\n2\\nTwo',
    structure:{numbered:2,splitFiles:1,files:1,other:0}})`);
  const f=id=>fields.get(id);
  await f('nFile').onchange({target:{files:[{name:'t.epub'}]}});
  assert.equal(f('nLayoutBox').hidden,false);
  assert.match(f('nInfo').textContent,/2 mục đánh số/);
  f('nLayout').value='files';f('nLayout').onchange();
  assert.equal(f('nText').value,'# Mẫu\n## Gió\n1\nOne\n2\nTwo');
  f('nLayout').value='sections';f('nLayout').onchange();
  f('nMode').value='range';f('nFrom').value='2';f('nTo').value='2';
  await f('nGo').onclick();
  assert.equal(alerts.length,0);
  assert.equal(f('nLayoutBox').hidden,true);
  assert.deepEqual(db.stores.books[0],old);
  const b=db.stores.books.at(-1);
  assert.equal(b.check.epubLayout,'sections');
  assert.equal(b.check.kept,1);
  assert.equal(db.stores.chunks.at(-1).src,'Two');
  assert.equal(db.stores.chunks.at(-1).title,'Mục 2 · Gió');
});
