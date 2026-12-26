/* ---------- Biên tập ---------- */
let eds=[],ed=null,edRows=[],edRunning=false,edAbort=null,edShow=50,edOpen=new Set();
const edSay=(t,e)=>{const s=$("edStatus");if(s){s.textContent=t;s.className=e?"e":""}else if(t)alert(t)};
const edSave=()=>{ed.updated=Date.now();return put("eds",ed)};
const CNN={零:0,〇:0,一:1,二:2,两:2,兩:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
function cn2num(s){let n=0,c=0;for(const ch of s){if(ch in CNN)c=CNN[ch];else if(ch==="十"){n+=(c||1)*10;c=0}else if(ch==="百"){n+=(c||1)*100;c=0}else if(ch==="千"){n+=(c||1)*1000;c=0}}return n+c}
const ENW={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
function en2num(s){let n=null;for(const w of s.toLowerCase().split(/[\s-]+/).filter(Boolean)){const v=Object.prototype.hasOwnProperty.call(ENW,w)?ENW[w]:undefined;if(v===undefined)break;if(n===null)n=v;else if(n>=20&&n%10===0&&v<10)n+=v;else break}return n}
function chNum(t){
  let m=t.match(/第\s*(\d+)/);if(m)return+m[1];
  m=t.match(/第\s*([零〇一二三四五六七八九十百千两兩]+)/);if(m)return cn2num(m[1]);
  m=t.match(/(?:chương|chapter)\s+(\d+)/i);if(m)return+m[1];
  m=t.match(/chapter\s+((?:[a-z]+[\s-]*){1,2})/i);if(m){const v=en2num(m[1]);if(v!=null)return v}
  m=t.match(/\d+/);return m?+m[0]:null;
}
async function readTxt(f){const b=await f.arrayBuffer();try{return new TextDecoder("utf-8",{fatal:true}).decode(b)}catch(e){return new TextDecoder("gb18030").decode(b)}}
function chaptersOf(text){
  const ls=text.replace(/\r/g,"").replace(/[\u00a0\u3000]/g," ").split("\n").map(x=>x.trim()).filter(Boolean);
  let cur={title:"Phần đầu",lines:[]};const out=[cur];
  for(const l of ls){if(l.length<=120&&CH.test(l)){cur={title:l,lines:[]};out.push(cur)}else cur.lines.push(l)}
  const r=out.filter(c=>c.lines.length).map(c=>({title:c.title,text:c.lines.join("\n")}));
  if(r.length===1&&r[0].title==="Phần đầu")r[0].title="Toàn văn";
  return r;
}
function align(R,T){
  const rn=R.map(c=>chNum(c.title)),tn=T.map(c=>chNum(c.title));
  const ok=a=>{const v=a.filter(x=>x!=null);return v.length>0&&v.length>=a.length-1&&new Set(v).size===v.length};
  if(R.length&&ok(rn)&&ok(tn)){
    const m=new Map();R.forEach((c,i)=>{if(rn[i]!=null)m.set(rn[i],c)});
    const nulls=R.filter((c,i)=>rn[i]==null);
    return T.map((t,i)=>({t,r:tn[i]!=null?(m.get(tn[i])||null):(nulls.shift()||null)}));
  }
  return T.map((t,i)=>({t,r:R[i]||null}));
}
const cleanText=t=>String(t||"").replace(/[\u200b-\u200d\u2060\ufeff]/g,"").split(/\r?\n/).map(s=>s.replace(/[\u00a0\u3000]/g," ").trim()).filter(Boolean).join("\n");
/* Ghép lại bản dịch theo cấu trúc chương của bản gốc. R: các chương gốc [{title,text}], text: toàn bộ file bản dịch */
function splitRange(lines,a,b,weights){
  const k=weights.length,res=[a];
  if(k===1){res.push(b);return res}
  const len=[];for(let i=a;i<b;i++)len.push(lines[i].length+1);
  const tot=len.reduce((x,y)=>x+y,0)||1,W=weights.reduce((x,y)=>x+y,0)||1,room=(b-a)>=k?1:0;
  let cum=0,idx=0,ws=0;
  for(let c=0;c<k-1;c++){
    ws+=weights[c];const target=ws/W*tot;
    while(idx<len.length&&cum+len[idx]/2<target){cum+=len[idx];idx++}
    let pos=a+idx;
    pos=Math.max(pos,res[res.length-1]+room);
    pos=Math.min(pos,b-(k-1-c)*room);
    res.push(pos);
  }
  res.push(b);return res;
}
function rebuildByRaw(R,text){
  const all=text.replace(/\r/g,"").replace(/[\u00a0\u3000\u200b-\u200d\ufeff]/g," ").split("\n").map(x=>x.trim()).filter(Boolean);
  const lines=[],heads=[];
  for(const l of all){if(l.length<=120&&CH.test(l))heads.push({pos:lines.length,title:l,num:chNum(l)});else lines.push(l)}
  const n=R.length,rl=R.map(c=>c.text.length),rn=R.map(c=>chNum(c.title));
  const totR=rl.reduce((a,b)=>a+b,0)||1,cumR=[0];rl.forEach((v,i)=>cumR.push(cumR[i]+v));
  const cumL=[0];lines.forEach(l=>cumL.push(cumL[cumL.length-1]+l.length+1));
  const L=cumL[cumL.length-1]||1;
  const cnt=new Map();rn.forEach(x=>{if(x!=null)cnt.set(x,(cnt.get(x)||0)+1)});
  const idxOf=new Map();rn.forEach((x,i)=>{if(x!=null&&cnt.get(x)===1)idxOf.set(x,i)});
  /* mốc: tiêu đề chương có sẵn trong bản dịch khớp số chương với bản gốc, đúng thứ tự và không lệch quá xa */
  const anchors=[];let lastRi=-1,lastPos=-1;
  for(const h of heads){
    if(h.num==null||!idxOf.has(h.num))continue;
    const ri=idxOf.get(h.num);
    if(ri<=lastRi||h.pos<lastPos)continue;
    if(Math.abs(cumL[h.pos]/L-cumR[ri]/totR)>0.25)continue;
    anchors.push({ri,pos:h.pos,title:h.title});lastRi=ri;lastPos=h.pos;
  }
  const b=new Array(n+1).fill(0),title=new Array(n).fill(null);b[n]=lines.length;
  anchors.forEach(a=>{b[a.ri]=a.pos;title[a.ri]=a.title});
  const fixed=[...new Set([0,...anchors.map(a=>a.ri),n])].sort((x,y)=>x-y);
  for(let j=0;j<fixed.length-1;j++){
    const f=fixed[j],g=fixed[j+1],a0=(f===0&&!anchors.some(a=>a.ri===0))?0:b[f],b0=g===n?lines.length:b[g];
    if(g-f<=1){continue}
    const rs=splitRange(lines,a0,b0,rl.slice(f,g));
    for(let t=1;t<g-f;t++)b[f+t]=rs[t];
  }
  const rho=L/totR,rows=[];let off=0,noTr=0;
  for(let i=0;i<n;i++){
    const s=b[i],e=b[i+1],seg=lines.slice(s,Math.max(s,e));
    const act=seg.reduce((x,l)=>x+l.length+1,0),exp=rl[i]*rho;
    let note="";
    if(!seg.length){noTr++;note="chưa có bản dịch"}
    else if(rl[i]>0&&(act<exp*.6||act>exp*1.6)){off++;note="lệch độ dài so với bản gốc"}
    rows.push({rawTitle:R[i].title,trTitle:title[i]||R[i].title,raw:R[i].text,tr:seg.join("\n"),note});
  }
  return{rows,stats:{anch:anchors.length,split:n-anchors.length,off,noTr}};
}
async function fixAllTitles(){
  if(edRunning||!ed)return;
  const mdl=(ed.model||"").trim()||cfg.model.trim();
  if(!keys().length||!mdl){edSay("Hãy nhập API key và model ở mục Kết nối AI.",1);return}
  const rs=edRows.filter(r=>CJK1.test(r.trTitle||""));
  if(!rs.length){edSay("Không có tên chương nào còn chữ Trung.");return}
  edRunning=true;edAbort=new AbortController();renderEd();
  let fixed=0;
  try{
    for(let i=0;i<rs.length;i+=40){
      const part=rs.slice(i,i+40);
      edSay(`Đang dịch tên chương ${i+1}-${Math.min(i+40,rs.length)}/${rs.length}…`);
      const out=(await repairHan(part.map(r=>r.trTitle).join("\n"),mdl)).split("\n");
      for(let k=0;k<part.length;k++){if(out[k]&&!CJK1.test(out[k])){part[k].trTitle=out[k].trim();fixed++;await put("edch",part[k])}}
    }
    edSay(`Đã dịch ${fixed}/${rs.length} tên chương. Tên nào còn chữ Trung hãy sửa tay trong chương đó.`,fixed<rs.length);
  }catch(e){edSay(e.name==="AbortError"?"Đã dừng.":"Lỗi khi dịch tên chương: "+e.message,1)}
  edRunning=false;renderEd();renderEdLib();
}
/* ---------- Làm sạch: dòng trống, ký tự đánh dấu, từ rác, ghi chú của AI ---------- */
const MARK_LINE=/^[\-*_=~#·•◆◇◈※★☆▪■□●○+\u2500-\u257f\s]{3,}$/;
const TAIL_AD=/^(?:có thể bạn (?:quan tâm|thích)|truyện (?:cùng tác giả|khác của tác giả|đề cử|hay khác)|đề cử|giới thiệu truyện|推荐阅读|相关推荐|新书推荐|作者其他作品|同类推荐|猜你喜欢)/i;
const JUNK_SHORT=[
  /^(?:tác giả|作者)\s*[:：]/i,
  /^(?:dưới đây là|đây là|sau đây là)\s+(?:bản\s+)?dịch\b/i,
  /^(?:bản dịch|translation|here is the translation|here's the translation)\s*[:：]?$/i,
  /^(?:ghi chú|lưu ý|chú thích|note|notes|translator'?s note)\s*[:：]/i,
  /^[\(\[（【](?:ghi chú|lưu ý|chú thích|note|tn|dịch giả)[^\)\]）】]{0,160}[\)\]）】]$/i,
  /(?:https?:\/\/|www\.)\S+/i,
  /\b[a-z0-9-]+\.(?:com|net|org|cc|la|vn|info|xyz)\b/i,
  /(?:本章未完|请记住本站|最新章节|手机用户请|手机阅读|笔趣阁|天才一秒记住|求推荐|求收藏|求月票|求订阅|上一章|下一章|章节目录|加入书签)/,
  /(?:đọc truyện (?:tại|trên)|truyện được (?:đăng|dịch) (?:tại|bởi)|mời (?:các )?bạn (?:đọc|ủng hộ)|cảm ơn (?:các )?bạn đã đọc|nguồn\s*[:：])/i
];
const junkOf=()=>String((ed&&ed.junk)||"").split("\n");
const zeroSt=()=>({blank:0,mark:0,junk:0,heading:0});
function addSt(a,b){for(const k in a)a[k]+=(b&&b[k])||0;return a}
function cleanJunk(text,extra,opts){
  opts=opts||{};const st=zeroSt(),ex=(extra||[]).map(x=>String(x).trim()).filter(Boolean),out=[];
  const t=String(text||"").replace(/\r/g,"").replace(/[\u200b-\u200d\u2060\ufeff\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"")
    .replace(/<\/?(?:text|translation|source)>/gi,"").replace(/^```\w*$/gm,"");
  const arr=t.split("\n");
  for(let ix=0;ix<arr.length;ix++){
    let l=arr[ix].replace(/[\u00a0\u3000]/g," ").trim();
    if(!l){st.blank++;continue}
    if(out.length&&l.length<=80&&TAIL_AD.test(l)){st.junk+=arr.length-ix;break}
    if(/^={3,}\s*[A-Za-z ]+\s*={3,}/.test(l)||MARK_LINE.test(l)){st.mark++;continue}
    l=l.replace(/\*\*(.+?)\*\*/g,"$1").replace(/__(.+?)__/g,"$1").replace(/^#{1,6}\s+/,"").replace(/^\[\d{1,3}\]\s+/,"").trim();
    if(!l){st.mark++;continue}
    if(ex.some(k=>l.includes(k))){st.junk++;continue}
    if(l.length<=150&&JUNK_SHORT.some(re=>re.test(l))){st.junk++;continue}
    if(!opts.keepHeading&&l.length<=80&&CH.test(l)&&!/[.!?…"”»]$/.test(l)){st.heading++;continue}
    out.push(l);
  }
  return{text:out.join("\n"),stats:st};
}
const cleanTitle=t=>String(t||"").replace(/={3,}\s*TITLE\s*={3,}/i,"").replace(/[*_#`]+/g,"").replace(/\s+/g," ").trim();
function cleanRows(rows,junk,opts){
  const st=zeroSt();
  for(const r of rows){
    if(r.segs&&r.segs.length){
      for(const g of r.segs)for(const k of ["raw","tr"]){const c=cleanJunk(g[k],junk,opts);g[k]=c.text;addSt(st,c.stats)}
      r.segs=r.segs.filter(g=>g.raw||g.tr);
      r.raw=r.segs.map(g=>g.raw).filter(Boolean).join("\n");r.tr=r.segs.map(g=>g.tr).filter(Boolean).join("\n");
    }else for(const k of ["raw","tr"]){const c=cleanJunk(r[k],junk,opts);r[k]=c.text;addSt(st,c.stats)}
    r.trTitle=cleanTitle(r.trTitle);r.rawTitle=cleanTitle(r.rawTitle);
  }
  return st;
}
/* Kiểm tra ranh giới chương dựa trên độ dài bản gốc. Nếu hai chương liền nhau lệch ngược chiều (chương này quá dài, chương kia quá ngắn)
   mà tổng vẫn khớp, nghĩa là đoạn dịch bị đặt nhầm chương: gộp rồi chia lại theo tỷ lệ độ dài của bản gốc */
function fixBoundaries(rows){
  const rl=rows.map(r=>r.raw.length),tl=rows.map(r=>r.tr.length);
  const rho=(tl.reduce((a,b)=>a+b,0)||1)/(rl.reduce((a,b)=>a+b,0)||1);
  let fixed=0;
  for(let i=0;i<rows.length-1;i++){
    const a=rows[i],b=rows[i+1];
    if(!rl[i]||!rl[i+1])continue;
    const ra=tl[i]/(rl[i]*rho),rb=tl[i+1]/(rl[i+1]*rho),comb=(tl[i]+tl[i+1])/((rl[i]+rl[i+1])*rho);
    if(((ra>1.5&&rb<0.67)||(ra<0.67&&rb>1.5))&&comb>0.8&&comb<1.25){
      const lines=(a.tr+"\n"+b.tr).split("\n").filter(Boolean),bd=splitRange(lines,0,lines.length,[rl[i],rl[i+1]]);
      a.tr=lines.slice(bd[0],bd[1]).join("\n");b.tr=lines.slice(bd[1],bd[2]).join("\n");
      a.note=b.note="đã chia lại theo bản gốc";a.segs=b.segs=null;tl[i]=a.tr.length;tl[i+1]=b.tr.length;fixed++;i++;
    }
  }
  return fixed;
}
function flagOutliers(rows){
  const rl=rows.map(r=>r.raw.length),tl=rows.map(r=>r.tr.length);
  const rho=(tl.reduce((a,b)=>a+b,0)||1)/(rl.reduce((a,b)=>a+b,0)||1);let off=0;
  rows.forEach((r,i)=>{if(rl[i]&&(tl[i]<rl[i]*rho*.6||tl[i]>rl[i]*rho*1.6)){off++;if(!r.note)r.note="lệch độ dài so với bản gốc"}});
  return off;
}
function cleanLine(){
  const c=ed&&ed.cleanStat;if(!c)return"";
  return (c.blank+c.mark+c.junk+c.heading)?`Đã làm sạch: ${c.blank} dòng trống, ${c.mark} dòng hoặc ký tự đánh dấu, ${c.junk} dòng rác hoặc ghi chú của AI, ${c.heading} dòng tiêu đề lẫn trong nội dung.`:"Đã làm sạch: không có gì cần xoá.";
}
async function cleanAll(){
  if(edRunning||!ed)return;
  if(!confirm("Làm sạch lại toàn bộ bản gốc, bản dịch và bản đã sửa? Sẽ xoá dòng trống, ký tự đánh dấu, ghi chú của AI, từ rác (kể cả các cụm bạn đã nhập). Không hoàn tác được."))return;
  const st=zeroSt();let n=0;
  for(const r of edRows){
    let ch=false;
    {const b0=r.raw+"|"+r.tr;cleanRow(r,st);if(r.raw+"|"+r.tr!==b0)ch=true}
    for(const k of ["out","out1","out2"]){if(!r[k])continue;const c=cleanJunk(r[k],junkOf());if(c.text!==r[k]){r[k]=c.text;ch=true}addSt(st,c.stats)}
    const t=cleanTitle(r.trTitle);if(t!==r.trTitle){r.trTitle=t;ch=true}
    if(ch){n++;await put("edch",r)}
  }
  ed.cleanStat=st;await edSave();renderEd();
  edSay(`Làm sạch xong, ${n} chương có thay đổi. ${cleanLine()}`);
}
const edId=(pid,i)=>pid+":"+String(i).padStart(5,"0");
async function createProject(p,rows,stats){
  p.id="e"+Date.now();p.updated=Date.now();p.n=rows.length;p.done=0;if(stats)p.cleanStat=stats;
  const rs=rows.map((r,i)=>({id:edId(p.id,i),pid:p.id,idx:i,rawTitle:r.rawTitle||"",trTitle:r.trTitle||"",raw:r.raw||"",tr:r.tr||"",out:"",notes:"",status:"",accept:true,note:r.note||"",segs:r.segs||null}));
  await put("eds",p);await tx("edch","readwrite",s=>rs.forEach(v=>s.put(v)));
  eds.push(p);await openEd(p.id);
}
async function openEd(id){
  if(edRunning){edSay("Hãy dừng biên tập hiện tại trước khi chuyển dự án.",1);return}
  expEd.all=true;expEd.from=1;expEd.to=0;ed=eds.find(x=>x.id===id);
  edRows=(await tx("edch","readonly",s=>s.index("pid").getAll(id))).sort((a,b)=>a.idx-b.idx);

  const bad=edRows.filter(r=>["raw","tr","out","out1","out2"].some(k=>r[k]&&/\\n/.test(r[k])));
  if(bad.length){bad.forEach(r=>{for(const k of ["raw","tr","out","out1","out2"])if(r[k])r[k]=fixNl(r[k])});await tx("edch","readwrite",s=>bad.forEach(r=>s.put(r)))}
  edShow=50;edOpen=new Set();renderEdLib();renderEd();
  if(bad.length)edSay(`Đã sửa lỗi ký tự "\\n" dạng chữ ở ${bad.length} chương của dự án này.`);
}
async function deleteEd(p){
  if(edRunning){alert("Hãy dừng biên tập trước khi xoá dự án.");return}
  if(!confirm(`Xoá dự án biên tập "${p.title}"? Không hoàn tác được.`))return;
  const ks=await tx("edch","readonly",s=>s.index("pid").getAllKeys(p.id));
  await tx("edch","readwrite",s=>ks.forEach(k=>s.delete(k)));
  await tx("eds","readwrite",s=>s.delete(p.id));
  eds=eds.filter(x=>x.id!==p.id);if(ed&&ed.id===p.id){ed=null;edRows=[]}
  renderEdLib();renderEd();
}
function renderEdLib(){
  const L=$("edLib");L.textContent="";
  if(!eds.length){L.append(el("p",{cls:"hint",textContent:"Chưa có dự án nào."}));return}
  [...eds].sort((a,b)=>b.updated-a.updated).forEach(p=>L.append(el("div",{cls:"it"},
    el("button",{cls:"bk"+(ed&&ed.id===p.id?" on":""),on:{click:()=>openEd(p.id)}},p.title,el("small",{textContent:(p.done||0)+"/"+(p.n||0)+" chương đã biên tập"})),
    el("button",{cls:"sm d",textContent:"Xoá",on:{click:()=>deleteEd(p)}}))));
}
async function toEditor(b){
  /* Trình biên tập mới: mở bản dịch ở panel 1, bản gốc ở panel 2 */
  if(localStorage.getItem("dichtruyen:edold")!=="1"){
    const cs=(book&&book.id===b.id?chunks:await tx("chunks","readonly",s=>s.index("book").getAll(b.id))).slice().sort((x,y)=>x.idx-y.idx);
    const chs=chapters(cs).filter(c=>c.cs.some(isTr)&&!(c.cs[0].title==="Mở đầu"&&cs.some(x=>x.title!=="Mở đầu")));
    if(!chs.length){alert("Truyện này chưa có đoạn nào đã dịch.");return}
    const keep=book;book=b;let tr;try{tr=chs.map(c=>c.title+"\n\n"+postProc(joinCs(c.cs.filter(isTr),"tr"))).join("\n\n\n")}finally{book=keep}
    const src=chs.map(c=>c.cs[0].title+"\n\n"+joinCs(c.cs,"src")).join("\n\n\n");
    showTab("ed");const fr=$("btFrame");
    const go=()=>fr.contentWindow.bientap.openBook({id:b.id,title:b.title,tr,src,gl:b.gl||""});
    if(fr.contentWindow&&fr.contentWindow.bientap)go();else fr.addEventListener("load",()=>setTimeout(go,50),{once:true});
    return;
  }
  const old=eds.find(x=>x.from===b.id);
  if(old&&confirm("Đã có dự án biên tập từ truyện này. Bấm OK để mở lại dự án đó, Hủy để tạo dự án mới.")){showOldEd();await openEd(old.id);return}
  const cs=(book&&book.id===b.id?chunks:await tx("chunks","readonly",s=>s.index("book").getAll(b.id))).slice().sort((x,y)=>x.idx-y.idx);
  const multi=cs.some(x=>x.title!=="Mở đầu"),m=new Map();
  /* Mỗi đoạn dịch mang sẵn số chương của bản gốc, nên ghép lại đúng chương và theo thứ tự đoạn */
  for(const c of cs){
    if(!isTr(c)||(multi&&c.title==="Mở đầu"))continue;
    if(!m.has(c.ch))m.set(c.ch,{rawTitle:c.title,trTitle:c.title,raw:[],tr:[],segs:[]});
    const g=m.get(c.ch);if(c.titleTr)g.trTitle=c.titleTr;g.raw.push(c);g.tr.push(c);
    g.segs.push(...(c.tr.length>6500?makeSegs(c.src,c.tr,4500):[{raw:c.src,tr:c.tr}]));
  }
  const rows=[...m.values()].map(g=>({rawTitle:g.rawTitle,trTitle:g.trTitle,raw:joinCs(g.raw,"src"),tr:joinCs(g.tr,"tr"),segs:g.segs}));
  if(!rows.length){alert("Truyện này chưa có đoạn nào đã dịch.");return}
  const st=cleanRows(rows,[]),fixed=fixBoundaries(rows),off=flagOutliers(rows);
  showOldEd();
  await createProject({title:b.title+" (biên tập)",sl:b.sl,tl:b.tl,gl:b.gl||"",chars:b.chars||"",styleId:b.styleId||"",extra:"",model:"",junk:"",from:b.id,opts:{spell:true,compare:true,gloss:true,pron:true,notes:true}},rows,st);
  edSay(`Đã chuyển sang biên tập: ${rows.length} chương, ghép đúng chương theo bản gốc. ${cleanLine()}${fixed?` Đã chia lại ranh giới ${fixed} cặp chương theo độ dài bản gốc.`:""}${off?` ${off} chương lệch độ dài cần kiểm tra.`:""}`);
}
function charsFor(t,low){
  t=(t||"").trim();if(t.length<=5000)return t;
  return t.split("\n").filter(x=>x.trim()).filter((l,i)=>i<3||l.split(/[|:：=\t,，、/()（）\-–—]+/).map(x=>x.trim().toLowerCase()).some(x=>x.length>=2&&x.length<=40&&low.includes(x))).join("\n").slice(0,5000);
}
