/* ---------- Giữ màn hình sáng, tô màu chữ Trung, chỉnh tay toàn màn hình ---------- */
const keepOn=()=>{try{return localStorage.getItem("dichtruyen:keep")!=="0"}catch(e){return true}};
const wlSupported=()=>"wakeLock" in navigator;
async function lock(){if(!keepOn()||!wlSupported()||wl)return;try{wl=await navigator.wakeLock.request("screen");wl.addEventListener("release",()=>{wl=null})}catch(e){wl=null}}
document.addEventListener("visibilitychange",()=>{if((running||edRunning)&&document.visibilityState==="visible")lock()});
const HZRE=/[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff65]+/g;
const hlHtml=t=>esc(t).replace(HZRE,m=>`<span class="hz">${m}</span>`)+"\n";
function hlArea(value,opts){
  const ta=el("textarea",{value:value||"",style:opts.style||""});
  const mir=el("div",{cls:"hl-mirror",innerHTML:hlHtml(value||"")});
  ta.addEventListener("scroll",()=>{mir.scrollTop=ta.scrollTop});
  ta.addEventListener("input",()=>{mir.innerHTML=hlHtml(ta.value);if(opts.onInput)opts.onInput(ta.value)});
  ta.addEventListener("change",()=>{if(opts.onChange)opts.onChange(ta.value)});
  return el("div",{cls:"hl-wrap"},mir,ta);
}
const KP=x=>x.fixed?"Đã khắc phục":"Chưa khắc phục";
const ND=x=>typeof x==="string"?{desc:x,fixed:false}:x;
function repLines(rep){
  return [...rep.miss.map(ND).map(x=>"Thiếu: "+x.desc+" → "+KP(x)),
          ...(rep.extra||[]).map(ND).map(x=>"Thừa: "+x.desc+" → "+KP(x)),
          ...rep.wrong.map(ND).map(x=>"Sai: "+x.desc+" → "+KP(x))];
}
function openFs(r){
  let ov;
  const wrap=hlArea(r.out||"",{onInput:v=>{r.out=v;r.edited=true}});
  const taEl=wrap.querySelector("textarea");taEl.dataset.ctl="manual";
  const closeAndSave=async()=>{await put("edch",r);ov.remove();renderEd();renderEdLib()};
  ov=el("div",{cls:"fs"},
    el("div",{cls:"fs-h"},el("strong",{textContent:`Chỉnh tay · chương ${r.idx+1}${r.trTitle?": "+r.trTitle:""}`}),
      window.fieldCtl.make(taEl),
      el("span",{cls:"hint",textContent:"Chữ Trung được tô vàng."}),
      el("button",{textContent:"Đóng",on:{click:closeAndSave}}),
      el("button",{cls:"p",textContent:"Xác nhận đã chỉnh sửa",on:{click:async()=>{r.manual=true;await closeAndSave()}}})),
    wrap);
  document.body.append(ov);
}
async function fixTitle(r){
  if(edRunning)return;
  const mdl=(ed.model||"").trim()||cfg.model.trim();
  if(!keys().length||!mdl){edSay("Hãy nhập API key và model ở mục Kết nối AI.",1);return}
  try{
    edAbort=new AbortController();
    edSay("Đang dịch tiêu đề…");
    r.trTitle=(await repairHan(r.trTitle||"",mdl)).trim();
    await put("edch",r);
    edSay("Đã cập nhật tiêu đề chương.");renderEd();renderEdLib();
  }catch(e){edSay("Lỗi khi dịch tiêu đề: "+e.message,1)}
}
function titleRow(r,dis){
  const hasCjk=CJK1.test(r.trTitle||"");
  return el("div",{},
    el("label",{textContent:"Tên chương"}),
    el("div",{cls:"row"},
      el("input",{value:r.trTitle||"",disabled:dis,"aria-label":"Tên chương",on:{change:async e=>{r.trTitle=e.target.value.trim();await put("edch",r);renderEd();renderEdLib()}}}),
      el("button",{textContent:"Dịch tiêu đề bằng AI",disabled:dis||!hasCjk,on:{click:()=>fixTitle(r)}})),
    el("p",{cls:"hint",textContent:hasCjk?"⚠ Tên chương còn chữ Trung. Sửa tay hoặc bấm Dịch tiêu đề bằng AI.":"Tên này sẽ dùng cho mục lục EPUB."}));
}
/* Loại bỏ câu/đoạn lặp sau bước 2 */
/* Loại bỏ đoạn/câu lặp theo NỘI DUNG (không cần giống hệt từng ký tự): bỏ dấu, bỏ dấu câu và khoảng trắng, rồi so độ giống bằng cụm 3 ký tự */
const fold=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,"");
const gramsOf=k=>{const g=new Set();for(let i=0;i<=k.length-3;i++)g.add(k.slice(i,i+3));return g};
const mkUnit=s=>{const k=fold(s);return{k,g:gramsOf(k)}};
function dupScore(a,b,th){
  const la=a.k.length,lb=b.k.length,lr=Math.min(la,lb)/Math.max(1,Math.max(la,lb));
  if(lr<0.5)return 0;
  let inter=0;const[s,l]=a.g.size<=b.g.size?[a.g,b.g]:[b.g,a.g];
  for(const x of s)if(l.has(x))inter++;
  const dice=2*inter/Math.max(1,a.g.size+b.g.size);
  if(lr>=0.75&&dice>=th)return dice;
  const cont=inter/Math.max(1,a.g.size);
  if(la<=lb&&cont>=Math.max(0.92,th+0.05))return cont;
  return 0;
}
function dedupLocal(text,min=40,th=0.85){
  const log=[];let removed=0;
  const note=(t,sc)=>{removed++;if(log.length<10)log.push({t:t.length>80?t.slice(0,80)+"…":t,s:Math.round(sc*100)})};
  /* Lượt 1: so từng đoạn (dòng) với các đoạn đã giữ trước đó trong cùng chương */
  const keptP=[],cmpP=[];
  for(const p of text.split("\n")){
    if(!p.trim())continue;
    const u=mkUnit(p);
    if(u.k.length>=min){
      let hit=0;
      for(const q of cmpP){hit=dupScore(u,q,th);if(hit)break}
      if(hit){note(p,hit);continue}
      cmpP.push(u);
    }
    keptP.push(p);
  }
  /* Lượt 2: so từng câu với các câu gần đó (80 câu gần nhất) và với mọi câu trùng khóa trong cùng chương */
  const recent=[],exact=new Set();
  const out=keptP.map(p=>{
    const ss=p.split(/(?<=[.!?…"”])\s+/);
    const keep=ss.filter(x=>{
      const u=mkUnit(x);
      if(u.k.length<min)return true;
      if(exact.has(u.k)){note(x,1);return false}
      let hit=0;
      for(let i=Math.max(0,recent.length-80);i<recent.length;i++){hit=dupScore(u,recent[i],th);if(hit)break}
      if(hit){note(x,hit);return false}
      recent.push(u);exact.add(u.k);return true;
    });
    return keep.length===ss.length?p:keep.join(" ").trim();
  }).filter(p=>p.trim());
  return{text:out.join("\n"),removed,log};
}
async function dedupAI(text,mdl){
  const pcs=text.length<=4500?[text]:splitText(text,4500),outs=[];
  const sys="You are an editor of a Vietnamese translation of fiction. The text contains repeated sentences or paragraphs: the same content appears more than once. Remove every repeated copy and keep only the first occurrence, in its original position. Change nothing else. Output the COMPLETE passage, one paragraph per line, with no commentary.";
  for(const pc of pcs){
    const raw=await ask(sys,"<translation>\n"+pc+"\n</translation>",edAbort.signal,mdl);
    outs.push(fixNl(raw).replace(/^\s*<translation>\s*/i,"").replace(/\s*<\/translation>\s*$/i,"").trim());
  }
  return outs.join("\n").trim();
}
/* Nút Copy: sao chép toàn bộ nội dung của một ô */
function copyBtn(){return document.createTextNode("")}
/* Soát lặp toàn bộ: có tiến trình, tạm dừng, soát tiếp, dừng. Phạm vi xử lý là cả truyện, nhưng chỉ so câu lặp trong từng chương */
let dedupCtl=null;
async function dedupGate(){
  if(dedupCtl.stop)throw{stopped:true};
  while(dedupCtl.paused){await new Promise(res=>{dedupCtl.waiter=res});if(dedupCtl.stop)throw{stopped:true}}
}
function dedupPause(){if(dedupCtl&&!dedupCtl.done){dedupCtl.paused=true;renderEd()}}
function dedupResume(){if(dedupCtl&&!dedupCtl.done){dedupCtl.paused=false;const w=dedupCtl.waiter;dedupCtl.waiter=null;if(w)w();renderEd()}}
function dedupStop(){if(dedupCtl&&!dedupCtl.done){dedupCtl.stop=true;dedupCtl.paused=false;const w=dedupCtl.waiter;dedupCtl.waiter=null;if(w)w();renderEd()}}
function dedupBox(){
  if(!dedupCtl)return el("span",{});
  const c=dedupCtl,pct=c.n?Math.round(c.i/c.n*100):0;
  const state=c.done?(c.stopped?"Đã dừng":"Hoàn tất"):c.paused?"Đã tạm dừng":"Đang soát";
  return el("div",{cls:"dd"},
    el("div",{cls:"bar"},el("i",{style:"width:"+pct+"%"})),
    el("p",{cls:"hint",textContent:`${state} · chương ${Math.min(c.i,c.n)}/${c.n}${c.title&&!c.done?": "+c.title:""} · đã xoá ${c.total} câu lặp trong ${c.chapters} chương`}));
}
function dedupBtns(){
  if(!dedupCtl||dedupCtl.done)return[el("select",{title:"Độ giống tối thiểu để coi là lặp",disabled:edRunning,"aria-label":"Độ giống tối thiểu để coi là lặp",on:{change:async e=>{ed.dupSim=+e.target.value;await edSave()}}},...[[92,"Chặt (giống ≥92%)"],[85,"Vừa (giống ≥85%)"],[75,"Rộng (giống ≥75%)"]].map(([v,t])=>el("option",{value:String(v),textContent:t,selected:(ed.dupSim||85)===v}))),el("button",{disabled:edRunning,textContent:"Soát lặp toàn bộ",title:"Chỉ chạy khi bấm. So theo nội dung (bỏ dấu, dấu câu, khoảng trắng) và cả khối đoạn bị viết lại, chỉ trong từng chương, từ 40 ký tự.",on:{click:dedupAll}})];
  return[
    el("button",{cls:"p",textContent:dedupCtl.paused?"Soát tiếp":"Tạm dừng soát",on:{click:()=>dedupCtl.paused?dedupResume():dedupPause()}}),
    el("button",{textContent:"Dừng soát",on:{click:dedupStop}})];
}
async function dedupAll(){
  if(edRunning||!ed||!edRows.length)return;
  if(!confirm("Soát lặp toàn bộ truyện? Mỗi chương được soát riêng: câu từ 40 ký tự trở lên lặp lại trong cùng chương sẽ bị xoá, giữ lại lần đầu. Không so sánh với chương khác. Không hoàn tác được, nên xuất EPUB hoặc sao lưu trước."))return;
  edRunning=true;
  dedupCtl={i:0,n:edRows.length,title:"",total:0,chapters:0,paused:false,stop:false,waiter:null,done:false,stopped:false};
  renderEd();
  try{
    for(const r of edRows){
      await dedupGate();
      dedupCtl.i++;dedupCtl.title=r.trTitle||"";
      if(r.accept!==false){
        const cur=bestTxt(r);
        if(cur){
          const th=(ed.dupSim||85)/100,bth=({92:.6,85:.5,75:.4})[ed.dupSim||85]||.5;
          const r1=dedupLocal(cur,40,th),r2=dedupBlocks(r1.text,bth),res={text:r2.text,removed:r1.removed+r2.removed,log:[...r1.log,...r2.log].slice(0,10)};
          if(res.removed>0){
            r.out=res.text;r.edited=true;r.dupAll=(r.dupAll||0)+res.removed;r.dupLog=res.log;
            dedupCtl.total+=res.removed;dedupCtl.chapters++;
            await put("edch",r);
          }
        }
      }
      edSay(`Soát lặp: chương ${dedupCtl.i}/${dedupCtl.n}`);
      renderEd();
      await new Promise(res=>setTimeout(res,0));
    }
    await edSave();
    dedupCtl.done=true;
    edSay(dedupCtl.total?`Soát lặp xong: đã xoá ${dedupCtl.total} câu lặp trong ${dedupCtl.chapters} chương.`:"Soát lặp xong: không có câu lặp từ 40 ký tự trở lên trong cùng chương.");
  }catch(e){
    dedupCtl.done=true;
    if(e.stopped){dedupCtl.stopped=true;edSay(`Đã dừng soát lặp ở chương ${dedupCtl.i}/${dedupCtl.n}. Các chương đã soát được lưu.`)}
    else edSay("Lỗi khi soát lặp: "+e.message,1);
  }
  edRunning=false;renderEd();renderEdLib();
}
function keepRow(){
  const sup=wlSupported();
  return el("div",{},
    el("label",{cls:"chk"},el("input",{type:"checkbox",checked:keepOn(),on:{change:e=>{
      try{localStorage.setItem("dichtruyen:keep",e.target.checked?"1":"0")}catch(x){}
      if(e.target.checked){if(edRunning)lock()}else unlock();
      renderEd();}}})," Giữ màn hình sáng khi biên tập"),
    el("p",{cls:"hint",textContent:sup?(wl?"Đang giữ màn hình sáng.":"Sẽ giữ màn hình sáng khi bắt đầu chạy."):"Trình duyệt này không hỗ trợ giữ màn hình sáng. Hãy tăng thời gian tự khoá màn hình trong Cài đặt và giữ app mở."}));
}
/* ---------- Bìa EPUB: ảnh mẫu + tên sách + tác giả + font tuỳ chọn ---------- */
async function kvGet(k){const r=await tx("kv","readonly",s=>s.get(k));return r?r.v:null}
async function kvSet(k,v){await tx("kv","readwrite",s=>s.put({id:k,v}))}
async function coverFontFamily(){
  try{const buf=await kvGet("coverFont");if(!buf)return"";const ff=new FontFace("CoverFont",buf);await ff.load();document.fonts.add(ff);return"CoverFont,"}catch(e){return""}
}
function fitLines(g,text,fam,maxW,maxLines,start){
  for(let size=start;size>=56;size-=6){
    g.font=`${size}px ${fam}`;const lines=[];let cur="";
    for(const ch of [...text]){if(cur&&g.measureText(cur+ch).width>maxW){lines.push(cur);cur=ch}else cur+=ch}
    if(cur)lines.push(cur);
    if(lines.length<=maxLines)return{lines,size};
  }
  return{lines:[text.slice(0,24)],size:56};
}
async function makeCover(title,author){
  const W=1200,H=1800,c=document.createElement("canvas");c.width=W;c.height=H;const g=c.getContext("2d");
  let img=null;
  try{const r=await fetch("cover-template.jpg",{cache:"no-store"});if(r.ok)img=await createImageBitmap(await r.blob())}catch(e){}
  if(img)g.drawImage(img,0,0,W,H);else{g.fillStyle="#f3eee2";g.fillRect(0,0,W,H)}
  const ff=await coverFontFamily();
  const fam=`${ff}"KaiTi","STKaiti","Kaiti SC","Noto Serif SC",Georgia,serif`;
  g.fillStyle="#1d1d1d";g.textAlign="center";g.textBaseline="middle";
  if(title){
    const f=fitLines(g,title,fam,960,2,150);
    const lh=f.size*1.25,y0=H*0.19-(f.lines.length-1)*lh/2;
    g.font=`${f.size}px ${fam}`;
    f.lines.forEach((ln,i)=>g.fillText(ln,W/2,y0+i*lh));
  }
  if(author){g.font=`64px ${fam}`;g.fillStyle="#444";g.textAlign="right";g.fillText(author,W*0.9,H*0.915)}
  return new Promise(res=>c.toBlob(b=>res(b),"image/jpeg",0.92));
}
async function coverBytes(title,author){try{const b=await makeCover(title,author);return b?new Uint8Array(await b.arrayBuffer()):null}catch(e){return null}}
function authorRow(){
  return el("div",{cls:"row",style:"margin-top:8px"},
    el("div",{},el("label",{textContent:"Tác giả (in trên bìa EPUB)"}),el("input",{value:ed.author||"",on:{change:async e=>{ed.author=e.target.value.trim();await edSave()}}})),
    el("div",{},el("label",{textContent:"Font chữ cho bìa (.ttf/.otf, tuỳ chọn)"}),el("input",{type:"file",accept:".ttf,.otf,.woff",on:{change:async e=>{const f=e.target.files[0];if(!f)return;await kvSet("coverFont",await f.arrayBuffer());edSay("Đã lưu font chữ cho bìa: "+f.name)}}})));
}
