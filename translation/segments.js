/* ---------- Chia đoạn có độ dài ngẫu nhiên, luôn ngắt ở cuối câu ---------- */
const LOW=.85;
/* Tách thành câu; p = câu mở đầu một đoạn văn mới */
function sentUnits(text,max){
  const out=[];
  for(const para of text.split(/\n+/).map(x=>x.trim()).filter(Boolean)){
    const raw=para.match(/[\s\S]*?(?:[。！？]+["'”’」』）)]*|…+["'”’」』）)]*(?=\s|[㐀-鿿]|$)|[.!?]+["'”’」』)]*(?=\s|$)|$)/g).filter(x=>x.trim());
    const ss=[];
    for(const x of raw){if(ss.length&&/(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|Prof)\.\s*$/.test(ss[ss.length-1]))ss[ss.length-1]+=x;else ss.push(x)}
    let first=true;
    for(let x of ss){
      /* một câu dài hơn giới hạn thì buộc phải cắt, ưu tiên ở dấu phẩy rồi khoảng trắng */
      while(x.trim().length>max){
        const h=x.slice(0,max);let cut=Math.max(...["，","、","；",", ","; "].map(d=>h.lastIndexOf(d)));
        if(cut<max*.5)cut=h.lastIndexOf(" ");if(cut<max*.5)cut=max-1;
        out.push({t:x.slice(0,cut+1),p:first});first=false;x=x.slice(cut+1);
      }
      if(x.trim()){out.push({t:x,p:first});first=false}
    }
  }
  return out;
}
/* recent: độ dài các lượt vừa chia, để lượt kế không trùng cỡ */
function randSplit(text,max,recent){
  const U=sentUnits(text,max),out=[];
  const piece=(a,b)=>U.slice(a,b).reduce((s,u,i)=>s+(i&&u.p?"\n":"")+u.t,"").trim();
  const rest=[];rest[U.length]=0;for(let i=U.length-1;i>=0;i--)rest[i]=rest[i+1]+U[i].t.length+(U[i].p?1:0);
  const far=n=>recent.every((r,i)=>Math.abs(n-r)>=max*(i===recent.length-1?.06:.015));
  let i=0;
  while(i<U.length){
    const cand=[];
    for(let j=i+1;j<=U.length;j++){const n=piece(i,j).length;if(n>max)break;cand.push({j,n,left:rest[j]})}
    if(!cand.length)cand.push({j:i+1,n:piece(i,i+1).length,left:rest[i+1]});
    let ok=cand.filter(c=>c.n>=max*LOW&&(!c.left||c.left>=max*.25));
    if(!ok.length)ok=[cand[cand.length-1]];
    const diff=ok.filter(c=>far(c.n)),from=diff.length?diff:ok,c=from[Math.floor(Math.random()*from.length)];
    out.push({src:piece(i,c.j),cont:!U[i].p});
    recent.push(c.n);if(recent.length>5)recent.shift();
    i=c.j;
  }
  return out;
}
/* Ghép các đoạn của một chương; đoạn bắt đầu giữa một đoạn văn thì nối liền, không xuống dòng */
const joinCs=(cs,key)=>cs.reduce((a,c,i)=>a+(i?(c.cont?(key==="src"&&(c.tight??/[　-鿿＀-･]$/.test(a))?"":" "):"\n"):"")+(c[key]||""),"");
/* Chia lại phần CHƯA dịch theo giới hạn hiện tại. Đoạn đã dịch giữ nguyên */
/* Model lite giữ văn phong kém ở đoạn dài: giới hạn 3000 chữ mỗi đoạn */
const liteCap=()=>/lite/i.test(cfg.model||"")&&(Math.round(cfg.max)||3000)>3000;
async function rechunk(){
  const limits=cfg.memory?TranslationMemory.limits(cfg):null;
  const max=limits?.max??Math.min(liteCap()?3000:1e9,Math.max(500,Math.round(cfg.max)||3000));
  const tag=limits?["v37",max,limits.source,!!cfg.rand].join("/"):max+"/"+LOW;
  const skipIntro=chunks.some(c=>c.title!=="Mở đầu");
  const todo=c=>!isTr(c)&&!(skipIntro&&c.title==="Mở đầu");
  if(!chunks.some(c=>todo(c)&&c.rm!==tag))return;
  const list=[],recent=[];
  for(let i=0;i<chunks.length;){
    const c=chunks[i];
    if(!todo(c)){list.push(c);i++;continue}
    let j=i;while(j<chunks.length&&chunks[j].ch===c.ch&&todo(chunks[j]))j++;
    const run=chunks.slice(i,j);i=j;
    if(run.every(x=>x.rm===tag)){list.push(...run);continue}
    const ttl=run.find(x=>x.titleTr);
    const text=joinCs(run,"src");
    const parts=limits?TranslationMemory.split(text,limits,estTok,cfg.rand):randSplit(text,max,recent);
    parts.forEach((p,k)=>list.push({bookId:c.bookId,ch:c.ch,title:c.title,src:p.src,tr:"",cont:k?p.cont:!!c.cont,...((k?p.tight:c.tight)!=null?{tight:k?p.tight:c.tight}:{}),rm:tag,...(!k&&ttl?{titleTr:ttl.titleTr}:{})}));
  }
  const old=chunks.map(x=>x.id);
  const next=list.map((c,idx)=>({...c,idx,id:book.id+":"+String(idx).padStart(6,"0")}));
  await saveBookChunks(book,next,{remove:old});
  chunks=next;
  const lens=chunks.filter(todo).map(c=>c.src.length);
  if(!lens.length){renderAll();return}
  logw("i",`Chia lại phần chưa dịch: ${lens.length} đoạn, độ dài từ ${Math.min(...lens)} đến ${Math.max(...lens)} ký tự (giới hạn ${max}).`);
  renderAll();
}
