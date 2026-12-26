// Bộ nhớ chỉ sống trong một lượt dịch. Không lưu khóa kết nối hay thay đổi dữ liệu sách.
globalThis.TranslationMemory=(()=>{
  "use strict";
  const clamp=(value,min,max,fallback)=>Math.min(max,Math.max(min,Math.floor(+value||fallback)));
  function limits(cfg){
    // Dùng cửa sổ nhỏ nhất của các model có thể được chọn, kể cả dự phòng.
    const window=clamp(cfg.windowTokens,8192,2000000,16384);
    const budget=clamp(cfg.contextTokens,128,Math.min(8192,window-5200),800);
    const lite=/lite/i.test([cfg.model,cfg.model2,...(cfg.ops?.enabled?[cfg.ops.easy,cfg.ops.hard]:[])].join(","));
    const max=clamp(cfg.max,500,lite?3000:12000,3000);
    // outCap dự trữ 3072 + tối đa 2,5 lần nguồn. Chừa chỗ cho chỉ dẫn và khung API.
    const source=Math.floor((window-3072-1100-budget)/3.5);
    return {window,budget,max,source};
  }
  const tail=(s,n)=>s.slice(-n).replace(/^[\uDC00-\uDFFF]/,"");
  const head=(s,n)=>s.slice(0,n).replace(/[\uD800-\uDBFF]$/,"");
  // Cắt theo vị trí trên nguồn, kể cả dòng không có dấu câu và chuỗi UTF-16 dài.
  function split(text,{max,source},estimate,random=false){
    const pieces=[];
    let start=0,cont=false,tight=false;
    while(start<text.length){
      const rest=text.slice(start,start+max);
      let end=rest.length;
      if(estimate(rest)>source){
        let lo=0,hi=end;
        while(hi-lo>1){
          const mid=(lo+hi)>>1;
          if(estimate(rest.slice(0,mid))<=source)lo=mid;else hi=mid;
        }
        end=lo;
      }
      if(start+end<text.length){
        const span=rest.slice(0,end),floor=end*.48;
        let scene=0,sentence=0,para=0;
        for(const m of span.matchAll(/\n[ \t]*(?:\*(?:[ \t]*\*){2,}|#{3,}|[-—_=~·•]{3,}|⁂)[ \t]*(?=\n)/g))scene=m.index;
        const target=random?end*(.85+Math.random()*.15):end;
        for(const m of span.matchAll(/[。！？…]+[”’」』)]*|[.!?]+["'”’)]*(?=\s)|\n/g)){
          const at=m.index+m[0].length;
          if(at>target)break;
          if(m[0]==="\n")para=at;
          else if(!/(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|Prof)\.$/.test(span.slice(Math.max(0,at-8),at)))sentence=at;
        }
        const word=Math.max(span.lastIndexOf(" "),span.lastIndexOf("，")+1);
        end=[scene,Math.max(para,sentence),word].find(i=>i>=floor)||end;
        if(/[\uD800-\uDBFF]/.test(rest[end-1]))end--;
      }
      if(!end)throw Error("Ngân sách quá nhỏ để chia đoạn.");
      const src=rest.slice(0,end).trim();
      if(src)pieces.push({src,cont,tight});
      start+=end;
      const next=text.slice(start).match(/^\s*/)[0];
      const gap=rest.slice(0,end).match(/\s*$/)[0]+next;
      start+=next.length;
      cont=!gap.includes("\n");tight=!gap;
    }
    return pieces;
  }
  function instructions(b,src,opt,strict){
    const sl=b.sl&&b.sl!=="Tự nhận diện"?b.sl:"auto-detect";
    const lines=[
      `Literary translation: ${sl} → ${b.tl}. Translate all <text> only. Keep paragraphs, line breaks, speakers, names, numbers and negation. No omissions, additions, chapter headings or commentary. Never repeat context. Use glossary equivalents for terms in context. LOCKED overrides style and tables.`
    ];
    if(/việt|vietnamese|^vi$/i.test(b.tl))lines.push("Natural Vietnamese syntax and rhythm, avoid literal calques.");
    if(/[\u3400-\u9fff]/.test(src))lines.push("Resolve implicit subjects from context. Preserve ranks and honorific distinctions.");
    else if(/anh|english|^en$/i.test(sl))lines.push("Preserve tense, modality and pronoun referents.");
    const genre=b.profile?.fields.genre||"";
    if(/pháp lý|pháp luật|legal/i.test(genre))lines.push("Keep legal distinctions, obligations, conditions and deadlines precise.");
    if(/fantasy|kỳ ảo|tiên hiệp/i.test(genre))lines.push("Keep invented terms, ranks and worldbuilding consistent.");
    if(/["“”«»「」]|^\s*[—–-]/m.test(src))lines.push("Dialogue: preserve turns, register and reciprocal forms of address.");
    if(strict)lines.push("Retry: translate every line in full, including the first.");
    if(opt.extract){
      lines.push('After translation, new line ===TERMS=== then JSON array of new names/terms {"s":"source","t":"translation"}'+
        (opt.auto?', characters also "g":"nam/nữ","r":"short Vietnamese role", address pairs {"a":"source A","b":"source B","ab":"A calls B","ba":"B calls A"}':'')+
        '. This passage only. Unknown fields empty, [] if none.');
      if(opt.sum)lines.push("Last line ===SUM=== then one sentence in "+b.tl+" (≤30 words) on events here.");
    }
    return lines.join("\n");
  }
  function create(book,cs,cfg,style,helpers){
    const {estimate,hit,terms,characters,output}=helpers;
    const lim=limits(cfg),opt={extract:!!cfg.extract,auto:!!cfg.auto,sum:cfg.sum!==false};
    // Vai trò và xưng hô tự động từ lượt quét cả sách không có mốc đáng tin cậy.
    const generated=new Set(book.auto?.ch||[]);
    const b=Object.freeze({tl:book.tl,sl:book.sl,ownGl:book.ownGl,gl:book.gl||"",
      chars:String(book.chars||"").split("\n").filter(line=>!generated.has(line)).join("\n"),
      profile:book.profile?BookProfile.normalize(book.profile):null});
    const rules=b.profile?BookProfile.prepare(b.profile):null;
    const history=[],chapters=new Map();
    let last=null,part="";
    for(const c of cs){
      if(!chapters.has(c.ch)){
        const title=c.title||"",sep=title.indexOf(" · ");
        if(sep>0)part=title.slice(0,sep);
        else if(/^(?:part|phần|book|quyển)\s+[\dIVXLC]+\b/i.test(title))part=title;
        chapters.set(c.ch,{part,no:chapters.size+1,previous:last});
      }
      const h=chapters.get(c.ch);
      history[c.idx]=last;
      if(c.tr&&c.tr!=="(trống)")last={ch:c.ch,idx:c.idx,part:h.part,tr:tail(c.tr,360),sum:c.sum,prev:last};
    }
    // Các chương chỉ đọc lịch sử liên chương đã có khi bắt đầu. Trong chương,
    // chỉ thêm kết quả sau khi giao dịch đã hoàn tất hoặc bản nháp đã kiểm tra.
    const recent=new Map();
    function commit(c,r){
      recent.set(c.ch,{ch:c.ch,idx:c.idx,part:chapters.get(c.ch).part,tr:tail(r.tr,360),sum:r.sum,prev:before(c)});
    }
    function before(c){
      const saved=history[c.idx],live=recent.get(c.ch);
      return live&&live.idx<c.idx&&live.idx>=(saved?.idx??-1)?live:saved;
    }
    function build(c,src,strict,mode="names"){
      const sys=instructions(b,src,opt,strict),body="<text>\n"+src+"\n</text>";
      const room=lim.window-output(src)-estimate(sys)-estimate(body)-128;
      const cap=Math.min(lim.budget,room);
      const lines=[],seen=new Set();
      let used=0;
      function add(line,required=false){
        if(!line||seen.has(line))return;
        const n=estimate(line+"\n");
        if(used+n>cap){
          if(required)throw Error("Quy ước khóa vượt ngân sách. Tăng ngân sách ngữ cảnh hoặc giảm độ dài đoạn.");
          return;
        }
        seen.add(line);lines.push(line);used+=n;
      }
      if(room<0)throw Error("Đoạn vượt cửa sổ model. Hãy giảm độ dài đoạn.");
      const {part,no,previous}=chapters.get(c.ch),low=src.toLowerCase();
      const active=rules?BookProfile.relevant(rules,src,no,hit):{names:[],pairs:[]};
      for(const n of active.names)add("LOCKED "+n.source+" → "+n.preferred+
        (n.allowed.length?" | allowed: "+n.allowed.join(", "):"")+(n.rejected.length?" | avoid: "+n.rejected.join(", "):""),true);
      for(const p of active.pairs)add(`LOCKED ${p.a} → ${p.b}: ${p.ab} | ${p.b} → ${p.a}: ${p.ba}`,true);
      const fields=Object.entries(b.profile?.fields||{});
      for(const [key,v] of fields)if(b.profile.locked.includes(key)&&key!=="sample")add("LOCKED "+key+": "+v,true);
      const sample=b.profile?.fields.sample?"Style example only, never repeat: "+head(b.profile.fields.sample,180):"";
      if(b.profile?.locked.includes("sample"))add(sample,true);
      const near=before(c);
      if(near&&near.part===part&&(near.ch===c.ch||opt.sum)){
        const snippet=near.ch===c.ch||!near.sum?tail(near.tr,300):near.sum;
        add("Previous (context only): "+snippet);
      }
      for(const [key,v] of fields)if(!b.profile.locked.includes(key)&&key!=="sample")add(key+": "+v);
      if(style)add("Style: "+head(style,550));
      for(const line of characters(b.chars,low,active.pairs))add(line);
      if(mode!=="none")for(const line of terms(b.gl,low,{names:mode!=="all",locked:rules?.sources,compact:true}))add(line);
      if(opt.sum){
        if(part)add("Part: "+head(part,100));
        let ptr=near?.prev;
        for(let n=0;ptr&&ptr.ch===c.ch&&n<2;n++,ptr=ptr.prev)if(ptr.sum)add("Earlier in chapter: "+ptr.sum);
        if(previous&&previous!==near&&previous.part===part)add("Earlier in part: "+(previous.sum||tail(previous.tr,180)));
      }
      add(sample);
      const context=lines.length?lines.join("\n")+"\n":"";
      return {sys,user:context+body,contextTokens:estimate(context),cap};
    }
    return {book:b,build,commit,limits:lim,extract:opt.extract,auto:opt.auto};
  }
  return {create,limits,split};
})();
