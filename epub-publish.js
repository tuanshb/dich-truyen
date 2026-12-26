// Xuất có kiểm tra dùng chung phạm vi và quy tắc chọn văn bản với các nút xuất nhanh.
globalThis.EpubPublish=(()=>{
  "use strict";
  function language(value){
    const key=String(value||"").trim().toLowerCase().replace(/^tiếng\s+/,"");
    const codes=new Map([["việt","vi"],["vietnamese","vi"],["anh","en"],["english","en"],
      ["trung","zh"],["nhật","ja"],["hàn","ko"],["pháp","fr"],["đức","de"],["nga","ru"],["tây ban nha","es"]]);
    return codes.get(key)||(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(key)?key:"und");
  }
  const marker=/\[\^([a-zA-Z0-9_-]{1,64})\]/g;
  const definition=/^\[\^([a-zA-Z0-9_-]{1,64})\]:\s*(.*)$/;
  // Giữ nguyên chữ, vị trí và ký hiệu chú thích. Mỗi lần trỏ có một liên kết quay lại riêng.
  function paragraphs(text){
    const refs=new Map(),defs=new Set();
    let count=0;
    const rows=text.split("\n").map(line=>{
      const def=definition.exec(line);
      if(def){
        const key=def[1];
        if(!def[2]||defs.has(key))throw Error("Chú thích trống hoặc trùng [^"+key+"]");
        defs.add(key);
        return {key,line};
      }
      const html=esc(line).replace(marker,(tag,key)=>{
        if(!refs.has(key))refs.set(key,[]);
        const id="ref-"+(++count);
        refs.get(key).push(id);
        return '<a epub:type="noteref" id="'+id+'" href="#fn-'+key+'">'+tag+'</a>';
      });
      return {html};
    });
    for(const key of refs.keys())if(!defs.has(key))throw Error("Không có đích chú thích [^"+key+"] trong chương");
    return rows.map(({key,line,html})=>{
      if(!key)return "<p>"+html+"</p>";
      if(!refs.has(key))throw Error("Thiếu liên kết đến chú thích [^"+key+"]");
      const links=refs.get(key).map((id,i)=>'<a role="doc-backlink" href="#'+id+'">↩'+(i+1)+'</a>');
      return '<aside epub:type="footnote" id="fn-'+key+'"><p>'+esc(line)+'</p><div>'+links.join(" ")+'</div></aside>';
    }).join("");
  }
  function reviewWarning(c){
    const q=c.review;
    if(!q)return "";
    if(q.head!==c.tr||q.source!==c.src||q.audit?.stale)return "Kết quả đối chiếu đã cũ";
    const n=(q.pending?.length||0)+(q.alerts?.length||0)+(q.audit?.checked?0:q.audit?.issues?.length||0);
    return q.error?"Đối chiếu gặp lỗi":n?n+" vấn đề đối chiếu chưa xử lý":"";
  }
  function snapshot(editing){
    const owner=editing?ed:book,items=editing?edRows:expList(),state=editing?expEd:expDich;
    const r=clampRange(state,items.length),errors=[],warnings=[],chs=[];
    const title=owner.title?.trim()||"",author=owner.author?.trim()||"",lang=language(owner.tl);
    if(!title)errors.push("Thiếu tên sách.");
    if(!author)warnings.push("Chưa có tên tác giả.");
    if(lang==="und")warnings.push("Chưa nhận diện được ngôn ngữ đích.");
    if(!items.length)errors.push("Không có chương để xuất.");
    const source=editing?edRows:chunks;
    if(source.some((x,i)=>x.idx!==i))errors.push("Số thứ tự dữ liệu không liên tục. Hãy kiểm tra lại phạm vi.");
    if(editing){
      if(owner.n!=null&&owner.n!==items.length)errors.push("Số chương khác với dự án biên tập.");
    }else{
      const info=owner.check;
      if(owner.total!=null&&owner.total!==chunks.length&&owner.total!==active().length)
        errors.push("Số đoạn không khớp với dữ liệu truyện.");
      if(info?.kept!=null&&info.kept!==chapters().length)errors.push("Số chương không khớp với lần nhập.");
      if(info?.range)warnings.push("Chỉ nạp chương "+info.range.from+"–"+info.range.to+" của bản gốc.");
      if(info?.errors?.length)warnings.push("Khi nhập có "+info.errors.length+" chương tách chưa khớp bản gốc.");
      if(info?.seq?.length)warnings.push("Thứ tự chương khi nhập cần xem lại. "+info.seq.join(", "));
      warnings.push(...(info?.inputWarnings||[]));
    }
    const rho=!editing&&items.length?qaRho():1;
    const auditRequired=!editing&&typeof cfg!=="undefined"&&cfg.ops?.enabled&&cfg.ops.plan==="publish";
    let unchecked=0;
    items.slice(r.from-1,r.to).forEach((item,i)=>{
      const no=r.from+i,label="Chương "+no+" · ";
      let text,heading;
      if(editing){
        heading=item.trTitle||"Chương "+no;
        text=cleanText(bestTxt(item));
        if(item.note)warnings.push(label+item.note);
        if(item.status==="warn"&&!item.manual)warnings.push(label+(item.warns?.join(" · ")||"Cần xem lại bản biên tập"));
        if(!item.manual&&!item.s1)warnings.push(label+"Chưa qua bước biên tập đầu tiên");
      }else{
        heading=item.title;
        const missing=item.cs.filter(c=>!isTr(c)||!cleanText(c.tr)||cleanText(c.tr)==="(trống)");
        if(missing.length){
          errors.push(label+"Chưa dịch xong đoạn "+missing.map(c=>c.idx+1).join(", "));
          return;
        }
        text=cleanText(postProc(joinCs(item.cs,"tr"),owner));
        const row=qaChapter(item,no,rho);
        for(const note of [...row.bad,...row.warn])warnings.push(label+note);
        for(const c of item.cs){
          if(auditRequired&&!c.review?.audit)unchecked++;
          const note=reviewWarning(c);
          if(note)warnings.push(label+"Đoạn "+(c.idx+1)+" · "+note);
        }
      }
      if(!heading?.trim())errors.push(label+"Thiếu tiêu đề");
      if(!text||text==="(trống)")errors.push(label+"Không có nội dung sau xử lý");
      chs.push({title:heading,text});
    });
    if(unchecked)warnings.push(unchecked+" đoạn chưa được kiểm định AI theo gói Xuất bản.");
    const suffix=(r.all?"":" (chương "+r.from+"-"+r.to+")")+" (hoàn chỉnh)";
    return {id:owner.id,title,author,lang,chs,suffix,errors,warnings,from:r.from,to:r.to,total:items.length,editing};
  }
  async function prepare(data){
    const errors=data.errors.slice(),warnings=data.warnings.slice(),report={errors,warnings};
    if(errors.length)return report;
    try{
      const cover=await coverBytes(data.title,data.author);
      if(!cover)warnings.push("Không tạo được bìa. Sách chỉ có trang tên.");
      let no=data.from;
      const file=buildEpub(data.title,data.lang,data.chs,cover,data.suffix,{
        lang:data.lang,author:data.author,paragraphs:text=>{
          try{return paragraphs(text)}catch(e){throw Error("Chương "+no+" · "+e.message)}
          finally{no++}
        }
      });
      const stats=await EpubCheck.verify(file.blob,{...data,uid:file.uid,cover,css:EPUB_CSS},warnings);
      return {...report,...file,stats};
    }catch(e){errors.push(e.message);return report}
  }
  function describe(data,result){
    const {errors,warnings,stats}=result;
    const lines=[data.title+" · "+(data.editing?"Biên tập":"Dịch truyện"),
      "Phạm vi chương "+data.from+"–"+data.to+" / "+data.total,
      stats?"Đã mở lại EPUB và đối chiếu "+stats.chapters+" chương, "+stats.files+" tệp, "+stats.images+" ảnh, "+stats.fonts+" font, "+stats.notes+" chú thích.":"Chưa đạt điều kiện xuất.",
      "Lỗi chặn xuất ("+errors.length+")",...errors.map(s=>"• "+s),
      "Cảnh báo ("+warnings.length+")",...warnings.map(s=>"• "+s),
      "Đối chiếu theo văn bản dự án sau xử lý. Ảnh, định dạng và liên kết gốc không được nhập lại từ EPUB nguồn."];
    return lines.join("\n");
  }
  function section(editing){
    const status=el("pre",{cls:"nt",role:"status",style:"white-space:pre-wrap;overflow-wrap:anywhere;max-height:16em;overflow:auto"});
    const actions=el("div",{cls:"row"});
    const button=el("button",{textContent:"Kiểm tra EPUB hoàn chỉnh",on:{click:async()=>{
      actions.textContent="";
      status.textContent="Đang kiểm tra dữ liệu và mở lại tệp EPUB…";
      button.disabled=true;
      try{
        const data=snapshot(editing),result=await prepare(data),report=describe(data,result);
        status.textContent=report;
        const download=(name,fn)=>el("button",{textContent:name,on:{click:()=>{
          try{
            if(JSON.stringify(snapshot(editing))===JSON.stringify(data)){fn();return}
          }catch{}
          status.textContent="Dữ liệu hoặc phạm vi đã đổi. Hãy kiểm tra lại.";
          actions.textContent="";
        }}});
        if(result.blob)actions.append(download("Tải EPUB hoàn chỉnh",()=>save(result.blob,result.name)));
        actions.append(download("Tải báo cáo kiểm tra",()=>save(new Blob([report],{type:"text/plain;charset=utf-8"}),"kiem-tra-epub.txt")));
      }catch(e){status.textContent="Lỗi kiểm tra EPUB · "+e.message}
      finally{button.disabled=false}
    }}});
    return el("div",{},button,el("p",{cls:"hint",textContent:"Cần đủ nội dung trong phạm vi đã chọn. Cảnh báo vẫn cho phép tải. Kiểm tra tại máy, không gọi AI."}),status,actions);
  }
  return {section,snapshot,prepare,describe,paragraphs};
})();
