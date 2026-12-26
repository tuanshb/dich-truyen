async function splitTranslate(c,src,depth,context=chunks,memory=null){
  const parts=memory?TranslationMemory.split(src,{...memory.limits,max:Math.min(memory.limits.max,Math.ceil(src.length/2))},estTok).map(p=>p.src)
    :splitText(src,Math.ceil(src.length/2)+80);if(parts.length<2)return null;
  const rs=[];for(const p of parts)rs.push(await translateChunk(c,p,depth+1,context,memory));
  let jt=rs.map(x=>x.tr).join("\n");
  if(depth===0){const pv3=context[c.idx-1];if(pv3&&pv3.tr&&pv3.ch===c.ch)jt=trimOverlap(pv3.tr,jt)}
  return{tr:jt,terms:rs.flatMap(x=>x.terms||[]),ttl:rs[0].ttl,sum:rs.map(x=>x.sum).filter(Boolean).join(" ")};
}
/* ---------- Kiểm tra kết quả dịch từng đoạn; thử lại khi rỗng hoặc bất thường ---------- */
const isTr=c=>!!c.tr&&c.tr!=="(trống)";
const isFirstChunk=c=>{const pv=chunks[c.idx-1];return !pv||pv.ch!==c.ch};
function checkTr(src,tr){
  const t=String(tr||"").trim();
  if(!t||t==="(trống)")return"rỗng";
  if(t.length<260&&/^(?:i['’]m sorry|i cannot|i can['’]t|i am unable|as an ai|xin lỗi|tôi không thể|rất tiếc)/i.test(t))return"là lời từ chối của AI";
  const cjkSrc=(src.match(/[\u3400-\u9fff]/g)||[]).length/Math.max(1,src.length)>0.3;
  if(cjkSrc&&!/trung|chinese|中文|nhật|japan|hàn|korea/i.test(book.tl||"")&&(t.match(/[\u3400-\u9fff]/g)||[]).length/t.length>0.5)return"chưa được dịch (vẫn là chữ gốc)";
  const nc=(t.match(/[\u3400-\u9fff]/g)||[]).length;
  if(cjkSrc&&!/trung|chinese|中文|nhật|japan|hàn|korea/i.test(book.tl||"")&&nc>=6&&nc/t.length>0.04)return"còn sót chữ gốc";
  const seen=new Map();for(const x of t.split("\n").map(z=>z.trim()).filter(z=>z.length>=15)){const n=(seen.get(x)||0)+1;seen.set(x,n);if(n>=4)return"lặp một câu nhiều lần"}
  if(src.length>200&&t.length>src.length*(cjkSrc?6:3.2))return"dài bất thường so với bản gốc";
  if(src.length>200&&t.length<src.length*(cjkSrc?0.6:0.25))return"quá ngắn so với bản gốc";
  /* So với tỉ lệ dịch thực tế của chính truyện này (trung vị số từ dịch / số từ gốc) */
  const rho=bookRho(),su=qaUnits(src);
  if(rho&&su>=80){const r=qaUnits(t)/(su*rho);if(r<.6)return`ngắn hơn nhiều so với tỉ lệ dịch của truyện (${Math.round(r*100)}%)`}
  const ls=src.split("\n").filter(x=>x.trim()).length,lt=t.split("\n").filter(x=>x.trim()).length;
  if(ls>=8&&lt<ls*.5)return`thiếu đoạn văn (gốc ${ls}, dịch ${lt})`;
  return"";
}
let rhoC={b:null,n:-99,v:null};
function cacheRatio(r,n){
  rhoC={b:book.id,n,v:r.length>=8?r[r.length>>1]:null};
}
function bookRho(){
  if(!book)return null;if(rhoC.b===book.id&&Math.abs((book.done||0)-rhoC.n)<20)return rhoC.v;
  const r=[];
  for(const c of active())if(isTr(c))qaAddRatio(r,c);
  r.sort((a,b)=>a-b);
  cacheRatio(r,book.done||0);return rhoC.v;
}
const badChunk=c=>!!c.tr&&!!checkTr(c.src,c.tr);
/* ---------- Sửa chữ Hán còn sót trong bản dịch ----------
   1) thay theo bảng thuật ngữ (miễn phí)  2) gửi riêng các dòng còn chữ Hán (một lượt gọi nhỏ)
   3) phần nào vẫn còn thì phiên âm Hán-Việt tại máy */
const HAN=/[\u3400-\u9fff\uf900-\ufaff]/,HANS=/[\u3400-\u9fff\uf900-\ufaff]+/g;
const tlCjk=()=>/trung|chinese|中文|nhật|japan|hàn|korea/i.test((book&&book.tl)||"");
const hanN=t=>(String(t).match(/[\u3400-\u9fff\uf900-\ufaff]/g)||[]).length;
const hvOk=()=>!!(window.HanViet&&HanViet.ready());
function hvFix(v){v=String(v||"");if(tlCjk()||!HAN.test(v))return v;if(!hvOk())return"";return v.replace(HANS,x=>" "+HanViet.name(x)+" ").replace(/\s+/g," ").trim()}
function glSubHan(tr,owner=book){
  const rules=owner.profile?BookProfile.prepare(owner.profile):null;
  const preferred=(rules?.locked||[]).map(n=>[n.source,n.preferred]);
  const pr=[...preferred,...parseGl(owner.gl).filter(([a])=>!rules?.sources.has(BookProfile.norm(a)))].filter(([a,b])=>HAN.test(a)&&b&&!HAN.test(b)).sort((x,y)=>y[0].length-x[0].length);
  for(const [a,b] of pr)if(tr.includes(a))tr=tr.split(a).join(b);
  return owner.ownGl?tr:khoSubHan(tr);
}
async function fixLeftHan(src,tr,tag,c,memory=null){
  const owner=memory?.book||book;
  if(tlCjk()||!HAN.test(tr))return tr;
  const n0=hanN(tr);if(n0/Math.max(1,tr.length)>.25)return tr; // gần như chưa dịch: để checkTr bắt dịch lại cả đoạn
  if(!owner.ownGl&&window.HanViet&&HanViet.loadTerms)await Promise.all([HanViet.loadTerms(),HanViet.loadNames()].map(p=>p.catch(()=>{})));
  tr=glSubHan(tr,owner);
  const L=tr.split("\n"),bad=[];L.forEach((l,i)=>{if(HAN.test(l))bad.push(i)});
  if(bad.length&&bad.length<=40&&cfg.hanFix!==false){
    const sys=`You fix a ${owner.tl} translation of a novel. Each numbered line below still contains untranslated Chinese words. Rewrite each line completely in natural ${owner.tl}, keeping its meaning, tone and speaker; translate names with Sino-Vietnamese readings unless the glossary says otherwise.\nOutput exactly one line per input line, in the form [n] <line>. The output must contain NO Chinese characters, and no notes.`;
    const txt=bad.map(i=>L[i]).join("\n"),low=(txt+"\n"+src).toLowerCase();
    const ctx=[...new Set(bad.flatMap(i=>[L[i-1],L[i+1]]))].filter(x=>x&&!HAN.test(x)).slice(0,6).join("\n");
    const rules=owner.profile?BookProfile.prepare(owner.profile):null;
    const no=rules?BookProfile.chapter(chunks,c):0;
    const overrides=rules?BookProfile.relevant(rules,c.src,no,hitText):null;
    const profile=rules?BookProfile.prompt(owner.profile,src,no,hitText,overrides):"";
    const base=profile+glBlock(owner.gl,txt.toLowerCase(),{tr:true,locked:rules?.sources})+charsBlock(owner.chars,low,overrides?.pairs)+(ctx?"Context (already translated, do not output):\n"+ctx+"\n\n":"");
    try{
      const res=await ask(sys,base+"Lines to fix:\n"+bad.map((i,k)=>`[${k+1}] ${L[i]}`).join("\n"),null,null,{meta:{temp:.3,maxOut:Math.min(8192,estTok(txt)*3+512)}});
      let ok=0;for(const m of String(res).matchAll(/^\s*\[(\d+)\]\s*(.+)$/gm)){const k=+m[1]-1;if(bad[k]!=null&&!HAN.test(m[2])&&m[2].trim().length>=L[bad[k]].length*.4){L[bad[k]]=m[2].replace(/\\n/g," ").trim();ok++}}
      logw(ok?"ok":"wr",`${tag}: còn ${n0} chữ Hán sót → đã sửa ${ok}/${bad.length} dòng bằng một lượt gọi nhỏ.`);
    }catch(e){if(e.name==="AbortError"||e.quota||e.budget)throw e;logw("wr",`${tag}: chưa sửa được chữ Hán sót (${String(e.message||e).slice(0,80)}).`)}
  }
  tr=L.join("\n");
  /* Chỉ phiên âm tại máy những cụm giống tên người (2-4 chữ, bắt đầu bằng họ); phần còn lại để nguyên cho Biên tập, tránh giọng convert */
  if(!owner.ownGl&&HAN.test(tr)&&hvOk()){let n1=0;tr=tr.replace(HANS,(x,i,all)=>{if(!/^[\u3400-\u9fff]{2,4}$/.test(x)||!HanViet.surname(x))return x;n1+=x.length;return(i&&/[\p{L}\p{N}]/u.test(all[i-1])?" ":"")+HanViet.name(x)+(/[\p{L}\p{N}]/u.test(all[i+x.length]||"")?" ":"")});
    if(n1)logw("wr",`${tag}: ${n1} chữ Hán còn lại là tên người, đã phiên âm Hán-Việt tại máy.`);if(HAN.test(tr))logw("wr",`${tag}: còn ${hanN(tr)} chữ Hán chưa sửa được, để lại cho Biên tập.`)}
  return tr;
}
/* Mỗi đoạn được thử tối đa 3 lần. Kết quả rỗng hoặc bất thường không bao giờ được lưu như bản dịch */
async function translateChunk(c,srcOv,depth,context=chunks,memory=null){
  const src=srcOv||c.src;depth=depth||0;if(!/\p{L}/u.test(src))return{tr:src.trim(),terms:[],ttl:""};let last="",mdl=null;const tag=`Đoạn ${c.idx+1}/${chunks.length} (chương ${c.ch+1}${srcOv?", phần nhỏ":""})`;
  for(let a=0;a<3;a++){
    logw("i",`${tag}: dịch lần ${a+1}/3${a>0?" (yêu cầu dịch đầy đủ)":""}${mdl?" bằng "+mdl:""}…`);
    let r;
    try{r=await translateOnce(c,srcOv,depth,a>0?(last||true):false,mdl,context,memory)}
    catch(e){
      if(e.empty){last="rỗng";LS.bad=(LS.bad||0)+1;continue}
      if(!e.blocked)throw e;
      /* Bị chặn: chia nhỏ để chỉ phần nhỏ nhất bị ảnh hưởng, sau đó thử model dự phòng một lần */
      if(depth<2&&src.length>800){logw("wr",`${tag}: bị bộ lọc chặn (${e.blocked}) → chia đôi để dịch.`);const s=await splitTranslate(c,src,depth,context,memory);if(s)return s}
      const fb=fbList().find(x=>x!==(mdl||cfg.model.trim()));
      if(fb&&!mdl){mdl=fb;last="bị chặn";logw("wr",`${tag}: bị bộ lọc chặn (${e.blocked}) → thử model dự phòng ${fb}.`);a--;continue}
      logw("er",`${tag}: bị bộ lọc chặn (${e.blocked}), bỏ qua đoạn này và dịch tiếp các đoạn khác.`);
      const er=new Error(`Đoạn ${c.idx+1} (chương ${c.ch+1}) bị bộ lọc nội dung chặn (${e.blocked})`);er.badOutput=true;er.blocked=e.blocked;throw er;
    }
    r.tr=autoFix(r.tr);
    if(HAN.test(r.tr)&&!tlCjk())r.tr=await fixLeftHan(src,r.tr,tag,c,memory);
    last=checkTr(src,r.tr);
    if(!last){logw("ok",`${tag}: kết quả hợp lệ (${r.tr.length} ký tự).`);return r}
    LS.bad=(LS.bad||0)+1;logw("wr",`${tag}: kết quả không hợp lệ (${last})${a<2?" → thử lại":""}.`);
  }
  logw("er",`${tag}: thất bại sau 3 lần thử (${last}).`);
  const e=new Error(`Đoạn ${c.idx+1} (chương ${c.ch+1}${isFirstChunk(c)?", đầu chương":""}) nhận kết quả không hợp lệ (${last}) sau 3 lần thử. Hãy thử model khác hoặc giảm độ dài đoạn ở mục Kết nối AI rồi bấm Dịch tiếp`);
  e.badOutput=true;throw e;
}
async function retryBad(){
  if(running){alert("Hãy dừng lượt dịch hiện tại trước.");return}
  const bad=active().filter(badChunk);if(!bad.length)return;
  try{await editChunks(bad,c=>{c.tr=""})}
  catch(e){say("Không lưu được danh sách dịch lại: "+e.message,1);return}
  renderAll();run();
}
/* Dịch tên chương riêng, gom tối đa 40 tên mỗi lượt gọi (không còn gắn vào lượt dịch nội dung) */
async function translateTitles(quiet){
  if(!book)return 0;
  const need=chapters().filter(x=>x.cs[0].title!=="Mở đầu"&&!x.cs.some(c=>c.titleTr));
  if(!need.length){if(!quiet)say("Mọi chương đã có tên dịch.");return 0}
  if(!keys().length||!cfg.model.trim()){if(!quiet)say("Hãy nhập API key và model ở mục Kết nối AI.",1);return 0}
  const sg=(quiet&&abort&&!abort.signal.aborted)?abort.signal:new AbortController().signal;let n=0;
  for(let i=0;i<need.length;i+=40){
    const part=need.slice(i,i+40);
    if(!quiet)say(`Đang dịch tên chương ${i+1}-${Math.min(i+40,need.length)}/${need.length}…`);
    const sys=`You translate chapter titles of a novel from ${book.sl&&book.sl!=="Tự nhận diện"?book.sl:"the source language"} into ${book.tl}. Keep the chapter numbering in the natural form of the target language (for example "Chương 12: ..."). Output exactly one line per input, in the form [n] <translated title>, with no notes.`;
    const res=await ask(sys,part.map((x,k)=>`[${k+1}] ${x.cs[0].title}`).join("\n"),sg);
    for(const m of res.matchAll(/^\s*\[(\d+)\]\s*(.+)$/gm)){
      const k=+m[1]-1,t=cleanTitle(m[2]);
      if(part[k]&&t){const c=part[k].cs[0];await put("chunks",{...c,titleTr:t});c.titleTr=t;n++}
    }
  }
  if(!quiet)say(`Đã dịch ${n}/${need.length} tên chương.`);
  renderAll();return n;
}
