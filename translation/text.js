/* ---------- Text processing ---------- */
const CH=/^\s*((?:chapter|chương)\s+(?:[\dIVXLC]+|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]+(?:one|two|three|four|five|six|seven|eight|nine))?|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|một|hai|ba|bốn|năm)\b.*|prologue\b.*|epilogue\b.*|第\s*[\d零一二三四五六七八九十百千两]+\s*[章节回卷].*)$/i;
const C1=/^\s*(?:(?:chapter|chương)\s+(?:0*1|i|one|một)(?![\dA-Za-zÀ-ỹ])|第\s*(?:0*1|一)\s*[章节回卷])/i;
const NOISE=/^[\s*=_\-~#·•+]{3,}$|^\s*(?:https?:\/\/|www\.)\S+\s*$/i;
function splitText(text,max){
  const paras=text.split(/\n+/).map(s=>s.trim()).filter(Boolean),pieces=[];
  for(const p of paras){
    if(p.length<=max){pieces.push(p);continue}
    const ss=p.match(/[^.!?。！？…]+[.!?。！？…]*["'”’」』)]*\s*/g)||[p];let cur="";
    for(const s of ss){if((cur+s).length>max&&cur){pieces.push(cur.trim());cur=""}cur+=s}
    if(cur.trim())pieces.push(cur.trim());
  }
  const out=[];let b="";
  for(const p of pieces){if(b&&(b+"\n"+p).length>max){out.push(b);b=""}b+=(b?"\n":"")+p}
  if(b)out.push(b);
  /* gộp các đoạn quá ngắn (thường là dòng ngày tháng, số thứ tự...) vào đoạn kế bên để AI không nhận một đoạn trơ trọi */
  const minLen=Math.min(500,Math.round(max*0.2));
  for(let i=0;i<out.length&&out.length>1;i++){
    if(out[i].length>=minLen)continue;
    if(i+1<out.length&&out[i].length+out[i+1].length+1<=max*1.3){out[i+1]=out[i]+"\n"+out[i+1];out.splice(i,1);i--}
    else if(i>0&&out[i-1].length+out[i].length+1<=max*1.3){out[i-1]+="\n"+out[i];out.splice(i,1);i--}
  }
  return out;
}
const FALSE_HEAD=/^\s*第\s*[\d零一二三四五六七八九十百千两]+\s*(?:回合|节课|節課)/;
const END_P=/[。，；,;]\s*$/;
let verifyMsg=null;
/* Số viết bằng chữ nguyên dòng (Một, Hai, … / One, Two, …) → số; không phải số thì null */
const VIU=new Map(Object.entries({"một":1,"mốt":1,"hai":2,"ba":3,"bốn":4,"tư":4,"năm":5,"lăm":5,"sáu":6,"bảy":7,"tám":8,"chín":9}));
function viNum(w){
  let i=0,n=0;
  if(VIU.has(w[0])&&w[1]==="trăm"){n=VIU.get(w[0])*100;i=2;if(w[i]==="linh"||w[i]==="lẻ")i++}
  if(i<w.length){
    if(w[i]==="mười"){n+=10;i++;if(VIU.has(w[i]))n+=VIU.get(w[i++])}
    else if(VIU.has(w[i])&&w[i+1]==="mươi"){n+=VIU.get(w[i])*10;i+=2;if(VIU.has(w[i]))n+=VIU.get(w[i++])}
    else if(VIU.has(w[i]))n+=VIU.get(w[i++]);
    else return null;
  }
  return i===w.length&&n>0?n:null;
}
function wordNum(t){
  const w=t.toLowerCase().split(/\s+/).filter(Boolean);if(!w.length||w.length>5)return null;
  const v=viNum(w);if(v!=null)return v;
  const e=t.toLowerCase().split(/[\s-]+/).filter(Boolean);
  if(!e.every(x=>Object.prototype.hasOwnProperty.call(ENW,x)))return null;
  if(e.length===1||(e.length===2&&ENW[e[0]]>=20&&ENW[e[0]]%10===0&&ENW[e[1]]<10))return en2num(t);
  return null;
}
/* Dự phòng khi không có tiêu đề thông thường: các dòng chỉ gồm số viết bằng chữ xuất hiện đúng thứ tự 1,2,3… (ít nhất 3 mốc) */
function seqRun(v){
  const runs=[];
  for(let i=0;i<v.length;i++){
    if(v[i]!==1)continue;
    const run=[i];let e=2;
    for(let j=i+1;j<v.length;j++)if(v[j]===e){run.push(j);e++}
    runs.push(run);
  }
  const mx=Math.max(0,...runs.map(r=>r.length));if(mx<3)return null;
  /* Nhiều dãy cùng dài (vd. mục lục + nội dung thật): chọn dãy trải rộng nhất */
  return new Set(runs.filter(r=>r.length>=mx*.8).reduce((x,y)=>y[y.length-1]-y[0]>x[x.length-1]-x[0]?y:x));
}
function wordSeq(lines){
  return seqRun(lines.map(l=>{const t=l.trim().replace(/^[(\[]+|[.:;!)\]]+$/g,"").trim();return t&&t.length<=30?wordNum(t):null}));
}
/* Dự phòng: tiêu đề đánh số kiểu "1 Tên chương", "2. Tên", "3Tên" (số đứng đầu, tên bắt đầu bằng chữ hoa) xuất hiện đúng thứ tự 1,2,3… */
const numVal=l=>{const t=l.trim();if(!t||t.length>80||END_P.test(t))return null;const m=t.match(/^(\d{1,3})(?:\s*[.\-–—):]\s*|\s+)?[\p{Lu}\p{Lo}]/u);return m?+m[1]:null};
function numSeq(lines){return seqRun(lines.map(numVal))}
/* Tách chương theo tiêu đề. re: mẫu tiêu đề tự đặt (nếu có) */
/* Markdown: tiêu đề "#…" đánh dấu chương / phần. Cấp có nhiều tiêu đề nhất là chương, các cấp nông hơn là phần
   (quyển, tập). "# Tên truyện" ở đầu file (chỉ một cái) là tên truyện. Phần không có nội dung riêng thì ghép vào
   tiêu đề chương đầu của phần đó: "Quyển 1 · Chương 1". */
const MD_H=/^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const isMarkdown=t=>{let n=0;for(const l of t.split("\n",4000))if(MD_H.test(l)&&++n>=2)return true;return false};
function parseMarkdown(text){
  const lines=text.replace(/\r/g,"").replace(/^\uFEFF/,"").split("\n"),hs=[];
  lines.forEach((l,k)=>{const m=l.match(MD_H);if(m)hs.push({k,lv:m[1].length,t:m[2].replace(/\\([\\`*_{}\[\]()#+\-.!>])/g,"$1").trim()})});
  let title="";
  const first=lines.findIndex(l=>l.trim());
  if(hs.length>1&&hs[0].k===first&&hs[0].lv===1&&hs.filter(h=>h.lv===1).length===1&&hs.some(h=>h.lv>1)){title=hs[0].t;hs.shift()}
  const cnt={};hs.forEach(h=>cnt[h.lv]=(cnt[h.lv]||0)+1);
  const chLv=+Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]||b-a)[0]||2;
  const unesc=l=>l.replace(/^\\(#|>|[-*+]\s)/,"$1").replace(/^(\d+)\\\./,"$1.");
  const chs=[];let cur={t:"Mở đầu",b:[]},part="",partFresh=false,parts=0;
  const startAt=title?(hs.length?hs[0].k:lines.length):0,hk=new Map(hs.map(h=>[h.k,h]));
  for(let k=startAt;k<lines.length;k++){
    const h=hk.get(k);
    if(!h){if(!(title&&k===first))cur.b.push(unesc(lines[k]));continue}
    if(h.lv<chLv){chs.push(cur);part=h.t;partFresh=true;parts++;cur={t:part,b:[],part:true};continue}
    if(h.lv>chLv){cur.b.push(h.t);continue}
    // Phần chưa có nội dung riêng: gộp tên phần vào tiêu đề chương đầu tiên của phần
    const empty=cur.part&&!cur.b.join("").trim();
    if(!empty)chs.push(cur);
    cur={t:(partFresh&&part?part+" · ":"")+h.t,b:[]};partFresh=false;
  }
  chs.push(cur);
  const use=chs.filter(c=>c.b.join("").trim().length>0||(c.t!=="Mở đầu"&&!c.part));
  const drop=title?lines.slice(first+1,startAt).join("").trim().length:0;
  return{use,drop,heads:hs.filter(h=>h.lv===chLv).length,words:false,mode:"md",title,parts};
}
function parseChapters(text,re){
  if(!re&&isMarkdown(text))return parseMarkdown(text);
  const lines=text.replace(/\r/g,"").split("\n").filter(l=>!NOISE.test(l));
  const isHead=l=>{const t=l.trim();if(!t||t.length>=120)return false;return re?re.test(t):(CH.test(t)&&!FALSE_HEAD.test(t)&&!END_P.test(t))};
  let sw=null,mode=null;
  if(!re){
    const hs=[];lines.forEach((l,k)=>{if(isHead(l))hs.push(k)});
    if(hs.filter(k=>!/^\s*(?:prologue|epilogue)\b/i.test(lines[k])).length<3){   // chưa đủ tiêu đề chương thông thường
      const nq=numSeq(lines),q=nq||wordSeq(lines);
      if(q){
        sw=new Set([...q,...hs]);mode=nq?"num":"words";
        /* Bỏ mục lục: tiêu đề (Prologue…) mà đoạn theo sau chủ yếu là các dòng cũng giống tiêu đề */
        const ix=[...sw].sort((x,y)=>x-y);
        ix.forEach((k,i)=>{
          if(!isHead(lines[k]))return;
          let n=0,h=0;
          for(let j=k+1,e=i+1<ix.length?ix[i+1]:lines.length;j<e;j++){if(!lines[j].trim())continue;n++;if(numVal(lines[j])!=null||isHead(lines[j]))h++}
          if(n>=3&&h/n>=.6)sw.delete(k);
        });
      }
    }
  }
  const chs=[];let cur={t:"Mở đầu",b:[]};
  for(let k=0;k<lines.length;k++){const l=lines[k];if(sw?sw.has(k):isHead(l)){chs.push(cur);cur={t:l.trim(),b:[]}}else cur.b.push(l)}
  chs.push(cur);
  const len=c=>c.b.join("").trim().length,named=chs.filter(c=>c.t!=="Mở đầu");
  let use,drop=0;
  if(!named.length)use=chs.filter(c=>len(c)>0);
  else{
    let st=named.findIndex(c=>C1.test(c.t)&&len(c)>=10);
    if(st<0)st=named.findIndex(c=>len(c)>=10);
    if(st<0)st=0;
    use=named.slice(st);
    drop=chs.filter(c=>!use.includes(c)).reduce((n,c)=>n+len(c)+c.t.length,0);
  }
  return{use,drop,heads:named.length,words:!!sw,mode};
}
function seqIssues(titles){
  // Không dùng số tệp dự phòng, năm trong tựa sách hay số phần làm số chương.
  const iss=[],last=new Map();
  titles.forEach(title=>{
    const t=title.trim(),section=t.match(/^(?:mục|section)\s+(\d+)/iu);
    const kind=section?"mục":"chương";
    if(!section&&/^(?:1[5-9]|20)\d{2}(?!\d)/.test(t))return;
    if(!section&&!/(?:chương|chapter|episode|hồi)\s+|第\s*[\d零〇一二三四五六七八九十百千两兩]|^\d+/iu.test(t))return;
    const n=section?+section[1]:chNum(t),prev=last.get(kind);
    if(n==null)return;
    if(prev!=null){
      if(n===prev)iss.push(`trùng số ${n} (${t.slice(0,30)})`);
      else if(n<prev)iss.push(`số ${kind} lùi ${prev}→${n}`);
      else if(n>prev+1)iss.push(`thiếu ${kind} ${prev+1}${n>prev+2?"–"+(n-1):""}`);
    }
    last.set(kind,n);
  });
  return iss.slice(0,12);
}
function buildChunks(bid,text,max,re,rg){
  const P=parseChapters(text,re),out=[],errors=[],nz=s=>s.replace(/\s+/g,"");let idx=0;
  const okc=c=>c.b.join("").trim().length>0,total=P.use.filter(okc).length,use=rg?P.use.filter(okc).slice(rg.from-1,rg.to):P.use;
  use.forEach((c,ci)=>{
    const body=c.b.join("\n"),pieces=splitText(body,max);
    pieces.forEach(s=>out.push({id:bid+":"+String(idx).padStart(6,"0"),bookId:bid,idx:idx++,ch:ci,title:c.t,src:s,tr:""}));
    if(nz(pieces.join(""))!==nz(body))errors.push(c.t);
  });
  const has=new Set(out.map(c=>c.ch));
  const titles=use.filter((c,ci)=>has.has(ci)).map(c=>c.t);
  return{out,drop:P.drop,info:{heads:P.heads,used:use.length,kept:has.size,empty:use.length-has.size,errors,seq:seqIssues(titles),total,range:rg?{from:rg.from,to:rg.to}:null}};
}
/* Đối chiếu cấu trúc chương trong ứng dụng với chính file gốc: số chương, tiêu đề và nội dung từng chương */
function compareWithFile(text){
  let re=null;const rs=(book.re||"").trim();
  if(rs){try{re=new RegExp(rs,"i")}catch(e){return["Mẫu tiêu đề đã lưu không hợp lệ."]}}
  const P=parseChapters(text,re),rg0=book.check&&book.check.range;let gold=P.use.filter(c=>c.b.join("").trim().length>0);if(rg0)gold=gold.slice(rg0.from-1,rg0.to);
  const all=chapters(),mine=all.filter(x=>!(x.cs[0].title==="Mở đầu"&&all.length>1));
  const nz=s=>s.replace(/\s+/g,""),out=[];
  if(gold.length!==mine.length)out.push(`Số chương khác nhau: file gốc ${gold.length}, trong ứng dụng ${mine.length}.`);
  let bad=0;
  for(let i=0;i<Math.min(gold.length,mine.length);i++){
    const g=gold[i],m=mine[i],mt=m.cs[0].title;
    const sameT=g.t.trim()===mt.trim(),sameB=nz(g.b.join(""))===nz(m.cs.map(x=>x.src).join(""));
    const diff=!sameB&&out.length<10&&globalThis.BookInput?BookInput.firstDifference(g.b,m.cs):"";
    if(!sameT||!sameB){bad++;if(out.length<10)out.push(`Chương ${i+1}: ${!sameT?`khác tiêu đề (${g.t.trim().slice(0,30)} ≠ ${mt.trim().slice(0,30)})`:diff||"nội dung khác file gốc"}.`)}
  }
  if(!out.length)return[`✔ Khớp văn bản nguồn: ${gold.length} ${book.srcType==="epub"?"mục":"chương"}${rg0?` (chương ${rg0.from}–${rg0.to} của file gốc)`:""}, tiêu đề và nội dung đã trích xuất khớp với dữ liệu gốc đang lưu.`];
  if(bad)out.push(`Tổng cộng ${bad} chương không khớp.`);
  return out;
}
function checkSection(){
  const c=book.check,L=[],chs=chapters();
  const epub=book.srcType==="epub",unit=epub?"mục":"chương";
  if(c){
    L.push(`Khi tạo: ${c.range?`file có ${c.total} ${unit}, chỉ nạp ${unit} ${c.range.from}–${c.range.to}. `:""}Tìm thấy ${c.heads} tiêu đề, giữ ${c.kept} ${unit}${c.empty?`, bỏ ${c.empty} tiêu đề không có nội dung`:""}. ${c.errors&&c.errors.length?"⚠ "+c.errors.length+" mục tách chưa khớp nguyên văn.":"Các đoạn khớp phần văn bản đã trích xuất. Phép kiểm tra này chỉ so sánh văn bản nguồn."}`);
    if(c.epubSummary)L.push(c.epubSummary);
    const old=epub&&!c.epubLayout;
    if(old)L.push("EPUB đã nạp theo từng tệp. Chọn Đối chiếu với file gốc để kiểm tra các mục đánh số bên trong.");
    if(c.inputWarnings?.length){
      if(old)L.push("Cảnh báo đã lưu lúc nhập bằng phiên bản cũ");
      L.push(...c.inputWarnings);
    }
    const issues=old?seqIssues(chs.map(x=>x.cs[0].title)):c.seq;
    if(issues?.length)L.push("Lưu ý số chương: "+issues.join("; "));
  }
  const dn=chs.filter(x=>x.cs.every(isTr)).length;
  L.push(`Hiện có ${chs.length} ${unit}, ${dn} ${unit} đã dịch xong. Mỗi đoạn dịch gắn cố định với ${unit} gốc của nó.`);
  const bads=active().filter(badChunk);
  if(bads.length){
    const fc=bads.filter(isFirstChunk).length;
    L.push(`⚠ ${bads.length} đoạn dịch lỗi (rỗng, quá ngắn hoặc chưa được dịch), trong đó ${fc} đoạn nằm ở đầu chương.`);
    bads.slice(0,6).forEach(c=>L.push(`   Đoạn ${c.idx+1}, chương ${c.ch+1}${isFirstChunk(c)?" (đầu chương)":""}: gốc ${c.src.length} ký tự, bản dịch ${c.tr==="(trống)"?0:c.tr.length} ký tự, ${checkTr(c.src,c.tr)}`));
  }
  const nt=chs.filter(x=>x.cs[0].title!=="Mở đầu"&&!x.cs.some(c=>c.titleTr)).length;
  const fi=el("input",{type:"file",accept:".txt,.md,.markdown,.epub,text/plain,text/markdown,application/epub+zip",hidden:true,on:{change:async e=>{
    const f=e.target.files[0],b=book;e.target.value="";if(!f)return;
    try{
      // Truyện cũ cần chính quy tắc trích xuất lúc tạo, kể cả tiêu đề chứa <br>.
      const layout=b.check?.epubLayout;
      const data=await readSource(f,{legacy:!layout&&b.srcType==="epub"});
      if(book!==b)return;
      verifyMsg=[...data.warnings,...compareWithFile(layout==="files"&&data.byFile?data.byFile:data.text)];renderWs();
    }catch(err){alert("Không đọc được tệp gốc: "+err.message)}
  }}});
  const sec=el("section",{},el("h2",{textContent:"Kiểm tra cấu trúc chương"}),el("pre",{cls:"nt",textContent:L.join("\n")}));
  if(book.srcType!=="scrape")sec.append(el("button",{textContent:"Đối chiếu với file gốc",title:"Chọn lại TXT, Markdown hoặc EPUB gốc để kiểm tra chương và nội dung",on:{click:()=>fi.click()}}),fi);
  if(bads.length)sec.append(el("button",{disabled:running,textContent:`Dịch lại ${bads.length} đoạn lỗi`,on:{click:retryBad}}));
  if(nt)sec.append(el("button",{disabled:running,textContent:`Dịch ${nt} tên chương`,on:{click:()=>translateTitles(false)}}));
  if(verifyMsg)sec.append(el("pre",{cls:"nt",textContent:verifyMsg.join("\n")}));
  return sec;
}
