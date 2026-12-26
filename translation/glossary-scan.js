function addTerms(ts,target=book,profile=book.profile){
  if(profile)ts=BookProfile.filterTerms(profile,ts);
  if(!Array.isArray(ts))return;
  const have=new Set([...parseGl(target.gl).map(x=>x[0].toLowerCase()),...target.pending.map(x=>x.s.toLowerCase())]);
  for(const t of ts){const s=String(t.s||"").trim(),v=hvFix(String(t.t||"").trim());if(s&&v&&!have.has(s.toLowerCase())){target.pending.push({s,t:v});have.add(s.toLowerCase())}}
}
/* ---------- Bảng tự động: quét trước, đối chiếu nhiều lượt, tự cập nhật ---------- */
const AUTO_FMT='Output format: first the translation only, with no notes. Then on a new line exactly ===TERMS=== followed by one JSON array about this passage only: new proper nouns missing from the glossary as {"s":"source form","t":"your translation"}; characters missing from the character table as {"s":"source name","t":"translated name","g":"nam|nữ or empty","r":"short role in Vietnamese"}; forms of address between two characters missing from the table as {"a":"source name A","b":"source name B","ab":"how A addresses B","ba":"how B addresses A"}. Leave a field empty when the text does not show it; never guess. Use [] if none.';
const WIN=20000,G_HEAD="THUẬT NGỮ TỰ ĐỘNG",R_HEAD="NHÂN VẬT TỰ ĐỘNG",P_HEAD="XƯNG HÔ THEO CẶP TỰ ĐỘNG";
const autoOf=b=>b.auto||(b.auto={terms:{},chars:{},pairs:{},done:{},gl:[],ch:[],conf:[],passes:1});
const cell=v=>String(v==null?"":v).replace(/[|\n\r=]+/g," ").replace(/\s+/g," ").trim().slice(0,120);
function vote(item,f,v,ch){v=cell(v);if(!v||/^(chưa rõ|không rõ|unknown|n\/a|\?)$/i.test(v))return;const box=item.v[f]||(item.v[f]={});const o=box[v]||(box[v]={n:0,ch});o.n++;o.ch=Math.min(o.ch,ch)}
/* Gom đề xuất của một lượt. Chỉ nhận tên thực sự có trong nguyên tác */
function collect(items,ch,text,target=book,profile=book.profile){
  if(profile)items=BookProfile.filterTerms(profile,items);
  const A=autoOf(target),has=x=>x&&x.length<=60&&text.includes(x.toLowerCase()),touched=[];
  const get=(map,k,init)=>{const it=map[k]||(map[k]=Object.assign({v:{},d:{}},init));touched.push(it);return it};
  for(const x of items){
    if(!x||typeof x!=="object")continue;
    const a=cell(x.a),b=cell(x.b),sr=cell(x.s);
    if(a&&b){
      if(!has(a)||!has(b)||a.toLowerCase()===b.toLowerCase())continue;
      const sw=a.toLowerCase()>b.toLowerCase(),p=get(A.pairs,(sw?b+"|"+a:a+"|"+b).toLowerCase(),{a:sw?b:a,b:sw?a:b});
      vote(p,"ab",sw?x.ba:x.ab,ch);vote(p,"ba",sw?x.ab:x.ba,ch);
    }else if(has(sr)){
      const isChar=x.char||x.g||x.r||x.narr||x.self||A.chars[sr.toLowerCase()];
      if(isChar){const c=get(A.chars,sr.toLowerCase(),{s:sr});for(const f of ["g","r","narr","self"])vote(c,f,x[f],ch)}
      const xt=hvFix(x.t);if(xt)vote(get(A.terms,sr.toLowerCase(),{s:sr}),"t",xt,ch);
    }
  }
  return touched;
}
const ranked=box=>Object.entries(box||{}).sort((a,b)=>b[1].n-a[1].n||a[1].ch-b[1].ch);
/* Quyết định một trường: chỉ một phương án, hoặc đa số rõ ràng (>=2 phiếu và >=60%). Còn lại trả về null để phân xử */
function majority(box){const r=ranked(box);if(!r.length)return"";const tot=r.reduce((n,x)=>n+x[1].n,0);return r.length===1||(r[0][1].n>=2&&r[0][1].n/tot>=.6)?r[0][0]:null}
const FIELDS={terms:["t"],chars:["g","r","narr","self"],pairs:["ab","ba"]};
/* Mục đã quyết thì giữ nguyên để bản dịch không đổi giữa chừng; đề xuất khác được ghi vào danh sách khác biệt */
function settle(touched,target=book){
  const A=autoOf(target);
  for(const it of new Set(touched)){
    for(const f in it.v){
      const r=ranked(it.v[f]);if(!r.length)continue;
      if(!it.d[f])it.d[f]=r[0][0];
      else if(r.some(x=>x[0]!==it.d[f])){const line=`${it.s||it.a+" – "+it.b}: giữ «${it.d[f]}», bỏ «${r.filter(x=>x[0]!==it.d[f]).map(x=>x[0]).join("», «")}»`;const pre=`${it.s||it.a+" – "+it.b}: giữ «${it.d[f]}»`;A.conf=A.conf.filter(l=>!l.startsWith(pre));A.conf.push(line)}
    }
  }
  writeTables(target);
}
const label=(src,t)=>t&&t.toLowerCase()!==src.toLowerCase()?`${src} (${t})`:src;
/* Thay các dòng do app ghi trước đó. Dòng bạn nhập hoặc đã sửa không bị đụng tới */
function stripAuto(text,mine){const set=new Set(mine);return String(text||"").replace(/\r/g,"").split("\n").filter(l=>!set.has(l))}
function putUnder(L,head,rows){if(!rows.length)return;let i=L.indexOf(head);if(i<0){L.push("",head);i=L.length-1}L.splice(i+1,0,...rows)}
function writeTables(target=book){
  const A=autoOf(target);
  /* thuật ngữ */
  let L=stripAuto(target.gl,A.gl);
  const man=new Set(parseGl(L.join("\n")).map(x=>x[0].toLowerCase()));
  const manText=L.join("\n").toLowerCase();
  const gRows=Object.values(A.terms).filter(x=>x.d.t&&!man.has(x.s.toLowerCase())&&!manText.includes(x.s.toLowerCase()+" =")).map(x=>[x.s,hvFix(x.d.t)]).filter(x=>x[1]).map(x=>`${x[0]} = ${x[1]}`);
  if(gRows.length){
    const empty=!L.join("").trim(),plain=!empty&&!L.some(isHeading);
    if(empty)L=["BẢNG THUẬT NGỮ"];
    if(plain)L.push(...gRows);else putUnder(L,G_HEAD,gRows);
  }
  target.gl=L.join("\n").replace(/\n+$/,"");A.gl=gRows;
  /* nhân vật và xưng hô */
  L=stripAuto(target.chars,A.ch);
  const D=parseCharsDoc(L.join("\n")),names=new Set(D.rows.flatMap(r=>r.names)),mt=L.join("\n").toLowerCase();
  const known=x=>names.has(x.toLowerCase());
  const rRows=Object.values(A.chars).filter(c=>!known(c.s)&&!mt.includes(c.s.toLowerCase())).map(c=>`${label(c.s,(A.terms[c.s.toLowerCase()]||{d:{}}).d.t)} | ${[c.d.g,c.d.r].filter(Boolean).join(", ")} | ${c.d.narr||""} | ${c.d.self||""}`);
  const nm=x=>label(x,(A.terms[x.toLowerCase()]||{d:{}}).d.t);
  const manPair=p=>D.pairs.some(q=>{const t=q.parts.join(" ").toLowerCase();return t.includes(p.a.toLowerCase())&&t.includes(p.b.toLowerCase())});
  const pRows=Object.values(A.pairs).filter(p=>(p.d.ab||p.d.ba)&&!manPair(p)).map(p=>`${nm(p.a)} – ${nm(p.b)} | ${p.d.ab||""} | ${p.d.ba||""} | tự động`);
  if(rRows.length||pRows.length){
    if(!L.join("").trim())L=["BẢNG NHÂN VẬT & XƯNG HÔ"];
    else if(!L.some(isHeading))L=["BẢNG NHÂN VẬT & XƯNG HÔ","",L.some(l=>l.includes("|"))?"NHÂN VẬT":"QUY TẮC CHUNG",...L];
    putUnder(L,R_HEAD,rRows);putUnder(L,P_HEAD,pRows);
  }
  target.chars=L.join("\n").replace(/\n+$/,"");A.ch=[...rRows,...pRows];
}
const bookText=()=>active().map(c=>c.src).join("\n").toLowerCase();
/* Phát hiện ứng viên tên/thuật ngữ bằng thống kê (0 token): cụm viết hoa giữa câu, hoặc chuỗi 2-4 chữ Hán lặp lại. Chỉ làm gợi ý cho AI */
function candMap(raw){
  const L=new Map(),add=(k,n)=>{const l=k.toLowerCase(),o=L.get(l);if(o)o.f+=n;else L.set(l,{s:k,f:n})};
  const cnt=new Map(),inc=k=>cnt.set(k,(cnt.get(k)||0)+1);
  for(const x of raw.matchAll(/(?<![.!?…:]\s|^|[\n"“”«»‘’'—–-]\s?)\p{Lu}[\p{Ll}'’-]+(?:\s\p{Lu}[\p{Ll}'’-]+){0,2}/gmu))inc(x[0]);
  for(const x of raw.matchAll(/[\u3400-\u9fff]+/g)){const r=x[0];for(let n=2;n<=4;n++)for(let i=0;i+n<=r.length;i++)inc(r.slice(i,i+n))}
  const dom=new Set();
  for(const[k,f]of cnt)if(f>=4&&/^[\u3400-\u9fff]{3,4}$/.test(k)){for(const sub of[k.slice(1),k.slice(0,-1)])if(f>=0.8*(cnt.get(sub)||1e9))dom.add(sub)}
  for(const[k,f]of cnt)if(f>=(/^[\u3400-\u9fff]/.test(k)?4:3)&&!dom.has(k))add(k,f);
  return{L,ac:buildAC([...L.keys()])};
}
const candsFor=(hay,cm)=>[...acFind(cm.ac,hay)].map(k=>cm.L.get(k)).sort((a,b)=>b.f-a.f).slice(0,50).map(x=>x.s);
function scanWindows(){
  const out=[];let cur=[],len=0;
  for(const c of active()){if(cur.length&&len+c.src.length>WIN){out.push(cur);cur=[];len=0}cur.push(c);len+=c.src.length}
  if(cur.length)out.push(cur);
  return out.map(w=>({id:w[0].idx+"-"+w[w.length-1].idx,ch:w[0].ch+1,text:w.map(c=>c.src).join("\n")}));
}
function parseObj(raw,o,c){const a=raw.indexOf(o),b=raw.lastIndexOf(c);if(a<0||b<a)return null;try{return JSON.parse(raw.slice(a,b+1))}catch(e){return null}}
async function scanOne(w,avoid,text){
  const sys=`You prepare the reference tables for translating a novel from ${book.sl&&book.sl!=="Tự nhận diện"?book.sl:"the source language"} into ${book.tl}. Read the excerpt and output ONE JSON object only: {"terms":[{"s":"source form","t":"translation"}],"chars":[{"s":"source name","t":"translated name","g":"nam|nữ","r":"short role and relationships, in Vietnamese","narr":"word the narrator uses (anh, cô, ông, bà, hắn, nàng...)","self":"how the character refers to themselves"}],"pairs":[{"a":"source name A","b":"source name B","ab":"how A addresses B in ${book.tl}","ba":"how B addresses A"}]}. "s", "a" and "b" must be copied exactly from the excerpt. Include only recurring or important names and terms. Leave a field empty when the excerpt does not show it; never guess.`;
  const st=styles.find(x=>x.id===book.styleId),low=w.text.toLowerCase();
  for(let a=0;a<2;a++){
    const opt={avoid,meta:{}};
    const raw=await ask(sys,(st?"Style guide for names and tone:\n"+st.prompt+"\n\n":"")+glBlock(stripAuto(book.gl,autoOf(book).gl).join("\n"),low)+(w.cands&&w.cands.length?"<candidates>\nFrequent capitalised or repeated strings that may be names or terms (ignore any that are not): "+w.cands.map(x=>window.HanViet&&HanViet.ready()&&/^[\u3400-\u9fff]+$/.test(x)?x+" (Hán-Việt: "+HanViet.name(x)+")":x).join(", ")+"\n</candidates>\n":"")+"<excerpt>\n"+w.text+"\n</excerpt>",null,null,opt);
    avoid.add(opt.key);
    const j=parseObj(raw,"{","}");
    if(j){collect([...(j.chars||[]).map(x=>Object.assign({char:true},x)),...(j.terms||[]),...(j.pairs||[])],w.ch,text);return true}
    logw("wr","Quét: phản hồi không đúng định dạng"+(a?" → bỏ qua đoạn này.":" → thử lại."));
  }
  return false;
}
/* Phân xử các mục mà những lượt quét không thống nhất */
async function arbitrate(){
  const A=autoOf(book),open=[];
  for(const kind in FIELDS)for(const it of Object.values(A[kind]))for(const f of FIELDS[kind]){
    if(it.d[f]||!it.v[f])continue;
    const m=majority(it.v[f]);if(m===null)open.push({it,f});else it.d[f]=m;
  }
  const what={t:"translation",g:"gender",r:"role",narr:"narrator word",self:"self reference",ab:"A addresses B",ba:"B addresses A"};
  for(let i=0;i<open.length;i+=40){
    const part=open.slice(i,i+40);
    logw("i",`Phân xử ${i+1}-${i+part.length}/${open.length} mục chưa thống nhất…`);
    const sys=`Several independent readers of a novel disagreed while preparing translation tables (target: ${book.tl}). For each numbered item choose the best value for consistency, using vote counts and the first chapter where each value was seen. If a form of address really changes as the story progresses, you may combine them, for example "cô (đầu truyện), em (từ chương 12)". Output ONE JSON object only: {"1":"chosen value", ...}.`;
    const list=part.map((o,k)=>`${k+1}. ${o.it.s||"A="+o.it.a+", B="+o.it.b} [${what[o.f]}]: ${ranked(o.it.v[o.f]).map(([v,x])=>`"${v}" (${x.n} votes, ch.${x.ch})`).join("; ")}`).join("\n");
    const j=parseObj(await ask(sys,list,null,null,{task:"judge"}),"{","}")||{};
    part.forEach((o,k)=>{const r=ranked(o.it.v[o.f]),pick=cell(j[k+1])||r[0][0];o.it.d[o.f]=pick;A.conf.push(`${o.it.s||o.it.a+" – "+o.it.b}: chọn «${pick}» trong «${r.map(x=>x[0]).join("», «")}»`)});
  }
}
