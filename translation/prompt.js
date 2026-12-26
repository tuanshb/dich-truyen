/* Cách đưa bảng thuật ngữ vào lời nhắc: names = chỉ tên riêng/thuật ngữ (mặc định), all = cả bảng, none = không gửi (dùng khi dịch thử so sánh) */
let GLM="names";
const fixNl=t=>String(t||"").replace(/\\n/g,"\n");
function charBlock(low,pairs){const b=charsBlock(book.chars,low,pairs);return b?[b.trim()]:[]}
function startMemory(context){
  if(!globalThis.TranslationMemory||!globalThis.BookProfile)throw Error("Chưa tải được bộ nhớ v37. Hãy tải lại trang hoặc tắt chế độ này.");
  const style=styles.find(s=>s.id===book.styleId)||styles[0];
  return TranslationMemory.create(book,context,cfg,style?.prompt,{
    estimate:estTok,output:outCap,hit:hitText,terms:glBlock,
    characters:(t,hay,pairs)=>charsBlock(t,hay,pairs,true)
  });
}
async function translateOnce(c,srcOv,depth,strict,mdl,context=chunks,memory=null){
  const src=srcOv||c.src,pv=context[c.idx-1];depth=depth||0;
  if(memory&&depth<2&&(src.length>memory.limits.max||estTok(src)>memory.limits.source)){
    const r=await splitTranslate(c,src,depth,context,memory);if(r)return r;
  }
  const {sys,user}=memory?memory.build(c,src,strict,GLM):legacyPrompt(c,src,strict,context);
  const meta={temp:strict?.5:.4,maxOut:outCap(src)};
  const hard=!!strict||src.length>3500||/[“”「」]|^\s*[—–-]|\d+[.,]\d+|[$€£]/m.test(src);
  const raw=await ask(sys,user,null,mdl||null,{meta,task:"translate",hard,explicit:!!mdl,
    context:[book.translationEpoch,c.idx,c.tr||"",GLM,depth],force:!!mdl||!!strict||context!==chunks,
    accept:out=>{
      const t=autoFix(fixNl(out.split(/===(?:TERMS|SUM)===/)[0])).trim();
      if(out.includes("===TERMS===")){
        const terms=out.split("===TERMS===")[1].split("===SUM===")[0].trim();
        if(!Array.isArray(JSON.parse(terms)))return false;
      }
      return !checkTr(src,t)&&(!HAN.test(t)||tlCjk());
    }});
  if(meta.trunc&&depth<2&&src.length>800){const r=await splitTranslate(c,src,depth,context,memory);if(r)return r}
  if((memory||cfg.ops?.enabled)&&meta.trunc){
    const e=new Error("Model trả về bản dịch bị cắt. Hãy giảm độ dài đoạn.");
    e.badOutput=true;throw e;
  }
  let rawS=String(raw),sum="";rawS=rawS.replace(/\n?[ \t]*===SUM===[ \t]*([^\n]*)/,(m0,x)=>{sum=x.trim();return""});
  let tr=rawS,terms=[];
  const i=rawS.indexOf("===TERMS===");
  if(i>=0){tr=rawS.slice(0,i);const m=rawS.slice(i).match(/\[[\s\S]*\]/);if(m)try{terms=JSON.parse(m[0])}catch(e){}}
  tr=fixNl(tr).trim();let ttl="";const tm=tr.match(/^===TITLE===[ \t]*(.*)\n?/);
  if(tm){ttl=tm[1].trim();tr=tr.slice(tm[0].length).trim()}
  if(!pv||pv.ch!==c.ch){const L0=tr.split("\n"),fl=(L0[0]||"").trim();if(fl&&fl.length<=80&&CH.test(fl)&&!/[.!?…"”»]$/.test(fl)){const rest=L0.slice(1).join("\n").trim();if(rest)tr=rest}}
  if(depth===0){const pv2=context[c.idx-1];if(pv2&&pv2.tr&&pv2.ch===c.ch)tr=trimOverlap(pv2.tr,tr)}
  return{tr,terms,ttl,sum};
}
function legacyPrompt(c,src,strict,context){
  const st=styles.find(s=>s.id===book.styleId)||styles[0],low=src.toLowerCase();

  const sys=["You are a professional literary translator working on fiction.",
    `Translate from ${book.sl&&book.sl!=="Tự nhận diện"?book.sl:"the source language (detect it automatically)"} into ${book.tl}.`,
    "Style guide from the reader:\n"+(st?st.prompt:""),
    "Rules: keep paragraph structure and line breaks; keep dialogue as dialogue; never summarize, omit or add content; use the glossary for names and terms; keep names consistent; write natural, fluent literary prose in the target language, never word-by-word Sino-Vietnamese (convert style) phrasing; follow the character table (if given) for names, gender, pronouns, forms of address and relationships. Never output chapter titles or chapter numbers inside the translation, and never repeat the context passage. Always translate the whole text, never skip the first lines.",
    cfg.extract&&cfg.auto?AUTO_FMT:cfg.extract?"Output format: first the translation only, with no notes. Then on a new line exactly ===TERMS=== followed by a JSON array of NEW proper nouns (character names, places, organizations, techniques, items, titles) found in this passage and missing from the glossary, as [{\"s\":\"source\",\"t\":\"your translation\"}]. Use [] if none.":"Output ONLY the translation, with no notes or commentary."].join("\n")+(cfg.extract&&cfg.sum!==false?"\nSummary line: as the very last line of your answer, write exactly ===SUM=== followed by one short sentence in "+book.tl+" (max 30 words) saying what happens in this passage.":"");
  const rules=book.profile?BookProfile.prepare(book.profile):null;
  const no=rules?BookProfile.chapter(context,c):0;
  const overrides=rules?BookProfile.relevant(rules,c.src,no,hitText):null;
  let user=rules?BookProfile.prompt(book.profile,src,no,hitText,overrides):"";
  user+=charBlock(low,overrides?.pairs).map(x=>x+"\n\n").join("")+(GLM==="none"?"":glBlock(book.gl,low,{soft:true,names:GLM!=="all",locked:rules?.sources}));
  /* Bộ nhớ cốt truyện: tóm tắt một câu của vài đoạn liền trước, giữ mạch xưng hô và quan hệ giữa các đoạn và chương */
  const sm=[];for(let k=c.idx-1;k>=0&&sm.length<4;k--)if(context[k].sum)sm.unshift(context[k].sum);
  if(sm.length&&cfg.sum!==false)user+="<story_so_far>\nBackground only, never translate or repeat it: "+sm.join(" ").slice(-600)+"\n</story_so_far>\n\n";
  const pv=context[c.idx-1];
  if(pv&&pv.tr&&pv.ch===c.ch)user+="<context>\nContext only: never translate it and never repeat it in your answer. End of the previous passage (already translated):\n"+pv.tr.slice(-400)+"\n</context>\n\n";
  if(strict)user+=`IMPORTANT: your previous answer was rejected (${typeof strict==="string"?strict:"empty, incomplete or not a translation"}). Translate the ENTIRE text between the <text> tags into ${book.tl} and output the full translation only.\n\n`;
  user+="Translate this text:\n<text>\n"+src+"\n</text>";
  return {sys,user};
}
/* Chia đôi một đoạn rồi dịch từng nửa (dùng khi bị cắt do hết độ dài hoặc bị bộ lọc chặn) */
