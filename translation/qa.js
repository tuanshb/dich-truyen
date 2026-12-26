/* ---------- Đối chiếu bản dịch với bản gốc: chạy trên máy, không gọi API ---------- */
const qaCjk=t=>(t.match(/[㐀-鿿豈-﫿]/g)||[]).length;
const qaUnits=t=>qaCjk(t)+(t.replace(/[㐀-鿿豈-﫿]/g," ").match(/[\p{L}\p{M}\p{N}'’]+/gu)||[]).length;
const qaSent=t=>t.split(/(?:[.!?。！？…]+["'”’」』)]*|\n)+/).filter(x=>/\p{L}/u.test(x)).length;
const qaTalk=t=>(t.match(/“[^”\n]*”|「[^」\n]*」|『[^』\n]*』|"[^"\n]*"|^[ \t]*(?:[—–]\s*|-\s+)\S/gm)||[]).length;
const qaLines=t=>t.split("\n").map(x=>x.trim()).filter(Boolean);
/* Tỉ lệ số từ dịch / số từ gốc: lấy trung vị của chính truyện này khi đã đủ dữ liệu */
function qaAddRatio(r,c,sorted=false){
  const units=qaUnits(c.src);
  if(units<50)return;
  const ratio=qaUnits(c.tr)/units;
  if(!sorted){r.push(ratio);return}
  let lo=0,hi=r.length;
  while(lo<hi){
    const mid=Math.floor((lo+hi)/2);
    if(r[mid]<ratio)lo=mid+1;else hi=mid;
  }
  r.splice(lo,0,ratio);
}
function qaRho(){
  const ratios=[];
  for(const c of active())if(isTr(c))qaAddRatio(ratios,c);
  return qaMedian(ratios.sort((a,b)=>a-b));
}
function qaMedian(r){
  if(r.length>=8)return r[Math.floor(r.length/2)];
  const src=chunks.slice(0,5).map(c=>c.src).join("");
  return qaCjk(src)/Math.max(1,src.length)>.3?1.1:1.3;
}
function qaNumbers(text){
  // Chỉ gộp nhóm hàng nghìn đầy đủ, không khớp 12 bên trong 2012.
  const normalized=text.replace(/\b\d{1,3}(?:[,\.\u00a0\u202f]\d{3})+\b/g,x=>x.replace(/\D/g,""));
  return new Set(normalized.match(/\d{2,}/g)||[]);
}
function qaMissingNumbers(src,tr){
  const source=qaNumbers(src),target=qaNumbers(tr);
  return {total:source.size,gone:[...source].filter(n=>!target.has(n))};
}
// Chỉ đối chiếu khi cả hai phía đều nhận dạng được và có cùng số mốc.
// Tránh suy đoán số viết bằng chữ hoặc ngày tháng dạng 03/04/2026.
function qaMoney(text){
  const out=[],units={thousand:3,nghìn:3,ngàn:3,million:6,billion:9,triệu:6,tỷ:9,tỉ:9};
  const re=/(?<![\p{L}\d.,])(?:([$€£]|USD|EUR|GBP|VND)\s*(\d+(?:[.,]\d+)*)(?:\s*(thousand|million|billion|nghìn|ngàn|triệu|tỷ|tỉ))?|(\d+(?:[.,]\d+)*)(?:\s*(thousand|million|billion|nghìn|ngàn|triệu|tỷ|tỉ))?\s*(USD|EUR|GBP|VND|đồng|đô la Mỹ|đô la|đô-la|euros?|bảng Anh|dollars?))(?![\p{L}\d])/giu;
  for(const m of text.matchAll(re)){
    const amount=m[2]||m[4],unit=(m[3]||m[5]||"").toLowerCase(),code=(m[1]||m[6]).toLowerCase();
    const currency=/^(€|eur|euros?)$/.test(code)?"EUR":/^(£|gbp|bảng anh)$/.test(code)?"GBP":/^(vnd|đồng)$/.test(code)?"VND":"USD";
    // Một dấu phân cách theo sau bởi 3 chữ số có thể là dấu thập phân.
    const grouped=/^\d{1,3}([.,])\d{3}(?:\1\d{3})+$/.test(amount);
    if(!grouped&&!/^\d+(?:[.,]\d{1,2})?$/.test(amount))continue;
    const [whole,fraction=""]=(grouped?amount.replace(/\D/g,""):amount).split(/[.,]/);
    const value=(whole+fraction.padEnd((units[unit]||0)+2,"0")).replace(/^0+(?=\d)/,"");
    out.push({key:currency+value,raw:m[0]});
  }
  return out;
}
function qaDates(text){
  const out=[],months="january february march april may june july august september october november december".split(" ");
  const re=/\b(?:(\d{4})-(\d{2})-(\d{2})|([a-z]+)\s+(\d{1,2}),?\s+(\d{4})|(\d{1,2})\s+([a-z]+)\s+(\d{4})|(\d{1,2})\s+tháng\s+(\d{1,2})\s+(?:năm\s+)?(\d{4}))\b/gi;
  for(const m of text.matchAll(re)){
    const year=+(m[1]||m[6]||m[9]||m[12]),day=+(m[3]||m[5]||m[7]||m[10]);
    const month=+(m[2]||m[11])||months.indexOf((m[4]||m[8]||"").toLowerCase())+1;
    if(month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate())continue;
    out.push({key:[year,month,day].join("-"),raw:m[0]});
  }
  return out;
}
// So sánh số có đơn vị rõ nghĩa, quy về cùng hệ đo. Bỏ qua dấu phân cách mơ hồ.
const qaScales=new Map();
for(const [dimension,scale,words] of [
  ["length",1,"mm millimeters millimetres"],["length",10,"cm centimeters centimetres"],
  ["length",1000,"m mét meters metres meter metre"],["length",1000000,"km kilometers kilometres kilometer kilometre"],
  ["mass",1,"g gam gram grams"],["mass",1000,"kg kilograms kilogram"],
  ["time",1,"seconds second giây"],["time",60,"minutes minute phút"],["time",3600,"hours hour giờ"],
  ["volume",1,"ml"],["volume",1000,"l lít liter liters litre litres"]
])for(const word of words.split(" "))qaScales.set(word,[dimension,scale]);
function qaMeasures(text){
  const out=[];
  for(const m of text.matchAll(/(?<![\p{L}\d.,])(\d{1,12}(?:[.,]\d{1,2})?)[ \u00a0\u202f]*([\p{L}]+)(?![\p{L}\d²³/])/gu)){
    const unit=qaScales.get(m[2].toLowerCase());
    if(!unit)continue;
    const [whole,frac=""]=m[1].split(/[.,]/);
    const value=BigInt(whole+frac.padEnd(2,"0"))*BigInt(unit[1]);
    out.push({key:unit[0]+value,raw:m[0]});
  }
  return out;
}
function qaLanguage(src,tr,cs,warn){
  const odd=t=>(t.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd\u200b\ufeff]/gu)||[]).length;
  if(odd(tr)>odd(src))warn.push("Có ký tự lạ hoặc ký tự ẩn mới trong bản dịch");
  // Chỉ gợi ý kiểm tra, không suy luận mất nghĩa từ một từ đơn lẻ.
  if(!book.tl||/việt|vietnamese|^vi$/i.test(book.tl)){
    const neg=/\b(?:never|cannot|(?:did|does|do|is|was|were|are|could|would|will|can|had|have|has|should) not|[a-z]+n['’]t)\b/iu;
    const viet=/(?<!\p{L})(?:không|chưa|chẳng|chả|đừng|đâu|khỏi|cấm|chớ|chối|thiếu|tránh|vô|bất)(?!\p{L})/iu;
    const suspect=cs.filter(c=>neg.test(c.src)&&!/\bnot only\b/i.test(c.src)&&!viet.test(c.tr));
    if(suspect.length)warn.push("Kiểm tra ý phủ định ở đoạn "+suspect.slice(0,5).map(c=>(c.idx??0)+1).join(", "));
  }
  // Câu ngắn lặp liền nhau, bổ sung cho bộ lọc gần trùng với câu dài.
  function repeats(t){
    let last="",count=0;
    for(const s of t.split(/[.!?。！？…\n]+/u)){
      const key=s.toLowerCase().replace(/[\p{P}\s]+/gu," ").trim();
      if(!key)continue;
      if(last===key&&key.length<40&&qaUnits(key)>=4)count++;
      last=key;
    }
    return count;
  }
  if(repeats(tr)>repeats(src))warn.push("Câu ngắn bị lặp liên tiếp");
}
function qaDetails(src,tr,warn){
  for(const [label,parse] of [["số tiền",qaMoney],["ngày tháng",qaDates],["số đo và đơn vị",qaMeasures]]){
    const a=parse(src),b=parse(tr);
    if(!a.length||a.length!==b.length)continue;
    const counts=new Map();
    for(const x of b)counts.set(x.key,(counts.get(x.key)||0)+1);
    const missing=[];
    for(const x of a){
      const n=counts.get(x.key);
      if(n)counts.set(x.key,n-1);else missing.push(x.raw);
    }
    if(missing.length)warn.push("Kiểm tra "+label+" trong nguyên tác: "+missing.slice(0,3).join("; "));
  }
  for(const [left,right] of [["(",")"],["[","]"],["“","”"]]){
    const balance=t=>t.split(left).length-t.split(right).length;
    if(!balance(src)&&balance(tr))warn.push("Dấu không cân bằng: "+left+right);
  }
}
function qaChapter(ch,no,rho,exceptions=book.qaExceptions||[]){
  const src=joinCs(ch.cs,"src"),tr=joinCs(ch.cs,"tr"),low=src.toLowerCase(),trl=tr.toLowerCase();
  const bad=[],warn=[];
  const su=qaUnits(src),tu=qaUnits(tr),ratio=su?tu/(su*rho):1,pct=Math.round(ratio*100);
  if(su>=40){
    if(ratio<.6)bad.push(`Bản dịch ngắn bất thường (${pct}% độ dài dự kiến)`);else if(ratio<.75)warn.push(`Bản dịch hơi ngắn (${pct}%)`);
    if(ratio>1.8)bad.push(`Bản dịch dài bất thường (${pct}%)`);else if(ratio>1.45)warn.push(`Bản dịch hơi dài (${pct}%)`);
  }
  const sa=qaSent(src),sb=qaSent(tr);
  if(sa>=8){if(sb<sa*.5)bad.push(`Thiếu nhiều câu (gốc ${sa}, dịch ${sb})`);else if(sb<sa*.7)warn.push(`Ít câu hơn gốc (gốc ${sa}, dịch ${sb})`);else if(sb>sa*1.8)warn.push(`Nhiều câu hơn gốc (gốc ${sa}, dịch ${sb})`)}
  const da=qaTalk(src),db=qaTalk(tr);
  if((da>=5&&db<da*.6)||(da>=2&&!db))warn.push(`Thiếu lời thoại (gốc ${da}, dịch ${db})`);
  /* đối chiếu từng đoạn văn: đoạn gốc không có đoạn dịch tương ứng */
  const R=qaLines(src),T=qaLines(tr);
  if(R.length&&T.length){
    // Đối chiếu theo đoạn dịch khi ma trận cả chương quá lớn. Giữ ghép 2:1 và 1:2.
    const miss=[];
    const inspect=(a,b)=>{
      if(a.length*b.length>4e6)return;
      for(const o of alignParas(a,b))if(!o.t.length)for(const i of o.r)if(qaUnits(a[i])>=8)miss.push(a[i]);
    };
    if(R.length*T.length<=4e6)inspect(R,T);
    else for(const c of ch.cs)inspect(qaLines(c.src),qaLines(c.tr));
    if(miss.length){const msg=`${miss.length}/${R.length} đoạn văn gốc có thể bị bỏ sót, ví dụ: “${miss[0].slice(0,40)}…”`;(miss.length>=Math.max(3,R.length*.1)?bad:warn).push(msg)}
  }
  /* đối chiếu từ: thuật ngữ và tên riêng có trong gốc phải có trong bản dịch */
  /* Chỉ xét tên riêng (bản dịch viết hoa từng chữ): từ thường có thể dịch nhiều cách nên không tính.
     So khớp bỏ qua hoa thường, gạch nối, dấu chấm giữa tên; chấp nhận cả phiên âm Hán-Việt của tên gốc */
  const nz=x=>String(x).toLowerCase().replace(/[-‐‑–·•・.]/g," ").replace(/\s+/g," ").trim(),trn=" "+nz(tr)+" ";
  const isName=w=>w.split(/\s+/).every(x=>/^[\p{Lu}\p{N}]/u.test(x));
  let need=0;const lost=[];
  const profile=book.profile&&globalThis.BookProfile?BookProfile.prepare(book.profile):null;
  for(const rule of profile?.locked||[]){
    if(!hitText(rule.source,low))continue;
    need++;
    const rejected=rule.rejected.find(x=>hitText(x,trl));
    if(rejected)warn.push("Dạng tên bị bác: "+rejected+" → "+rule.preferred);
    else if(![rule.preferred,...rule.allowed].some(x=>hitText(nz(x),trn)))lost.push(rule.source+"→"+rule.preferred);
  }
  for(const e of glDoc(book.gl).entries){
    const hit=e.srcs.find(x=>hitText(x,low)&&!profile?.sources.has(BookProfile.norm(x)));if(!hit)continue;
    const want=e.keep?e.srcs:trCands(e).filter(isName);if(!want.length||(FLAG&&isFlag(String(hit).trim(),e.tr)))continue;
    if(!e.keep&&window.HanViet&&HanViet.ready()&&HAN.test(hit))want.push(HanViet.name(String(hit).trim()));
    need++;if(!want.some(w=>hitText(nz(w),trn)))lost.push(`${hit}→${want[0]}`);
  }
  if(lost.length)(lost.length>=5&&lost.length>need*.5?bad:warn).push(`${lost.length}/${need} tên riêng không thấy trong bản dịch: ${lost.slice(0,4).join(", ")}`);
  if(!/trung|chinese|中文|nhật|japan|hàn|korea/i.test(book.tl||"")){const h=hanCount(tr.replace(/[　-〿！-･]/g,""));if(h)(h>20?bad:warn).push(`Còn sót ${h} chữ gốc chưa dịch`)}
  const same=new Set(R.filter(x=>x.length>30)),kept=T.filter(x=>same.has(x)).length;
  if(kept)(kept>=3?bad:warn).push(`${kept} đoạn giữ nguyên chữ gốc`);
  const dup=dedupLocal(tr,40,.85).removed-dedupLocal(src,40,.85).removed;
  if(dup>0)(dup>=3?bad:warn).push(`${dup} câu/đoạn bị lặp`);
  qaDetails(src,tr,warn);
  qaLanguage(src,tr,ch.cs,warn);
  const {gone,total}=qaMissingNumbers(src,tr);
  if(gone.length>=3&&gone.length>total/2){
    const written=/(?<!\p{L})(?:mươi|trăm|nghìn|ngàn|triệu|tỷ|mười)(?!\p{L})/iu.test(tr);
    if(written)warn.push("Xác minh số có thể viết bằng chữ: "+gone.slice(0,5).join(", "));
    else warn.push(`Thiếu số liệu: ${gone.slice(0,5).join(", ")}`);
  }
  const short=ch.cs.filter(c=>qaUnits(c.src)>=40&&qaUnits(c.tr)<qaUnits(c.src)*rho*.55).map(c=>c.idx+1);
  if(short.length)bad.push(`Đoạn số ${short.join(", ")} quá ngắn so với gốc`);
  const key=ch.cs[0]?.ch,ignored=exceptions.filter(x=>x.ch===key).map(x=>x.issue);
  const hidden=new Set(ignored);
  const errors=bad.filter(x=>!hidden.has(x)),warnings=warn.filter(x=>!hidden.has(x));
  return{no,title:ch.title,pct,sa,sb,bad:errors,warn:warnings,ignored,level:errors.length?2:warnings.length?1:0};
}
const QA_LV=["Ổn","Xem lại","Nghi dịch lỗi"];
/* Số thứ tự chương trong báo cáo trùng với ô chọn chương ở màn hình đọc */
function qaScan(exceptions){
  const rho=qaRho(),skipIntro=chunks.some(c=>c.title!=="Mở đầu"),rows=[];
  let total=0;
  chapters().forEach((x,i)=>{
    if(skipIntro&&x.cs.every(c=>c.title==="Mở đầu"))return;
    total++;
    if(x.cs.every(c=>isTr(c)&&!(skipIntro&&c.title==="Mở đầu")))rows.push(qaChapter(x,i+1,rho,exceptions));
  });
  return {rows,total};
}
function qaAll(){return qaScan().rows}
const qaLine=r=>`Chương ${r.no} · ${r.title.slice(0,60)} · ${QA_LV[r.level]} · độ dài ${r.pct}% · câu ${r.sa}→${r.sb}`;
function qaLog(ch,entry,rho){
  if(!entry){
    const all=chapters(),i=all.findIndex(x=>x.cs[0].ch===ch);
    if(i<0)return;
    entry={group:all[i],no:i+1};
  }
  const {group,no}=entry;
  if(!group.cs.every(isTr))return;
  const title=group.cs.reduce((t,c)=>c.titleTr||t,group.title);
  const r=qaChapter({...group,title},no,rho??qaRho());
  logw(["ok","wr","er"][r.level],`Đối chiếu chương ${r.no}: ${r.level?QA_LV[r.level]+" · "+[...r.bad,...r.warn].join("; "):r.ignored.length?"đã áp dụng ngoại lệ":"khớp với bản gốc"}.`);
}
async function qaException(ch,issue,ignore){
  const next=(book.qaExceptions||[]).filter(x=>x.ch!==ch||x.issue!==issue);
  if(ignore)next.push({ch,issue});
  await qaSave(false,next);
}
async function qaSave(summary=false,exceptions){
  if(!book)return;
  const {rows,total}=qaScan(exceptions);
  if(summary){
    const f=rows.filter(r=>r.level);
    logw(f.length?"wr":"ok",`Báo cáo đối chiếu: ${rows.length} chương, ${f.length} chương cần xem${f.length?" ("+f.map(r=>r.no).slice(0,30).join(", ")+")":""}.`);
  }
  const report={at:Date.now(),rows,total,log:LOG.length?LOG.map(r=>r.t+" ["+r.kind+"] "+r.msg):((book.report||{}).log||[])};
  const b=book,changes={report};
  if(exceptions)changes.qaExceptions=exceptions;
  await put("books",{...b,...changes});
  Object.assign(b,changes);
}
function qaText(){
  const P=book.report,flag=P.rows.filter(r=>r.level).sort((a,b)=>b.level-a.level||a.no-b.no);
  const L=["BÁO CÁO DỊCH: "+book.title,"Lập lúc: "+new Date(P.at).toLocaleString("vi-VN",{hour12:false}),
    `Đã đối chiếu ${P.rows.length}/${P.total} chương · nghi dịch lỗi ${P.rows.filter(r=>r.level===2).length} · cần xem lại ${P.rows.filter(r=>r.level===1).length} · ổn ${P.rows.filter(r=>!r.level).length}`,
    "","CHƯƠNG CẦN XEM (nặng trước)"];
  if(!flag.length)L.push("(không có)");
  flag.forEach(r=>{L.push("- "+qaLine(r));[...r.bad,...r.warn].forEach(x=>L.push("    • "+x))});
  for(const r of P.rows)if(r.ignored?.length)L.push("Ngoại lệ chương "+r.no+": "+r.ignored.join("; "));
  L.push("","TẤT CẢ CHƯƠNG",...P.rows.map(qaLine),"","NHẬT KÝ DỊCH (lượt gần nhất)",...P.log);
  return L.join("\n");
}
function qaSection(){
  const P=book.report,sec=el("section",{},el("h2",{textContent:"Báo cáo đối chiếu với bản gốc"}));
  const again=el("button",{textContent:"Đối chiếu lại",disabled:running,title:"Chạy trên máy, không tốn lượt gọi",on:{click:async()=>{await qaSave();renderWs()}}});
  if(!P){sec.append(el("p",{cls:"hint",textContent:"Báo cáo được lập khi kết thúc lượt dịch. Với chương đã dịch trước đó, bấm Đối chiếu lại (không tốn lượt gọi)."}),again);return sec}
  const flag=P.rows.filter(r=>r.level).sort((a,b)=>b.level-a.level||a.no-b.no);
  sec.append(el("p",{cls:"hint",textContent:`${P.rows.length}/${P.total} chương đã đối chiếu · nghi lỗi ${P.rows.filter(r=>r.level===2).length} · xem lại ${P.rows.filter(r=>r.level===1).length}`}));
  flag.slice(0,30).forEach(r=>sec.append(el("div",{cls:"qa"},
    el("div",{},el("b",{cls:r.level===2?"er":"wr",textContent:`Chương ${r.no} · ${QA_LV[r.level]}`}),el("div",{cls:"hint",textContent:[...r.bad,...r.warn].join("; ")})),
    el("button",{textContent:"Xem",on:{click:()=>{curCh=r.no-1;renderWs();$("reader").scrollIntoView()}}}))));
  if(flag.length>30)sec.append(el("p",{cls:"hint",textContent:`Còn ${flag.length-30} chương nữa trong file nhật ký.`}));
  sec.append(el("div",{cls:"row",style:"margin-top:8px"},again,el("button",{cls:"p",textContent:"Tải nhật ký dịch (.txt)",on:{click:()=>save(new Blob([qaText()],{type:"text/plain;charset=utf-8"}),book.title.replace(/[\\/:*?"<>|]+/g,"_")+"-nhat-ky-dich.txt")}})));
  return sec;
}
/* Dịch lại một chương. Chỉ thay bản cũ khi mọi đoạn đều dịch xong */
/* Dịch thử đoạn đầu của chương bằng 4 cách (model × bảng thuật ngữ) để so văn phong. Không lưu vào bản dịch */
const fullModel=()=>{const m=cfg.model.trim();return fbList().find(x=>!/lite/i.test(x))||(/-lite/i.test(m)?m.replace(/-lite/i,""):m)};
async function compareTrial(cs){
  if(running||!cs||!cs.length)return;
  if(book.profile&&!globalThis.BookProfile){say("Chưa tải được quy ước đã lưu. Hãy tải lại trang.",1);return}
  if(globalThis.BookProfileUI&&!BookProfileUI.ready(book))return;
  if(!keys().length||!cfg.model.trim()){say("Hãy nhập API key và model ở mục Kết nối AI.",1);return}
  const m1=cfg.model.trim(),m2=fullModel(),c=cs[0];
  const V=[[m1,"names","bảng chỉ tên riêng"],[m1,"all","cả bảng"],...(m2!==m1?[[m2,"names","bảng chỉ tên riêng"],[m2,"all","cả bảng"]]:[[m1,"none","không gửi bảng"]])];
  if(!confirm(`Dịch thử đoạn đầu chương "${c.title}" theo ${V.length} cách (${V.length} lượt gọi) để so sánh? Bản dịch hiện có không bị thay.`))return;
  running=true;abort=new AbortController();lock();renderAll();
  const owner=book;
  const box=el("section",{id:"cmp"},el("h2",{textContent:"Dịch thử so sánh · "+c.title}));const old=GLM;
  try{
    const memory=cfg.memory?startMemory(chunks):null;
    for(const [m,g,lb] of V){
      GLM=g;say(`Đang dịch thử: ${m} · ${lb}…`);let t="",ok=false;
      try{const r=await translateOnce(c,null,0,false,m,chunks,memory);t=autoFix(r.tr);ok=!!t}catch(e){if(e.name==="AbortError"||e.budget)throw e;t="Lỗi: "+(e.message||e)}
      box.append(el("h3",{textContent:`${m} · ${lb}`}),el("textarea",{value:t,readOnly:true,style:"min-height:220px"}));
      if(ok&&globalThis.BookProfileUI)box.append(el("button",{textContent:"Chọn làm mẫu văn",on:{click:()=>{
        if(book!==owner||running)return;
        try{BookProfileUI.sample(owner,t)}catch(e){say(e.message,1)}
      }}}));
    }
    say("Đã dịch thử xong, xem bên dưới mục đọc chương.");
  }catch(e){say(e.name==="AbortError"?"Đã dừng dịch thử.":e.message,1)}
  finally{GLM=old;running=false;unlock();renderAll();const rd=document.getElementById("reader");(rd||document.body).after(box);box.scrollIntoView({behavior:"smooth"})}
}
async function redoChapter(list){
  if(running||!list.length)return;
  if(book.profile&&!globalThis.BookProfile){say("Chưa tải được quy ước đã lưu. Hãy tải lại trang.",1);return}
  if(globalThis.BookProfileUI&&!BookProfileUI.ready(book))return;
  if(!keys().length||!cfg.model.trim()){say("Hãy nhập API key và model ở mục Kết nối AI.",1);return}
  if(!confirm(`Dịch lại "${list[0].title}" (${list.length} đoạn, tốn ít nhất ${list.length} lượt gọi)? Bản cũ chỉ bị thay khi dịch xong cả chương.`))return;
  running=true;abort=new AbortController();lock();
  const draft=chunks.slice(),no=chapters().findIndex(x=>x.cs[0].ch===list[0].ch)+1;let msg="",err=0;
  renderAll();
  try{
    const memory=cfg.memory?startMemory(draft):null;
    for(let i=0;i<list.length;i++){
      if(cfg.cap>0&&usage().n>=cfg.cap)throw new Error(`đã dùng đủ ${cfg.cap} lượt hôm nay`);
      say(`Đang dịch lại chương ${no}, đoạn ${i+1}/${list.length}…`);
      const c=list[i],r=await translateChunk(c,null,0,draft,memory);
      draft[c.idx]={...c,tr:r.tr,sum:r.sum||""};
      if(memory)memory.commit(c,r);
      if(cfg.delay>0&&i<list.length-1)await sleep(cfg.delay*1000,abort.signal);
    }
    await editChunks(list,c=>{c.tr=draft[c.idx].tr;c.sum=draft[c.idx].sum});
    msg=`Đã dịch lại chương ${no}.`;
    try{qaLog(list[0].ch);await qaSave()}
    catch(e){err=1;msg+=" Không cập nhật được báo cáo: "+e.message}
  }catch(e){
    err=1;
    msg=(e.name==="AbortError"?"Đã dừng dịch lại":"Không dịch lại được: "+e.message)+". Giữ nguyên bản cũ.";
  }
  running=false;unlock();renderAll();say(msg,err);
}
