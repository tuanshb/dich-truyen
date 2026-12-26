import {appSource} from './app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import vm from 'node:vm';
import '../book-profile.js';
import '../book-input.js';
const P=globalThis.BookProfile,I=globalThis.BookInput;
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=appSource();
const section=(a,b)=>{
  const i=html.indexOf(a),j=html.indexOf(b,i);
  assert.ok(i>=0&&j>i,a);
  return html.slice(i,j);
};
const names=[{source:'Anne',preferred:'An',allowed:['Anna'],rejected:['Ân'],status:'locked'}];
const pair={a:'Anne',b:'Sam',ab:'anh',ba:'em',from:1,to:1,status:'locked'};
const profile=P.normalize({fields:{voice:'Bình thản',genre:'Hư cấu',sample:'Mẫu'},locked:['voice'],names,
  pairs:[pair,{...pair,ab:'ông',ba:'bà',from:2,to:null},{...pair,scene:'at court',ab:'ngài',ba:'phu nhân'}]});
const code=section('const SEP_LINE=', 'function appendGlossary(');
const hit=vm.runInNewContext(code+'\nhitText');
test('Hồ sơ v1 giữ khóa, biến thể và mốc qua cả hai định dạng',()=>{
  for(const md of [false,true]){
    const out=P.encode({...profile,apiKey:'secret',cfg:{key:'secret'},fields:{...profile.fields,token:'secret'}},md);
    assert.doesNotMatch(out,/secret/);
    assert.deepEqual(P.decode(out),profile);
  }
  assert.throws(()=>P.encode({fields:{sample:'x-secret'}},false,['x-secret']),/khóa/);
  assert.throws(()=>P.decode('{"version":2,"fields":{}}'),/phiên bản/);
  assert.throws(()=>P.normalize({names:[{...names[0],rejected:['AN']}]}),/vừa cho phép/);
  assert.throws(()=>P.normalize({pairs:[pair,{...pair,a:'Sam',b:'Anne'}]}),/chồng/);
});
test('Nhập hồ sơ và AI giữ quy tắc khóa, không tự thêm khóa từ AI',()=>{
  const r=P.merge(profile,{fields:{voice:'Sai',genre:'Trinh thám'},names:[{...names[0],preferred:'Khác'}],pairs:[{...pair,ab:'khác'}]});
  assert.equal(r.skipped.length,3);
  assert.equal(r.profile.fields.voice,profile.fields.voice);
  assert.equal(r.profile.fields.genre,'Trinh thám');
  assert.deepEqual(r.profile.names,profile.names);
  assert.deepEqual(r.profile.pairs,profile.pairs);
  const ai=P.proposal(profile,{voice:'Sai',pov:'Ngôi ba',sample:'Sai',locked:['pov']});
  assert.equal(ai.fields.pov,'Ngôi ba');
  assert.equal(ai.fields.voice,'Bình thản');
  assert.equal(ai.fields.sample,'Mẫu');
  assert.deepEqual(ai.locked,['voice']);
  assert.throws(()=>P.proposal(profile,null),/không trả/);
});
test('Đổi cách xưng hô theo mốc và ngoại lệ cảnh, không gửi đề xuất hoặc xung đột',()=>{
  const prompt=(src,no)=>P.prompt(profile,src,no,hit);
  assert.match(prompt('Anne met Sam',1),/Anne addresses Sam as anh; Sam addresses Anne as em/);
  assert.match(prompt('Anne met Sam',2),/as ông; Sam addresses Anne as bà/);
  const court=prompt('Anne met Sam at court',1);
  assert.match(court,/as ngài/);
  assert.doesNotMatch(court,/as anh/);
  assert.doesNotMatch(prompt('Sam arrived',1),/addresses|Anne/);
  for(const status of ['conflict','proposed'])assert.equal(P.prompt({names:[{...names[0],status}]},'Anne',1,hit),'');
  assert.equal(P.prompt(undefined,'Anne',1,hit),'');
});
test('Quét theo chương, gom nhóm và phân biệt từ với chuỗi con',()=>{
  const cs=['Anna','An đi','Ân','Ân','Anh','Ân'].map((tr,idx)=>({src:'Anne',tr,idx,ch:idx<5?5:8}));
  const groups=P.scan(profile,cs,hit);
  assert.equal(groups.length,3);
  assert.equal(groups.find(g=>g.no===1&&g.rule.includes('bị bác')).count,2);
  assert.equal(groups.find(g=>g.rule.includes('chưa thấy')).examples[0].idx,4);
  assert.equal(P.scan(profile,[{src:'Anne said to Sam: “Hi”',tr:'Chào An',ch:3,idx:0}],hit)[0].rule.includes('↔'),true);
  assert.deepEqual(P.scan(profile,[{src:'Anne said to Sam: “Hi”',tr:'An nói: “Chào anh.”',ch:3,idx:0}],hit),[]);
});
test('Đề xuất tự động không ghi đè tên khóa hay cặp đảo chiều',()=>{
  const items=[{s:'Anne',t:'Khác'},{a:'Sam',b:'Anne',ba:'Sai'},{s:'Town',t:'Phố'}];
  assert.deepEqual(P.filterTerms(profile,items),[items[2]]);
  assert.equal(P.filterTerms(null,items),items);
});
function appContext(){
  const app=vm.createContext({BookProfile:P,book:{gl:'Anne = Khác\nSam = Sammy',profile,tl:'Tiếng Việt',ownGl:true},
    styles:[],cfg:{},GLM:'all',charBlock:()=>[],outCap:()=>250,fixNl:v=>v,CH:/^Chapter/,
    chunks:[2,7].map((ch,idx)=>({ch,idx,src:'Anne meets Sam.',title:String(ch)})),
    HAN:/[\u3400-\u9fff]/,HANS:/[\u3400-\u9fff]+/g,FLAG:false,window:{},khoSubHan:()=>assert.fail('Kho chung')});
  vm.runInContext(code+section('async function translateOnce(', 'async function splitTranslate(')+section('function glSubHan(', 'async function fixLeftHan('),app);
  return app;
}
test('Đổi model, hoàn thành trái thứ tự, giữ đúng hồ sơ, chương và bảng riêng',async()=>{
  const app=appContext(),calls=[],resolvers=[];
  app.ask=(sys,user,sg,model)=>new Promise(resolve=>{calls.push({user,model});resolvers.push(resolve)});
  const pending=app.chunks.map((c,i)=>app.translateOnce(c,null,0,false,'model-'+i));
  resolvers[1]('Hai');resolvers[0]('Một');
  assert.deepEqual((await Promise.all(pending)).map(r=>r.tr),['Một','Hai']);
  assert.match(calls[0].user,/as anh/);assert.match(calls[1].user,/as ông/);
  for(const [i,c] of calls.entries()){
    assert.equal(c.model,'model-'+i);
    assert.match(c.user,/Anne → An/);
    assert.doesNotMatch(c.user,/Anne = Khác/);
    assert.match(c.user,/Sam = Sammy/);
  }
  assert.equal(app.glSubHan('山川'),'山川');
  assert.equal(app.book.ownGl,true);
  delete app.book.profile;
  app.ask=async(sys,user)=>{assert.match(user,/Anne = Khác/);assert.doesNotMatch(user,/Book conventions/);return 'Cũ'};
  assert.equal((await app.translateOnce(app.chunks[0])).tr,'Cũ');
});
const parser=vm.createContext({});
vm.runInContext(section('const CH=', '/* Đối chiếu cấu trúc chương')+section('const CNN=', 'async function readTxt('),parser);
test('Kiểm tra TXT và Markdown, thứ tự chương, nội dung trùng, OCR và khoảng chọn',async()=>{
  const para='This is an identical paragraph with enough letters to inspect for duplicates.';
  for(const ext of ['md','txt']){
    const prefix=ext==='md'?'## ':'';
    const text=prefix+'Chapter 1\n'+para+'\n'+prefix+'Chapter 3\n'+para+'\nOCR �';
    const data=await I.open({name:'a.'+ext},async()=>text);
    const audit=I.audit(parser.parseChapters(data.text));
    assert.match(audit.join(' '),/trùng/);assert.match(audit.join(' '),/OCR/);
    const built=parser.buildChunks('id',data.text,500);
    assert.match(built.info.seq.join(' '),/thiếu/);
    assert.equal(built.info.errors.length,0);
    assert.equal(parser.buildChunks('id',text,500,null,{from:2,to:2}).out.length,1);
  }
});
test('EPUB dùng thứ tự spine, bỏ nav và nội dung phi tuyến, phát hiện thiếu',()=>{
  const element=attrs=>({getAttribute:k=>attrs[k]??null});
  const refs=['nav','two','one','skip'].map(idref=>element({idref,linear:idref==='skip'?'no':'yes'}));
  const items=['one','two','nav'].map(id=>element({id,href:'../Text/'+id+'.xhtml','media-type':'application/xhtml+xml',properties:id==='nav'?'nav':''}));
  const opf={getElementsByTagNameNS:(_,n)=>n==='item'?items:refs};
  assert.deepEqual(I.spine(opf,'OPS/Meta/content.opf'),['OPS/Text/two.xhtml','OPS/Text/one.xhtml']);
  refs.push(element({idref:'missing'}));assert.throws(()=>I.spine(opf,'OPS/book.opf'),/danh mục/);
  assert.throws(()=>I.resolve('book.opf','../../outside'),/vượt/);
});
test('Chỉ lấy văn bản XHTML, giữ nội dung nối dòng và không đưa script vào sách',()=>{
  const text=nodeValue=>({nodeType:3,nodeValue});
  const tag=(localName,...childNodes)=>({localName,childNodes,textContent:childNodes.map(c=>c.nodeValue||c.textContent).join('')});
  const body=tag('body',tag('h2',text('Một')),tag('p',text('Chào '),tag('i',text('bạn')),tag('br'),text('Dòng 2')),tag('script',text('Xóa')));
  assert.deepEqual(I.extract({getElementsByTagNameNS:()=>[body]}),{title:'Một',lines:['Chào bạn','Dòng 2']});
});
test('ZIP EPUB thực sự giải nén deflate và từ chối dữ liệu thiếu',async()=>{
  const name=Buffer.from('chapter.xhtml'),raw=Buffer.from('<p>Truyện</p>'),data=deflateRawSync(raw);
  const h=Buffer.alloc(30),c=Buffer.alloc(46),e=Buffer.alloc(22);
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(name.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(8,10);
  c.writeUInt32LE(data.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(name.length,28);
  e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,10);e.writeUInt32LE(30+name.length+data.length,16);
  const readPart=I.archive(Uint8Array.from(Buffer.concat([h,name,data,c,name,e])).buffer);
  assert.equal(await readPart(name.toString()),raw.toString());
  await assert.rejects(readPart('missing'),/thiếu/);
  assert.throws(()=>I.archive(new ArrayBuffer(10)),/ZIP/);
});

function editorContext(){
  const elements=[];
  const el=(tag,props={},...children)=>{
    const item={tag,children,value:'',checked:false,events:{},...props,
      addEventListener(name,fn){this.events[name]=fn},
      append(...args){this.children.push(...args)},replaceChildren(...args){this.children=args},
      focus(){this.focused=true},remove(){this.removed=true}
    };
    elements.push(item);return item;
  };
  const app=vm.createContext({book:{id:'first',ownGl:true},chunks:[{src:'sample text'}],
    cfg:{model:'model-A'},el,BookProfile:P,running:false,AbortController,
    allKeys:()=>[],ghCfg:()=>({}),keys:()=>['mock'],capLeft:()=>true,
    confirm:()=>true,parseObj:JSON.parse,put:async()=>{},ask:async()=>assert.fail('AI tự chạy')});
  vm.runInContext(read('book-profile-ui.js'),app);
  const ui=app.BookProfileUI,root=ui.section(app.book);root.open=true;root.ontoggle();
  return {app,ui,root,click:title=>elements.find(e=>e.tag==='button'&&e.textContent===title).on.click(),
    field:label=>elements.find(e=>e['aria-label']===label)};
}
test('Lưu hồ sơ theo sách, không mất bản nháp sau lỗi ghi, giữ mẫu đã khóa',async()=>{
  const {app,ui,root,click,field}=editorContext();
  const b=app.book;
  assert.equal(b.profile,undefined);
  ui.sample(b,'Mẫu đã dịch');
  assert.equal(field('Mẫu văn đã chọn').value,'Mẫu đã dịch');
  field('Khóa Mẫu văn đã chọn').checked=true;field('Khóa Mẫu văn đã chọn').onchange();
  assert.throws(()=>ui.sample(b,'Sai'),/khóa/);
  app.put=async()=>{throw Error('Lỗi lưu')};
  await click('Lưu hồ sơ');
  assert.equal(b.profile,undefined);
  assert.equal(ui.section(b),root);
  assert.match(root.children.at(-1).textContent,/Lỗi lưu/);
  let saved;
  app.put=async(store,v)=>{assert.equal(store,'books');saved=structuredClone(v)};
  await click('Lưu hồ sơ');
  assert.equal(saved.profileRevision,1);
  assert.equal(saved.profile.fields.sample,'Mẫu đã dịch');
  assert.equal(saved.ownGl,true);
  assert.equal(saved.profile.locked[0],'sample');
  assert.notEqual(ui.section({id:'second'}),root);
});
test('Đề xuất AI chỉ điền bản nháp sau xác nhận và không thay mục khóa',async()=>{
  const {app,click,field}=editorContext();
  field('Giọng kể').value='Nhẹ nhàng';
  field('Khóa Giọng kể').checked=true;
  app.confirm=()=>false;
  let calls=0;
  app.ask=async(_sys,excerpt,_signal,model)=>{
    calls++;assert.equal(model,'model-A');assert.equal(excerpt,'sample text');
    return '{"voice":"Sai","pov":"Ngôi thứ ba"}';
  };
  await click('AI đề xuất hồ sơ');
  assert.equal(calls,0);
  app.confirm=()=>true;
  await click('AI đề xuất hồ sơ');
  assert.equal(calls,1);
  assert.equal(field('Giọng kể').value,'Nhẹ nhàng');
  assert.equal(field('Điểm nhìn').value,'Ngôi thứ ba');
  assert.equal(app.book.profile,undefined);
});
test('Hồ sơ thêm được tên và mốc xưng hô vào sách cũ',async()=>{
  const {app,click,field}=editorContext();
  await click('+ Thêm tên');
  field('Tên trong nguyên tác').value='Anne';
  field('Tên chuẩn').value='An';
  field('Trạng thái').value='locked';
  await click('+ Thêm cặp');
  for(const [k,v] of Object.entries({'Nhân vật A':'Anne','Nhân vật B':'Sam','A gọi B':'anh','B gọi A':'em'}))field(k).value=v;
  await click('Lưu hồ sơ');
  assert.equal(app.book.profile.names[0].status,'locked');
  assert.equal(app.book.profile.pairs[0].from,1);
  assert.equal(app.book.profile.pairs[0].to,null);
});
test('Bảng xưng hô cũ vẫn dùng ngoài khoảng chương đã khóa',()=>{
  const app=vm.createContext({hitText:hit,nameVariants:s=>[s],CHARS_HEAD:'Table',charsDoc:()=>({
    rows:[],pairs:[{parts:['Anne','Sam'],line:'Anne – Sam | cô | chú'}],intro:[],rules:[]
  })});
  vm.runInContext(section('function charsBlock(', '/* ----- Mẫu, nhập file'),app);
  assert.match(app.charsBlock('table','anne sam'),/cô/);
  assert.doesNotMatch(app.charsBlock('table','anne sam',[pair]),/cô/);
});
test('Mọi tệp mới được nạp trước khi dùng và có trong cache v43',()=>{
  const sw=read('sw.js');
  const shell=JSON.parse(sw.match(/^const SHELL = (.*);$/m)[1]);
  for(const filename of ['book-profile.js','book-profile-ui.js','translation-memory.js','api-ops.js','api-ops-ui.js','epub-check.js','epub-publish.js','review-engine.js','review-panel.js','book-input.js']){
    const i=html.indexOf('src="'+filename+'"');
    assert.ok(i>=0&&i<html.indexOf('const $='));
    assert.ok(shell.includes(filename));new vm.Script(read(filename));
  }
  assert.match(html,/const APP_VER="43"/);assert.match(sw,/dich-truyen-v43/);
});
test('Đối chiếu đoạn mất hoặc lặp không phụ thuộc cách chia khối',()=>{
  const original=['The first sentence.','Second paragraph.','Last bit.'];
  assert.equal(I.firstDifference(original,[{src:'The first sen'},{src:'tence. Second paragraph. Last bit.'}]),'');
  assert.match(I.firstDifference(original,[{src:'The first sentence. Last bit.'}]),/thiếu đoạn 2/);
  assert.match(I.firstDifference(original,[{src:'The first sentence. The first sentence. Second paragraph. Last bit.'}]),/lặp đoạn 1/);
});
test('Cảnh trùng dấu hiệu không tự chọn quy tắc và không thay bản dịch',()=>{
  const raw={...profile,pairs:[...profile.pairs,{...pair,scene:'hearing',ab:'thưa tòa',ba:'ông'}]};
  const src='Anne met Sam at court for a hearing.';
  assert.doesNotMatch(P.prompt(raw,src,1,hit),/addresses/);
  const chunks=[{ch:0,idx:0,src,tr:'An ở tòa.'}];
  const before=structuredClone(chunks);
  assert.match(P.scan(raw,chunks,hit)[0].rule,/ngoại lệ cảnh/);
  assert.deepEqual(chunks,before);
});

test('Tách riêng dãy số mục, bỏ số phần và số tệp nhưng vẫn báo thiếu, trùng, lùi thật',()=>{
  const issues=t=>[...parser.seqIssues(t)];
  assert.deepEqual(issues(['Phần 1','PART 1Group (2006)','Mục 1 · One','PHẦN 2','Mục 2 · Two','Phần 19','Tệp 19']),[]);
  assert.deepEqual(issues(['Mục 1 · Chapter 7','Mục 3 · Chapter 7','Mục 3','Mục 2']),
    ['thiếu mục 2','trùng số 3 (Mục 3)','số mục lùi 3→2']);
  assert.deepEqual(issues(['Part 1 · Chapter 4','Phần 2 · Chương 6']),['thiếu chương 5']);
});
