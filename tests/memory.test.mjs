import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appContext,fixture,flags} from './prompt.bench.mjs';
const M=globalThis.TranslationMemory;
const make=(idx,ch,src,tr='',sum='',title='Chapter '+ch)=>({idx,ch,src,tr,sum,title});
const prompt=(job,c,mode)=>job.build(c,c.src,false,mode);
test('Mặc định v36, biểu mẫu v37 được lưu và bộ dịch cũ vẫn nhận đủ các trường',async()=>{
  const html=readFileSync(new URL('../dich-truyen.html',import.meta.url),'utf8');
  assert.match(html,/let cfg=\{memory:false/);
  for(const id of ['memory','contextTokens','windowTokens']){
    assert.equal(html.split('id="'+id+'"').length,2);
    assert.ok(html.match(/^const CF=.*$/m)[0].includes('"'+id+'"'));
  }
  const a=fixture(0),c=a.chunks[0];
  a.cfg.memory=false;
  a.ask=async(sys,user)=>{
    assert.match(sys,/professional literary translator/);assert.match(user,/Book conventions/);
    return '===TITLE===Một\nBản dịch\n===TERMS===[{"s":"abc","t":"xyz"}]\n===SUM===Tóm tắt';
  };
  const r=await a.translateOnce(c);
  assert.equal(r.tr,'Bản dịch');assert.equal(r.terms[0].t,'xyz');assert.equal(r.sum,'Tóm tắt');assert.equal(r.ttl,'Một');
});
test('Ước tính prompt đầy đủ trên cùng ba mẫu, không gọi mạng',()=>{
  for(const i of [0,1,2]){
    const a=fixture(i),c=a.chunks[0];
    const old=a.legacyPrompt(c,c.src,false,a.chunks),next=prompt(a.startMemory(a.chunks),c);
    const tokens=p=>a.estimate(p.sys)+a.estimate(p.user);
    assert.ok(tokens(next)<tokens(old));
    assert.ok(next.user.endsWith('<text>\n'+c.src+'\n</text>'));
    assert.equal(next.sys.includes('Dialogue:'),i===2);
    assert.match(next.sys,/===TERMS===/);assert.match(next.sys,/===SUM===/);
  }
});
test('Bộ gắn cờ phát hiện mất ý, tên và sai xưng hô trong dữ liệu đối chứng',()=>{
  assert.deepEqual(flags(0,'Elaine không từ bỏ quyền kháng cáo. Tòa cho 14 ngày.'),{meaning:[],name:[],address:null});
  assert.equal(flags(0,'Cô từ bỏ quyền kháng cáo. Tòa cho 15 ngày.').meaning.length,2);
  assert.deepEqual(flags(1,'Nguyệt Thạch chỉ phá phong ấn được lúc bình minh.').name,['Kael']);
  assert.equal(flags(2,'Anh có về không, Paul? Anna hỏi.\nEm chờ anh nhé.').address,0);
  assert.equal(flags(2,'Em có về không?\nAnh chờ nhé.').address,1);
});
test('Giữ khóa, bỏ dòng trùng và dòng không liên quan, tôn trọng chế độ bảng',()=>{
  const a=fixture(2),c=a.chunks[0];
  a.book.gl+='\nAnna = Sai\nRiver = Sông\nPaul = Paul';
  a.book.chars+='\nMary | khách | cô | tôi\nAnna | Bí mật tương lai | |';
  a.book.auto={ch:['Anna | Bí mật tương lai | |']};
  a.book.profile.fields.sample='Gió '.repeat(500)+'HẾT';
  const job=a.startMemory(a.chunks);
  const p=prompt(job,c);
  assert.match(p.user,/Anna → Paul: anh.*Paul → Anna: em/);
  assert.match(p.user,/Character: Anna/);
  assert.match(p.user,/Gió/);assert.doesNotMatch(p.user,/HẾT|Sai|River|Mary|Bí mật/);
  assert.equal(p.user.split('Paul = Paul').length,2);
  assert.doesNotMatch(prompt(job,c,'none').user,/Paul = Paul/);
  assert.match(prompt(job,c,'all').user,/Paul = Paul/);
});
test('Đổi bảng, hồ sơ, văn phong và cấu hình giữa lượt không đổi snapshot đã tạo',()=>{
  const a=fixture(2),c=a.chunks[0],j=a.startMemory(a.chunks),p=prompt(j,c);
  a.book.profile.pairs[0].ab='ông';a.book.gl='Paul = Mới';a.book.chars='Paul | Mới';
  a.cfg.extract=false;a.styles[0].prompt='Thay đổi';a.cfg.contextTokens=128;
  assert.deepEqual(prompt(j,c),p);
  const next=prompt(a.startMemory(a.chunks),c);
  assert.match(next.user,/ông/);assert.doesNotMatch(next.sys,/===TERMS===|===SUM===/);
  assert.equal(next.cap,128);
});
test('Ngữ cảnh có giới hạn và dự trữ đầu ra. Không bỏ âm thầm quy ước khóa',()=>{
  const a=fixture(0),c=a.chunks[0];
  a.cfg.contextTokens=128;a.cfg.windowTokens=8192;
  a.book.gl=Array.from({length:200},(_,k)=>'motion = đơn số '+k).join('\n');
  const p=prompt(a.startMemory(a.chunks),c);
  assert.ok(p.contextTokens<=128);assert.match(p.user,/LOCKED Elaine/);
  assert.ok(a.estimate(p.sys)+a.estimate(p.user)+a.cap(c.src)<8192);
  a.book.profile.locked=['voice'];a.book.profile.fields.voice='甲'.repeat(500);
  assert.throws(()=>prompt(a.startMemory(a.chunks),c),/vượt ngân sách/);
});
test('Chỉ đọc phần hiện tại, dùng bản đã lưu gần nhất khi thiếu tóm tắt, loại bản trống',()=>{
  const a=appContext();
  const cs=[make(0,0,'A','Phần cũ','Trước','I · Chapter 1'),make(1,1,'B','Phần mới','','II · Chapter 2'),
    make(2,1,'C','(trống)','Tóm tắt cũ'),make(3,2,'D'),make(4,3,'E','Kết thúc','Tương lai')];
  const j=a.startMemory(cs);
  assert.doesNotMatch(prompt(j,cs[1]).user,/Trước|Phần cũ/);
  const p=prompt(j,cs[3]);
  assert.match(p.user,/Phần mới/);assert.match(p.user,/Part: II/);
  assert.doesNotMatch(p.user,/Tương lai|Kết thúc|Tóm tắt cũ|Phần cũ/);
  a.cfg.sum=false;
  assert.doesNotMatch(prompt(a.startMemory(cs),cs[3]).user,/Phần mới/);
});
test('Chương chạy song song không nhận tình tiết của nhau, chương hiện tại nhận đoạn vừa xong',()=>{
  const a=appContext(),cs=[make(0,0,'One'),make(1,0,'Two'),make(2,1,'Three'),make(3,1,'Four')];
  const job=a.startMemory(cs);
  job.commit(cs[2],{tr:'Kết cục',sum:'Bí mật'});
  job.commit(cs[0],{tr:'Mở đầu',sum:'Câu đầu'});
  assert.match(prompt(job,cs[1]).user,/Mở đầu/);assert.doesNotMatch(prompt(job,cs[1]).user,/Bí mật|Kết cục/);
  assert.match(prompt(job,cs[3]).user,/Kết cục/);assert.doesNotMatch(prompt(job,cs[3]).user,/Mở đầu|Câu đầu/);
});
test('Dịch hàng loạt chỉ cập nhật bộ nhớ khi đã lưu và không gọi AI bù tóm tắt',async()=>{
  const a=appContext();a.cfg.extract=false;
  a.chunks=[make(0,0,'First','Trước'),make(1,0,'Second','','Cũ'),make(2,0,'Third')];
  const calls=[];
  a.ask=async(sys,user)=>{calls.push(user);return calls.length===1?'Giữa':'Cuối'};
  await a.translateAll();
  assert.equal(calls.length,2);assert.match(calls[0],/Trước/);assert.match(calls[1],/Giữa/);
  assert.equal(a.book.done,3);assert.equal(a.chunks[1].sum,'');
  a.chunks=[make(0,0,'One'),make(1,0,'Two')];a.tx=async()=>{throw Error('abort')};
  let commits=0;
  const create=a.startMemory;a.startMemory=cs=>({...create(cs),commit:()=>commits++});
  await assert.rejects(a.translateAll(),/abort/);assert.equal(commits,0);assert.equal(a.chunks[0].tr,'');
});
test('Chia theo cảnh, câu, giới hạn lite và token, không mất chữ Hán hay cắt đôi emoji',()=>{
  const a=appContext(),lim=M.limits({max:9999,model2:'small-lite',windowTokens:8192,contextTokens:800});
  assert.equal(lim.max,3000);
  const scene='First sentence. '.repeat(20).trim()+'\n***\n'+'After. '.repeat(80).trim();
  const split=M.split(scene,{...lim,max:500},a.estimate);
  assert.ok(split[1].src.startsWith('***'));assert.equal(a.joinSource(split),scene);
  for(const text of ['Hello world. '.repeat(500).trim(),'我爱太阳。'.repeat(1800),'a😀'.repeat(3200),'A'.repeat(4021)]){
    const pieces=M.split(text,lim,a.estimate);
    assert.equal(a.joinSource(pieces),text);
    for(const p of pieces){
      assert.ok(p.src.length<=lim.max&&a.estimate(p.src)<=lim.source);
      assert.ok(p.src.isWellFormed());
    }
  }
});
test('Chia lại chỉ đổi phần chưa dịch, chia lần nữa không ghi lại khi cấu hình giữ nguyên',async()=>{
  const a=appContext();a.cfg.max=500;
  a.chunks=[make(0,0,'A','Đã lưu'),make(1,0,'First. '.repeat(150).trim())];
  let writes=0;
  Object.assign(a,{saveBookChunks:async()=>writes++,renderAll(){}});
  await a.rechunk();assert.ok(a.chunks.length>2);assert.equal(a.chunks[0].tr,'Đã lưu');
  assert.equal(a.joinSource(a.chunks.slice(1)),'First. '.repeat(150).trim());
  await a.rechunk();assert.equal(writes,1);
});
test('Giữ định dạng trích xuất và tóm tắt khi dịch lại sau lỗi',async()=>{
  const a=fixture(2),j=a.startMemory(a.chunks),calls=[];
  a.ask=async(sys,user)=>{calls.push({sys,user});return calls.length===1?'':'Đã về.\n===TERMS===[{"s":"Paul","t":"Paul"}]\n===SUM===Về nhà.'};
  const r=await a.translateChunk(a.chunks[0],null,0,a.chunks,j);
  assert.equal(calls.length,2);assert.match(calls[1].sys,/Retry:/);
  assert.match(calls[1].user,/LOCKED Anna/);
  assert.equal(r.tr,'Đã về.');assert.equal(r.sum,'Về nhà.');assert.equal(r.terms[0].s,'Paul');
});
test('Xem token ngay trong mục chi phí không gọi mạng, không đổi sách',()=>{
  const a=fixture(0),before=structuredClone(a.book),ui=[];
  a.el=(type,props,...children)=>{const x={type,...props,children};ui.push(x);return x};
  a.ask=()=>assert.fail('Không được gọi API');
  a.estSection();
  ui.find(x=>x.type==='button').on.click();
  const result=ui.find(x=>x['aria-live']==='polite');
  assert.match(result.textContent,/v36 ≈ \d+ · v37 ≈ \d+/);
  assert.deepEqual(a.book,before);
});
test('Tiếp tục cập nhật bảng sau khi lưu, gửi cùng quy ước trong lượt, áp dụng bảng mới ở lượt sau',async()=>{
  for(const auto of [true,false]){
    const a=fixture(0);a.cfg.auto=auto;
    a.chunks=[make(0,0,'River and Elaine.'),make(1,0,'River and Elaine again.')];
    const calls=[];
    a.ask=async(sys,user)=>{
      calls.push(user);
      return 'Sông và Elaine.\n===TERMS===[{"s":"River","t":"Sông"},{"s":"Elaine","t":"Sai"}]\n===SUM===Tóm tắt.';
    };
    await a.translateAll();
    assert.equal(a.book.done,2);assert.doesNotMatch(calls[1],/River = Sông|Elaine = Sai/);
    if(auto){
      assert.match(a.book.gl,/River = Sông/);
      assert.doesNotMatch(a.book.gl,/Elaine = Sai/);
      assert.match(prompt(a.startMemory(a.chunks),a.chunks[0]).user,/River = Sông/);
    }else{
      assert.equal(a.book.pending.length,1);assert.equal(a.book.pending[0].s,'River');
    }
  }
});
test('Chế độ v37 không lưu kết quả bị cắt khi không thể chia tiếp',async()=>{
  const a=fixture(0);
  a.ask=async(sys,user,sg,mdl,{meta})=>{meta.trunc=true;return 'Còn thiếu'};
  await assert.rejects(a.translateAll(),/bị cắt/);
  assert.equal(a.chunks[0].tr,'');
});
test('Chia nhỏ khi model cắt đầu ra vẫn giữ prompt, cấu hình và nội dung mỗi phần',async()=>{
  const a=appContext(),jText='Test. '.repeat(180).trim();
  a.cfg.extract=false;a.chunks=[make(0,0,jText)];
  const calls=[];
  a.ask=async(sys,user,sg,mdl,{meta})=>{
    calls.push(user);assert.match(sys,/Literary translation/);
    if(calls.length===1){meta.trunc=true;return 'Chưa đủ'}
    return user.match(/<text>\n([\s\S]+)\n<\/text>/)[1].replaceAll('Test','Thử');
  };
  const r=await a.translateChunk(a.chunks[0],null,0,a.chunks,a.startMemory(a.chunks));
  assert.ok(calls.length>=3);
  assert.equal(r.tr.split('Thử').length,181);
  assert.doesNotMatch(r.tr,/Chưa đủ/);
});
