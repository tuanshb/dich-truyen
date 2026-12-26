const bestTxt=r=>{if(r.accept===false)return r.tr;if(r.manual||r.edited)return r.out||r.tr;return r.out2||r.out1||r.out||r.tr};
/* ---------- Biên tập: Bước 1 (bản dịch) và Bước 2 (so sánh bản gốc) ---------- */
const CJK1=/[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff65]/;
const CJKG=/[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff65]/g;
const hanCount=t=>((t||"").match(CJKG)||[]).length;
const PMAP=[[/。/g,"."],[/，/g,", "],[/：/g,": "],[/；/g,"; "],[/！/g,"!"],[/？/g,"?"],[/[“”「」『』]/g,'"'],[/[‘’]/g,"'"],[/、/g,", "],[/（/g,"("],[/）/g,")"],[/[《》〈〉]/g,'"'],[/【/g,"["],[/】/g,"]"],[/\u3000/g," "]];
const fixPunct=t=>PMAP.reduce((s,p)=>s.replace(p[0],p[1]),t);
const lenPct=(T,out)=>{if(!T.length)return null;const k=out.length/Math.max(1,T.length);return(k<.7||k>1.6)?Math.round(k*100):null};
function finalize(r){
  const w=[];
  if(r.dupWarn)w.push("Bản sau bước 2 vẫn dài "+r.dupPct+"% so với bản trước (giới hạn dự kiến "+(r.dupLim||110)+"%), có thể còn nội dung lặp.");
  if(r.lenWarn!=null)w.push("Độ dài bản sửa còn "+r.lenWarn+"% so với bản cũ, hãy xem kỹ.");
  if(r.han>0)w.push("Còn "+r.han+" ký tự Trung sau khi xử lý.");
  r.warns=w;r.status=w.length?"warn":"ok";r.accept=true;r.manual=false;r.edited=false;
}
const bdg=r=>r.manual?"Đã chỉnh sửa":r.status==="warn"?"Cần xem lại":(r.s2===true||r.s2==="skip")?"Đã xử lý đủ":r.s1?"Xong bước 1":"Chưa xử lý";

/* ---------- Căn đoạn gốc với đoạn dịch, chia khúc KHÔNG chồng lấn ---------- */
let lastTrunc=false;
function alignParas(R,T){
  const n=R.length,m=T.length;if(!n||!m)return[];
  const lr=R.map(x=>x.length),lt=T.map(x=>x.length),M=m+1;
  const run=rho=>{
    const mc=(a,b)=>Math.abs(Math.log((b+10)/(a*rho+10))),G=1.0,MG=0.45;
    const cost=new Float32Array((n+1)*M).fill(1e9),back=new Uint8Array((n+1)*M);cost[0]=0;
    const upd=(c,i,j,b)=>{const k=i*M+j;if(c<cost[k]){cost[k]=c;back[k]=b}};
    for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
      const c=cost[i*M+j];if(c>=1e9)continue;
      if(i<n&&j<m)upd(c+mc(lr[i],lt[j]),i+1,j+1,1);
      if(i<n)upd(c+G,i+1,j,2);
      if(j<m)upd(c+G,i,j+1,3);
      if(i+1<n&&j<m)upd(c+mc(lr[i]+lr[i+1],lt[j])+MG,i+2,j+1,4);
      if(i<n&&j+1<m)upd(c+mc(lr[i],lt[j]+lt[j+1])+MG,i+1,j+2,5);
    }
    const ops=[];let i=n,j=m;
    while(i>0||j>0){
      const b=back[i*M+j];
      if(b===1){ops.push({r:[i-1],t:[j-1]});i--;j--}
      else if(b===2){ops.push({r:[i-1],t:[]});i--}
      else if(b===3){ops.push({r:[],t:[j-1]});j--}
      else if(b===4){ops.push({r:[i-2,i-1],t:[j-1]});i-=2;j--}
      else if(b===5){ops.push({r:[i-1],t:[j-2,j-1]});i--;j-=2}
      else break;
    }
    return ops.reverse();
  };
  /* tỉ lệ độ dài dịch/gốc ước lượng lần đầu từ tổng, rồi tính lại chỉ trên các cặp đã khớp để không bị lệch khi thiếu đoạn */
  const rho0=(lt.reduce((a,b)=>a+b,0)||1)/(lr.reduce((a,b)=>a+b,0)||1);
  let ops=run(rho0);
  for(let it=0;it<2;it++){
    let sr=0,st=0;for(const o of ops)if(o.r.length===1&&o.t.length===1){sr+=lr[o.r[0]];st+=lt[o.t[0]]}
    const rho=sr&&st?st/sr:rho0;
    if(Math.abs(rho/rho0-1)<0.02)break;
    ops=run(rho);
  }
  return ops;
}
/* Chia một chương thành các khúc {raw,tr}: mỗi đoạn gốc và mỗi đoạn dịch chỉ thuộc đúng một khúc */
function makeSegs(raw,tr,maxTr){
  maxTr=maxTr||4000;
  const R=String(raw||"").split("\n").filter(Boolean),T=String(tr||"").split("\n").filter(Boolean),L=a=>a.reduce((x,y)=>x+y.length+1,0);
  if(!T.length)return R.length?splitText(R.join("\n"),3500).map(p=>({raw:p,tr:""})):[];
  if(!R.length)return splitText(T.join("\n"),maxTr).map(p=>({raw:"",tr:p}));
  if(L(T)<=maxTr&&L(R)<=maxTr*1.2)return[{raw:R.join("\n"),tr:T.join("\n")}];
  if(R.length*T.length>6e6){
    const pcs=splitText(T.join("\n"),maxTr),bd=splitRange(R,0,R.length,pcs.map(p=>p.length));
    return pcs.map((p,k)=>({raw:R.slice(bd[k],bd[k+1]).join("\n"),tr:p}));
  }
  const segs=[];let cur={raw:[],tr:[]};
  const flush=()=>{if(cur.raw.length||cur.tr.length)segs.push({raw:cur.raw.join("\n"),tr:cur.tr.join("\n")});cur={raw:[],tr:[]}};
  for(const op of alignParas(R,T)){
    op.r.forEach(k=>cur.raw.push(R[k]));op.t.forEach(k=>cur.tr.push(T[k]));
    if(op.r.length&&op.t.length&&L(cur.tr)>=maxTr)flush();
  }
  flush();return segs;
}
function ensureSegs(r){
  if(r.segs&&r.segs.length)return r.segs;
  const base=(r.s1&&r.out1)?r.out1:r.tr;
  r.segs=makeSegs(r.raw,base,4000);
  if(base!==r.tr){r.segs.forEach(g=>{g.o1=g.tr});r.legacy=true}
  return r.segs;
}
function cleanRow(r,st){
  const J=junkOf(),one=t=>{const c=cleanJunk(t,J);if(st)addSt(st,c.stats);return c.text};
  if(r.segs&&r.segs.length){
    for(const g of r.segs)for(const k of ["raw","tr","o1","o2"])if(g[k])g[k]=one(g[k]);
    r.segs=r.segs.filter(g=>g.raw||g.tr||g.o1||g.o2);
    r.raw=r.segs.map(g=>g.raw).filter(Boolean).join("\n");r.tr=r.segs.map(g=>g.tr).filter(Boolean).join("\n");
  }else{r.raw=one(r.raw);r.tr=one(r.tr)}
}
/* Soát khối đoạn bị dịch lại bằng câu chữ khác: chuỗi đoạn liên tiếp trùng nội dung với một chuỗi đoạn đã có trước đó */
const STOPW=new Set("không những của và là cũng với một này đó được đã rồi khi thì như nhưng cho các từ trong ra vào lên xuống cái con người anh em tôi hắn nàng ngươi bọn chúng còn sẽ đang để mà nên vì nếu hay hoặc chỉ nữa lại đến đây kia ấy gì sao thế vậy nói rất quá lắm cả mọi mỗi bị bởi theo sau trước trên dưới có đều vẫn mới bằng nào ai đâu bao nhiêu".split(" "));
const wset=p=>new Set(p.toLowerCase().replace(/[\p{P}\p{S}\d]+/gu," ").split(/\s+/).filter(w=>w.length>=3&&!STOPW.has(w)));
function wsim(a,b){if(a.size<4||b.size<4)return -1;let n=0;const[s,l]=a.size<=b.size?[a,b]:[b,a];for(const w of s)if(l.has(w))n++;return n/s.size}
function dedupBlocks(text,th){
  th=th||0.5;
  const P=text.split("\n").filter(x=>x.trim()),n=P.length;
  if(n<6||n>1500)return{text:P.join("\n"),removed:0,log:[]};
  const S=P.map(wset),dead=new Array(n).fill(false),log=[];let removed=0;
  for(let j=3;j<n;j++){
    if(dead[j])continue;
    let best=null;
    for(let i=0;i<j;i++){
      if(dead[i])continue;
      let len=0,strong=0,minS=1;
      while(j+len<n&&i+len<j&&!dead[i+len]&&!dead[j+len]){
        const s=wsim(S[i+len],S[j+len]);
        if(s===-1){len++;continue}
        if(s>=th){strong++;minS=Math.min(minS,s);len++;continue}
        break;
      }
      while(len>0&&wsim(S[i+len-1],S[j+len-1])===-1)len--;
      if((strong>=3||(strong>=2&&minS>=0.75))&&(!best||len>best.len))best={len,minS};
    }
    if(best){
      for(let k=0;k<best.len;k++)dead[j+k]=true;
      removed+=best.len;if(log.length<10)log.push({t:`[khối ${best.len} đoạn] `+P[j].slice(0,70)+"…",s:Math.round(best.minS*100)});
      j+=best.len-1;
    }
  }
  return{text:P.filter((_,k)=>!dead[k]).join("\n"),removed,log};
}
/* Dịch tab: bỏ các đoạn đầu của khúc mới nếu AI lỡ dịch lại phần ngữ cảnh của khúc trước */
function trimOverlap(prevTr,newTr){
  const prev=String(prevTr||"").split("\n").filter(x=>x.trim()).slice(-6).map(mkUnit),L=String(newTr||"").split("\n");
  const tail=mkUnit(String(prevTr||"").slice(-700));
  /* một đoạn mở đầu nằm gọn trong phần cuối của khúc trước (kể cả chỉ là một mẩu câu) cũng là phần ngữ cảnh bị dịch lại */
  const inTail=u=>{if(u.k.length<25)return false;let n=0;for(const g of u.g)if(tail.g.has(g))n++;return n/Math.max(1,u.g.size)>=0.85};
  let i=0,cut=0;
  while(i<L.length){
    if(!L[i].trim()){i++;continue}
    const u=mkUnit(L[i]);
    if(u.k.length>=25&&(prev.some(p=>dupScore(u,p,0.75))||inTail(u))){cut++;i++}else break;
  }
  const rest=L.slice(i).join("\n").trim();
  return(cut&&rest)?rest:newTr;
}
/* Tên riêng viết khác nhau: nhóm các tên chỉ khác dấu hoặc khác một chữ cái */
const foldW=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").toLowerCase();
function edit1(a,b){
  if(a===b)return true;if(Math.abs(a.length-b.length)>1)return false;
  let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;
  if(a.length===b.length)return a.slice(i+1)===b.slice(i+1);
  return a.length>b.length?a.slice(i+1)===b.slice(i):b.slice(i+1)===a.slice(i);
}
function scanNames(){
  const cnt=new Map();
  for(const r of edRows)for(const nm of (bestTxt(r).normalize("NFC").match(/\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){1,3}/gu)||[]))cnt.set(nm,(cnt.get(nm)||0)+1);
  const all=[...cnt.entries()].filter(e=>e[1]>=2).sort((a,b)=>b[1]-a[1]).slice(0,1500).map(([n,c])=>({n,c,sy:n.split(/\s+/).map(foldW)}));
  const par=all.map((_,i)=>i),find=i=>par[i]===i?i:(par[i]=find(par[i]));
  const close=(a,b)=>{
    if(a.sy.length!==b.sy.length)return false;
    let diff=0;
    for(let k=0;k<a.sy.length;k++)if(a.sy[k]!==b.sy[k]){if(!edit1(a.sy[k],b.sy[k]))return false;diff++}
    return diff<=1;
  };
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)if(all[i].n!==all[j].n&&close(all[i],all[j]))par[find(j)]=find(i);
  const gs=new Map();all.forEach((v,i)=>{const r=find(i);if(!gs.has(r))gs.set(r,[]);gs.get(r).push({n:v.n,c:v.c})});
  return [...gs.values()].filter(g=>g.length>=2).map(g=>({variants:g.sort((a,b)=>b.c-a.c)})).sort((a,b)=>b.variants.reduce((x,v)=>x+v.c,0)-a.variants.reduce((x,v)=>x+v.c,0));
}
async function unifyName(from,to){
  const re=new RegExp("(?<![\\p{L}])"+from.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\p{L}])","gu");
  let n=0;
  for(const r of edRows){
    let ch=false;
    const sub=v=>{if(!v)return v;const t=v.replace(re,()=>{n++;return to});if(t!==v)ch=true;return t};
    for(const k of ["tr","out","out1","out2"])r[k]=sub(r[k]);
    if(r.segs)r.segs.forEach(g=>{for(const k of ["tr","o1","o2"])g[k]=sub(g[k])});
    if(ch)await put("edch",r);
  }
  return n;
}
let edNames=null;
function namesBox(){
  if(!edNames)return el("span",{});
  const sec=el("section",{},el("h2",{textContent:`Tên riêng nghi ngờ không thống nhất (${edNames.length})`}));
  if(!edNames.length){sec.append(el("p",{cls:"hint",textContent:"Không phát hiện nhóm tên nào giống nhau mà viết khác nhau."}));return sec}
  sec.append(el("p",{cls:"hint",textContent:"Bấm vào tên muốn giữ. Các biến thể còn lại trong nhóm sẽ được đổi sang tên đó trên toàn bộ dự án."}));
  edNames.slice(0,25).forEach(g=>sec.append(el("div",{cls:"row",style:"align-items:center;margin:4px 0"},
    ...g.variants.map(v=>el("button",{disabled:edRunning,textContent:`Dùng «${v.n}» (${v.c})`,on:{click:async()=>{
      let t=0;for(const o of g.variants)if(o.n!==v.n)t+=await unifyName(o.n,v.n);
      edNames=edNames.filter(x=>x!==g);renderEd();edSay(`Đã thống nhất thành «${v.n}»: ${t} chỗ.`);
    }}})))));
  return sec;
}
async function editPiece(pc,mdl){
  const o=ed.opts,low=pc.toLowerCase();

  const st=styles.find(s=>s.id===ed.styleId),tasks=[];
  if(o.spell)tasks.push("Fix spelling, typos, wrong diacritics, punctuation and obvious grammar errors.");
  if(o.gloss)tasks.push("Make names and terms consistent: use the glossary translations exactly, and unify variant renderings of the same name or term.");
  if(o.pron)tasks.push("Check pronouns, forms of address and relationships against the character table and the context, and correct mistakes.");
  tasks.push("Translate any Chinese characters that remain into the target language, using the context.");
  const sys=[`You are a meticulous editor of fiction translated into ${ed.tl}. The source language is ${ed.sl}.`,
    "Apply ONLY these checks to the translated passage:\n- "+tasks.join("\n- "),
    ...(st?["Keep the voice of this style guide:\n"+st.prompt]:[]),
    ...(ed.extra.trim()?["Extra instructions from the reader: "+ed.extra.trim()]:[]),
    "Rules: change as little as possible; keep one paragraph per line and the same paragraph order; never summarize or add commentary; output the COMPLETE revised passage.",
    o.notes?"Output format: the revised passage first. Then on a new line exactly ===CHANGES=== followed by at most 6 short bullet points in Vietnamese describing the main fixes (write: Không có thay đổi, if nothing changed).":"Output ONLY the revised passage."].join("\n");
  let u="";
  u+=glBlock(ed.gl,low,{tr:true});
  u+=charsBlock(ed.chars,low);
  u+="<translation>\n"+pc+"\n</translation>";
  const raw=await ask(sys,u,edAbort.signal,mdl),trunc=lastTrunc;
  let text=raw,notes="";const i=raw.indexOf("===CHANGES===");
  if(i>=0){text=raw.slice(0,i);notes=raw.slice(i+13).trim()}
  text=text.replace(/^\s*<translation>\s*/i,"").replace(/\s*<\/translation>\s*$/i,"").trim();
  if(trunc)return{text:pc,notes:"Bản sửa bị cắt giữa chừng, giữ nguyên đoạn này.",trunc:true};
  return{text:fixNl(text),notes};
}

async function comparePiece(pc,seg,mdl,strict){
  const low=(pc+seg).toLowerCase();

  const st=styles.find(s=>s.id===ed.styleId);
  const sys=[`You are an editor checking a translation into ${ed.tl} against its source (${ed.sl}). The source passage and the translation passage correspond to each other exactly: they cover the same part of the story, no more and no less.`,
    "Work only inside this passage:\n1. Find source content that is missing from the translation and insert its translation (same voice, right place). Insert ONLY content that is truly absent. If the same event or dialogue already appears in the translation, even in different words, do NOT add it again.\n2. Fix mistranslated meaning. Use the glossary and character table for names, terms and forms of address.\n3. Remove text that is in the translation but has no counterpart in the source, and remove any passage that repeats earlier text.\nKeep every other sentence unchanged. Never write the same event twice. Never copy the source text. The output must contain no Chinese characters.",
    ...(strict?["STRICT MODE: your previous answer was far too long and probably repeated content. The output must be about as long as the existing translation, plus only the sentences that are genuinely missing."]:[]),
    ...(st?["Keep the voice of this style guide:\n"+st.prompt]:[]),
    ...(ed.extra.trim()?["Extra instructions from the reader: "+ed.extra.trim()]:[]),
    "Output format: the COMPLETE revised translation (one paragraph per line), then on a new line exactly ===REPORT=== followed by one JSON object only, with no other text: {\"coverage\": <integer 0-100, percent of the source content present in the translation>, \"missing\": [{\"desc\": <short Vietnamese description>, \"fixed\": <true if you inserted it, else false>}], \"wrong\": [{\"desc\": <short Vietnamese description>, \"fixed\": <true if you corrected it>}], \"extra\": [{\"desc\": <short Vietnamese description>, \"fixed\": <true if you removed it>}]}"].join("\n");
  let u="";
  u+=glBlock(ed.gl,low,{tr:true});
  u+=charsBlock(ed.chars,low);
  u+="<source>\n"+seg+"\n</source>\n\n<translation>\n"+pc+"\n</translation>";
  const raw=await ask(sys,u,edAbort.signal,mdl),trunc=lastTrunc;
  let text=raw,rep=null;const i=raw.indexOf("===REPORT===");
  if(i>=0){const m=raw.slice(i+12).match(/\{[\s\S]*\}/);if(m){try{rep=JSON.parse(m[0])}catch(e){}}text=raw.slice(0,i)}
  text=text.replace(/^\s*<translation>\s*/i,"").replace(/\s*<\/translation>\s*$/i,"").trim();
  const arr=v=>Array.isArray(v)?v.map(x=>typeof x==="string"?{desc:x.trim(),fixed:false}:{desc:String((x&&(x.desc||x.text||x.item))||"").trim(),fixed:!!x&&(x.fixed===true||x.fixed==="true")}).filter(x=>x.desc):[];
  const cov=rep&&Number.isFinite(+rep.coverage)?Math.max(0,Math.min(100,+rep.coverage)):null;
  return{text:fixNl(text),cov,miss:arr(rep&&rep.missing),wrong:arr(rep&&rep.wrong),extra:arr(rep&&rep.extra),trunc};
}
/* So một khúc dịch với đúng khúc gốc của nó. Chặn kết quả phình to (lặp) hoặc bị cắt giữa chừng */
async function compareSeg(T,R,mdl){
  const over=(x,base)=>base&&(x.trunc||x.text.length>base*Math.max(1.35,(x.cov?100/Math.max(x.cov,35):1.2)*1.15));
  let x=await comparePiece(T,R,mdl,false);
  if(over(x,T.length))x=await comparePiece(T,R,mdl,true);
  if(over(x,T.length)){x.text=T;x.guard=true}
  return x;
}

/* Dịch lại riêng các dòng còn chữ Trung. Chỉ gửi những dòng đó nên rất tiết kiệm token. */
async function repairHan(text,mdl){
  const L=text.split("\n"),bad=[];
  L.forEach((l,i)=>{if(CJK1.test(l))bad.push(i)});
  if(!bad.length)return text;
  const sys=`You translate leftover Chinese text inside a ${ed.tl} translation of a novel. Each numbered line below still contains Chinese characters.\nRewrite each line completely in natural ${ed.tl}, keeping its meaning, tone and speaker. Use the glossary and the character table for names and forms of address.\nOutput exactly one line per input line, in the form [n] <translation>. The output must contain NO Chinese characters, and no notes.`;
  for(let b=0;b<bad.length;b+=20){
    const batch=bad.slice(b,b+20),got=new Array(batch.length).fill(null);
    const src=batch.map(li=>L[li]).join("\n"),low=src.toLowerCase();
    const ctx=[...new Set(batch.flatMap(li=>[L[li-1],L[li+1]]))].filter(x=>x&&!CJK1.test(x)).slice(0,6).join("\n");

    const cb=charsBlock(ed.chars,low);
    const base=glBlock(ed.gl,low,{tr:true})+cb+(ctx?"Context (already translated, do not output):\n"+ctx+"\n\n":"");
    for(let att=0;att<2;att++){
      const todo=got.map((v,k)=>v===null?k:-1).filter(k=>k>=0);
      if(!todo.length)break;
      const res=await ask(sys,base+"Lines to translate:\n"+todo.map(k=>`[${k+1}] ${L[batch[k]]}`).join("\n"),edAbort.signal,mdl);
      for(const m of res.matchAll(/^\s*\[(\d+)\]\s*(.+)$/gm)){const k=+m[1]-1;if(todo.includes(k)&&!CJK1.test(m[2]))got[k]=m[2].replace(/\\n/g," ").trim()}
    }
    batch.forEach((li,k)=>{if(got[k]!==null)L[li]=got[k]});
  }
  return L.join("\n");
}

async function step1(r,mdl){
  cleanRow(r);
  const o=ed.opts,segs=ensureSegs(r),notes=[];r.notes="";
  if(!segs.some(g=>g.tr.trim())){r.out="";r.out1="";r.han1=0;r.han=0;r.lenWarn=null;r.warns=["Chương chưa có bản dịch, hãy chạy bước 2 để dịch từ bản gốc."];r.status="warn";r.accept=true;r.manual=false;r.edited=false;return}
  for(const g of segs){
    if(!g.tr.trim()){g.o1="";continue}
    let t=g.tr;
    if(o.spell||o.gloss||o.pron){
      const pcs=t.length<=9000?[t]:splitText(t,4500),outs=[];
      for(const pc of pcs){const x=await editPiece(pc,mdl);outs.push(x.text);if(x.notes)notes.push(x.notes)}
      t=outs.join("\n");
    }
    g.o1=await repairHan(fixPunct(t.trim()),mdl);
  }
  const t=segs.map(g=>g.o1||"").filter(Boolean).join("\n");
  r.notes=notes.join("\n");r.out=t;r.out1=t;r.han1=hanCount(t);r.han=r.han1;r.lenWarn=lenPct(r.tr,t);
  finalize(r);
}

async function step2(r,mdl){
  cleanRow(r);
  const segs=ensureSegs(r),outs=[],covs=[],cw=[],miss=[],wrong=[],extra=[],gn=[];
  let gi=0;
  for(const g of segs){
    gi++;
    const T=g.o1||g.tr||"",R=g.raw||"";
    if(!R.trim()){g.o2=T;if(T)outs.push(T);continue}
    const x=await compareSeg(T,R,mdl);
    if(x.guard)gn.push(`Khúc ${gi}/${segs.length}: bản sửa quá dài hoặc bị cắt giữa chừng, đã giữ nguyên bản dịch cũ của khúc này.`);
    g.o2=x.text;if(x.text)outs.push(x.text);
    if(x.cov!=null){covs.push(x.cov);cw.push(R.length)}
    miss.push(...x.miss);wrong.push(...x.wrong);extra.push(...x.extra);
  }
  let out=await repairHan(fixPunct(outs.join("\n").trim()),mdl);
  const cavg=cw.length?covs.reduce((a,v,k)=>a+v*cw[k],0)/cw.reduce((a,b)=>a+b,0):null;
  const th=(ed.dupSim||85)/100,bth=({92:.6,85:.5,75:.4})[ed.dupSim||85]||.5;
  const dl=dedupLocal(out,40,th);out=dl.text;const db=dedupBlocks(out,bth);out=db.text;
  r.dupRemoved=dl.removed+db.removed;r.dupLog=[...dl.log,...db.log].slice(0,10);r.dupAI=false;
  const base=(r.out1||r.tr).length,f=Math.max(1.1,cavg?100/Math.max(cavg,40)*1.05:1.1),lim=base?base*f:Infinity;
  if(out.length>lim){out=await dedupAI(out,mdl);r.dupAI=true}
  r.dupWarn=out.length>lim;r.dupPct=Math.round(out.length/Math.max(1,base)*100);r.dupLim=Math.round(f*100);
  r.out=out;r.out2=out;r.notes=[r.notes,...gn].filter(Boolean).join("\n");
  r.rep={cov:cavg==null?null:Math.round(cavg),miss,wrong,extra,rawLen:r.raw.length};r.han=hanCount(out);r.lenWarn=lenPct(r.tr,out);
  finalize(r);
}

const capOk=()=>!(cfg.cap>0&&usage().n>=cfg.cap);
