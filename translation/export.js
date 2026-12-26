/* ---------- Chọn phạm vi chương khi xuất EPUB / TXT ---------- */
const expDich={all:true,from:1,to:0},expEd={all:true,from:1,to:0};
const expList=(cs=chunks)=>{const all=chapters(cs),multi=all.length>1;return all.filter(x=>!(multi&&x.cs[0].title==="Mở đầu"))};
function clampRange(st,n){
  if(st.all||n<1)return{all:true,from:1,to:Math.max(n,1)};
  let a=Math.round(+st.from)||1,b=Math.round(+st.to)||n;
  a=Math.min(Math.max(1,a),n);b=Math.min(Math.max(1,b),n);
  if(a>b){const t=a;a=b;b=t}
  return{all:false,from:a,to:b};
}
function rangeBox(st,n,titleOf){
  const txt=()=>{const r=clampRange(st,n);return st.all?`Sẽ xuất toàn bộ ${n} chương.`:`Sẽ xuất từ chương ${r.from} (${titleOf(r.from)||"…"}) đến chương ${r.to} (${titleOf(r.to)||"…"}): ${r.to-r.from+1} chương.`};
  const info=el("p",{cls:"hint",textContent:txt()});
  const mkIn=(key,lab)=>el("input",{type:"number",min:"1",max:String(n),value:String(key==="from"?(st.from||1):(st.to||n)),disabled:st.all,"aria-label":lab,on:{input:e=>{st[key]=e.target.value;info.textContent=txt()}}});
  const from=mkIn("from","Từ chương"),to=mkIn("to","Đến chương");
  const sel=el("select",{"aria-label":"Phạm vi chương cần xuất",on:{change:e=>{st.all=e.target.value==="all";if(!st.from)st.from=1;if(!st.to||st.to>n)st.to=n;to.value=String(st.to);from.disabled=to.disabled=st.all;info.textContent=txt()}}},
    el("option",{value:"all",textContent:"Xuất toàn bộ chương",selected:st.all}),el("option",{value:"range",textContent:"Xuất theo khoảng chương",selected:!st.all}));
  return el("div",{style:"margin:8px 0"},el("div",{cls:"row",style:"align-items:flex-end"},el("div",{},el("label",{textContent:"Phạm vi xuất EPUB / TXT"}),sel),el("div",{},el("label",{textContent:"Từ chương"}),from),el("div",{},el("label",{textContent:"Đến chương"}),to)),info);
}
function dichRangeBox(){const L=expList();return rangeBox(expDich,L.length,i=>(L[i-1]||{title:""}).title)}
function edRangeBox(){return rangeBox(expEd,edRows.length,i=>(edRows[i-1]||{}).trTitle||"")}
async function exportEpub(b=book,cs=chunks,rg=null){
  const list=expList(cs),r=rg||{all:true,from:1,to:list.length},sel=list.slice(r.from-1,r.to),ds=sel.filter(x=>x.cs.every(isTr));
  if(!ds.length){say("Không có chương nào dịch xong trong phạm vi đã chọn.",1);return}
  const suf=r.all?"":` (chương ${r.from}-${r.to})`;
  const draft=ds.length<sel.length?` (nháp - ${ds.length} trên ${sel.length} chương)`:"";
  epubFrom(b.title,b.tl,ds.map(c=>({title:c.title,text:postProc(joinCs(c.cs,"tr"),b)})),await coverBytes(b.title,b.author||""),suf+draft);
  say(`Đã xuất EPUB${suf}: ${ds.length}/${sel.length} chương đã dịch xong${ds.length<sel.length?" (chương chưa dịch xong bị bỏ qua)":""}.`);
}
function exportTxt(rg=null){
  const list=expList(),r=rg||{all:true,from:1,to:list.length},sel=list.slice(r.from-1,r.to),ds=sel.filter(x=>x.cs.every(isTr));
  if(!ds.length){say("Không có chương nào dịch xong trong phạm vi đã chọn.",1);return}
  const suf=r.all?"":` (chương ${r.from}-${r.to})`;
  save(new Blob([ds.map(c=>c.title+"\n\n"+postProc(joinCs(c.cs,"tr"))).join("\n\n\n")],{type:"text/plain;charset=utf-8"}),book.title+suf+".txt");
  say(`Đã xuất TXT${suf}: ${ds.length}/${sel.length} chương đã dịch xong${ds.length<sel.length?" (chương chưa dịch xong bị bỏ qua)":""}.`);
}
/* Xuất TXT song ngữ: từng đoạn gốc đi kèm bản dịch, để đối chiếu hoặc gửi người biên tập */
function exportBi(rg=null){
  const list=expList(),r=rg||{all:true,from:1,to:list.length},sel=list.slice(r.from-1,r.to),ds=sel.filter(x=>x.cs.every(isTr));
  if(!ds.length){say("Không có chương nào dịch xong trong phạm vi đã chọn.",1);return}
  const suf=r.all?"":` (chương ${r.from}-${r.to})`;
  const body=ds.map(x=>x.title+"\n\n"+x.cs.map((c,i)=>`── đoạn ${i+1} ──\n[GỐC]\n${c.src.trim()}\n\n[DỊCH]\n${postProc(c.tr).trim()}`).join("\n\n")).join("\n\n\n");
  save(new Blob([body],{type:"text/plain;charset=utf-8"}),book.title+suf+" (song ngữ).txt");
  say(`Đã xuất TXT song ngữ${suf}: ${ds.length}/${sel.length} chương đã dịch xong.`);
}
