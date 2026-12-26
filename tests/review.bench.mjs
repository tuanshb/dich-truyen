// node tests/review.bench.mjs [nhan.json sao-luu.json]
// Mỗi mẫu chỉ chứa một quyết định. Đánh giá trên bản sao lưu trước khi duyệt tay.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import '../review-engine.js';
const R=globalThis.ReviewEngine;
export function score(rows){
  const m={cases:rows.length,needed:0,autoCorrect:0,autoWrong:0,missed:0,pending:0,unchangedCorrect:0,logged:0,reversed:0};
  for(const {src,tr,expected,q} of rows){
    const result=q?.head??tr,needs=tr!==expected;
    if(needs)m.needed++;
    const audit=q?.audit;
    const waiting=!!(q?.pending.length||q?.alerts?.length||q?.error||
      audit?.stale||(!audit?.checked&&audit?.issues?.length));
    if(waiting)m.pending++;
    if(result!==tr){
      if(result===expected)m.autoCorrect++;else m.autoWrong++;
      if(q.log.some(e=>e.inverse)&&R.snapshot(q,q.rev)===result)m.logged++;
      const restored=R.begin({src,tr:result,review:q});
      R.undo(restored,()=>true);
      if(restored.head===tr)m.reversed++;
    }else if(!waiting){
      if(needs)m.missed++;else m.unchangedCorrect++;
    }
  }
  m.automaticPct=m.needed?+(100*m.autoCorrect/m.needed).toFixed(2):null;
  m.pendingPct=+(100*m.pending/m.cases).toFixed(2);
  return m;
}
async function synthetic(){
  const rows=[];
  // Phản hồi dựng sẵn để kiểm tra cách tính, gồm cả trường hợp không có đề xuất.
  for(const [src,tr,expected,before,after,kind='style',vote='yes'] of [
    ['Wait!','Chờ !','Chờ!'],['Yes.','Đúng.  ','Đúng.'],['A cold day.','Một  ngày lạnh.','Một ngày lạnh.'],
    ['She walked slowly.','Cô đi chậm.','Cô bước chậm.','đi','bước'],
    ['The door opened.','Cửa đóng.','Cửa mở.','đóng','mở','meaning'],
    ['He left early.','Anh đi.','Anh đi sớm.','đi','đi sớm','missing'],
    ['The price was 14.','Giá 15.','Giá 14.','15','14','meaning'],
    ['Wait for me.','Chờ tôi.','Chờ em.','tôi','em','address','unsure'],
    ['She never left.','Cô chưa từng đi.','Cô chưa từng đi.','chưa từng đi','đi','meaning'],
    ['Anna left.','Anna đi.','Anna đi.'],['It was blue.','Màu đỏ.','Màu xanh.']
  ]){
    const q=await R.process({src,tr},{job:'simulation',ai:true,mode:'smart',async ask(stage,sys,user){
      const {revision}=JSON.parse(user);
      return JSON.stringify(stage==='verify'?{revision,checks:[{id:0,decision:vote,evidence:src,reason:'Đối chứng'}]}:
        {revision,patches:before&&stage==='compare'?[{line:1,before,after,kind,reason:'Đối chứng'}]:[]});
    }});
    rows.push({src,tr,expected,q});
  }
  return rows;
}
function labeled(labels,backup){
  const read=path=>JSON.parse(readFileSync(path,'utf8'));
  const data=read(labels),byId=new Map(read(backup).chunks.map(c=>[c.id,c]));
  assert.ok(Array.isArray(data)&&data.length&&new Set(data.map(r=>r.id)).size===data.length,'Mẫu rỗng hoặc trùng ID');
  return data.map(({id,src,tr,expected})=>{
    const c=byId.get(id),q=c?.review;
    assert.ok(c&&src===c.src&&tr===(q?.first??c.tr)&&typeof expected==='string'&&expected.trim(),'Sai phiên bản mẫu '+id);
    if(q){
      assert.ok(q.source===src&&q.head===c.tr&&q.done?.includes('technical'),'Lịch sử không khớp '+id);
      assert.ok(!q.log.some(x=>x.stage==='user'||x.undoOf),'Cần bản trước duyệt tay '+id);
    }
    return {src,tr,expected,q};
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  assert.ok(args.length===0||args.length===2,'Cần cả tệp nhãn và bản sao lưu');
  const result=score(args.length?labeled(...args):await synthetic());
  console.log(JSON.stringify({source:args.length?'labeled':'synthetic',...result}));
}
