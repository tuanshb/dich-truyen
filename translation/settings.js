/* ---------- Styles UI ---------- */
/* Danh sách văn phong có ô tìm, mỗi dòng có nút xoá. Xoá được cả văn phong có sẵn (khôi phục lại bằng nút riêng). */
const stMatch=(x,q)=>!q||(x.name+"\n"+x.prompt).toLowerCase().normalize("NFC").includes(q);
const stUses=id=>books.filter(b=>b.styleId===id).length+eds.filter(e=>e.styleId===id).length;
function renderStyles(keep){
  const s=$("stSel");s.textContent="";
  styles.forEach(x=>s.append(el("option",{value:x.id,textContent:x.name})));
  if(keep&&styles.some(x=>x.id===keep))s.value=keep;else if(!styles.some(x=>x.id===s.value))s.value=styles[0]?styles[0].id:"";
  paintStList();showStyle();
}
function paintStList(){
  const L=$("stList"),q=$("stFind").value.trim().toLowerCase().normalize("NFC"),cur=$("stSel").value;L.textContent="";
  const list=styles.filter(x=>stMatch(x,q));
  if(!styles.length){L.append(el("p",{cls:"hint",textContent:"Chưa có văn phong nào. Nhập tên và prompt bên dưới rồi bấm \"Lưu thành mới\", hoặc khôi phục văn phong mặc định."}));return}
  if(!list.length){L.append(el("p",{cls:"hint",textContent:"Không có văn phong nào khớp."}));return}
  for(const x of list){
    const n=stUses(x.id);
    L.append(el("div",{cls:"sti"+(x.id===cur?" on":""),role:"option","aria-selected":String(x.id===cur)},
      el("button",{type:"button",cls:"stn",on:{click:()=>{$("stSel").value=x.id;paintStList();showStyle();$("stName").scrollIntoView({block:"nearest",behavior:"smooth"})}}},
        el("b",{textContent:x.name}),el("small",{textContent:(n?`${n} truyện đang dùng · `:"")+String(x.prompt||"").split("\n")[0].slice(0,90)})),
      el("button",{type:"button",cls:"stx",title:"Xoá văn phong này","aria-label":"Xoá văn phong "+x.name,disabled:running,on:{click:()=>delStyle(x.id)}},"✕")));
  }
}
async function delStyle(id){
  const x=styles.find(s=>s.id===id);if(!x)return;const n=stUses(id);
  if(!confirm(`Xoá văn phong "${x.name}"?`+(n?`\n${n} truyện đang dùng văn phong này sẽ chuyển sang văn phong đầu danh sách (hoặc không dùng văn phong nếu không còn văn phong nào).`:"")))return;
  await tx("styles","readwrite",s=>s.delete(id));styles=styles.filter(s=>s.id!==id);
  for(const b of books)if(b.styleId===id){b.styleId=styles[0]?styles[0].id:"";await put("books",b)}
  renderStyles();renderWs();
}
function showStyle(){const x=styles.find(s=>s.id===$("stSel").value);$("stName").value=x?x.name:"";$("stPrompt").value=x?x.prompt:"";$("stSave").disabled=$("stDel").disabled=!x}
$("stSel").onchange=showStyle;
$("stFind").addEventListener("input",paintStList);
$("stReseed").onclick=async()=>{
  const have=new Set(styles.map(s=>s.name));let n=0;
  for(const [nm,p] of SEED)if(!have.has(nm)){const s={id:"s"+Math.random().toString(36).slice(2,9),name:nm,prompt:p};await put("styles",s);styles.push(s);n++}
  renderStyles();renderWs();alert(n?`Đã thêm lại ${n} văn phong mặc định.`:"Các văn phong mặc định vẫn còn đủ.");
};
/* Ô chọn văn phong có tìm nhanh: gõ để lọc, chạm để chọn. Dùng cho truyện đang dịch và dự án biên tập cũ. */
function stylePick(value,onPick,{none,disabled}={}){
  const nameOf=id=>{const s=styles.find(x=>x.id===id);return s?s.name:(none&&!id?none:"")};
  let cur=value,hi=-1,items=[];
  const inp=el("input",{type:"search",cls:"spi",value:nameOf(cur),placeholder:styles.length?"Gõ để tìm văn phong…":"Chưa có văn phong",disabled:!!disabled,autocomplete:"off","aria-label":"Văn phong","aria-autocomplete":"list","data-ctl":"off"});
  const box=el("div",{cls:"spl",role:"listbox",hidden:true});
  const wrap=el("div",{cls:"sp"},inp,box);
  const paint=q=>{
    q=(q||"").trim().toLowerCase().normalize("NFC");box.textContent="";
    items=(none?[{id:"",name:none,prompt:""}]:[]).concat(styles.filter(x=>stMatch(x,q)));
    if(q&&none)items=items.filter(x=>x.id||none.toLowerCase().includes(q));
    if(!items.length){box.append(el("div",{cls:"spe",textContent:"Không có văn phong nào khớp."}));return}
    items.forEach((x,i)=>box.append(el("div",{cls:"spo"+(x.id===cur?" on":"")+(i===hi?" hi":""),role:"option","aria-selected":String(x.id===cur),
      on:{pointerdown:e=>{e.preventDefault();pick(x)}}},el("b",{textContent:x.name}),x.prompt?el("small",{textContent:String(x.prompt).split("\n")[0].slice(0,80)}):"")));
  };
  const open=()=>{hi=-1;paint(inp.value===nameOf(cur)?"":inp.value);box.hidden=false};
  const close=()=>{box.hidden=true;inp.value=nameOf(cur)};
  const pick=x=>{cur=x.id;close();inp.blur();onPick(x.id)};
  inp.addEventListener("focus",()=>{inp.select();open()});
  inp.addEventListener("input",()=>{hi=-1;paint(inp.value);box.hidden=false});
  inp.addEventListener("blur",()=>setTimeout(close,120));
  inp.addEventListener("keydown",e=>{
    if(box.hidden)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();hi=Math.max(0,Math.min(items.length-1,hi+(e.key==="ArrowDown"?1:-1)));paint(inp.value===nameOf(cur)?"":inp.value);box.children[hi]&&box.children[hi].scrollIntoView({block:"nearest"})}
    else if(e.key==="Enter"){e.preventDefault();const x=items[hi>=0?hi:0];if(x)pick(x)}
    else if(e.key==="Escape"){close();inp.blur()}
  });
  return wrap;
}
$("stSave").onclick=async()=>{const x=styles.find(s=>s.id===$("stSel").value);if(!x)return;x.name=$("stName").value.trim()||x.name;x.prompt=$("stPrompt").value;await put("styles",x);renderStyles(x.id);renderWs()};
$("stNew").onclick=async()=>{const x={id:"s"+Date.now(),name:$("stName").value.trim()||"Văn phong mới",prompt:$("stPrompt").value};await put("styles",x);styles.push(x);renderStyles(x.id);renderWs()};
$("stDel").onclick=()=>{const id=$("stSel").value;if(id)delStyle(id)};
/* ---------- Config UI ---------- */
const CF=["memory","contextTokens","windowTokens","prov","model","base","delay","cap","rpm","max","extract","sum","threads","passes","prescan","auto","rand","model2","tmo","rpd","tpm"];
const CHK=["memory","extract","sum","prescan","auto","rand"];
function cfgToUI(){renderKeys();$("mdHint").textContent=cfg.prov==="openrouter"?"OpenRouter: có thể nhập nhiều model cách nhau dấu phẩy, hệ thống thử lần lượt khi model đầu lỗi hoặc hết lượt. Model miễn phí có đuôi :free, xem danh sách tại openrouter.ai/models.":"";CF.forEach(f=>{const e=$(f);if(CHK.includes(f))e.checked=cfg[f];else e.value=cfg[f]});$("baseW").style.display=cfg.prov==="gemini"?"none":"";showUse()}
CF.forEach(f=>$(f).addEventListener("input",()=>{const e=$(f);cfg[f]=CHK.includes(f)?e.checked:(["contextTokens","windowTokens","delay","cap","rpm","max","threads","passes","tmo","rpd","tpm"].includes(f)?(+e.value||0):e.value);saveCfg();showUse();updateBanner();paintStat()}));
$("prov").addEventListener("change",()=>{cfg.prov=$("prov").value;const p=PRESET[cfg.prov];cfg.model=p[1];cfg.base=p[0];cfgToUI();saveCfg();mdRender();mdAuto()});
/* ---------- Danh sách model: lấy từ nhà cung cấp, kiểm tra model nào đang dùng được ----------
   Gemini: liệt kê model (miễn phí), rồi gọi thử 1 lượt rất ngắn cho từng model, xoay vòng qua các key.
   Model báo "limit: 0" (không có hạn mức miễn phí), 404, 400 không hỗ trợ, 403 bị loại khỏi danh sách.
   Nhà cung cấp tương thích OpenAI: chỉ liệt kê (gọi thử sẽ tốn tiền). Ưu tiên Google, rồi DeepSeek. */
const MD_KEY=()=>"dichtruyen:models:"+cfg.prov+":"+(cfg.base.trim()||PRESET[cfg.prov][0]);
const mdGet=()=>{try{return JSON.parse(localStorage.getItem(MD_KEY())||"null")}catch(e){return null}};
const MD_SKIP=/embed|aqa|imagen|veo|tts|image|live|audio|robotics|computer-use|learnlm|lyria|whisper|dall-e|moderation|transcribe|realtime|search-preview|babbage|davinci|codex|sora/i;
function mdRank(id){const x=id.toLowerCase();return /^(models\/)?(gemini|gemma)|^google\//.test(x)?0:/deepseek/.test(x)?1:2}
function mdVer(id){const m=id.match(/(\d+(?:\.\d+)?)/);return m?+m[1]:0}
function mdSort(a,b){return mdRank(a.id)-mdRank(b.id)||(/gemma/i.test(a.id)-/gemma/i.test(b.id))||(b.ok===true)-(a.ok===true)||mdVer(b.id)-mdVer(a.id)||(/preview|exp/i.test(a.id)-/preview|exp/i.test(b.id))||(/lite/i.test(a.id)-/lite/i.test(b.id))||a.id.localeCompare(b.id)}
const MD_GRP=["Google","DeepSeek","Khác"];
function mdRender(){
  const d=mdGet(),sel=$("mdSel"),dl=$("mdDl"),cur=cfg.model.trim();sel.innerHTML="";dl.innerHTML="";
  const list=d&&d.list||[];
  const o0=document.createElement("option");o0.value="";o0.textContent=list.length?"— chọn model ("+list.length+") —":"Chưa có danh sách, bấm Làm mới";sel.appendChild(o0);
  MD_GRP.forEach((g,gi)=>{const it=list.filter(x=>mdRank(x.id)===gi);if(!it.length)return;const og=document.createElement("optgroup");og.label=g;
    it.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.id+(x.note?" · "+x.note:"");og.appendChild(o);const o2=document.createElement("option");o2.value=x.id;dl.appendChild(o2)});sel.appendChild(og)});
  sel.value=list.some(x=>x.id===cur)?cur:"";
  $("mdList").textContent=d?("Cập nhật "+new Date(d.at).toLocaleString("vi-VN")+(d.checked?" · đã gọi thử từng model":" · chỉ liệt kê, chưa gọi thử")+(d.drop?" · đã loại "+d.drop+" model không dùng được":"")+"."):"";
}
$("mdSel").addEventListener("change",()=>{const v=$("mdSel").value;if(!v)return;cfg.model=v;$("model").value=v;saveCfg();showUse();updateBanner();paintStat()});
$("model").addEventListener("input",()=>{const d=mdGet();$("mdSel").value=d&&d.list.some(x=>x.id===cfg.model.trim())?cfg.model.trim():""});
async function mdFetchList(k){
  const sig=AbortSignal.timeout?AbortSignal.timeout(30000):undefined;
  if(cfg.prov==="gemini"){
    let out=[],tok="";
    do{const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000"+(tok?"&pageToken="+encodeURIComponent(tok):""),{signal:sig,headers:{"x-goog-api-key":k}});const j=await r.json().catch(()=>({}));if(!r.ok)throw fail(r,j);
      (j.models||[]).forEach(m=>{const id=(m.name||"").replace(/^models\//,"");if(/^(gemini|gemma)/i.test(id)&&(m.supportedGenerationMethods||[]).includes("generateContent")&&!MD_SKIP.test(id))out.push({id,name:m.displayName||id})});tok=j.nextPageToken||""}while(tok);
    return out;
  }
  const base=(cfg.base.trim()||PRESET[cfg.prov][0]).replace(/\/+$/,"");if(!base)throw new Error("Chưa nhập Base URL.");
  const r=await fetch(base+"/models",{signal:sig,headers:k?{Authorization:"Bearer "+k}:{}});const j=await r.json().catch(()=>({}));if(!r.ok)throw fail(r,j);
  return (j.data||j.models||[]).map(m=>({id:m.id||m.name,free:cfg.prov==="openrouter"&&(/:free$/.test(m.id)||(m.pricing&&+m.pricing.prompt===0&&+m.pricing.completion===0))})).filter(m=>m.id&&!MD_SKIP.test(m.id))
    .map(m=>({id:m.id,note:m.free?"miễn phí":""}));
}
/* Gọi thử 1 lượt rất ngắn. Trả về {keep, ok, note} */
async function mdTry(k,id){
  const sig=AbortSignal.timeout?AbortSignal.timeout(40000):undefined;
  const send=signal=>fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(id)}:generateContent`,{method:"POST",signal,headers:{"Content-Type":"application/json","x-goog-api-key":k},body:JSON.stringify({contents:[{role:"user",parts:[{text:"Hi"}]}],generationConfig:{maxOutputTokens:8}})});
  let r,j;
  try{r=cfg.ops?.enabled?await requireOps().probe(id,sig,send):await send(sig);j=await r.json().catch(()=>({}))}
  catch(e){
    if(e.budget)throw e;
    if(!e.status)return {keep:true,ok:null,note:"không phản hồi"};
    r={status:e.status};j={error:{message:e.message}};
  }
  if(r.ok)return {keep:true,ok:true,note:"dùng được"};
  const msg=String(j&&j.error&&j.error.message||"");
  if(r.status===429){if(/limit:\s*0\b/.test(msg))return {keep:false};return {keep:true,ok:null,note:/quota|PerDay|per day/i.test(msg)&&/limit:\s*\d/.test(msg)?"key thử đã hết lượt":"đang quá tải"}}
  if(r.status>=500)return {keep:true,ok:null,note:"đang quá tải"};
  if(r.status===401)return {keep:true,ok:null,note:"key lỗi"};
  if(r.status===400&&!/not (found|supported)|only supports|does not support|unsupported/i.test(msg))return {keep:true,ok:null,note:"chưa thử được"};
  return {keep:false};
}
let mdBusy=false;
async function mdRefresh(check){
  if(mdBusy)return;const ks=keys();
  if(!ks.length&&cfg.prov!=="openrouter"){$("mdList").textContent="Hãy thêm API key trước khi làm mới danh sách.";return}
  mdBusy=true;const btn=$("mdRef");btn.disabled=true;
  try{
    $("mdList").textContent="Đang lấy danh sách model…";
    let list=null,err=null;for(const k of (ks.length?ks:[""]).slice(0,3)){try{list=await mdFetchList(k);break}catch(e){err=e}}
    if(!list)throw err||new Error("Không lấy được danh sách.");
    let drop=0;
    if(check&&cfg.prov==="gemini"){
      const now=Date.now(),m0=cfg.model.trim(),pool=ks.filter(k=>!(lockedTo(k,m0)>now));const use=pool.length?pool:ks;let i=0,done=0;const res=[];
      const work=async()=>{while(i<list.length){const n=i++,x=list[n];const t=await mdTry(use[n%use.length],x.id);done++;$("mdList").textContent=`Đang gọi thử ${done}/${list.length} model…`;if(t.keep)res[n]={id:x.id,ok:t.ok,note:t.note};else drop++}};
      const outcomes=await Promise.allSettled([work(),work(),work()]);
      const failed=outcomes.find(x=>x.status==="rejected");if(failed)throw failed.reason;
      list=res.filter(Boolean);
    }
    list.sort(mdSort);
    localStorage.setItem(MD_KEY(),JSON.stringify({at:Date.now(),checked:!!(check&&cfg.prov==="gemini"),drop,list}));
    mdRender();logw("i",`Danh sách model ${cfg.prov}: ${list.length} model`+(drop?`, loại ${drop} model không dùng được (không có hạn mức miễn phí hoặc không hỗ trợ)`:"")+".");
  }catch(e){$("mdList").textContent="Không làm mới được: "+(e.message||e)}
  finally{mdBusy=false;btn.disabled=false}
}
$("mdRef").onclick=()=>mdRefresh(true);
/* Lần đầu mở (chưa có danh sách): chỉ liệt kê, không gọi thử để khỏi tốn lượt */
function mdAuto(){if(!mdGet()&&(keys().length||cfg.prov==="openrouter"))mdRefresh(false)}
