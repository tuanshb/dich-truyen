/* ---------- Nhận truyện từ tab Cào truyện ---------- */
window.importChapters=async o=>{
  const id="b"+Date.now(),cs=[];let idx=0;
  (o.chapters||[]).forEach((c,ci)=>{
    let t=String(c.title||"").trim();if(!t||t==="Mở đầu")t=t?"Lời mở đầu":"Chương "+(ci+1);
    splitText((c.lines||[]).join("\n"),cfg.max||3000).forEach(s=>cs.push({id:id+":"+String(idx).padStart(6,"0"),bookId:id,idx:idx++,ch:ci,title:t,src:s,tr:""}));
  });
  if(!cs.length)throw new Error("Không có nội dung để đưa vào.");
  const b={id,title:o.title||"Truyện mới",sl:o.sl||"Tự nhận diện",tl:o.tl||"Tiếng Việt",styleId:styles[0]?styles[0].id:"",gl:"",chars:"",pending:[],updated:Date.now(),done:0,total:cs.length};
  const groups=chapters(cs);
  b.srcType="scrape";b.check={heads:o.chapters.length,used:o.chapters.length,kept:groups.length,empty:o.chapters.length-groups.length,errors:[],seq:seqIssues(groups.map(x=>x.title))};
  await saveBookChunks(b,cs);
  books.push(b);showTab("tr");
  if(running)renderAll();else await openBook(id);
  say(`Đã đưa vào từ tab Cào truyện: ${groups.length} chương, ${cs.length} đoạn.`);
  return{chapters:groups.length,chunks:cs.length};
};
/* ---------- Tab chính ---------- */
function showTab(n){
  const M={tr:["tabTr","mt1"],sc:["tabSc","mt2"],ed:["tabEd","mt3"]};
  for(const k in M){$(M[k][0]).hidden=k!==n;$(M[k][1]).setAttribute("aria-selected",String(k===n))}
  /* Tab Biên tập: mặc định trình soạn thảo mới (bien-tap.html), có nút chuyển về Biên tập AI cũ */
  const oldEd=localStorage.getItem("dichtruyen:edold")==="1";
  $("tabBt").hidden=!(n==="ed"&&!oldEd);if(n==="ed")$("tabEd").hidden=!oldEd;
  if(n==="ed"&&!oldEd&&!$("btFrame").getAttribute("src"))$("btFrame").setAttribute("src","bien-tap.html");
  if(n==="sc"&&!$("scFrame").getAttribute("src"))$("scFrame").setAttribute("src","cao-truyen.html");
  try{localStorage.setItem("dichtruyen:tab",n)}catch(e){}
}
window.bientapFull=on=>{$("tabBt").classList.toggle("full",!!on);document.documentElement.style.overflow=on?"hidden":"";return !!on};
function showOldEd(){showTab("ed")} /* chỉ gọi khi đang ở chế độ Biên tập AI cũ */
$("btOld").onclick=()=>{try{localStorage.setItem("dichtruyen:edold","1")}catch(e){}showTab("ed")};$("btNew").onclick=()=>{try{localStorage.removeItem("dichtruyen:edold")}catch(e){}showTab("ed")};
$("mt1").onclick=()=>showTab("tr");$("mt2").onclick=()=>showTab("sc");$("mt3").onclick=()=>showTab("ed");
try{const t=localStorage.getItem("dichtruyen:tab");if(t==="sc"||t==="ed")showTab(t)}catch(e){}
/* ---------- Cảnh báo toàn cục khi mọi API key đã hết lượt gọi ---------- */
const health={};
let bannerOff="";
const capReached=()=>cfg.cap>0&&usage().n>=cfg.cap;
function noteKey(k,s,ms){
  if(s==="ok"){if(health[k])delete health[k]}else health[k]={s,until:Date.now()+ms};
  updateBanner();
}
function bannerState(){
  const now=Date.now();
  if(capReached())return{show:true,kind:"cap",text:`Đã dùng hết ${cfg.cap} lượt gọi AI hôm nay (giới hạn bạn đặt ở mục Kết nối AI). Dịch và biên tập đã tạm dừng. Hãy tăng giới hạn hoặc quay lại vào ngày mai.`};
  const ks=keys();if(!ks.length)return{show:false};
  const st=ks.map(k=>{const h=health[k];return h&&h.until>now?h.s:"ok"});
  if(!st.every(x=>x==="quota"||x==="bad"))return{show:false};
  if(st.every(x=>x==="bad"))return{show:true,kind:"bad",text:`Tất cả ${ks.length} API key đều không dùng được (không hợp lệ, hết tín dụng hoặc bị từ chối). Hãy kiểm tra lại key hoặc thêm key mới.`};
  const until=Math.max(...ks.map(k=>health[k].until)),t=new Date(until).toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit"});
  return{show:true,kind:"quota",text:`Tất cả ${ks.length} API key đều đã hết lượt gọi (hạn mức bị chặn). Dịch và biên tập đã tạm dừng. App sẽ thử lại sau khoảng ${t}, hoặc bạn có thể thêm key mới, đổi model hay nhà cung cấp.`};
}
function updateBanner(){
  const b=$("keyBanner");if(!b)return;
  const s=bannerState(),sig=s.show?s.kind+":"+s.text:"";
  if(!s.show||bannerOff===sig){b.hidden=true;document.documentElement.style.setProperty("--bh","0px");return}
  $("kbText").textContent=s.text;b.hidden=false;
  document.documentElement.style.setProperty("--bh",(b.offsetHeight||0)+"px");
}
$("kbAdd").onclick=()=>{showTab("tr");const k=$("keyIn"),d=k.closest("details");if(d)d.open=true;k.scrollIntoView({block:"center"});k.focus()};
$("kbRetry").onclick=()=>{for(const k in health)delete health[k];for(const k in cool)delete cool[k];for(const k in kstat)if(kstat[k].s==="day")delete kstat[k];saveStat();paintStat();bannerOff="";updateBanner()};
$("kbX").onclick=()=>{const s=bannerState();bannerOff=s.show?s.kind+":"+s.text:"";updateBanner()};
$("edGl").placeholder=GL_PH;$("edChars").placeholder=CH_PH;
$("edGl").after(docBar(()=>$("edGl"),"gl"));$("edChars").after(docBar(()=>$("edChars"),"chars"));
