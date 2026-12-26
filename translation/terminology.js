/* ---------- Bảng thuật ngữ và bảng nhân vật theo mẫu (nhập từ file .txt) ---------- */
const SEP_LINE=/^[=\-_*~#\s]{3,}$/;
const HEAD_MARK=/^(?:[IVXLC]{1,6}|[A-Z]|\d{1,2})[.)]\s+/;
const upperRatio=s=>{const L=s.match(/\p{L}/gu)||[];if(!L.length)return 0;return L.filter(c=>c===c.toUpperCase()&&c!==c.toLowerCase()).length/L.length};
function isHeading(l){
  const t=String(l).trim();if(!t||t.length>90||/[=|]/.test(t))return false;
  const m=t.match(HEAD_MARK);
  if(m)return upperRatio(t.slice(m[0].length).replace(/\(.*$/,""))>=0.7;
  return upperRatio(t)>=0.9&&(t.match(/\p{L}/gu)||[]).length>=3;
}
const headName=l=>String(l).trim().replace(HEAD_MARK,"");
function splitOutside(s){
  const out=[];let cur="",d=0;
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if("(（[".includes(c))d++;else if(")）]".includes(c))d=Math.max(0,d-1);
    if(d===0&&(c===","||c===";"||c==="，"||c==="；")){out.push(cur);cur="";continue}
    if(d===0&&c==="/"&&s[i-1]===" "&&s[i+1]===" "){out.push(cur);cur="";i++;continue}
    cur+=c;
  }
  out.push(cur);return out.map(x=>x.trim()).filter(Boolean);
}
const isCjk=s=>/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/.test(s);
const escRe2=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const reCache=new Map();
/* Tìm một từ/cụm trong văn bản (hay đã viết thường). Chữ Latin: khớp theo ranh giới từ; chữ CJK: khớp chuỗi con */
function hitText(needle,hay){
  needle=String(needle||"").trim().toLowerCase();if(!needle)return false;
  if(isCjk(needle)||needle.length>40)return hay.includes(needle);
  let re=reCache.get(needle);
  if(re===undefined){
    if(reCache.size>6000)reCache.clear();
    try{re=new RegExp("(?<![\\p{L}\\p{N}])"+escRe2(needle)+"(?![\\p{L}\\p{N}])","u")}catch(e){re=null}
    reCache.set(needle,re);
  }
  return re?re.test(hay):hay.includes(needle);
}
/* ----- Bảng thuật ngữ ----- */
function parseGlossaryLine(l){
  let i=l.indexOf(" = "),w=3;if(i<0){i=l.indexOf("=");w=1}
  if(i<=0)return null;
  let left=l.slice(0,i).trim();const right=l.slice(i+w).trim();
  if(!left||!right)return null;
  const lab=left.match(/^([^=:：(（"“]{1,30})[:：]\s*(.+)$/);if(lab)left=lab[2].trim();
  const srcs=splitOutside(left.replace(/[“”"]/g,"")).map(x=>x.replace(/\s*[（(].*?[）)]\s*/g," ").trim()).filter(Boolean);
  if(!srcs.length)return null;
  return{srcs,tr:right,keep:/^giữ nguyên\b/i.test(right),line:l};
}
function parseGlossaryDoc(text){
  const lines=String(text||"").replace(/\r/g,"").split("\n");
  const entries=[],rules=[],sections=[];let inRules=false,first=true,seen=false,title="";
  const heads=lines.filter(isHeading).length;
  for(const raw of lines){
    const l=raw.trim();if(!l||SEP_LINE.test(l))continue;
    if(first){first=false;if(!/[=|]/.test(l)&&l.length<=120&&(heads>0||/ngữ|glossar|thuật/i.test(l))){title=l;continue}}
    if(isHeading(l)){const s=headName(l);sections.push(s);inRules=/quy tắc|quy ước|nhất quán|rule|lưu ý/i.test(s);seen=true;continue}
    if(heads>0&&!seen){rules.push(l);continue}
    if(inRules||/^(?:[-•*]|\d{1,2}[.)])\s+/.test(l)){rules.push(l.replace(/^(?:[-•*]|\d{1,2}[.)])\s+/,""));continue}
    const e=parseGlossaryLine(l);
    if(e)entries.push(e);else rules.push(l);
  }
  return{title,entries,rules,sections};
}
const glCache={t:null,d:null};
function glDoc(text){text=String(text||"");if(glCache.t!==text){glCache.t=text;glCache.d=parseGlossaryDoc(text)}return glCache.d}
/* Danh sách cặp [nguồn, dịch] đã bung từng biến thể nguồn (dùng để kiểm tra trùng) */
const parseGl=t=>glDoc(t).entries.flatMap(e=>e.srcs.map(s=>[s,e.keep?s:e.tr]));
const trCands=e=>e.keep?[]:e.tr.replace(/\s*[（(].*?[）)]\s*/g," ").split(/\s+\/\s+|;/).map(x=>x.trim()).filter(x=>x.length>=2);
/* Aho-Corasick: quét văn bản một lần cho mọi thuật ngữ, thời gian không phụ thuộc số mục */
function buildAC(words){
  const nx=[{}],fl=[0],out=[[]];
  for(const w of words){let s=0;for(let i=0;i<w.length;i++){const ch=w[i];if(nx[s][ch]===undefined){nx.push({});fl.push(0);out.push([]);nx[s][ch]=nx.length-1}s=nx[s][ch]}out[s].push(w)}
  const q=Object.values(nx[0]);
  while(q.length){const s=q.shift();for(const ch in nx[s]){const t=nx[s][ch];let f=fl[s];while(f&&nx[f][ch]===undefined)f=fl[f];const g=nx[f][ch];fl[t]=g!==undefined&&g!==t?g:0;out[t]=out[t].concat(out[fl[t]]);q.push(t)}}
  return{nx,fl,out};
}
function acFind(a,hay){
  const hits=new Set(),L=/[\p{L}\p{N}]/u;let s=0;
  for(let i=0;i<hay.length;i++){
    const ch=hay[i];while(s&&a.nx[s][ch]===undefined)s=a.fl[s];s=a.nx[s][ch]===undefined?0:a.nx[s][ch];
    for(const w of a.out[s]){if(hits.has(w))continue;if(!isCjk(w)){const b=hay[i-w.length],e=hay[i+1];if((b&&L.test(b))||(e&&L.test(e)))continue}hits.add(w)}
  }
  return hits;
}
const acC={t:null,a:null};
function glHits(text,hay){
  if(acC.t!==text){const ws=new Set();for(const e of glDoc(text).entries)for(const x of e.srcs){const v=String(x).trim().toLowerCase();if(v)ws.add(v)}acC.t=text;acC.a=buildAC([...ws])}
  return acFind(acC.a,hay);
}
/* Mục chữ Hán ngắn (1-2 chữ) có bản dịch viết thường thường là từ thông dụng (希望 hi vọng): đưa vào lời nhắc sẽ ép model dịch kiểu convert */
const glNameLike=e=>{if(e.keep)return true;const S=e.srcs.map(x=>String(x).trim());if(!S.some(x=>HAN.test(x)))return true;
  if(S.some(x=>x.length>=3))return true;return trCands(e).some(w=>w.split(/\s+/).every(x=>/^[\p{Lu}\p{N}]/u.test(x)))};
function glBlock(text,hay,opts){
  const d=glDoc(text);if(!d.entries.length&&!d.rules.length)return opts?.compact?[]:"";
  const lines=[],seen=new Set(),H=glHits(text,hay);
  for(const e of d.entries){
    const hit=e.srcs.some(s=>H.has(String(s).trim().toLowerCase()))||(opts&&opts.tr&&trCands(e).some(c=>hitText(c,hay)));
    if(!hit||seen.has(e.line))continue;
    if(opts?.locked&&e.srcs.some(x=>opts.locked.has(BookProfile.norm(x))))continue;
    if(opts&&opts.names&&!glNameLike(e))continue;
    seen.add(e.line);lines.push(e.line);
  }
  if(opts?.compact)return [...lines.slice(0,150),...d.rules.map(line=>"Rule: "+line)];
  let out="";
  if(lines.length)out+=(opts&&opts.soft?"Glossary of names and terms (source = translation). Use these renderings whenever the source word is used as that name or term. If a source word is used as an ordinary word in this context, translate it naturally instead:\n":"Glossary (source = translation; follow it exactly):\n")+lines.slice(0,150).join("\n")+"\n\n";
  if(d.rules.length)out+="Glossary rules (always apply):\n"+d.rules.join("\n").slice(0,2500)+"\n\n";
  return out;
}
function appendGlossary(gl,s,t){
  const L=String(gl||"").replace(/\s+$/,"");
  const lastHead=L.split("\n").reverse().find(l=>isHeading(l));
  const has=lastHead&&/từ mới/i.test(lastHead);
  if(!L)return`BẢNG THUẬT NGỮ\n\nTỪ MỚI\n${s} = ${t}`;
  const plain=!L.split("\n").some(isHeading);   // danh sách không có đề mục thì không thêm đề mục
  return L+(has||plain?"\n":"\n\nTỪ MỚI\n")+`${s} = ${t}`;
}
/* ----- Bảng nhân vật và xưng hô ----- */
const STOPN=new Set(["the","and","của","chief","inspector","mr","mrs","ms","dr"]);
function nameVariants(cell){
  const out=new Set();
  const base=cell.replace(/[（(].*?[）)]/g," ");
  const paren=[...cell.matchAll(/[（(]([^）)]*)[）)]/g)].map(m=>m[1]);
  const quoted=[...cell.matchAll(/["“”]([^"“”]{2,40})["“”]/g)].map(m=>m[1]);
  for(const nm of [...splitOutside(base),...quoted,...paren.filter(p=>p.length<=24&&!/:/.test(p))]){
    const n=nm.trim();if(n.length<2)continue;
    out.add(n.toLowerCase());
    for(const w of n.split(/\s+/))if(w.length>=3&&!STOPN.has(w.toLowerCase()))out.add(w.toLowerCase());
  }
  return[...out];
}
function parseCharsDoc(text){
  const lines=String(text||"").replace(/\r/g,"").split("\n");
  const d={title:"",intro:[],rows:[],pairs:[],rules:[],hdrRows:"",hdrPairs:""};
  let kind=null,first=true,seen=false,last=null;
  const heads=lines.filter(isHeading).length;
  for(const raw of lines){
    const l=raw.trim();if(!l||SEP_LINE.test(l))continue;
    if(first){first=false;if(!l.includes("|")&&l.length<=120&&(heads>0||upperRatio(l)>=0.8)){d.title=l;continue}}
    if(isHeading(l)){const s=headName(l);kind=/xưng hô|cặp|pair/i.test(s)?"pairs":/quy tắc|quy ước|rule/i.test(s)?"rules":/nhân vật|character/i.test(s)?"rows":"other";seen=true;last=null;continue}
    if(heads>0&&!seen){d.intro.push(l);continue}
    if(/^[-–—=]{2,}\s*(.+?)\s*[-–—=]{2,}$/.test(l)){last=null;continue}
    if(kind==="rules"){d.rules.push(l);continue}
    if(l.includes("|")){
      const cells=l.split("|").map(x=>x.trim());
      if(kind==="pairs"){
        if(/^cặp$/i.test(cells[0])){d.hdrPairs=l;continue}
        const parts=cells[0].split(/\s+[–—-]\s+/).flatMap(p=>p.split("/")).map(x=>x.trim()).filter(Boolean);
        const p={parts,line:l};d.pairs.push(p);last=p;continue;
      }
      if(/^(?:tên|name)$/i.test(cells[0])){d.hdrRows=l;continue}
      const r={names:nameVariants(cells[0]),line:l};d.rows.push(r);last=r;continue;
    }
    if(last&&/^[(（]/.test(l))last.line+="\n"+l;
    else if(kind)d.rules.push(l);else d.intro.push(l);
  }
  return d;
}
const chCache={t:null,d:null};
function charsDoc(text){text=String(text||"");if(chCache.t!==text){chCache.t=text;chCache.d=parseCharsDoc(text)}return chCache.d}
const CHARS_HEAD="Character and relationship table (authoritative; always keep names, gender, pronouns, forms of address and relationships consistent with it across all chapters)";
function charsBlock(text,hay,overrides=[],compact=false){
  const t=String(text||"").trim();if(!t)return compact?[]:"";
  const d=charsDoc(t);
  if(compact&&!d.rows.length&&!d.pairs.length)return [...d.rules,...d.intro.filter(l=>l.split(/[|:：=,，]/).some(x=>x.trim()&&hitText(x,hay)))];
  if(!d.rows.length&&!d.pairs.length)return CHARS_HEAD+":\n"+charsFor(t,hay)+"\n\n";   // văn bản tự do
  const hitAny=names=>names.some(n=>hitText(n,hay));
  const rows=d.rows.filter(r=>hitAny(r.names));
  const pairs=d.pairs.filter(p=>p.parts.filter(x=>hitText(x,hay)||hitAny(nameVariants(x))).length>=2&&
    !overrides.some(r=>hitText(r.a,p.parts.join(" ").toLowerCase())&&hitText(r.b,p.parts.join(" ").toLowerCase())));
  if(compact)return [
    ...pairs.map(p=>"Address: "+p.line),...rows.map(r=>"Character: "+r.line),...d.rules
  ];
  let out=CHARS_HEAD+(d.intro.length?"\nNotes: "+d.intro.slice(0,4).join(" ").slice(0,600):"")+":\n";
  if(rows.length)out+=(d.hdrRows?d.hdrRows+"\n":"")+rows.map(r=>r.line).join("\n")+"\n";
  if(pairs.length)out+=(d.hdrPairs?d.hdrPairs+"\n":"")+pairs.map(p=>p.line).join("\n")+"\n";
  if(d.rules.length)out+="General rules:\n"+d.rules.join("\n").slice(0,2500)+"\n";
  return out.slice(0,9000)+"\n";
}
/* ----- Mẫu, nhập file ----- */
const GL_PH="I. ĐỊA DANH\nTên gốc / Tên viết tắt = bản dịch (ghi chú nếu cần)\nĐịa danh A, Địa danh B = giữ nguyên\n\nII. CHỨC DANH – TỔ CHỨC\nChức danh gốc = bản dịch\n\nV. QUY TẮC NHẤT QUÁN\n- \"từ gốc\" luôn = bản dịch cố định.";
const CH_PH="A. NHÂN VẬT\nTên | Vai trò | Kể | Tự xưng\n--- Nhóm 1 ---\nNhân vật A | Vai trò, tuổi, quan hệ | ông | tôi\n\nB. XƯNG HÔ THEO CẶP\nCặp | A gọi B | B gọi A | Ghi chú\nNhân vật A – Nhân vật B | ... | ... | ...\n\nC. QUY TẮC CHUNG\n1. Ngôi tự xưng mặc định.";
const TEMPLATES={
gl:`BẢNG THUẬT NGỮ – TÊN TRUYỆN (Ngôn ngữ gốc → Việt)
Quy ước: giữ nguyên = để nguyên dạng gốc. Một thuật ngữ = một bản dịch xuyên suốt.
================================================================

I. ĐỊA DANH
Tên gốc / Tên viết tắt = bản dịch (ghi chú nếu cần)
Địa danh A, Địa danh B, Địa danh C = giữ nguyên

II. CHỨC DANH – TỔ CHỨC
Chức danh gốc = bản dịch
Chức danh X / chức danh Y = bản dịch chung

III. VẬT DỤNG – KHÁI NIỆM
Thuật ngữ gốc = bản dịch (ghi chú)

IV. TÊN RIÊNG & KÝ HIỆU
Tên riêng = Tên riêng (giữ nguyên)

V. QUY TẮC NHẤT QUÁN
- "từ gốc" luôn = bản dịch cố định.
- Quy tắc xưng hô hoặc cách viết riêng của truyện.
`,
chars:`BẢNG NHÂN VẬT & XƯNG HÔ – TÊN TRUYỆN
Ghi chú chung: tên giữ nguyên hay dịch; cột "Kể" = cách người kể gọi nhân vật; cột "Tự xưng" dùng trong lời thoại.
================================================================

A. NHÂN VẬT
Tên | Vai trò | Kể | Tự xưng

--- Nhóm 1 ---
Nhân vật A | Vai trò, tuổi, quan hệ chính | ông | tôi
Nhân vật B, Nhân vật C | Vai trò chung của hai người | anh | tôi
(Ghi chú riêng cho nhân vật phía trên nếu cần)

--- Nhóm 2 ---
Nhân vật D | Vai trò | cô | em / tôi

B. XƯNG HÔ THEO CẶP (mặc định, chỉ đổi khi ngữ cảnh gốc đổi)
Cặp | A gọi B | B gọi A | Ghi chú
Nhân vật A – Nhân vật D | "D" / cô | "A" / ông | tôi – cô; quan hệ cấp trên – đàn em

C. QUY TẮC CHUNG
1. Ngôi tự xưng mặc định.
2. Cách người kể gọi nhân vật.
3. Khi nào được đổi cách xưng hô.
`};
function downloadTemplate(kind){
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([TEMPLATES[kind]],{type:"text/plain;charset=utf-8"}));
  a.download=kind==="gl"?"mau-bang-thuat-ngu.txt":"mau-bang-nhan-vat.txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
function summarizeDoc(kind,text){
  if(kind==="gl"){const d=glDoc(text);return{n:d.entries.length,msg:`${d.entries.length} thuật ngữ, ${d.sections.length} nhóm, ${d.rules.length} dòng quy tắc`}}
  const d=charsDoc(text);return{n:d.rows.length+d.pairs.length,msg:`${d.rows.length} nhân vật, ${d.pairs.length} cặp xưng hô, ${d.rules.length} dòng quy tắc`};
}
function applyImport(ta,kind,text,fname,info){
  text=String(text||"").replace(/\r/g,"").replace(/^\ufeff/,"");
  let mode="replace";
  if(ta.value.trim())mode=confirm(`Ô này đã có nội dung.\nOK = thay thế bằng nội dung file "${fname}".\nHủy = nối thêm vào cuối.`)?"replace":"append";
  ta.value=mode==="replace"?text:ta.value.replace(/\s+$/,"")+"\n\n"+text;
  ta.dispatchEvent(new Event("input",{bubbles:true}));ta.dispatchEvent(new Event("change",{bubbles:true}));
  const s=summarizeDoc(kind,ta.value);
  info.textContent=`Đã nhập "${fname}" (${mode==="replace"?"thay thế":"nối thêm"}): ${s.msg}.`+(s.n?"":" Không nhận ra dòng nào theo mẫu, nội dung vẫn được lưu nguyên văn. Bấm biểu tượng tải xuống để lấy file mẫu.");
}
function docBar(getTa,kind){
  const info=el("p",{cls:"hint"});
  const fi=el("input",{type:"file",accept:".txt,text/plain",hidden:true,on:{change:async e=>{
    const f=e.target.files[0];e.target.value="";if(!f)return;
    const ta=getTa();if(ta.disabled||ta.readOnly){alert("Ô này đang bị khoá. Hãy dừng tác vụ đang chạy rồi thử lại.");return}
    applyImport(ta,kind,await readTxt(f),f.name,info);
  }}});
  const imp=el("button",{type:"button",cls:"ci",title:"Nhập từ file .txt theo mẫu",textContent:"📂",on:{click:()=>fi.click()}});
  const tpl=el("button",{type:"button",cls:"ci",title:"Tải file mẫu định dạng",textContent:"⬇",on:{click:()=>downloadTemplate(kind)}});
  return el("div",{cls:"docbar"},el("div",{cls:"ctl"},imp,tpl,fi),info);
}
function glSection(){
  const t=el("textarea",{value:book.gl||"",placeholder:GL_PH,style:"min-height:130px",on:{change:async e=>{book.gl=e.target.value;await put("books",book)}}});
  const own=el("label",{cls:"chk"},el("input",{type:"checkbox",checked:!!book.ownGl,on:{change:async e=>{book.ownGl=e.target.checked;await put("books",book);renderWs()}}})," Chỉ dùng bảng thuật ngữ riêng của truyện (không tự lấy từ kho chung, không đóng góp vào kho chung)");
  return el("section",{},el("h2",{textContent:"Bảng thuật ngữ của truyện"}),own,t,docBar(()=>t,"gl"),book.ownGl?el("p",{cls:"hint",textContent:"Đang chỉ dùng bảng riêng: khi dịch, ứng dụng không tự thêm thuật ngữ từ kho chung, bộ tên riêng hay từ điển đã lưu vào bảng này."}):autoNote(),book.ownGl?"":hvBox());
}
