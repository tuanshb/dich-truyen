/* ----- Kho thuật ngữ chung: gom thuật ngữ đã chốt (chữ Hán → bản dịch) từ mọi truyện tiếng Trung -----
   Lưu trong trình duyệt và đồng bộ lên hanviet/learned.json của repo (cần token GitHub để ghi).
   Mỗi bản dịch ghi lại những truyện đã dùng nó; truyện mới chỉ được thêm thẳng vào bảng khi đã có từ 2 truyện khác dùng chung,
   có 1 truyện thì vào mục đề xuất để bạn duyệt. Nhờ vậy tên riêng của một truyện không tự lan sang truyện khác. */
const KHO_LS="dichtruyen:kho",KHO_PATH="hanviet/learned.json",KHO_RE=/^[\u3400-\u9fff\uf900-\ufaff·]{1,10}$/;
let kho=null;try{kho=JSON.parse(localStorage.getItem(KHO_LS)||"null")}catch(e){}
if(!kho||typeof kho.e!=="object")kho={v:1,e:{},at:0};
if(!kho.d||typeof kho.d!=="object")kho.d={}; // "chữ|bản dịch" đã xoá, để đồng bộ việc xoá lên GitHub
const khoSave=()=>{try{localStorage.setItem(KHO_LS,JSON.stringify(kho))}catch(e){}};
const bTag=b=>String((b&&b.id)||"").slice(-10);
const cjkBook=()=>!!book&&(/trung|chinese|中文/i.test(book.sl||"")||chunks.slice(0,6).some(c=>(String(c.src).match(/[\u3400-\u9fff]/g)||[]).length/Math.max(1,String(c.src).length)>.3));
const khoLen=()=>Object.keys(kho.e).length;
/* Ngôn ngữ nguồn của truyện đang mở: zh dùng khoá là chính chữ Hán (như cũ), ngôn ngữ khác dùng khoá "en:Tên" */
function srcLang(){
  if(!book)return"";const sl=String(book.sl||"");
  for(const [re,c] of [[/trung|chinese|中文/i,"zh"],[/anh|english/i,"en"],[/nhật|japan/i,"ja"],[/hàn|korea/i,"ko"],[/nga|russian/i,"ru"],[/pháp|french/i,"fr"],[/đức|german/i,"de"],[/tây ban nha|spanish/i,"es"]])if(re.test(sl))return c;
  const t=chunks.slice(0,6).map(c=>String(c.src)).join("").slice(0,20000),r=x=>(t.match(x)||[]).length/Math.max(1,t.length);
  return r(/[\u3040-\u30ff]/g)>.05?"ja":r(/[\uac00-\ud7af]/g)>.2?"ko":r(/[\u3400-\u9fff]/g)>.3?"zh":r(/[\u0400-\u04ff]/g)>.3?"ru":r(/[A-Za-z]/g)>.4?"en":"";
}
/* Tên riêng chữ Latin/Kirin: mỗi từ viết hoa (cho phép of/the/de/von… ở giữa) */
const LAT_NAME=/^[\p{Lu}][\p{L}\p{M}'’.-]*(?:\s+(?:(?:of|the|de|du|la|le|von|van|der|di|da|al|bin|el)\s+)?[\p{Lu}][\p{L}\p{M}'’.-]*){0,4}$/u;
function khoKeyOf(S,lang){
  S=String(S).trim();if(!S)return"";
  if(lang==="zh")return KHO_RE.test(S)?S:"";
  if(lang==="ja"||lang==="ko")return /^[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af・·ー]{2,12}$/.test(S)?lang+":"+S:"";
  return S.length<=50&&LAT_NAME.test(S)?(lang||"x")+":"+S:"";
}
let EN_VI=null;
async function loadEnVi(){if(EN_VI)return EN_VI;try{const r=await fetch("thuatngu/en-vi.json");EN_VI=r.ok?((await r.json()).n||{}):{}}catch(e){EN_VI={}}return EN_VI}
/* Ghi các mục của bảng thuật ngữ truyện đang mở vào kho (chỉ mục có nguồn là chữ Hán, bản dịch không còn chữ Hán) */
function khoLearn(){
  const lang=srcLang();if(!book||book.ownGl||!lang||tlCjk())return 0;
  const tag=bTag(book);let n=0;
  for(const [s0,t0] of parseGl(book.gl)){
    const S=khoKeyOf(s0,lang);let T=String(t0).trim();
    if(!S||!T||HAN.test(T)||T.length>60||(lang!=="zh"&&T.toLowerCase()===String(s0).trim().toLowerCase())||(lang==="zh"&&isFlag(S,T))||kho.d[S+"|"+T])continue;
    const e=kho.e[S]||(kho.e[S]={});T=Object.keys(e).find(k=>k.toLowerCase()===T.toLowerCase())||T; // Đấu khí / đấu khí là một
    for(const k in e)if(k!==T){const i=e[k].indexOf(tag);if(i>=0){e[k].splice(i,1);n++;if(!e[k].length)delete e[k]}}
    const L=e[T]||(e[T]=[]);if(!L.includes(tag)){L.push(tag);n++}
  }
  if(n)khoSave();return n;
}
/* ----- Dọn các cặp từng được gợi ý nhầm (hanviet/flagged.json): 老板→Robam, 现代→Hyundai, 成功→Trấn Thành Công… ----- */
let FLAG=null;
async function loadFlag(){if(FLAG)return FLAG;try{const r=await fetch("hanviet/flagged.json",{cache:"no-cache"});FLAG=r.ok?((await r.json()).f||{}):{}}catch(e){FLAG={}}return FLAG}
/* "" trong flagged = phiên âm Hán-Việt của chính chữ đó (bộ Names) */
const isFlag=(S,T)=>{const L=FLAG&&FLAG[S];if(!L)return false;const t=String(T).trim().toLowerCase();return L.some(x=>(x||(window.HanViet&&HanViet.ready()?HanViet.name(S):"")).toLowerCase()===t)};
function flagLines(b){
  const out=[];
  for(const e of glDoc(b.gl||"").entries){if(e.keep)continue;const S=e.srcs.find(x=>FLAG[String(x).trim()]);if(S&&isFlag(String(S).trim(),e.tr))out.push({line:e.line,s:String(S).trim(),t:e.tr})}
  return out;
}
/* Gỡ khỏi bảng thuật ngữ, danh sách đề xuất của mọi truyện, và khỏi kho chung (kèm dấu đã xoá để đồng bộ) */
async function cleanFlagged(){
  await loadFlag();if(window.HanViet)await HanViet.load().catch(()=>{});
  const rm=[];let nb=0;
  for(const b of books){
    if(b.ownGl)continue; // bảng thuật ngữ riêng do người dùng cung cấp: không động vào
    const L=flagLines(b),pend=(b.pending||[]).filter(x=>isFlag(x.s,x.t));
    if(!L.length&&!pend.length)continue;
    const bad=new Set(L.map(x=>x.line));b.gl=String(b.gl||"").split("\n").filter(l=>!bad.has(l.replace(/\r/g,"").trim())).join("\n");
    b.pending=(b.pending||[]).filter(x=>!pend.includes(x));rm.push(...L);nb++;await put("books",b);
  }
  let nk=0;
  for(const S in kho.e)for(const T in kho.e[S])if(isFlag(S,T)){delete kho.e[S][T];kho.d[S+"|"+T]=1;nk++;if(!Object.keys(kho.e[S]).length)delete kho.e[S]}
  if(nk)khoSave();
  return{lines:rm,books:nb,kho:nk};
}
/* Bản dịch được nhiều truyện khác dùng nhất, kèm số truyện khác (không tính truyện đang mở) */
function khoBest(S){
  const e=kho.e[S];if(!e)return null;const own=bTag(book);let b=null;
  for(const k in e){const n=e[k].filter(x=>x!==own).length;if(n&&(!b||n>b.n))b={t:k,n}}
  return b;
}
/* Tra một chuỗi chữ Hán: kho chung trước, rồi tên riêng có sẵn trong CVDICT */
const khoLookup=w=>{const b=khoBest(w);if(b)return b.t;if(!window.HanViet)return"";return(HanViet.termsReady&&HanViet.termsReady()&&HanViet.term(w))||(HanViet.namesReady&&HanViet.namesReady()&&HanViet.nameOf(w))||""};
/* Thay các cụm chữ Hán còn sót bằng kho chung / tên riêng CVDICT / bộ Names, ghép dài nhất trước */
function khoSubHan(tr){
  return tr.replace(HANS,(run,i,all)=>{
    let out="",j=0,hit=0;
    while(j<run.length){
      let L=Math.min(10,run.length-j),t="";
      for(;L>=2;L--){t=khoLookup(run.slice(j,j+L));if(t)break}
      if(L>=2){out+=(out&&!/\s$/.test(out)?" ":"")+t+" ";j+=L;hit=1}else{out+=run[j];j++}
    }
    if(!hit)return run;
    out=out.replace(/\s+$/,"");
    return (i&&/[\p{L}\p{N}]/u.test(all[i-1])?" ":"")+out+(/[\p{L}\p{N}]/u.test(all[i+run.length]||"")?" ":"");
  });
}
/* Trước khi dịch truyện tiếng Trung: dò kho chung và bảng tên riêng ngay trên máy, thêm sẵn thuật ngữ để đỡ lượt gọi quét */
/* Truyện không phải tiếng Trung: gom cụm viết hoa (Latin) hoặc dò thẳng các khoá đã có trong kho cho tiếng Nhật/Hàn */
async function khoSuggestOther(lang){
  const raw=active().filter(c=>!isTr(c)).map(c=>c.src).join("\n");if(!raw)return;
  const ev=lang==="en"?await loadEnVi():{},pre=lang+":";
  const have=new Set([...parseGl(book.gl).map(x=>String(x[0]).toLowerCase()),...book.pending.map(x=>x.s.toLowerCase())]);
  const seen=new Set(book.khoSeen||[]),cnt=new Map(),bump=w=>cnt.set(w,(cnt.get(w)||0)+1);
  if(lang==="ja"||lang==="ko"){
    for(const k in kho.e){if(!k.startsWith(pre))continue;const w=k.slice(pre.length);let i=-1,f=0;while((i=raw.indexOf(w,i+1))>=0&&f<50)f++;if(f)cnt.set(w,f)}
  }else{
    const re=/[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:(?:of|the|de|du|la|le|von|van|der|di|da|al|bin|el)\s+)?[\p{Lu}][\p{L}\p{M}'’-]*){0,4}/gu;
    for(const m of raw.matchAll(re)){
      const W=m[0].split(/\s+/);
      for(let L=W.length;L>=1;L--){const w=W.slice(0,L).join(" ");if(kho.e[pre+w]||ev[w]){bump(w);break}}
    }
  }
  const add=[],pend=[];
  for(const [w,f] of cnt){
    if(have.has(w.toLowerCase())||seen.has(pre+w))continue;
    const b=khoBest(pre+w);
    if(b&&b.n>=2)add.push({s:w,t:b.t,f});
    else if(b)pend.push({s:w,t:b.t,f:f+1000});
    else if(ev[w]&&f>=2)pend.push({s:w,t:ev[w],f});
  }
  pend.sort((a,b)=>b.f-a.f);const pp=pend.slice(0,80);
  for(const x of add)book.gl=appendGlossary(book.gl,x.s,x.t);
  for(const x of pp)book.pending.push({s:x.s,t:x.t});
  book.khoSeen=[...seen,...add.map(x=>pre+x.s),...pp.map(x=>pre+x.s)].slice(-5000);
  if(add.length||pp.length){await put("books",book);renderWs();logw("ok",`Kho thuật ngữ chung (${lang}): thêm ${add.length} mục vào bảng thuật ngữ${pp.length?", "+pp.length+" mục vào Thuật ngữ đề xuất để duyệt":""}.`)}
}
async function khoSuggest(){
  if(!book||book.ownGl||tlCjk())return;
  const lang=srcLang();if(lang&&lang!=="zh"){await khoSuggestOther(lang);return}
  if(!cjkBook()||!window.HanViet)return;
  await loadFlag();
  await Promise.all([HanViet.loadTerms(),HanViet.loadNames()].map(p=>p.catch(()=>{})));
  const raw=active().filter(c=>!isTr(c)).map(c=>c.src).join("\n");if(!raw)return;
  const have=new Set([...parseGl(book.gl).map(x=>String(x[0]).toLowerCase()),...book.pending.map(x=>x.s.toLowerCase())]);
  const seen=new Set(book.khoSeen||[]),keysK=new Set(Object.keys(kho.e)),cnt=new Map();
  for(let i=0;i<raw.length;i++){
    if(!HAN.test(raw[i]))continue;
    for(let L=Math.min(10,raw.length-i);L>=2;L--){const w=raw.substr(i,L);if(keysK.has(w)||(HanViet.termsReady()&&HanViet.term(w))||HanViet.hasName(w)){cnt.set(w,(cnt.get(w)||0)+1);i+=L-1;break}}
  }
  const add=[],pend=[];
  for(const [w,f] of cnt){
    if(have.has(w.toLowerCase())||seen.has(w))continue;
    const b=khoBest(w);if(b&&isFlag(w,b.t))continue;
    if(b&&b.n>=2)add.push({s:w,t:b.t,f});
    else if(b)pend.push({s:w,t:b.t,f:f+1000});
    else if(f>=3&&HanViet.term(w))pend.push({s:w,t:HanViet.term(w),f:f+500});
    else if(f>=3&&HanViet.hasName(w))pend.push({s:w,t:HanViet.nameOf(w),f});
  }
  pend.sort((a,b)=>b.f-a.f);const pp=pend.slice(0,80);
  for(const x of add)book.gl=appendGlossary(book.gl,x.s,x.t);
  for(const x of pp)book.pending.push({s:x.s,t:x.t});
  book.khoSeen=[...seen,...add.map(x=>x.s),...pp.map(x=>x.s)].slice(-5000);
  if(add.length||pp.length){await put("books",book);renderWs();logw("ok",`Kho thuật ngữ chung: thêm ${add.length} mục vào bảng thuật ngữ (đã có từ 2 truyện trở lên dùng)${pp.length?", "+pp.length+" mục vào Thuật ngữ đề xuất để duyệt":""}.`)}
}
/* Đồng bộ với hanviet/learned.json: gộp hai phía (hợp danh sách truyện của từng bản dịch). Không có token thì chỉ tải về */
async function khoSync(){
  await loadFlag();
  const g=ghCfg(),canW=!!(g.token&&g.repo);
  let rem=null;
  if(canW)rem=await ghGet(KHO_PATH);else{const r=await fetch(KHO_PATH,{cache:"no-store"});rem=r.ok?{data:await r.json(),sha:""}:null}
  const R=(rem&&rem.data&&rem.data.e)||{},Rd=(rem&&rem.data&&rem.data.d)||{};let inN=0,outN=0;
  for(const k in Rd)kho.d[k]=1;
  for(const k in kho.d)if(!Rd[k])outN++;
  const dead=(S,T)=>!!kho.d[S+"|"+T]||isFlag(S,T);
  for(const S in R)for(const T in R[S]){if(!Array.isArray(R[S][T]))continue;if(dead(S,T)){outN++;continue}const e=kho.e[S]||(kho.e[S]={}),L=e[T]||(e[T]=[]);for(const x of R[S][T])if(!L.includes(x)){L.push(x);inN++}}
  for(const S in kho.e)for(const T in kho.e[S]){const r=(R[S]&&R[S][T])||[];if(kho.e[S][T].some(x=>!r.includes(x)))outN++}
  for(const S in kho.e){for(const T in kho.e[S])if(dead(S,T))delete kho.e[S][T];if(!Object.keys(kho.e[S]).length)delete kho.e[S]}
  kho.at=Date.now();khoSave();
  if(outN&&canW)await ghPut(KHO_PATH,{v:1,note:"Kho thuật ngữ chung của ứng dụng dịch truyện: tên gốc (chữ Hán; ngôn ngữ khác có tiền tố en:, ja:, ko:…) → bản dịch → các truyện đã dùng; d = các cặp đã xoá",updated:new Date().toISOString().slice(0,10),e:kho.e,d:kho.d},rem&&rem.sha,`kho thuật ngữ: cập nhật ${outN} mục`);
  return{inN,outN:canW?outN:0,pendingOut:canW?0:outN};
}
async function khoAfterRun(){
  try{const n=khoLearn();if(!n&&!ghCfg().token)return;const r=await khoSync();
    logw("ok",`Kho thuật ngữ chung: ${khoLen()} mục${n?", ghi thêm "+n+" từ truyện này":""}${r.inN?", nhận "+r.inN+" từ GitHub":""}${r.outN?", đã đẩy "+r.outN+" mục lên GitHub":""}${r.pendingOut?" (chưa có token GitHub nên chỉ lưu trên máy)":""}.`)}
  catch(e){logw("wr","Chưa đồng bộ được kho thuật ngữ chung: "+String(e.message||e).slice(0,120))}
}
/* ----- Hán-Việt: tra âm và gợi ý tên nhân vật ngay trên máy, không tốn lượt gọi ----- */
const NAME_AFTER="说道笑问喊叫看望听想心点摇冷微淡沉轻怒皱叹走转站坐",NAME_BEFORE="叫向对和跟与被让给见找";
/* Ứng viên tên người: chuỗi 2-4 chữ Hán lặp lại, bắt đầu bằng họ, và hay đứng trước động từ nói/làm hoặc sau giới từ chỉ người */
function nameCands(raw,limit){
  const have=new Set([...parseGl(book.gl).map(x=>x[0].toLowerCase()),...book.pending.map(x=>x.s.toLowerCase())]);
  const out=[];
  for(const x of candMap(raw).L.values()){
    const w=x.s;if(!/^[\u3400-\u9fff]{2,4}$/.test(w)||x.f<5||have.has(w)||!HanViet.surname(w))continue;
    let ctx=0,k=-1;while((k=raw.indexOf(w,k+1))>=0){if(NAME_AFTER.includes(raw[k+w.length]||"")||NAME_BEFORE.includes(raw[k-1]||""))ctx++}
    if(ctx/x.f>=.1)out.push({s:w,t:HanViet.name(w),f:x.f});
  }
  /* Bỏ chuỗi chỉ là tên đã nhận cộng thêm chữ của câu (林动说, 向林动…): xét chuỗi ngắn trước */
  const keep=[];
  for(const x of out.sort((a,b)=>a.s.length-b.s.length||b.f-a.f))if(!keep.some(k=>x.s.includes(k.s)))keep.push(x);
  return keep.sort((a,b)=>b.f-a.f).slice(0,limit||80);
}
async function suggestNames(out){
  out.textContent="Đang tải bảng Hán-Việt…";
  try{await HanViet.load()}catch(e){out.textContent=e.message;return}
  const raw=active().map(c=>c.src).join("\n");
  if(qaCjk(raw)/Math.max(1,raw.length)<.3){out.textContent="Truyện này không phải tiếng Trung, không cần gợi ý Hán-Việt.";return}
  const cs=nameCands(raw,80);
  if(!cs.length){out.textContent="Không tìm thấy tên mới (tên đã có trong bảng thuật ngữ hoặc danh sách đề xuất được bỏ qua).";return}
  book.pending.push(...cs.map(({s,t})=>({s,t})));await put("books",book);renderWs();
  out.textContent=`Đã thêm ${cs.length} tên: ${cs.slice(0,8).map(x=>x.t).join(", ")}${cs.length>8?"…":""}`;
  say(`Đã thêm ${cs.length} tên gợi ý theo âm Hán-Việt vào mục Thuật ngữ đề xuất. Hãy duyệt trước khi dịch.`);
}
function hvBox(){
  const out=el("p",{cls:"hint",role:"status"});
  const inp=el("input",{placeholder:"Gõ chữ Hán để tra âm Hán-Việt","aria-label":"Tra âm Hán-Việt",on:{input:async e=>{const v=e.target.value.trim();if(!v){out.textContent="";return}try{await HanViet.load();await Promise.all([HanViet.loadTerms(),HanViet.loadNames()].map(p=>p.catch(()=>{})));
    const b=khoBest(v),tm=HanViet.term(v),id=HanViet.idiom(v),nm=HanViet.hasName(v)?HanViet.nameOf(v):"";
    out.textContent="Âm Hán-Việt: "+HanViet.name(v)+(b?` · Kho chung: ${b.t} (${b.n} truyện)`:"")+(tm?" · Tên riêng: "+tm:"")+(nm?" · Bộ Names: "+nm:"")+(id?" · Thành ngữ: "+id:"")}catch(x){out.textContent=x.message}}}});
  const ks=el("p",{cls:"hint",textContent:`Kho thuật ngữ chung: ${khoLen()} mục${kho.at?", đồng bộ lần cuối "+gio(kho.at):""}. Tự ghi tên riêng sau mỗi lượt dịch (tiếng Trung, Anh, Nhật, Hàn…).`});
  return el("details",{},el("summary",{textContent:"Hán-Việt và kho thuật ngữ chung (không tốn lượt gọi)"}),inp,
    el("div",{cls:"row",style:"margin-top:6px"},el("button",{textContent:"Gợi ý tên nhân vật theo âm Hán-Việt",disabled:running,on:{click:()=>suggestNames(out)}}),
      el("button",{textContent:"Lấy gợi ý từ kho chung",disabled:running,on:{click:async()=>{out.textContent="Đang dò kho chung…";book.khoSeen=[];await khoSuggest();out.textContent="Xong. Xem mục Thuật ngữ đề xuất và bảng thuật ngữ.";}}}),
      el("button",{textContent:"Dọn thuật ngữ gợi ý nhầm",disabled:running,on:{click:async()=>{out.textContent="Đang dọn…";try{const c=await cleanFlagged();let r={outN:0};try{r=await khoSync()}catch(e){}renderWs();out.textContent=c.lines.length||c.kho?`Đã gỡ ${c.lines.length} mục khỏi bảng thuật ngữ của ${c.books} truyện, ${c.kho} mục khỏi kho chung${r.outN?", đã cập nhật GitHub":""}: ${c.lines.slice(0,12).map(x=>x.s+"→"+x.t).join(", ")}${c.lines.length>12?"…":""}`:"Không còn mục gợi ý nhầm nào."}catch(e){out.textContent="Lỗi: "+(e.message||e)}}}}),
      el("button",{textContent:"Đồng bộ kho chung",disabled:running,on:{click:async()=>{out.textContent="Đang đồng bộ…";try{const n=khoLearn(),r=await khoSync();out.textContent=`Kho có ${khoLen()} mục. Ghi thêm từ truyện này ${n}, nhận về ${r.inN}, đẩy lên ${r.outN}.${r.pendingOut?" Chưa có token GitHub (mục Từ điển chung) nên chưa đẩy lên được.":""}`}catch(e){out.textContent="Lỗi: "+(e.message||e)}}}})),ks,out);
}
