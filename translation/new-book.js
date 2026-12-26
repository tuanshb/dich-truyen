/* ---------- New book ---------- */
$("nOpen").onclick=()=>$("nFile").click();
async function readSource(file,options){
  if(globalThis.BookInput)return BookInput.open(file,readTxt,options);
  if(/\.epub$/i.test(file.name))throw Error("Chưa tải được bộ đọc EPUB. Vui lòng tải lại trang khi có mạng.");
  return {text:await readTxt(file),warnings:[],format:/\.(md|markdown)$/i.test(file.name)?"md":"txt"};
}
let sourceInfo=null;
function setSource(data){
  sourceInfo=data;
  $("nLayoutBox").hidden=!data?.byFile;
  $("nLayout").value="sections";
}
$("nLayout").onchange=()=>{
  if(!sourceInfo?.byFile)return;
  $("nText").value=$("nLayout").value==="files"?sourceInfo.byFile:sourceInfo.text;
  $("nMode").value="all";
  scanNew();
};
$("nFile").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  const open=$("nOpen"),create=$("nGo"),text=$("nText");
  open.disabled=create.disabled=$("nLayout").disabled=text.readOnly=true;
  try{
    const data=await readSource(file);
    const detected=data.title||(isMarkdown(data.text)?parseMarkdown(data.text).title:"");
    setSource(data);
    if(data.byFile)$("nMode").value="all";
    text.value=data.text;
    if(!$("nTitle").value)$("nTitle").value=detected||file.name.replace(/\.(txt|md|markdown|epub)$/i,"");
    scanNew();
  }catch(err){alert("Không mở được tệp: "+err.message)}
  finally{open.disabled=create.disabled=$("nLayout").disabled=text.readOnly=false}
};
/* Kiểm tra cấu trúc ngay khi nạp file / dán văn bản / đổi mẫu tiêu đề; cho chọn nạp toàn bộ hoặc một khoảng chương */
let nScan=null,nTimer=0;
const nShow=(e,v)=>{e.style.display=v?"":"none"};
function nRange(){
  if(!nScan||nScan.titles.length<2||$("nMode").value!=="range")return null;
  const N=nScan.titles.length,a=+$("nFrom").value,b=+$("nTo").value;
  return Number.isInteger(a)&&Number.isInteger(b)&&a>=1&&b>=a&&b<=N?{from:a,to:b}:false;
}
function nPaint(){
  const N=nScan?nScan.titles.length:0;nShow($("nScope"),N>=2);if(N<2)return;
  const range=$("nMode").value==="range",r=nRange(),t=nScan.titles;nShow($("nRg"),range);
  $("nRInfo").textContent=!range?`Sẽ tạo toàn bộ ${N} ${nScan.format==="epub"?"mục":"chương"} của file, giữ nguyên nội dung.`:r?`Sẽ nạp chương ${r.from}–${r.to} (${r.to-r.from+1}/${N} chương): "${t[r.from-1].slice(0,40)}" → "${t[r.to-1].slice(0,40)}". Số chương tính theo thứ tự tiêu đề nhận diện được, tên chương giữ nguyên như trong file.`:`⚠ Khoảng chương không hợp lệ: cần số nguyên, 1 ≤ từ ≤ đến ≤ ${N}.`;
}
function scanNew(){
  const info=$("nInfo"),text=$("nText").value,rs=$("nRe").value.trim(),prevN=nScan?nScan.titles.length:0;nScan=null;
  if(!text.trim()){nShow(info,false);nPaint();return}
  let re=null;
  if(rs){try{re=new RegExp(rs,"i")}catch(e){info.textContent="⚠ Mẫu tiêu đề chương không hợp lệ: "+e.message;nShow(info,true);nPaint();return}}
  const P=parseChapters(text,re),titles=P.use.filter(c=>c.b.join("").trim().length>0).map(c=>c.t),N=titles.length,empty=P.use.length-N,seq=seqIssues(titles);
  const warnings=[...(sourceInfo?.warnings||[]),...(globalThis.BookInput?.audit(P)||[])];
  nScan={titles,warnings,format:sourceInfo?.format||(P.mode==="md"?"md":"txt")};
  const L=[`Kiểm tra cấu trúc: nhận diện được ${N} chương (${P.heads} tiêu đề${empty?`, ${empty} tiêu đề không có nội dung sẽ bị bỏ`:""}).`];
  if(sourceInfo?.format==="epub"){
    const s=sourceInfo.structure;
    L[0]=`EPUB có ${N} mục chứa văn bản theo thứ tự đọc.${empty?" Có "+empty+" mục trống.":""}`;
    if(s&&!rs){
      const layout=$("nLayout").value;
      nScan.summary=`Tìm thấy ${s.numbered} mục đánh số trong ${s.splitFiles} tệp. `+
        (layout==="files"?`Giữ bố cục theo ${s.files} tệp văn bản.`:`Giữ thêm ${s.other} mục khác. Số thứ tự trong khoảng nạp tính cả các mục này.`);
      L.push(nScan.summary);
    }
  }
  if(!N)L.push("Không có chương chứa văn bản.");
  else if(!P.heads)L.push("⚠ Không thấy tiêu đề chương nào nên toàn bộ văn bản sẽ thành một chương. Có thể nhập mẫu tiêu đề tự đặt (regex).");
  else if(P.mode==="md"&&sourceInfo?.format==="epub")L.push("Mục đầu tiên · "+titles[0].slice(0,60),"Mục cuối cùng · "+titles[N-1].slice(0,60));
  else if(P.mode==="md")L.push(`Đọc theo đánh dấu Markdown${P.parts?`: ${P.parts} phần/quyển (tên phần được ghép vào tiêu đề chương đầu của phần)`:""}.`,"Chương đầu: "+titles[0].slice(0,60),"Chương cuối: "+titles[N-1].slice(0,60));
  else{if(P.mode)L.push(P.mode==="num"?"Không đủ tiêu đề chương thông thường, nên nhận diện theo tiêu đề đánh số kiểu \"1 Tên chương\" xuất hiện đúng thứ tự 1, 2, 3…":"Không thấy tiêu đề thông thường, nên nhận diện theo cách đánh số bằng chữ (Một, Hai, Ba…): các dòng chỉ có số xuất hiện đúng thứ tự.");L.push("Chương đầu: "+titles[0].slice(0,60),"Chương cuối: "+titles[N-1].slice(0,60));if(P.drop)L.push(`Bỏ qua ${P.drop} ký tự trước chương đầu (giới thiệu, mục lục...).`)}
  if(seq.length)L.push("⚠ Lưu ý số chương: "+seq.slice(0,4).join("; "));
  L.push(...warnings.slice(0,6));if(warnings.length>6)L.push("Còn "+(warnings.length-6)+" lưu ý.");
  info.textContent=L.join("\n");nShow(info,true);
  const f=$("nFrom"),t=$("nTo"),a=+f.value,b=+t.value;f.max=t.max=N;
  if(prevN!==N||!(a>=1&&b>=a&&b<=N)){f.value=1;t.value=N}
  nPaint();
}
const nLater=()=>{clearTimeout(nTimer);nTimer=setTimeout(scanNew,400)};
$("nText").addEventListener("input",()=>{setSource(null);nLater()});$("nRe").addEventListener("input",nLater);
$("nMode").addEventListener("change",nPaint);$("nFrom").addEventListener("input",nPaint);$("nTo").addEventListener("input",nPaint);
$("nGo").onclick=async()=>{
  const text=$("nText").value;if(!text.trim()||!$("nTitle").value.trim()){alert("Hãy nhập tên truyện và văn bản.");return}
  const rs=$("nRe").value.trim();let re=null;
  if(rs){try{re=new RegExp(rs,"i")}catch(e){alert("Mẫu tiêu đề chương không hợp lệ: "+e.message);return}}
  scanNew();const rg=nRange();if(rg===false){alert("Khoảng chương không hợp lệ: cần số nguyên, từ chương ≥ 1, đến chương ≥ từ chương và không vượt quá tổng số chương nhận diện được.");return}
  const id="b"+Date.now(),bc=buildChunks(id,text,cfg.max||3000,re,rg),cs=bc.out,inf=bc.info;
  if(!cs.length){alert("Không tìm thấy nội dung nào để dịch. Hãy kiểm tra lại văn bản hoặc mẫu tiêu đề chương.");return}
  inf.inputWarnings=nScan.warnings.slice(0,40);
  if(nScan.format==="epub"){
    inf.epubLayout=$("nLayout").value==="files"?"files":"sections";
    if(nScan.summary)inf.epubSummary=nScan.summary;
  }
  const b={id,title:$("nTitle").value.trim(),sl:$("nSl").value,tl:$("nTl").value,styleId:styles[0]?styles[0].id:"",gl:$("nGl").value.trim(),ownGl:$("nOwn").checked,chars:"",pending:[],updated:Date.now(),done:0,total:cs.length,srcType:nScan.format,re:rs,check:inf};
  try{await saveBookChunks(b,cs)}catch(e){alert("Không lưu được truyện: "+e.message);return}
  books.push(b);setSource(null);$("nText").value="";$("nTitle").value="";$("nGl").value="";$("nOwn").checked=false;$("nMode").value="all";scanNew();await openBook(id);
  const w=[];
  if(inf.errors.length)w.push(`⚠ ${inf.errors.length} chương tách chưa khớp nguyên văn`);
  if(inf.empty)w.push(`${inf.empty} tiêu đề không có nội dung nên bị bỏ qua`);
  if(inf.seq.length)w.push("số chương: "+inf.seq.slice(0,4).join("; "));
  say(`Đã tạo truyện: ${inf.kept} ${inf.epubLayout?"mục":"chương"}${rg?` (chương ${rg.from}–${rg.to} trong ${inf.total} chương của file)`:""}, ${cs.length} đoạn (tìm thấy ${inf.heads} tiêu đề).`+(bc.drop?` Đã bỏ qua ${bc.drop} ký tự trước Chương 1.`:"")+(w.length?" Lưu ý: "+w.join("; ")+".":" Các đoạn khớp văn bản đã trích xuất."));
};
/* ---------- Keys ---------- */
const setKeys=a=>{cfg.key=[...new Set(a)].join(";");const ks=allKeys();for(const o of [cfg.names||{},kstat,cfg.off||{}])for(const k in o)if(!ks.includes(k))delete o[k];saveCfg();saveStat();renderKeys();updateBanner()};
function renderKeys(){
  const L=$("keyList");L.textContent="";const ks=allKeys();
  if(!ks.length){L.append(el("p",{cls:"hint",textContent:"Chưa có key nào."}));return}
  const rows=ks.map((k,i)=>el("tr",{cls:keyOff(k)?"off":""},
    el("td",{},
      el("input",{value:keyName(k),placeholder:"Key "+(i+1),"aria-label":"Tên của key "+(i+1),on:{change:e=>{cfg.names=cfg.names||{};const v=e.target.value.trim();if(v)cfg.names[k]=v;else delete cfg.names[k];saveCfg();logUpd()}}}),
      el("code",{textContent:k.length>10?k.slice(0,4)+"…"+k.slice(-4):"••••"})),
    el("td",{cls:"st","data-ki":String(i)}),
    el("td",{cls:"ka"},
      el("button",{textContent:keyOff(k)?"Bật":"Tắt",title:keyOff(k)?"Dùng lại key này":"Tạm không dùng key này (giữ lại để bật sau)",disabled:checking,on:{click:()=>{cfg.off=cfg.off||{};if(keyOff(k))delete cfg.off[k];else cfg.off[k]=1;saveCfg();renderKeys();updateBanner();logUpd()}}}),
      el("button",{textContent:"Gỡ",disabled:checking,on:{click:()=>{if(confirm(`Gỡ key "${keyName(k)||"…"+k.slice(-4)}"?`))setKeys(allKeys().filter(x=>x!==k))}}}))));
  L.append(el("table",{cls:"kt"},
    el("colgroup",{},el("col",{style:"width:44%"}),el("col",{style:"width:30%"}),el("col",{style:"width:26%"})),
    el("thead",{},el("tr",{},el("th",{textContent:"Tên key"}),el("th",{textContent:"Trạng thái"}),el("th",{}))),
    el("tbody",{},...rows)));
  const bar=el("div",{cls:"row"},el("button",{cls:"p",textContent:checking?"Đang kiểm tra…":"Kiểm tra",disabled:checking,title:"Gọi thử mỗi key một lượt",on:{click:checkKeys}}));
  if(ks.length>1)bar.append(el("button",{textContent:"Gỡ tất cả",disabled:checking,on:{click:()=>{if(confirm("Gỡ toàn bộ key?"))setKeys([])}}}));
  L.append(bar);paintStat();
}
const addKeys=()=>{
  const nw=$("keyIn").value.split(/[;\n]+/).map(x=>x.trim()).filter(Boolean);if(!nw.length)return;
  const nm=$("keyName").value.trim(),names=nm.split(";").map(x=>x.trim());
  cfg.names=cfg.names||{};
  nw.forEach((k,i)=>{const v=names.length>1?names[i]:(nm&&nw.length>1?nm+" "+(i+1):nm);if(v)cfg.names[k]=v});
  setKeys([...allKeys(),...nw]);$("keyIn").value="";$("keyName").value="";
};
$("keyAdd").onclick=addKeys;for(const id of ["keyIn","keyName"])$(id).addEventListener("keydown",e=>{if(e.key==="Enter")addKeys()});
