/* Chạy nhiều luồng trên một hàng đợi. fn trả lỗi thì mọi luồng dừng sau việc đang làm */
async function pool(queue,fn){
  const n=Math.max(1,Math.min(Math.round(cfg.threads)||1,keys().length*3,queue.length));let stop=null,act=0;
  await Promise.all(Array.from({length:n},async(_,wi)=>{
    if(wi)await sleep(wi*(800+Math.random()*1700),abort.signal);
    while(!stop&&queue.length&&!(running&&abort.signal.aborted)){
      if(OV.thr&&act>=OV.thr){await sleep(1000,abort.signal);continue}
      const job=queue.shift();act++;
      try{await fn(job,()=>!!stop);if(cfg.delay>0&&queue.length&&!stop)await sleep(cfg.delay*1000,abort.signal)}
      catch(e){stop=stop||e}
      finally{act--}
    }
  }));
  if(stop)throw stop;
}
const capLeft=()=>cfg.cap<=0||usage().n+inflight<cfg.cap;
let inflight=0;
async function preScan(){
  const A=autoOf(book),W=scanWindows(),passes=Math.min(3,Math.max(1,Math.round(cfg.passes)||1));
  if(A.scanned)return;
  const text=bookText(),used={};let n=0;A.passes=passes;
  if(window.HanViet&&qaCjk(text)/Math.max(1,text.length)>.3)await HanViet.load().catch(()=>{});
  try{const cm=candMap(active().map(c=>c.src).join("\n")),K=new Set();for(const e of glDoc(book.gl).entries)for(const x of e.srcs)K.add(String(x).trim().toLowerCase());
    for(const w of W)w.cands=candsFor(w.text.toLowerCase(),cm).filter(x=>!K.has(x.toLowerCase()))}catch(e){}
  /* đã nạp từ điển chung: phần nào không còn ứng viên tên mới thì khỏi quét lại */
  const skipKnown=!!(book.dict&&book.dict.pulled),jobs=[];let skipped=0;
  for(let p=0;p<passes;p++)for(const w of W)if((A.done[w.id]||0)<=p){if(skipKnown&&w.cands&&!w.cands.length){skipped++;continue}jobs.push(w)}
  if(skipped)logw("i",`Từ điển chung đã có: bỏ qua ${skipped} lượt quét vì không còn tên mới.`);
  logw("i",`Quét trước: ${W.length} phần × ${passes} lần, còn ${jobs.length} lượt gọi.`);
  await pool(jobs,async w=>{
    if(!capLeft())throw{cap:true};
    inflight++;
    try{
      await scanOne(w,used[w.id]||(used[w.id]=new Set()),text);
      A.done[w.id]=(A.done[w.id]||0)+1;await put("books",book);
      say(`Đang quét trước: ${++n} lượt xong…`);
    }finally{inflight--}
  });
  /* khi quét từ 2 lần trở lên, mục chỉ được nhắc một lần và hiếm gặp trong truyện bị coi là nhiễu */
  if(passes>1)for(const kind of ["terms","chars","pairs"])for(const k in A[kind]){
    const it=A[kind][k];if(Object.keys(it.d).length)continue;
    const votes=Math.max(0,...Object.values(it.v).map(b=>Object.values(b).reduce((x,o)=>x+o.n,0)));
    if(votes<2&&text.split((it.s||it.a).toLowerCase()).length-1<3)delete A[kind][k];
  }
  await arbitrate();A.scanned=true;writeTables();await put("books",book);
  logw("ok",`Quét xong: ${Object.keys(A.terms).length} thuật ngữ, ${Object.keys(A.chars).length} nhân vật, ${Object.keys(A.pairs).length} cặp xưng hô.`);
  renderAll();
}
/* Truyện đã dịch dở từ trước chưa có tóm tắt: tóm tắt tối đa 3 đoạn ngay trước chỗ dịch tiếp, trong một lượt gọi */
async function backfillSum(){
  if(!cfg.extract||cfg.sum===false)return;
  const skipIntro=chunks.some(c=>c.title!=="Mở đầu");
  const fi=chunks.findIndex(c=>!isTr(c)&&!(skipIntro&&c.title==="Mở đầu"));if(fi<1)return;
  const prev=[];for(let k=fi-1;k>=0&&prev.length<3;k--){if(chunks[k].sum)break;if(isTr(chunks[k]))prev.unshift(chunks[k])}
  if(!prev.length)return;
  const sys=`You summarize passages of a novel. Output ONE JSON object only: {"1":"one sentence in ${book.tl}, max 30 words, saying what happens", "2":"..."}.`;
  const j=parseObj(await ask(sys,prev.map((c,k)=>`${k+1}. ${c.tr.slice(-1200)}`).join("\n\n")),"{","}")||{};
  for(let k=0;k<prev.length;k++){const t=String(j[k+1]||"").trim().slice(0,300);if(t){await put("chunks",{...prev[k],sum:t});prev[k].sum=t}}
}
async function translateAll(){
  // Chỉ mục cục bộ được dựng lại sau mỗi lần chia đoạn hoặc tiếp tục dịch.
  const selected=active(),byCh=new Map(),index=new Map(),ratios=[];
  chapters().forEach((group,i)=>index.set(group.cs[0].ch,{group,no:i+1}));
  let completed=0;
  for(const c of selected){
    if(isTr(c)){completed++;qaAddRatio(ratios,c);continue}
    if(!byCh.has(c.ch))byCh.set(c.ch,[]);
    byCh.get(c.ch).push(c);
  }
  ratios.sort((a,b)=>a-b);
  cacheRatio(ratios,completed);
  const text=bookText(),failed=[];
  const memory=cfg.memory?startMemory(chunks):null;
  if(!memory)await backfillSum().catch(e=>{if(e?.budget)throw e});
  // Các chương dịch song song. Chỉ tuần tự hóa bước lưu để không mất lượt tăng tiến độ.
  let saves=Promise.resolve();
  async function saveResult(c,r){
    const patch={tr:r.tr};
    if(r.sum||memory)patch.sum=r.sum||"";
    if(r.ttl)patch.titleTr=r.ttl;
    const translated=isTr(patch);
    const changes={done:completed+Number(translated),total:selected.length,updated:Date.now()};
    const extraction=memory||cfg,profile=memory?memory.book.profile:book.profile;
    if(extraction.extract&&extraction.auto){
      if(book.auto)changes.auto=typeof structuredClone==="function"
        ?structuredClone(book.auto):JSON.parse(JSON.stringify(book.auto));
      changes.gl=book.gl;changes.chars=book.chars;
      settle(collect(r.terms||[],c.ch+1,text,changes,profile),changes);
    }else if(extraction.extract){
      changes.pending=(book.pending||[]).slice();
      addTerms(r.terms,{gl:book.gl,pending:changes.pending},profile);
    }
    try{
      await tx(["chunks","books"],"readwrite",(cs,bs)=>{
        cs.put({...c,...patch});
        bs.put({...book,...changes});
      });
    }catch(e){
      const err=new Error(`Không lưu được đoạn ${c.idx+1}: ${e.message||e}`);
      err.saveFailed=true;
      throw err;
    }
    if(memory&&translated)memory.commit(c,r);
    Object.assign(c,patch);
    Object.assign(book,changes);
    completed=changes.done;
    if(translated)qaAddRatio(ratios,c,true);
    if(completed-rhoC.n>=20)cacheRatio(ratios,completed);
  }
  await pool([...byCh.values()],async(list,stopped)=>{
    for(let i=0;i<list.length;i++){
      const c=list[i];if(stopped()||failed.length>=8)return;
      if(!cfg.ops?.enabled&&!capLeft())throw{cap:true};
      inflight++;
      try{
        say(`Đang dịch chương ${c.ch+1}, đoạn ${c.idx+1}/${chunks.length}…`);
        const r=await translateChunk(c,null,0,chunks,memory);
        const saved=saves.then(()=>saveResult(c,r));
        saves=saved.catch(()=>{}); // Các chương đang dịch vẫn có thể lưu kết quả.
        await saved;
        renderSoon();
        logw("ok",`Đã lưu đoạn ${c.idx+1} · tiến độ ${book.done}/${book.total}.`);
        if(i===list.length-1)qaLog(c.ch,index.get(c.ch),qaMedian(ratios));
      }catch(e){if(e.badOutput){failed.push(e);continue}throw e}
      finally{inflight--}
      if(cfg.delay>0&&i<list.length-1)await sleep(cfg.delay*1000,abort.signal);
    }
  });
  if(failed.length){const e=new Error(`${failed.length} đoạn chưa dịch được: ${failed.slice(0,3).map(x=>x.message).join("; ")}${failed.length>3?"; …":""}. Các đoạn khác đã dịch tiếp. Bấm Dịch tiếp để thử lại riêng các đoạn này`);throw e}
}
/* Vẽ lại giao diện tối đa một lần mỗi 2 giây khi đang dịch, tránh giật với truyện dài */
let rsT=0,rsTimer=null;
function renderSoon(){const now=Date.now();if(now-rsT>=2000){rsT=now;renderAll();return}if(!rsTimer)rsTimer=setTimeout(()=>{rsTimer=null;rsT=Date.now();renderAll()},2000-(now-rsT))}
function autoNote(){
  const A=book.auto;if(!A)return el("span",{});
  const box=el("div",{},el("p",{cls:"hint",textContent:`Tự động: ${Object.keys(A.terms).length} thuật ngữ, ${Object.keys(A.chars).length} nhân vật, ${Object.keys(A.pairs).length} cặp xưng hô.`}));
  if(A.conf.length)box.append(el("details",{},el("summary",{textContent:`Chỗ khác nhau đã tự chọn (${A.conf.length})`}),el("pre",{cls:"nt",textContent:A.conf.slice(-200).join("\n")})));
  box.append(el("button",{textContent:"Quét lại",disabled:running,title:"Lần dịch tiếp theo sẽ quét lại toàn truyện",on:{click:async()=>{A.scanned=false;A.done={};await put("books",book);say("Sẽ quét lại khi bấm Dịch tiếp.")}}}));
  return box;
}
