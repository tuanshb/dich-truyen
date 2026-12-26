/* ---------- AI ---------- */
const sleep=(ms,sig)=>new Promise((ok,no)=>{const t=setTimeout(ok,ms);sig&&sig.addEventListener("abort",()=>{clearTimeout(t);no(new DOMException("x","AbortError"))},{once:true})});
const fail=(r,j)=>{const e=new Error((j&&j.error&&j.error.message)||("Lỗi "+r.status));e.status=r.status;e.ra=+(r.headers&&r.headers.get("retry-after"))||0;try{e.detail=JSON.stringify((j&&j.error)||j).slice(0,4000)}catch(x){}return e};
/* Truyện thường có cảnh bạo lực, tình cảm: hạ bộ lọc xuống mức thấp nhất được phép để không bị chặn oan */
const SAFETY=["HARM_CATEGORY_HARASSMENT","HARM_CATEGORY_HATE_SPEECH","HARM_CATEGORY_SEXUALLY_EXPLICIT","HARM_CATEGORY_DANGEROUS_CONTENT"].map(category=>({category,threshold:"BLOCK_NONE"}));
const BLOCK_FR=/^(?:SAFETY|RECITATION|PROHIBITED_CONTENT|BLOCKLIST|SPII|LANGUAGE|IMAGE_SAFETY)$/;
const blockErr=why=>{const e=new Error("Nội dung bị bộ lọc của nhà cung cấp chặn ("+why+").");e.blocked=String(why);return e};
/* Model từ chối tham số thinking thì nhớ lại và gọi lại không kèm thinking */
const noThink={};
const thinkCfg=m=>noThink[m]?{}:/^gemini-2\.5-flash/.test(m)?{thinkingConfig:{thinkingBudget:0}}:/^gemini-3[\w.-]*flash/.test(m)?{thinkingConfig:{thinkingLevel:"low"}}:{};
/* Trần token đầu ra cho một lượt dịch: đủ rộng cho bản dịch, chặn vòng lặp vô tận tốn token */
const outCap=src=>Math.min(65536,Math.ceil(estTok(src)*(/[\u3400-\u9fff]/.test(src)?2.5:2.2))+3072);
async function callAI(sys,user,sig,k,mdl,meta={}){
  const m=(mdl||cfg.model).trim(),ms=m.split(",").map(x=>x.trim()).filter(Boolean);
  if(cfg.prov==="gemini"){
    const gc=Object.assign({temperature:meta.temp??.4},meta.maxOut?{maxOutputTokens:meta.maxOut}:{},thinkCfg(m));
    const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,{method:"POST",signal:sig,headers:{"Content-Type":"application/json","x-goog-api-key":k},body:JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents:[{role:"user",parts:[{text:user}]}],safetySettings:SAFETY,generationConfig:gc})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){const e=fail(r,j);if(r.status===400&&gc.thinkingConfig&&/thinking/i.test(e.message)){noThink[m]=true;e.retryNow=true}throw e}
    const um=j.usageMetadata;if(um)meta.u={incomplete:um.candidatesTokenCount==null,i:um.promptTokenCount||0,o:(um.candidatesTokenCount||0)+(um.thoughtsTokenCount||0),c:um.cachedContentTokenCount||0};
    const pf=j.promptFeedback||{};if(pf.blockReason)throw blockErr(pf.blockReason);
    const cd=(j.candidates||[])[0]||{},fr=cd.finishReason||"";
    if(BLOCK_FR.test(fr))throw blockErr(fr);
    lastTrunc=meta.trunc=fr==="MAX_TOKENS";
    const p=(cd.content||{}).parts;
    if(!p){if(meta.trunc)return"";const e=new Error("Gemini trả về rỗng"+(fr?" ("+fr+")":"")+".");e.empty=true;throw e}
    return p.filter(x=>!x.thought).map(x=>x.text||"").join("");
  }
  const base=(cfg.base.trim()||PRESET[cfg.prov][0]).replace(/\/+$/,"");if(!base)throw new Error("Chưa nhập Base URL.");
  const r=await fetch(base+"/chat/completions",{method:"POST",signal:sig,headers:{"Content-Type":"application/json",Authorization:"Bearer "+k},body:JSON.stringify({model:cfg.prov==="openrouter"?ms[0]:m,...(cfg.prov==="openrouter"&&ms.length>1?{models:ms}:{}),temperature:meta.temp??.4,...(meta.limited?{max_tokens:meta.maxOut}:{}),messages:[{role:"system",content:sys},{role:"user",content:user}]})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw fail(r,j);if(!j.choices||!j.choices[0])throw new Error((j.error&&j.error.message)||"Nhà cung cấp không trả về nội dung.");if(j.choices[0].finish_reason==="content_filter")throw blockErr("content_filter");lastTrunc=meta.trunc=j.choices[0].finish_reason==="length";const uo=j.usage;if(uo)meta.u={incomplete:uo.completion_tokens==null,i:uo.prompt_tokens||0,o:uo.completion_tokens||0,c:(uo.prompt_tokens_details&&uo.prompt_tokens_details.cached_tokens)||uo.prompt_cache_hit_tokens||0};const mm=j.choices[0].message||{};let ct=mm.content;if(Array.isArray(ct))ct=ct.map(x=>(x&&x.text)||"").join("");return typeof ct==="string"?ct:"";
}
/* allKeys: mọi key đã lưu; keys: chỉ key đang bật (key tạm tắt nằm trong cfg.off, giữ nguyên tên và thống kê) */
const allKeys=()=>[...new Set(cfg.key.split(/[;\n]+/).map(x=>x.trim()).filter(Boolean))];
const keyOff=k=>!!(cfg.off&&cfg.off[k]);
const keys=()=>allKeys().filter(k=>!keyOff(k));
const cool={};let ki=0;const TK={i:0,o:0,c:0};
/* Thời gian chờ do nhà cung cấp báo (RetryInfo của Gemini, "retry in Ns"); không có thì 65 giây */
const rateSub=e=>{const t=String(e.message||"")+" "+String(e.detail||"");return/token/i.test(t)?"token theo phút":/PerMinute|per minute|RequestsPerMinute/i.test(t)?"lượt theo phút":"gọi quá nhanh"};
/* Đọc chi tiết lỗi 429 của Gemini: quotaId cho biết vượt hạn mức nào (phút/ngày, lượt/token), limit 0 = model không có trong gói */
function quotaOf(e){
  const d=String(e.detail||""),t=d+" "+String(e.message||"");
  const ids=[...d.matchAll(/"quotaId"\s*:\s*"([^"]+)"/g)].map(x=>x[1]),idt=ids.join(" ");
  const dm=d.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  const lim0=/"quotaValue"\s*:\s*"0"/.test(d)||/limit:\s*0(?!\d)/.test(t);
  const kind=lim0?"nomodel":/PerDay|Daily/i.test(idt)||(!ids.length&&/per ?day|PerDay|per-day|daily/i.test(t))?"day":/Token/i.test(idt)?"tpm":/PerMinute/i.test(idt)?"rpm":"";
  return{kind,ids,delay:dm?+dm[1]:0};
}
const retryMs=e=>{const q=quotaOf(e);let s=q.delay;if(!s){const t=String(e.detail||e.message||""),m=t.match(/retryDelay\W+(\d+(?:\.\d+)?)s/i)||t.match(/retry in (\d+(?:\.\d+)?)\s*s/i);s=m?+m[1]:0}return s?Math.min(120000,Math.max(3000,Math.ceil(s*1000)+1000+Math.random()*2000)):65000};
/* Đếm lượt gọi thật của từng key với từng model trong ngày (ngày tính theo giờ Thái Bình Dương như Google) */
const ptDay=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles"}).format(Date.now());
let kday={};try{kday=JSON.parse(localStorage.getItem("dichtruyen:kday")||"{}")||{}}catch(e){}
const kdayCur=()=>{const d=ptDay();if(kday.d!==d)kday={d,n:{}};return kday};
const kId=(k,m)=>String(k).slice(-10)+"|"+m;
const kUsed=(k,m)=>kdayCur().n[kId(k,m)]||0;
function kCount(k,m){const c=kdayCur(),id=kId(k,m);c.n[id]=(c.n[id]||0)+1;try{localStorage.setItem("dichtruyen:kday",JSON.stringify(c))}catch(e){}}
const rpdLock=(k,m)=>cfg.rpd>0&&kUsed(k,m)>=cfg.rpd?dayReset():0;
/* ---------- Trạng thái từng key (lưu lại giữa các lần mở) ---------- */
let kstat={};
try{kstat=JSON.parse(localStorage.getItem("dichtruyen:keystat")||"{}")||{}}catch(e){}
const saveStat=()=>{try{localStorage.setItem("dichtruyen:keystat",JSON.stringify(kstat))}catch(e){}};
const ngay=t=>new Date(t).toLocaleDateString("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric"});
const gio=t=>new Date(t).toLocaleString("vi-VN",{hour:"2-digit",minute:"2-digit",day:"2-digit",month:"2-digit",hour12:false});
const keyName=k=>(cfg.names&&cfg.names[k])||"";
/* Thời điểm hạn mức ngày được làm mới: Gemini lúc 0 giờ Thái Bình Dương, nơi khác tạm tính 0 giờ UTC */
function dayReset(){
  const now=Date.now();
  if(cfg.prov!=="gemini")return(Math.floor(now/864e5)+1)*864e5;
  const p={};new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(now).forEach(x=>p[x.type]=+x.value);
  return now+(86400-(p.hour*3600+p.minute*60+p.second))*1000;
}
/* Hạn mức ngày tính riêng theo từng model, nên đổi model thì key được thử lại */
const dayLock=(k,m)=>{const t=kstat[k];return t&&t.s==="day"&&t.prov===cfg.prov&&t.model===m&&t.until>Date.now()?t.until:0};
const lockedTo=(k,m)=>Math.max(cool[k]||0,cool[kId(k,m)]||0,dayLock(k,m),rpdLock(k,m));
function setStat(k,s,m,x){kstat[k]=Object.assign({s,at:Date.now(),prov:cfg.prov,model:m},x);saveStat();paintStat()}
/* Phân loại lỗi của một lượt gọi */
function errKind(e){
  const t=String(e.message||"")+" "+String(e.detail||"");
  if([401,402,403].includes(e.status)||(e.status===400&&/API[ _]?key[ _]?(not valid|invalid|expired)|API_KEY_INVALID|API key expired/i.test(t)))return"bad";
  if(e.status===429){
    if(/insufficient_quota|insufficient balance/i.test(t))return"bad";
    const q=quotaOf(e);if(q.kind==="day"||q.kind==="nomodel")return"day";
    return"rate";
  }
  return"other";
}
function noteErr(k,e,m){
  const kind=errKind(e),why=String(e.message||e).replace(/\s+/g," ").slice(0,200);
  if(kind==="day")setStat(k,"day",m,{until:dayReset(),why:(quotaOf(e).kind==="nomodel"?"Model không có trong gói của key này (limit 0). ":"")+why});
  else if(kind==="rate")setStat(k,"rate",m,{until:Date.now()+retryMs(e),why,sub:rateSub(e)});
  else setStat(k,kind,m,{why:(e.status?"HTTP "+e.status+": ":"")+why,code:e.status||0});
  return kind;
}
function statView(k){
  const t=kstat[k],now=Date.now(),m=cfg.model.trim();
  if(!t||t.prov!==cfg.prov)return{c:"",t:"Chưa kiểm tra"};
  const other=t.model!==m?` (${t.model})`:"";
  if(t.s==="ok")return{c:"ok",t:"✓ Thành công"+other};
  if(t.s==="bad")return{c:"er",t:"✕ Bị từ chối"};
  if(t.s==="day")return t.until>now?{c:"er",t:`Hết lượt ngày ${ngay(t.at)}${other}`,tip:"Làm mới khoảng "+gio(t.until)}:{c:"",t:`Hết lượt ngày ${ngay(t.at)}${other} · đã qua giờ làm mới`};
  if(t.s==="rate")return t.until>now?{c:"er",t:"Tạm khoá "+(t.sub||"gọi quá nhanh")+" · mở lại lúc "+gio(t.until)+other}:{c:"",t:"Hết tạm khoá, chưa gọi lại"};
  return{c:"wr",t:t.code===404?"Lỗi: không thấy model":t.code>=500?"Máy chủ lỗi, chưa rõ":t.code?"Lỗi HTTP "+t.code:"Lỗi mạng, chưa rõ"};
}
function paintStat(){
  const ks=allKeys();
  document.querySelectorAll("#keyList [data-ki]").forEach(td=>{
    const k=ks[+td.getAttribute("data-ki")];if(!k)return;
    if(keyOff(k)){td.className="st";td.textContent="Đã tạm tắt";td.title="Không dùng key này khi dịch cho tới khi bật lại";return}
    const v=statView(k);td.className="st "+v.c;td.textContent=v.t;td.title=v.tip||(kstat[k]&&kstat[k].why)||"";
  });
}
/* Gọi thử một lượt ngắn bằng model đang chọn. Không dùng callAI để không ảnh hưởng lượt dịch đang chạy */
async function probe(k,m){
  const sig=AbortSignal.timeout?AbortSignal.timeout(30000):undefined;let r;
  /* Gemini: đọc thông tin model, xác nhận key hợp lệ và model tồn tại mà không tốn lượt gọi trong ngày */
  if(cfg.prov==="gemini")r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m.split(",")[0].trim())}`,{signal:sig,headers:{"x-goog-api-key":k}});
  else{
    const base=(cfg.base.trim()||PRESET[cfg.prov][0]).replace(/\/+$/,"");if(!base)throw new Error("Chưa nhập Base URL.");
    const name=m.split(",")[0].trim();
    const send=signal=>fetch(base+"/chat/completions",{method:"POST",signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+k},body:JSON.stringify({model:name,...(cfg.ops?.enabled?{max_tokens:8}:{}),messages:[{role:"user",content:"OK"}]})});
    r=cfg.ops?.enabled?await requireOps().probe(name,sig,send):await send(sig);
  }
  const j=await r.json().catch(()=>({}));if(!r.ok)throw fail(r,j);
}
let checking=false;
async function checkKeys(){
  const ks=keys(),m=cfg.model.trim();
  if(checking||!ks.length)return;
  if(!m){$("keyMsg").textContent="Hãy nhập model trước khi kiểm tra.";return}
  checking=true;renderKeys();
  let ok=0;
  for(let i=0;i<ks.length;i++){
    const k=ks[i];$("keyMsg").textContent=`Đang kiểm tra key ${i+1}/${ks.length}…`;
    try{await probe(k,m);ok++;delete cool[k];setStat(k,"ok",m);noteKey(k,"ok",0)}
    catch(e){
      if(e.budget){checking=false;renderKeys();$("keyMsg").textContent=e.message;return}
      const kind=noteErr(k,e,m);
      if(kind==="day"){const u=kstat[k].until;cool[k]=u;noteKey(k,"quota",u-Date.now())}
      else if(kind==="rate"){cool[kId(k,m)]=kstat[k].until;noteKey(k,"rate",65000)}
      else if(kind==="bad"){cool[k]=Date.now()+864e5;noteKey(k,"bad",864e5)}
    }
  }
  checking=false;renderKeys();
  $("keyMsg").textContent=`Đã kiểm tra ${ks.length} key với ${m}: ${ok} hợp lệ, ${ks.length-ok} chưa dùng được.`+(cfg.prov==="gemini"?" Kiểm tra này không tốn lượt gọi, nhưng không cho biết key còn lượt trong ngày hay không.":"");
}
/* Số lệnh đang chạy trên mỗi key. Một key được chạy song song vài lệnh nếu hạn mức phút cho phép:
   số lệnh = lượt/phút × thời gian trung bình một lệnh / 60 giây (tối đa 3). Chưa biết hạn mức thì 1 lệnh */
const busyN={},lat={};
const kConc=(k,m)=>{const r=rpmLim(k,m),L=lat[m]||30000;return r?Math.max(1,Math.min(3,Math.floor(r*L/60000))):1};
const isBusy=(k,m)=>(busyN[k]||0)>=kConc(k,m);
/* Chọn key rảnh và không bị khoá; ưu tiên key không nằm trong danh sách avoid */
/* Chọn key rảnh, không bị khoá: ưu tiên key ít lượt nhất hôm nay với model này, rồi key nghỉ lâu nhất, để chia đều hạn mức ngày */
const lastUse={};
function pickKey(m,avoid){
  const now=Date.now(),ok=keys().filter(k=>!isBusy(k,m)&&lockedTo(k,m)<=now);
  const pool=avoid&&ok.some(k=>!avoid.has(k))?ok.filter(k=>!avoid.has(k)):ok;
  pool.sort((a,b)=>kUsed(a,m)-kUsed(b,m)||(lastUse[kId(a,m)]||0)-(lastUse[kId(b,m)]||0));
  const k=pool[0]||null;if(k)lastUse[kId(k,m)]=now;return k;
}
/* ---------- Nhật ký dịch: ghi lại từng lượt gọi, key đang dùng, lỗi, thử lại ---------- */
const LOG=[],LS={calls:0,ok:0,err:0,retry:0};
const keyTag=k=>"key "+(keys().indexOf(k)+1)+"/"+keys().length;
const fmtS=s=>s>=7200?Math.round(s/3600)+" giờ":s>=120?Math.round(s/60)+" phút":s+" giây";
function keysLine(){const now=Date.now();const m=cfg.model.trim();return keys().map((k,i)=>"#"+(i+1)+" ("+kUsed(k,m)+(cfg.rpd>0?"/"+cfg.rpd:"")+" lượt hôm nay"+(rpmLim(k,m)?", "+rpmLim(k,m)+" lượt/phút":"")+") "+(lockedTo(k,m)>now?"🔒 khoá "+fmtS(Math.ceil((lockedTo(k,m)-now)/1000)):"✓ sẵn sàng")).join("  ·  ")||"Chưa có API key"}
function logRow(r){const d=document.createElement("div");d.className="lr "+r.kind;const t=document.createElement("span");t.className="lt";t.textContent=r.t;d.append(t,r.msg);return d}
function logUpd(){const s=$("logStat");if(s)s.textContent=`Gọi ${LS.calls} · thành công ${LS.ok} · lỗi ${LS.err} · thử lại ${LS.retry}${TK.i+TK.o?` · token vào ${TK.i} (cache ${TK.c}) · ra ${TK.o}`:""}`;const k=$("logKeys");if(k)k.textContent=keysLine()}
function logw(kind,msg){ // kind: i = thông tin, ok = thành công, wr = cảnh báo/thử lại, er = lỗi
  if(typeof allKeys==="function")for(const k of allKeys())if(k)msg=String(msg).replaceAll(k,"[đã ẩn]");
  msg=String(msg).replace(/(?:Bearer\s+|[?&]key=|sk-|AIza)[^\s"'&]+/gi,"[đã ẩn]");
  const r={t:new Date().toLocaleTimeString("vi-VN",{hour12:false}),kind,msg};LOG.push(r);if(LOG.length>400)LOG.shift();
  const b=$("logBox");if(b){const stick=b.scrollHeight-b.scrollTop-b.clientHeight<48;b.append(logRow(r));while(b.childNodes.length>400)b.firstChild.remove();if(stick)b.scrollTop=b.scrollHeight}
  logUpd();
}
function logPanel(){
  const d=document.createElement("details");d.className="logd";d.open=true;
  const sm=document.createElement("summary");sm.append("Nhật ký dịch ",el("span",{id:"logStat"}));
  const bx=el("div",{id:"logBox",role:"log"});LOG.forEach(r=>bx.append(logRow(r)));
  const row=el("div",{cls:"row",style:"margin-top:8px"},
    el("button",{textContent:"Xoá nhật ký",on:{click:()=>{LOG.length=0;bx.textContent="";logUpd()}}}),
    el("button",{textContent:"Sao chép nhật ký",on:{click:async e=>{const tx=LOG.map(r=>r.t+" ["+r.kind+"] "+r.msg).join("\n"),b=e.target;
      try{await navigator.clipboard.writeText(tx);b.textContent="Đã sao chép";setTimeout(()=>b.textContent="Sao chép nhật ký",1500)}catch(x){alert(tx.slice(-3000))}}}}));
  d.append(sm,el("div",{id:"logKeys"}),bx,row);setTimeout(()=>{bx.scrollTop=bx.scrollHeight;logUpd()},0);return d;
}
/* Cửa sổ trượt 60 giây cho từng key: đủ hạn mức thì chờ, không đợi server trả 429 rồi mới khoá */
const rpmLog={},rpmAuto={},tpmLog={},tpmAuto={};
/* Giới hạn tính cho từng cặp key × model (mỗi key là một project riêng) */
const rpmLim=(k,m)=>{const b=Math.round(cfg.rpm)||0,x=rpmAuto[kId(k,m)];return x?(b?Math.min(b,x.v):x.v):b};
const tpmLim=(k,m)=>{const b=Math.round(cfg.tpm)||0,x=tpmAuto[kId(k,m)];return x?(b?Math.min(b,x.v):x.v):b};
const tpmUsed=(a,now)=>{while(a.length&&now-a[0][0]>=60000)a.shift();return a.reduce((n,x)=>n+x[1],0)};
/* Chờ đến khi cả lượt/phút và token/phút đều còn chỗ, tính đúng thời điểm có chỗ thay vì thử rồi nhận 429 */
async function rpmGate(k,sig,m,tok){
  const id=kId(k,m),a=rpmLog[id]||(rpmLog[id]=[]),t=tpmLog[id]||(tpmLog[id]=[]);
  for(;;){
    const now=Date.now(),lim=rpmLim(k,m),tl=tpmLim(k,m);while(a.length&&now-a[0]>=60000)a.shift();
    let w=0;
    if(lim>0&&a.length>=lim)w=a[0]+60050-now;
    if(tl>0&&t.length&&tpmUsed(t,now)+(tok||0)>tl)w=Math.max(w,t[0][0]+60050-now);
    if(w<=0)break;
    await sleep(w,sig);
  }
  const now=Date.now();a.push(now);t.push([now,tok||0]);return t[t.length-1];
}
/* AIMD như TCP: gặp 429 theo phút thì giảm một nửa, 20 lượt thành công liền thì nới thêm 1 */
function learnRpm(k,m){
  const id=kId(k,m),now=Date.now(),n=(rpmLog[id]||[]).filter(t=>now-t<60000).length,cur=rpmLim(k,m)||n||2,v=Math.max(1,Math.floor(Math.min(cur,Math.max(n,1))/2));
  rpmAuto[id]={v,ok:0};logw("wr",`Gặp giới hạn lượt/phút → ${keyTag(k)} tạm còn ${v} lượt/phút với ${m}.`);
}
function learnTpm(k,m){
  const id=kId(k,m),used=tpmUsed(tpmLog[id]||[],Date.now()),v=Math.max(8000,Math.floor((used||tpmLim(k,m)||250000)*.6));
  tpmAuto[id]={v,ok:0};logw("wr",`Gặp giới hạn token/phút → ${keyTag(k)} tạm còn ${v} token/phút với ${m}.`);
}
function rateOk(k,m){
  const id=kId(k,m);
  for(const [box,cap,step] of [[rpmAuto,30,1],[tpmAuto,4e6,10000]]){const x=box[id];if(x&&++x.ok>=20){x.ok=0;x.v+=step;const b=box===rpmAuto?Math.round(cfg.rpm)||0:Math.round(cfg.tpm)||0;if((b&&x.v>=b)||x.v>=cap)delete box[id]}}
}
/* Tình trạng quá tải dùng chung cho mọi luồng: nghỉ chung, giảm luồng, chuyển model dự phòng */
const OV={n:0,until:0,fb:0,fbUntil:0,thr:0,okc:0,lg:0,sl:0,pm:0,pn:0,pb:0};
/* Thăm dò khi nhiều key cùng báo 429 chung: chỉ một lượt gọi thử, nghỉ tăng dần, không bắn hàng loạt key và không đổi model */
const PROBE_W=[30,60,120,300,300,600,600];
const fbList=()=>(cfg.model2||"").split(",").map(x=>x.trim()).filter(Boolean);
function pickModel(mdl){
  const prim=(mdl||cfg.model).trim(),fb=fbList();
  if(mdl&&mdl.trim()!==cfg.model.trim())return prim;
  if(OV.fb&&Date.now()<OV.fbUntil&&fb[OV.fb-1])return fb[OV.fb-1];
  OV.fb=0;return prim;
}
/* 429 chung (không có quotaId, kiểu "Resource has been exhausted"): thường do model đang quá tải phía Google, không phải key hết lượt */
let G429=[];
function ovFail(e,a,force){
  const now=Date.now(),fb=fbList();OV.n++;OV.okc=0;
  if(force&&fb.length&&!OV.fb){OV.fb=1;OV.fbUntil=now+600000;logw("wr",`Model đang quá tải → chuyển sang model dự phòng ${fb[0]} trong 10 phút.`)}
  let w=Math.min(90000,10000*2**Math.min(a,3))*(.75+Math.random()*.5);
  if(e&&e.ra>0)w=Math.max(w,Math.min(120000,e.ra*1000));
  OV.until=Math.max(OV.until,now+w);
  if(OV.n%3===0){
    OV.thr=Math.max(1,Math.floor((OV.thr||Math.round(cfg.threads)||1)/2));
    if(fb.length&&OV.fb<fb.length){OV.fb++;OV.fbUntil=now+600000;logw("wr",`Lỗi liên tiếp ${OV.n} lần → chuyển sang model dự phòng ${fb[OV.fb-1]} trong 10 phút.`)}
    logw("wr",`Giảm số luồng dịch song song còn ${OV.thr} cho đến khi máy chủ ổn định.`);
  }
  return w;
}
function ovOk(){OV.n=0;if(OV.thr&&++OV.okc>=3){OV.okc=0;OV.thr++;if(OV.thr>=(Math.round(cfg.threads)||1))OV.thr=0}}
function requireOps(){
  if(!globalThis.ApiOpsUI)throw Object.assign(Error("Chưa tải được kiểm soát ngân sách. Hãy tải lại trang."),{budget:true});
  return ApiOpsUI;
}
async function ask(sys,user,sg,mdl,opt={}){
  if(!cfg.ops?.enabled)return askLoop(sys,user,sg,mdl,opt);
  return requireOps().dispatch(sys,user,sg||abort.signal,mdl,opt,policy=>askLoop(sys,user,sg,mdl,opt,policy));
}
async function askLoop(sys,user,sg,mdl,opt,policy){
  const meta=opt.meta||{};
  const sig=sg||abort.signal,ks=keys(),tmo=policy?policy.p.timeout*1000:cfg.tmo===0?0:(+cfg.tmo||100)*1000;let tries=0,n429=0,ovT=0,ovC=0,keep=null;
  while(tries++<ks.length*3+4){
    if(sig.aborted)throw new DOMException("x","AbortError");
    if(policy&&policy.attempts>=policy.p.attempts)throw ApiOps.stop("Đã hết số lần gửi cho yêu cầu này.");
    if(!policy&&opt.review&&!capLeft())throw {cap:true};
    const w0=OV.until-Date.now();
    if(w0>500){if(OV.lg!==OV.until){OV.lg=OV.until;logw("wr","Máy chủ quá tải → mọi luồng nghỉ chung "+fmtS(Math.ceil(w0/1000))+" rồi thử lại…")}await sleep(w0,sig)}
    let mine=false;
    if(OV.pm){if(OV.pb){tries--;await sleep(1000,sig);continue}OV.pb=1;mine=true}
    const m=policy?policy.picked():pickModel(mdl);
    const k=(keep&&!isBusy(keep,m)&&lockedTo(keep,m)<=Date.now())?keep:pickKey(m,opt.avoid);
    if(!k){
      if(mine)OV.pb=0;
      const w=Math.min(...ks.map(x=>lockedTo(x,m)))-Date.now();
      if(w>120000){
        ks.forEach(x=>{const h=health[x];if(!h||h.until<Date.now())noteKey(x,"quota",lockedTo(x,m)-Date.now())});
        logw("er","Mọi key đều đang bị khoá (còn khoảng "+fmtS(Math.ceil(w/1000))+") → dừng, tiến độ đã lưu.");
        const er=new Error("Mọi key đều đang bị khoá hoặc đã hết lượt.");er.quota=true;throw er;
      }
      if(w<=0){tries--;await sleep(300,sig);continue}   // key còn lại đang bận ở luồng khác
      logw("wr","Mọi key đang tạm khoá → chờ "+fmtS(Math.max(1,Math.ceil(w/1000)))+" rồi thử lại…");
      await sleep(Math.max(1000,w),sig);continue;
    }
    LS.calls++;if(tries>1)LS.retry++;
    logw("i",`Đang gọi ${cfg.prov}/${m} bằng ${keyTag(k)} · lượt gọi ${policy?policy.attempts+1:tries}…`);
    let t0=performance.now();busyN[k]=(busyN[k]||0)+1;opt.key=k;
    const tokE=estTok(sys)+estTok(user);let tslot=null;
    try{tslot=await rpmGate(k,sig,m,tokE);
      const send=ts=>{
        t0=performance.now();meta.u=null;bump();kCount(k,m);
        return callAI(sys,user,ts,k,m,meta);
      };
      const out=policy?await policy.send(m,send):await send(tmo&&AbortSignal.timeout&&AbortSignal.any?AbortSignal.any([sig,AbortSignal.timeout(tmo)]):sig);
      if(mine){OV.pm=0;OV.pn=0;OV.thr=1;OV.okc=0;logw("ok","Thăm dò thành công → dịch tiếp, tăng dần số luồng.")}if(meta.u){TK.i+=meta.u.i;TK.o+=meta.u.o;TK.c+=meta.u.c;if(tslot&&meta.u.i)tslot[1]=meta.u.i}{const d=performance.now()-t0;lat[m]=lat[m]?lat[m]*.8+d*.2:d}noteKey(k,"ok",0);setStat(k,"ok",m);LS.ok++;ovOk();rateOk(k,m);
      logw("ok",`Thành công · ${keyTag(k)} · ${((performance.now()-t0)/1000).toFixed(1)} giây · ${out.length} ký tự${meta.trunc?" · bị cắt do hết độ dài (sẽ chia nhỏ đoạn)":""}`);return out}
    catch(e){
      if(e.budget)throw e;
      if(sig.aborted||e.name==="AbortError"){if(Date.now()-OV.sl>2000){OV.sl=Date.now();logw("wr","Đã dừng theo yêu cầu.")}throw e}
      LS.err++;const to=e.name==="TimeoutError";
      if(e.retryNow){logw("wr",`Model ${m} không nhận tham số thinking → gọi lại không kèm thinking.`);keep=k;tries--;continue}
      logw("er",`Thất bại · ${keyTag(k)} · ${e.status?"HTTP "+e.status:e.blocked?"bộ lọc nội dung":e.empty?"phản hồi rỗng":(to?"quá thời gian chờ "+Math.round(tmo/1000)+" giây":"lỗi mạng hoặc phản hồi")}: ${policy?"Đã ẩn chi tiết phản hồi.":String(e.message||e).replace(/\s+/g," ").slice(0,220)}`);
      // Bị bộ lọc chặn hoặc trả về rỗng: lỗi của riêng đoạn này, để translateChunk xử lý, không dừng cả lượt dịch
      if(e.blocked||e.empty){logw("wr",e.blocked?`Bộ lọc chặn đoạn này (${e.blocked}).`:"Model trả về rỗng.");throw e}
      // Lỗi tạm thời theo máy chủ/model (5xx, hết giờ, mất mạng): đổi key không giúp, nên giữ key, chờ tăng dần và nghỉ chung
      if(e.status>=500||e.status===408||to||(!e.status&&e instanceof TypeError)){
        if(e.status>=500)OV.e5=Date.now();
        keep=k;const w=ovFail(e,ovT);tries--;
        if(++ovT>=8){
          if(++ovC>3){logw("er","Máy chủ quá tải kéo dài → dừng, tiến độ đã lưu.");const er=new Error("Máy chủ quá tải kéo dài.");throw er}
          OV.until=Math.max(OV.until,Date.now()+300000);ovT=0;logw("wr","Máy chủ vẫn quá tải → nghỉ 5 phút rồi tự dịch tiếp ("+ovC+"/3).");
        }else logw("wr","Lỗi máy chủ/mạng → chờ "+fmtS(Math.round(w/1000))+" (tăng dần) rồi thử lại, giữ nguyên key.");
        continue;
      }
      keep=null;
      const kind=noteErr(k,e,m);
      if(kind==="bad"){cool[k]=Date.now()+864e5;noteKey(k,"bad",864e5);
        if(ks.length>1){logw("wr","Key bị từ chối → khoá 24 giờ, chuyển sang key khác.");continue}
        logw("er","Chỉ có một key và bị từ chối → dừng.");throw e}
      if(kind==="day"){const u=kstat[k].until;noteKey(k,"quota",u-Date.now());
        logw("wr",`Key đã hết lượt ngày ${ngay(Date.now())} → bỏ qua đến ${gio(u)}.`);
        if(ks.every(x=>lockedTo(x,m)>Date.now()+120000)){e.quota=true;logw("er","Không còn key nào dùng được → dừng, tiến độ đã lưu.");throw e}
        tries--;continue}
      /* 429 theo phút: chỉ tạm nghỉ key này đúng thời gian máy chủ báo. Không bao giờ coi là hết lượt ngày */
      if(e.status===429&&!quotaOf(e).kind&&!quotaOf(e).delay&&!/per ?minute|PerMinute|token/i.test(String(e.message||""))){
        /* Không biết hạn mức nào: chỉ nghỉ key này ngắn, không hạ số lượt/phút. Nhiều key khác nhau cùng gặp trong 20 giây = model quá tải */
        const now=Date.now();G429=G429.filter(x=>now-x[0]<20000&&x[2]===m);G429.push([now,k,m]);
        const nk=new Set(G429.map(x=>x[1])).size,need=now-(OV.e5||0)<60000?2:3;
        cool[kId(k,m)]=now+15000+Math.random()*10000;noteKey(k,"rate",20000);tries--;
        if(mine){
          const w=PROBE_W[Math.min(OV.pn,PROBE_W.length-1)]*1000*(.9+Math.random()*.2);OV.pn++;
          if(OV.pn>PROBE_W.length){OV.pm=0;OV.pn=0;logw("er","Google vẫn báo 429 cho mọi key sau khoảng 35 phút thăm dò → dừng, tiến độ đã lưu. Thử đổi mạng (Wi-Fi ↔ 4G) rồi bấm Dịch tiếp.");const er=new Error("Google liên tục báo 429 cho mọi key.");er.quota=true;throw er}
          OV.until=Math.max(OV.until,Date.now()+w);logw("wr",`Lượt thăm dò ${OV.pn} vẫn bị 429 → nghỉ ${fmtS(Math.round(w/1000))} rồi thử một lượt nữa.`);continue}
        if(nk>=need&&!OV.pm){G429=[];OV.pm=1;OV.pn=0;OV.thr=1;OV.until=Math.max(OV.until,Date.now()+PROBE_W[0]*1000);
          logw("wr",`${nk} key khác nhau cùng báo 429 chung → Google đang chặn chung (không phải key hết lượt). Chuyển sang thăm dò: nghỉ ${PROBE_W[0]} giây rồi chỉ gửi một lượt thử, không đổi model.`);
          continue}
        if(++n429>=Math.max(40,ks.length*8)){logw("er",`Gặp 429 ${n429} lần liên tiếp → tạm dừng. Bấm Dịch tiếp để chạy lại.`);throw new Error("Liên tục gặp 429")}
        logw("wr","429 chung (không rõ hạn mức) → nghỉ key này khoảng 20 giây, thử key khác.");continue}
      if(e.status===429){const q=quotaOf(e);if(q.kind==="tpm")learnTpm(k,m);else learnRpm(k,m);const rm=retryMs(e);cool[kId(k,m)]=Date.now()+rm;noteKey(k,"rate",rm);tries--;
        if(++n429>=Math.max(40,ks.length*8)){logw("er",`Gặp giới hạn theo phút ${n429} lần liên tiếp chưa thành công → tạm dừng. Key không bị đánh dấu hết lượt, bấm Dịch tiếp để chạy lại.`);throw new Error("Liên tục gặp giới hạn theo phút")}
        logw("wr",`Giới hạn ${q.kind==="tpm"?"token theo phút":"lượt theo phút"} (429) → nghỉ key này `+fmtS(Math.ceil(rm/1000))+(ks.length>1?", thử key khác.":", chờ rồi thử lại."));continue}
      logw("er","Lỗi không thể tự thử lại → dừng.");throw e;
    }finally{busyN[k]=Math.max(0,(busyN[k]||1)-1);if(mine)OV.pb=0}
  }
  logw("er","Máy chủ liên tục báo lỗi → dừng.");
  throw new Error("Máy chủ liên tục báo lỗi.");
}
