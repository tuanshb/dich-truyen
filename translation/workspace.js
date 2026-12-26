/* ---------- UI ---------- */
const isDone=b=>b.total>0&&b.done>=b.total;
async function epubOf(b){
  const cs=book&&book.id===b.id?chunks:(await tx("chunks","readonly",s=>s.index("book").getAll(b.id))).sort((x,y)=>x.idx-y.idx);
  exportEpub(b,cs);
}
async function deleteBook(b){
  if(running){alert("Hãy dừng lượt dịch trước khi xoá truyện.");return}
  if(!confirm(`Xoá truyện "${b.title}" cùng toàn bộ bản dịch khỏi thư viện? Hãy xuất EPUB hoặc sao lưu trước, thao tác này không hoàn tác được.`))return;
  const ks=await tx("chunks","readonly",s=>s.index("book").getAllKeys(b.id));
  await tx("chunks","readwrite",s=>ks.forEach(k=>s.delete(k)));
  await tx("books","readwrite",s=>s.delete(b.id));
  books=books.filter(x=>x.id!==b.id);
  if(book&&book.id===b.id){book=null;chunks=[]}
  renderAll();
}
async function restartBook(){
  if(!book)return;
  if(!confirm(`Dịch lại "${book.title}" từ đầu? Toàn bộ bản dịch hiện có của truyện này sẽ bị xoá (giữ nguyên bảng thuật ngữ, bảng nhân vật và văn phong), rồi dịch lại từ chương 1. Hãy xuất EPUB hoặc sao lưu trước nếu cần giữ bản cũ.`))return;
  const b=book;
  if(running){
    abort.abort();say("Đang dừng lượt dịch hiện tại…");
    for(let t=0;running&&t<400;t++)await new Promise(r=>setTimeout(r,50));
    if(running){alert("Chưa dừng được lượt dịch hiện tại, hãy thử lại.");return}
  }
  if(!book||book.id!==b.id)return;
  try{await editChunks(chunks,c=>{c.tr="";delete c.titleTr},{pending:b.pending||[],translationEpoch:(b.translationEpoch||0)+1})}
  catch(e){say("Không đặt lại được bản dịch: "+e.message,1);return}
  curCh=0;
  renderAll();run();
}
async function clearDone(){
  if(running){alert("Hãy dừng lượt dịch trước.");return}
  const ds=books.filter(isDone);if(!ds.length)return;
  if(!confirm(`Xoá ${ds.length} truyện đã dịch xong khỏi bộ nhớ? Hãy xuất EPUB hoặc sao lưu trước, thao tác này không hoàn tác được.`))return;
  for(const b of ds){const ks=await tx("chunks","readonly",s=>s.index("book").getAllKeys(b.id));await tx("chunks","readwrite",s=>ks.forEach(k=>s.delete(k)));await tx("books","readwrite",s=>s.delete(b.id))}
  books=books.filter(b=>!isDone(b));
  if(book&&!books.includes(book)){book=null;chunks=[]}
  renderAll();
}
function renderLib(){
  const L=$("lib");L.textContent="";
  if(!books.length){L.append(el("p",{cls:"hint",textContent:"Chưa có truyện nào."}));return}
  const sorted=[...books].sort((a,b)=>b.updated-a.updated);
  const group=(t,list)=>{if(!list.length)return;L.append(el("h2",{textContent:`${t} (${list.length})`,style:"margin-top:8px"}));
    list.forEach(b=>L.append(el("div",{cls:"it"},
      el("button",{cls:"bk"+(book&&book.id===b.id?" on":""),on:{click:()=>openBook(b.id)}},b.title,el("small",{textContent:(b.done||0)+"/"+(b.total||0)+" đoạn"})),
      el("button",{cls:"sm",textContent:"Sửa",title:"Đổi tên truyện",on:{click:async()=>{const v=prompt("Tên truyện:",b.title);if(v&&v.trim()){b.title=v.trim();await put("books",b);renderAll()}}}}),
      el("button",{cls:"sm",textContent:"EPUB",title:"Xuất EPUB các chương đã dịch xong",on:{click:()=>epubOf(b)}}),
      ...(isDone(b)?[el("button",{cls:"sm",textContent:"Biên tập",title:"Chuyển sang tab Biên tập",on:{click:()=>toEditor(b)}})]:[]),
      el("button",{cls:"sm d",textContent:"Xoá",title:"Xoá truyện khỏi thư viện",on:{click:()=>deleteBook(b)}}))))};
  group("Đang dịch",sorted.filter(b=>!isDone(b)));group("Đã dịch xong",sorted.filter(isDone));
  if(books.some(isDone))L.append(el("button",{textContent:"Clear: xoá truyện đã dịch xong",on:{click:clearDone}}));
}
function renderAll(){
  if(book)sync();
  renderLib();renderWs();
}
function charsSection(){
  const note=el("p",{cls:"hint"});
  const upd=()=>{const t=book.chars||"",c=charsDoc(t);note.textContent=t?`Bảng nhân vật: ${c.rows.length} nhân vật, ${c.pairs.length} cặp xưng hô, ${c.rules.length} dòng quy tắc (${t.length} ký tự). Mỗi lượt dịch chỉ gửi các nhân vật và cặp xưng hô xuất hiện trong đoạn, cùng phần quy tắc chung.`:"Chưa có bảng nhân vật. Nhập từ file .txt theo mẫu, hoặc dán bảng lấy từ ChatGPT, để giữ xưng hô và quan hệ xuyên suốt các chương."};
  const ta=el("textarea",{value:book.chars||"",style:"min-height:150px",placeholder:CH_PH,on:{change:async e=>{book.chars=e.target.value;await put("books",book);upd()}}});
  const pt=`Hãy đọc toàn bộ truyện tôi gửi và lập BẢNG NHÂN VẬT & XƯNG HÔ theo đúng định dạng sau, không thêm lời giải thích. Ngôn ngữ đích: ${book.tl}.\nBẢNG NHÂN VẬT & XƯNG HÔ – <TÊN TRUYỆN>\n<1-2 dòng ghi chú chung>\nA. NHÂN VẬT\nTên | Vai trò | Kể | Tự xưng\n--- <Tên nhóm> ---\n<Tên nhân vật> | <vai trò, tuổi, quan hệ> | <cách người kể gọi: ông/bà/anh/cô...> | <tự xưng trong lời thoại>\nB. XƯNG HÔ THEO CẶP\nCặp | A gọi B | B gọi A | Ghi chú\n<Nhân vật 1> – <Nhân vật 2> | ... | ... | ...\nC. QUY TẮC CHUNG\n1. <quy tắc>`;
  upd();
  return el("section",{},el("h2",{textContent:"Bảng nhân vật và xưng hô"}),ta,docBar(()=>ta,"chars"),
    el("div",{cls:"row",style:"margin-top:8px"},el("button",{textContent:"Sao chép prompt cho ChatGPT",on:{click:async()=>{try{await navigator.clipboard.writeText(pt);say("Đã sao chép prompt.")}catch(e){say("Không sao chép được.",1)}}}})),note);
}
/* Sửa cục bộ, không gọi AI: cắt lời dẫn thừa và khung ``` mà model hay thêm */
const autoFix=t=>String(t||"").replace(/^\s*```[a-z]*\s*\n?|\n?```\s*$/g,"").replace(/^\s*(?:dưới đây là bản dịch|đây là bản dịch|here is the translation)[^\n:：]{0,30}[:：]\s*\n?/i,"").trim();
/* ----- Từ điển chung trên GitHub, chia lớp: chung, thể loại, tác giả (lớp sau ưu tiên hơn) ----- */
const ghCfg=()=>{try{return Object.assign({repo:"tuanshb/dich-truyen",branch:"main",dir:"glossary",token:""},JSON.parse(localStorage.getItem("dichtruyen:gh")||"{}"))}catch(e){return{repo:"",branch:"main",dir:"glossary",token:""}}};
const dslug=t=>String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const dictLayers=()=>{const l=[["chung","chung"]];if(dslug(book.genre))l.push(["the-loai-"+dslug(book.genre),"thể loại "+book.genre]);if(dslug(book.author))l.push(["tac-gia-"+dslug(book.author),"tác giả "+book.author]);return l};
async function ghRead(name){return ghGet(`${ghCfg().dir}/${name}.json`)}
async function ghGet(path){
  const g=ghCfg();
  if(g.token&&g.repo){
    const r=await fetch(`https://api.github.com/repos/${g.repo}/contents/${path}?ref=${encodeURIComponent(g.branch)}`,{headers:{Authorization:"Bearer "+g.token,Accept:"application/vnd.github+json"},cache:"no-store"});
    if(r.status===404)return null;if(!r.ok)throw new Error("GitHub "+r.status);
    const j=await r.json();return{data:JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g,"")),c=>c.charCodeAt(0)))),sha:j.sha};
  }
  const r=await fetch(path,{cache:"no-store"});if(!r.ok)return null;return{data:await r.json(),sha:""};
}
async function ghWrite(name,data,sha,msg){return ghPut(`${ghCfg().dir}/${name}.json`,data,sha,msg)}
async function ghPut(path,data,sha,msg){
  const g=ghCfg();if(!g.token||!g.repo)throw new Error("Cần nhập repo và token để ghi lên GitHub");
  const body={message:msg,branch:g.branch,content:btoa(unescape(encodeURIComponent(JSON.stringify(data,null,1))))};if(sha)body.sha=sha;
  const r=await fetch(`https://api.github.com/repos/${g.repo}/contents/${path}`,{method:"PUT",headers:{Authorization:"Bearer "+g.token,Accept:"application/vnd.github+json"},body:JSON.stringify(body)});
  if(!r.ok)throw new Error("GitHub "+r.status+" "+(await r.text()).slice(0,120));
}
async function dictPull(){
  const M=new Map();
  for(const[id]of dictLayers()){const r=await ghRead(id);if(!r||!Array.isArray(r.data.entries))continue;for(const e of r.data.entries)for(const x of e.s||[])M.set(String(x).toLowerCase(),{s:x,t:e.keep?x:e.t})}
  const have=new Set(parseGl(book.gl).map(x=>String(x[0]).toLowerCase()));let n=0;
  for(const[k,v]of M)if(!have.has(k)&&v.t){book.gl=appendGlossary(book.gl,v.s,v.t);n++}
  book.dict={pulled:Date.now(),keys:[...M.keys()]};await put("books",book);return{n,total:M.size};
}
async function dictPush(layer){
  const rem=await ghRead(layer),data=rem?rem.data:{v:1,id:layer,entries:[]},have=new Set([...(book.dict&&book.dict.keys)||[]]);
  for(const e of data.entries)for(const x of e.s)have.add(String(x).toLowerCase());
  let n=0;for(const e of glDoc(book.gl).entries){if(e.srcs.every(x=>have.has(String(x).toLowerCase())))continue;data.entries.push({s:e.srcs,t:e.keep?"":e.tr,keep:!!e.keep,from:book.title});n++}
  if(!n)return 0;data.updated=new Date().toISOString().slice(0,10);
  await ghWrite(layer,data,rem&&rem.sha,`glossary: +${n} từ từ ${book.title}`);return n;
}
function dictSection(){
  const g=ghCfg(),out=el("pre",{cls:"nt",textContent:"Từ điển chia lớp: chung, thể loại, tác giả. Lớp càng cụ thể càng được ưu tiên."});
  const f=(k,ph,type)=>el("input",{type:type||"text",value:g[k]||"",placeholder:ph,"aria-label":ph,on:{change:e=>{g[k]=e.target.value.trim();localStorage.setItem("dichtruyen:gh",JSON.stringify(g))}}});
  const bk=(k,ph)=>el("input",{value:book[k]||"",placeholder:ph,"aria-label":ph,on:{change:async e=>{book[k]=e.target.value.trim();await put("books",book);renderWs()}}});
  const sel=el("select",{"aria-label":"Lớp để ghi"},...dictLayers().map(([id,t],i,a)=>el("option",{value:id,textContent:t,selected:i===a.length-1})));
  const run=async fn=>{out.textContent="Đang xử lý…";try{await fn()}catch(e){out.textContent="Lỗi: "+(e.message||e)}};
  return el("details",{},el("summary",{textContent:"Từ điển chung (GitHub)"}),el("div",{cls:"row"},bk("genre","Thể loại (vd: trinh thám)"),bk("author","Tác giả (vd: Jo Nesbø)")),
    el("div",{cls:"row"},f("repo","owner/repo"),f("branch","nhánh (main)"),f("dir","thư mục (glossary)")),f("token","Token GitHub (chỉ cần để ghi)","password"),
    el("div",{cls:"row"},el("button",{textContent:"Tải từ điển",on:{click:()=>run(async()=>{const r=await dictPull();out.textContent=`Có ${r.total} mục trong các lớp: ${dictLayers().map(x=>x[1]).join(", ")}. Thêm mới vào bảng thuật ngữ: ${r.n}.`;renderWs()})}}),
      sel,el("button",{textContent:"Đẩy thuật ngữ mới lên",on:{click:()=>run(async()=>{const n=await dictPush(sel.value);out.textContent=n?`Đã ghi ${n} mục vào lớp ${sel.selectedOptions[0].textContent}.`:"Không có mục mới để ghi."})}})),out);
}
/* Hậu xử lý lúc xuất file: luật thay đã lưu, chuẩn hoá khoảng trắng, dấu ba chấm, kiểu ngoặc kép. Không đổi dữ liệu đã lưu */
function postProc(t,owner=book){
  const o=owner.typo||{};t=String(t||"");
  for(const x of owner.rules||[]){try{t=t.replace(new RegExp((x.w?"(?<![\\p{L}\\p{N}])":"")+escRe2(x.f)+(x.w?"(?![\\p{L}\\p{N}])":""),"gu"),()=>x.r)}catch(e){}}
  if(o.clean)t=t.replace(/\.{3,}|…{2,}/g,"…").replace(/[ \t]+$/gm,"").replace(/[ \t]{2,}/g," ").replace(/[ \t]+([,.;:!?…])/g,"$1").replace(/\n{3,}/g,"\n\n");
  if(o.q==="curly")t=t.split("\n").map(l=>{let n=0;return l.replace(/["“”]/g,()=>n++%2?"”":"“")}).join("\n");
  else if(o.q==="straight")t=t.replace(/[“”«»]/g,'"');
  return t;
}
function typoSection(){
  const o=book.typo||(book.typo={q:"",clean:false}),save2=async()=>{await put("books",book)};
  const sel=el("select",{"aria-label":"Kiểu dấu ngoặc kép",on:{change:e=>{o.q=e.target.value;save2()}}},
    ...[["","Giữ nguyên"],["curly","Ngoặc kép cong “ ”"],["straight","Ngoặc kép thẳng \""]].map(([v,t])=>el("option",{value:v,textContent:t,selected:o.q===v})));
  const ck=el("input",{type:"checkbox",checked:!!o.clean,on:{change:e=>{o.clean=e.target.checked;save2()}}});
  return el("details",{},el("summary",{textContent:"Định dạng khi xuất EPUB / TXT"}),
    el("p",{cls:"hint",textContent:"Chỉ áp lúc xuất, không đổi bản dịch đã lưu."}),el("label",{textContent:"Dấu ngoặc kép"}),sel,
    el("label",{cls:"chk"},ck," Dọn khoảng trắng thừa, đổi ... thành …, gọn dòng trống"));
}
/* Tìm và thay toàn bộ bản dịch (đổi tên nhân vật, thuật ngữ...) với 0 lượt gọi AI. Lưu bản AI gốc để khôi phục */
function fixSection(){
  const f=el("input",{placeholder:"Tìm (ví dụ: Lý Phàm)","aria-label":"Tìm"}),r=el("input",{placeholder:"Thay bằng","aria-label":"Thay bằng"});
  const w=el("input",{type:"checkbox",checked:true}),g=el("input",{type:"checkbox",checked:true}),ru=el("input",{type:"checkbox",checked:false});
  const out=el("pre",{cls:"nt",textContent:"Đổi tên hoặc từ trên toàn bộ phần đã dịch mà không tốn lượt gọi AI."});
  const mk=()=>f.value?new RegExp((w.checked?"(?<![\\p{L}\\p{N}])":"")+escRe2(f.value)+(w.checked?"(?![\\p{L}\\p{N}])":""),"gu"):null;
  const hit=()=>{const re=mk();return re?chunks.filter(c=>isTr(c)&&new RegExp(re).test(c.tr)):[]};
  const prev=()=>{const hs=hit(),re=mk();if(!re){out.textContent="Hãy nhập từ cần tìm.";return hs}
    let n=0;const ex=[];for(const c of hs){const m=[...c.tr.matchAll(re)];n+=m.length;if(ex.length<3&&m[0])ex.push("…"+c.tr.slice(Math.max(0,m[0].index-25),m[0].index+f.value.length+25).replace(/\n/g," ")+"…")}
    out.textContent=n?`${n} chỗ trong ${hs.length} đoạn.\n`+ex.join("\n"):"Không tìm thấy.";return hs};
  const apply=async()=>{const hs=prev();if(!hs.length||running)return;if(!confirm(`Thay ${hs.length} đoạn? Có thể khôi phục bản AI gốc sau.`))return;
    const re=mk(),fields={};
    if(g.checked&&f.value&&r.value)fields.gl=appendGlossary(book.gl,f.value,r.value);
    if(ru.checked&&f.value)fields.rules=[...(book.rules||[]).filter(x=>x.f!==f.value),{f:f.value,r:r.value,w:w.checked}];
    try{await editChunks(hs,c=>{c.raw=c.raw||c.tr;c.tr=c.tr.replace(re,()=>r.value)},fields);renderAll()}
    catch(e){out.textContent="Không lưu được thay đổi: "+e.message}};
  const clr=async()=>{if(!(book.rules||[]).length||!confirm(`Xoá ${book.rules.length} luật đã lưu?`))return;book.rules=[];await put("books",book);renderWs()};
  const undo=async()=>{const hs=chunks.filter(c=>c.raw&&!running);if(!hs.length){out.textContent="Chưa có đoạn nào được sửa cục bộ.";return}
    if(!confirm(`Khôi phục bản AI gốc cho ${hs.length} đoạn?`))return;
    try{await editChunks(hs,c=>{c.tr=c.raw;delete c.raw});renderAll()}
    catch(e){out.textContent="Không khôi phục được bản AI: "+e.message}};
  return el("details",{},el("summary",{textContent:"Tìm và thay trong bản dịch (không tốn lượt AI)"}),el("div",{cls:"row"},f,r),
    el("label",{cls:"chk"},w," Khớp nguyên từ"),el("label",{cls:"chk"},g," Ghi vào bảng thuật ngữ cho phần chưa dịch"),el("label",{cls:"chk"},ru," Lưu thành luật, tự áp lại khi xuất EPUB/TXT"),
    ...((book.rules||[]).length?[el("p",{cls:"hint",textContent:`Luật đã lưu (${book.rules.length}): `+book.rules.slice(0,6).map(x=>x.f+" → "+x.r).join("; ")+(book.rules.length>6?"…":"")}),el("button",{textContent:"Xoá luật đã lưu",on:{click:clr}})]:[]),
    el("div",{cls:"row"},el("button",{textContent:"Xem trước",on:{click:prev}}),el("button",{cls:"p",disabled:running,textContent:"Áp dụng",on:{click:apply}}),el("button",{disabled:running,textContent:"Khôi phục bản AI gốc",on:{click:undo}})),out);
}
/* Ước tính token và chi phí cho phần chưa dịch; có số liệu thật thì dùng trung bình mỗi lượt */
const estTok=t=>{t=String(t||"");const c=(t.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g)||[]).length;return Math.ceil(c+(t.length-c)*0.3)};
function estSection(){
  const todo=active().filter(c=>!isTr(c));if(!todo.length)return el("div");
  let pr={i:0,o:0};try{Object.assign(pr,JSON.parse(localStorage.getItem("dichtruyen:price")||"{}"))}catch(e){}
  const real=LS.ok>=3&&TK.i>0,n=todo.length;
  const tin=real?Math.round(TK.i/LS.ok*n):todo.reduce((a,c)=>a+estTok(c.src)+700,0);
  const tout=real?Math.round(TK.o/LS.ok*n):todo.reduce((a,c)=>a+Math.ceil(estTok(c.src)*1.1),0);
  const note=el("p",{cls:"hint"}),fm=x=>x>=1e6?(x/1e6).toFixed(2)+" triệu":Math.round(x/1e3)+" nghìn";
  const mk=(k,ph)=>el("input",{type:"number",min:"0",step:"any",value:pr[k]||"",placeholder:ph,"aria-label":ph,on:{input:e=>{pr[k]=+e.target.value||0;try{localStorage.setItem("dichtruyen:price",JSON.stringify(pr))}catch(x){}upd()}}});
  const upd=()=>{const cost=(tin*pr.i+tout*pr.o)/1e6;note.textContent=`Còn ${n} đoạn: khoảng ${fm(tin)} token vào, ${fm(tout)} token ra (${real?"theo số liệu thực của các lượt đã gọi":"ước tính thô, sẽ chính xác hơn sau vài lượt"})`+(pr.i||pr.o?`. Chi phí khoảng ${cost.toFixed(2)} (theo đơn vị tiền bạn nhập).`:". Nhập giá bên dưới để xem chi phí.")};
  upd();
  const preview=el("p",{cls:"hint","aria-live":"polite"});
  const compare=el("button",{textContent:"So token v36 và v37 trên đoạn kế tiếp",disabled:running,on:{click:()=>{
    try{
      const c=todo[0],job=startMemory(chunks);
      const src=TranslationMemory.split(c.src,job.limits,estTok)[0]?.src;
      if(!src)throw Error("Đoạn không có nội dung.");
      const old=legacyPrompt(c,src,false,chunks),next=job.build(c,src,false,GLM);
      const count=p=>estTok(p.sys)+estTok(p.user);
      preview.textContent=`Cùng ${src.length} ký tự nguồn · v36 ≈ ${count(old)} · v37 ≈ ${count(next)} token vào (ngữ cảnh ${next.contextTokens}/${next.cap}). Chỉ ước tính trên máy, không gọi API.`;
    }catch(e){preview.textContent=e.message}
  }}});
  return el("details",{},el("summary",{textContent:"Ước tính chi phí phần còn lại"}),note,el("div",{cls:"row"},mk("i","Giá / 1 triệu token vào"),mk("o","Giá / 1 triệu token ra")),compare,preview);
}
function renderWs(){
  for(const id of ["memory","contextTokens","windowTokens"])$(id).disabled=running;
  const ws=$("ws");ws.textContent="";
  if(!book){ws.append(el("section",{},el("p",{cls:"hint",textContent:"Chọn một truyện trong thư viện hoặc thêm truyện mới."})));return}
  const chs=chapters(),A=active(),done=A.filter(isTr).length,pct=A.length?done/A.length*100:0;
  const sel=stylePick(book.styleId,async id=>{book.styleId=id;await put("books",book)},{disabled:running});
  const mk=(id,l,fn,cls)=>el("button",{id,cls,textContent:l,on:{click:fn}});
  const head=el("section",{},el("input",{value:book.title,"aria-label":"Tên truyện",style:"font:600 17px Georgia,serif;margin-bottom:6px",on:{change:async e=>{const v=e.target.value.trim();if(!v){e.target.value=book.title;return}book.title=v;await put("books",book);renderLib()}}}),
    el("div",{cls:"bar"},el("i",{style:"width:"+pct+"%"})),
    el("p",{cls:"hint",textContent:`Đã dịch ${done}/${A.length} đoạn, ${doneChs().length}/${chs.length} chương.`}),
    el("div",{cls:"row",style:"margin:10px 0"},
      running?mk("stop","Dừng",()=>abort.abort()):mk("go",done?"Dịch tiếp":"Bắt đầu dịch",run,"p"),
      mk("restart","Dịch lại từ đầu",restartBook),mk("epub","Xuất EPUB (chương đã xong)",()=>exportEpub(book,chunks,clampRange(expDich,expList().length))),mk("txt","Xuất .txt",()=>exportTxt(clampRange(expDich,expList().length))),mk("bitxt","Xuất .txt song ngữ",()=>exportBi(clampRange(expDich,expList().length))),
      mk("del","Xoá truyện",()=>deleteBook(book))),
    dichRangeBox(),globalThis.EpubPublish?.section(false)||"",el("div",{cls:"row"},el("div",{},el("label",{textContent:"Văn phong"}),sel),
      el("div",{},el("label",{textContent:"Ngôn ngữ gốc"}),el("input",{value:book.sl,on:{change:async e=>{book.sl=e.target.value;await put("books",book)}}})),
      el("div",{},el("label",{textContent:"Dịch sang"}),el("input",{value:book.tl,on:{change:async e=>{book.tl=e.target.value;await put("books",book)}}}))),
    el("div",{id:"status",role:"status"}),logPanel());
  ws.append(head);
  if(globalThis.BookProfileUI)ws.append(BookProfileUI.section(book));
  ws.append(estSection());ws.append(checkSection());ws.append(qaSection());
  if(globalThis.ReviewPanel&&globalThis.ReviewEngine)ws.append(ReviewPanel.section(book));
  else ws.append(el("p",{cls:"hint",textContent:"Chưa tải được đối chiếu tự động. Các công cụ cũ vẫn dùng được."}));
  if(book.pending.length){
    const p=el("section",{},el("h2",{textContent:`Thuật ngữ đề xuất (${book.pending.length})`}));
    const approve=async t=>{book.gl=appendGlossary(book.gl,t.s,t.t);book.pending=book.pending.filter(x=>x!==t);await put("books",book);khoLearn()};
    book.pending.slice(0,40).forEach(t=>p.append(el("div",{cls:"tm"},el("span",{textContent:t.s}),
      el("input",{value:t.t,"aria-label":"Bản dịch của "+t.s,on:{input:e=>t.t=e.target.value}}),
      el("button",{textContent:"Duyệt",on:{click:async()=>{await approve(t);renderWs()}}}),
      el("button",{textContent:"Bỏ",on:{click:async()=>{book.pending=book.pending.filter(x=>x!==t);await put("books",book);renderWs()}}}))));
    p.append(el("button",{cls:"p",textContent:"Duyệt tất cả",on:{click:async()=>{for(const t of [...book.pending])await approve(t);renderWs()}}}));
    ws.append(p);
  }
  ws.append(charsSection());
  ws.append(glSection());
  ws.append(dictSection());
  ws.append(fixSection());
  ws.append(typoSection());
  if(curCh>=chs.length)curCh=0;
  const cs=el("select",{on:{change:e=>{curCh=+e.target.value;renderWs()}}});
  chs.forEach((c,i)=>cs.append(el("option",{value:i,selected:i===curCh,textContent:(c.cs.every(isTr)?"✓ ":"")+(i+1)+". "+c.title})));
  const skipIntro=chunks.some(c=>c.title!=="Mở đầu");
  const canReview=x=>x.cs.every(c=>isTr(c)&&!(skipIntro&&c.title==="Mở đầu"));
  const rd=el("section",{id:"reader"},el("div",{cls:"row",style:"align-items:center;margin-bottom:10px"},cs,
    el("button",{textContent:"Song ngữ",on:{click:()=>document.body.classList.toggle("bi")}}),
    el("button",{textContent:"Dịch lại chương này",disabled:running||!chs[curCh]||!canReview(chs[curCh]),on:{click:()=>redoChapter(chs[curCh].cs)}}),
    el("button",{textContent:"Dịch thử so sánh",title:"Dịch đoạn đầu chương theo nhiều cách (model, bảng thuật ngữ) để so văn phong, không lưu",disabled:running||!chs[curCh],on:{click:()=>compareTrial(chs[curCh].cs)}})));
  const cur=chs[curCh];
  if(cur&&!running&&canReview(cur)){const q=qaChapter(cur,curCh+1,qaRho());rd.append(el("pre",{cls:"nt",textContent:`Đối chiếu: ${QA_LV[q.level]} · độ dài ${q.pct}% · câu ${q.sa}→${q.sb}`+[...q.bad,...q.warn].map(x=>"\n• "+x).join("")}));
    const issues=[...q.bad,...q.warn,...q.ignored];
    if(issues.length){
      const box=el("details",{},el("summary",{textContent:"Ngoại lệ đối chiếu của chương ("+q.ignored.length+")"}),
        el("p",{cls:"hint",textContent:"Đánh dấu để bỏ qua đúng thông báo này trong chương, ví dụ tên riêng, gộp đoạn hoặc lặp có chủ ý. Bỏ dấu để kiểm tra lại."}));
      for(const issue of issues){
        const cb=el("input",{type:"checkbox",checked:q.ignored.includes(issue)});
        cb.onchange=async()=>{
          const boxes=box.querySelectorAll("input");
          boxes.forEach(x=>x.disabled=true);
          try{await qaException(cur.cs[0].ch,issue,cb.checked);renderWs()}
          catch(e){cb.checked=!cb.checked;boxes.forEach(x=>x.disabled=false);say("Không lưu được ngoại lệ: "+e.message,1)}
        };
        box.append(el("label",{},cb," "+issue));
      }
      rd.append(box);
    }
  }
  (chs[curCh]?chs[curCh].cs:[]).forEach(c=>rd.append(el("div",{cls:"sr",textContent:c.src}),el("p",{cls:"tr",textContent:c.tr||"(chưa dịch)"})));
  ws.append(rd);
}
async function openBook(id){
  if(running){say("Hãy dừng lượt dịch hiện tại trước khi chuyển truyện.",1);return}
  verifyMsg=null;expDich.all=true;expDich.from=1;expDich.to=0;book=books.find(b=>b.id===id);book.pending=book.pending||[];book.chars=book.chars||"";
  chunks=(await tx("chunks","readonly",s=>s.index("book").getAll(id))).sort((a,b)=>a.idx-b.idx);
  curCh=0;const first=chunks.find(c=>!isTr(c));if(first)curCh=first.ch;
  const bad=chunks.filter(c=>/\\n/.test(c.src)||/\\n/.test(c.tr||""));
  if(bad.length){bad.forEach(c=>{c.src=fixNl(c.src);c.tr=fixNl(c.tr)});await tx("chunks","readwrite",s=>bad.forEach(c=>s.put(c)))}
  renderAll();
  if(bad.length)say(`Đã sửa lỗi ký tự "\\n" dạng chữ ở ${bad.length} đoạn của truyện này.`);

}
