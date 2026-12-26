/* ---------- Điều khiển từng bước: chạy / tạm dừng / tiếp tục / dừng ---------- */
let edCtl={step:0,paused:false,stop:false,waiter:null};
async function gate(){
  if(edCtl.stop)throw{stopped:true};
  while(edCtl.paused){await new Promise(res=>{edCtl.waiter=res});if(edCtl.stop)throw{stopped:true}}
}
function pauseEd(){if(edCtl.step){edCtl.paused=true;renderEd()}}
function resumeEd(){edCtl.paused=false;const w=edCtl.waiter;edCtl.waiter=null;if(w)w();renderEd()}
function stopEd(){edCtl.stop=true;edCtl.paused=false;const w=edCtl.waiter;edCtl.waiter=null;if(w)w();if(edAbort)edAbort.abort();renderEd()}
function stepDone(step){
  const n=edRows.length,done=step===1?edRows.filter(r=>r.s1).length:edRows.filter(r=>r.s2||!r.raw).length;
  return{n,done,any:done>0,all:n>0&&done===n};
}
function stepLine(step){
  const d=stepDone(step),mine=edRunning&&edCtl.step===step;
  const st=mine?(edCtl.paused?"Tạm dừng (sẽ chạy tiếp khi bạn bấm Tiếp tục)":"Đang chạy"):d.all?"Xong":d.any?"Đang dở hoặc đã dừng":"Chưa chạy";
  return `Bước ${step}: ${st} · ${d.done}/${d.n} chương`;
}
function stepBtns(step){
  const mine=edRunning&&edCtl.step===step,other=edRunning&&!mine,d=stepDone(step);
  if(mine)return[
    el("button",{cls:"p",textContent:edCtl.paused?`Tiếp tục bước ${step}`:`Tạm dừng bước ${step}`,on:{click:()=>edCtl.paused?resumeEd():pauseEd()}}),
    el("button",{textContent:`Dừng bước ${step}`,on:{click:stopEd}})];
  return[el("button",{cls:"p",disabled:other||d.all,textContent:d.all?`Bước ${step} đã xong`:d.any?`Tiếp tục bước ${step}`:`Bắt đầu bước ${step}`,on:{click:()=>runEd(step)}})];
}
/* Chạy một bước. Trả về "done", "stopped" hoặc "error". Tạm dừng chờ đến hết chương hiện tại. */
async function runStep(step,rows){
  if(edRunning||!ed)return"busy";
  const mdl=(ed.model||"").trim()||cfg.model.trim();
  if(!keys().length||!mdl){edSay("Hãy nhập API key và model ở mục Kết nối AI (tab Dịch truyện).",1);return"error"}
  edCtl={step,paused:false,stop:false,waiter:null};
  edRunning=true;edAbort=new AbortController();lock();renderEd();
  const commit=async r=>{await put("edch",r);ed.done=edRows.filter(x=>x.s1).length;await edSave();renderEd();renderEdLib()};
  let res="done";
  try{
    for(const r of rows){
      await gate();
      if(step===1&&!r.s1){
        if(!capOk())throw{cap:true};
        edSay(`Bước 1 · chương ${r.idx+1}/${edRows.length}`);
        await step1(r,mdl);r.s1=true;await commit(r);
        await sleep(Math.max(0,cfg.delay)*1000,edAbort.signal);
      }else if(step===2&&!r.s2){
        if(!r.raw){r.s2="skip";await commit(r);continue}
        if(!capOk())throw{cap:true};
        edSay(`Bước 2 · so sánh chương ${r.idx+1}/${edRows.length}`);
        await step2(r,mdl);r.s2=true;await commit(r);
        await sleep(Math.max(0,cfg.delay)*1000,edAbort.signal);
      }
    }
    const d=reportData(),sd=stepDone(step);
    edSay(sd.all?`Bước ${step} hoàn tất. Ký tự Trung còn sót: ${d.han}.`:`Bước ${step} chưa xong, còn ${sd.n-sd.done} chương.`,d.han>0);
  }catch(e){
    res="stopped";
    if(e.stopped)edSay(`Đã dừng bước ${step}. Tiến độ đã lưu, bấm Tiếp tục để chạy tiếp.`);
    else if(e.cap)edSay(`Đã dùng đủ ${cfg.cap} lượt hôm nay. Tiến độ đã lưu, hãy quay lại vào ngày mai.`,1);
    else if(e.name==="AbortError")edSay("Đã dừng. Tiến độ đã lưu.");
    else if(e.quota){edSay("Có vẻ đã hết hạn mức của key. Tiến độ đã lưu, hãy bấm tiếp tục sau khi hạn mức được làm mới.",1);res="error"}
    else{edSay("Lỗi: "+e.message+". Tiến độ đã lưu, bấm tiếp tục để thử lại.",1);res="error"}
  }
  edRunning=false;edCtl.step=0;edCtl.paused=false;unlock();renderEd();renderEdLib();
  return res;
}
async function runEd(mode,only){
  if(edRunning||!ed)return;
  const list=only||edRows;
  if(mode===0){if(await runStep(1,list)==="done")await runStep(2,list);return}
  await runStep(mode,list);
}
async function redoRow(r){
  if(edRunning)return;
  Object.assign(r,{s1:false,s2:false,out:"",out1:"",out2:"",dupRemoved:0,dupWarn:false,dupAI:false,edited:false,manual:false,rep:null,han:0,han1:0,notes:"",warns:[],status:"",lenWarn:null});
  if(r.segs){if(r.legacy)r.segs=null;else r.segs.forEach(g=>{delete g.o1;delete g.o2})}
  await put("edch",r);await runEd(0,[r]);
}

function reportData(){
  const rows=edRows,n=rows.length,withRaw=rows.filter(r=>r.raw).length;
  const s1=rows.filter(r=>r.s1).length,cmp=rows.filter(r=>r.rep&&r.rep.cov!=null);
  const W=cmp.reduce((a,r)=>a+r.rep.rawLen,0);
  const wcov=W?cmp.reduce((a,r)=>a+r.rep.cov*r.rep.rawLen,0)/W:null;
  const flagged=rows.filter(r=>r.s1).map(r=>{
    const m=r.rep?r.rep.miss.length:0,w=r.rep?r.rep.wrong.length:0,ex=r.rep?(r.rep.extra||[]).length:0,cov=r.rep?r.rep.cov:null;
    return{r,m,w,ex,cov,sev:m*2+w+ex+Math.ceil((r.han||0)/10)+(cov!=null&&cov<90?3:0)+(r.status==="warn"?1:0)};
  }).filter(x=>x.sev>0).sort((a,b)=>b.sev-a.sev);
  return{n,withRaw,s1,cmpN:cmp.length,missPct:wcov==null?null:100-wcov,
    han1:rows.reduce((a,r)=>a+(r.han1||0),0),han:rows.reduce((a,r)=>a+(r.han||0),0),
    noRaw:rows.filter(r=>!r.raw).map(r=>r.idx+1),flagged};
}
function reportText(){
  const d=reportData(),L=[];
  L.push("BÁO CÁO BIÊN TẬP: "+ed.title,"");
  L.push(`Tổng chương: ${d.n} (có bản gốc: ${d.withRaw})`);
  L.push(`Bước 1 đã xử lý: ${d.s1}/${d.n}`);
  L.push(`Bước 2 đã so sánh: ${d.cmpN}/${d.withRaw} chương có bản gốc`);
  L.push(`Ước tính dịch thiếu: ${d.missPct==null?"chưa có dữ liệu so sánh":d.missPct.toFixed(1)+"% (tính theo độ dài bản gốc)"}`);
  L.push(`Ký tự Trung còn sót: ${d.han1} sau bước 1, ${d.han} sau khi hoàn tất`);
  if(d.noRaw.length)L.push(`Chương không có bản gốc, không so sánh được: ${d.noRaw.join(", ")}`);
  L.push("","CHƯƠNG CẦN SỬA THỦ CÔNG (xếp theo mức độ):");
  if(!d.flagged.length)L.push("(không có)");
  d.flagged.forEach(x=>{
    L.push(`- Chương ${x.r.idx+1}: ${x.r.trTitle||""} | độ bao phủ ${x.cov==null?"chưa so sánh":x.cov+"%"} | ý thiếu ${x.m} | ý sai ${x.w} | Trung còn sót ${x.r.han||0}`);
    if(x.r.rep)repLines(x.r.rep).forEach(s=>L.push("    "+s));
    (x.r.warns||[]).forEach(s=>L.push("    ⚠ "+s));
  });
  return L.join("\n");
}
function renderReport(){
  const d=reportData(),sec=el("section",{},el("h2",{textContent:"Báo cáo"}));
  if(!d.s1&&!d.cmpN){sec.append(el("p",{cls:"hint",textContent:"Chạy Bước 1 và Bước 2 để có báo cáo."}));return sec}
  sec.append(el("pre",{cls:"nt",textContent:[
    `Bước 1 đã xử lý: ${d.s1}/${d.n} chương`,
    `Bước 2 đã so sánh: ${d.cmpN}/${d.withRaw} chương có bản gốc`,
    `Ước tính dịch thiếu: ${d.missPct==null?"chưa có dữ liệu so sánh":d.missPct.toFixed(1)+"% (tính theo độ dài bản gốc)"}`,
    `Ký tự Trung còn sót: ${d.han1} sau bước 1, ${d.han} sau khi hoàn tất`,
    d.noRaw.length?`Chương không có bản gốc, không so sánh được: ${d.noRaw.join(", ")}`:""].filter(Boolean).join("\n")}));
  sec.append(el("h2",{textContent:`Chương cần sửa thủ công (${d.flagged.length})`}));
  if(!d.flagged.length)sec.append(el("p",{cls:"hint",textContent:"Không có chương nào bị lỗi."}));
  d.flagged.slice(0,30).forEach(x=>sec.append(el("div",{cls:"tm",style:"grid-template-columns:2.4em 1fr auto"},
    el("span",{textContent:x.r.idx+1}),
    el("span",{textContent:`${x.r.trTitle||""} · ${x.cov==null?"chưa so sánh":"bao phủ "+x.cov+"%"} · thiếu ${x.m} · sai ${x.w}${x.r.han?" · Trung "+x.r.han:""}`}),
    el("button",{textContent:"Xem",on:{click:()=>{edShow=Math.max(edShow,x.r.idx+1);edOpen.add(x.r.id);renderEd()}}}))));
  if(d.flagged.length>30)sec.append(el("p",{cls:"hint",textContent:`Còn ${d.flagged.length-30} chương khác, xem trong file báo cáo.`}));
  sec.append(el("div",{cls:"row",style:"margin-top:8px"},el("button",{textContent:"Tải báo cáo (.txt)",on:{click:()=>save(new Blob([reportText()],{type:"text/plain;charset=utf-8"}),ed.title.replace(/[\\/:*?"<>|]+/g,"_")+"-bao-cao.txt")}})));
  return sec;
}
const edFinal=()=>edRows.map(r=>({title:r.trTitle||("Chương "+(r.idx+1)),text:cleanText(bestTxt(r))}));
async function edEpub(){
  if(!edRows.length)return;
  const r=clampRange(expEd,edRows.length),rows=edRows.slice(r.from-1,r.to);
  const all=rows.map(x=>({title:x.trTitle||("Chương "+(x.idx+1)),text:cleanText(bestTxt(x))})),chs=all.filter(c=>c.text),skip=all.length-chs.length;
  if(!chs.length){edSay("Không có chương nào có nội dung trong phạm vi đã chọn.",1);return}
  const suf=r.all?"":` (chương ${r.from}-${r.to})`;
  const cv=await coverBytes(ed.title,ed.author||"");
  epubFrom(ed.title,ed.tl,chs,cv,suf);
  edSay(`Đã xuất EPUB${suf}: ${chs.length} chương, đã bỏ dòng trống${skip?`, bỏ qua ${skip} chương không có nội dung`:""}.`);
}
function edTxt(){
  if(!edRows.length)return;
  const r=clampRange(expEd,edRows.length),rows=edRows.slice(r.from-1,r.to);
  const chs=rows.map(x=>({title:x.trTitle||("Chương "+(x.idx+1)),text:cleanText(bestTxt(x))})).filter(c=>c.text);
  if(!chs.length){edSay("Không có chương nào có nội dung trong phạm vi đã chọn.",1);return}
  const suf=r.all?"":` (chương ${r.from}-${r.to})`;
  save(new Blob([chs.map(c=>c.title+"\n\n"+c.text).join("\n\n\n")],{type:"text/plain;charset=utf-8"}),ed.title.replace(/[\\/:*?"<>|]+/g,"_")+suf+".txt");
  edSay(`Đã xuất TXT${suf}: ${chs.length} chương.`);
}
function renderEd(){
  const W=$("edWs");W.textContent="";
  if(!ed){W.append(el("section",{},el("p",{cls:"hint",textContent:"Chọn một dự án hoặc tạo dự án mới từ file. Truyện đã dịch xong ở tab Dịch truyện có nút Biên tập để chuyển sang đây."})));return}
  const dis=edRunning,o=ed.opts,done=edRows.filter(r=>r.s1).length,withRaw=edRows.filter(r=>r.raw).length,pct=edRows.length?done/edRows.length*100:0;
  const head=el("section",{},
    el("input",{value:ed.title,"aria-label":"Tên dự án",style:"font:600 17px Georgia,serif;margin-bottom:6px",on:{change:async e=>{const v=e.target.value.trim();if(v){ed.title=v;await edSave();renderEdLib()}else e.target.value=ed.title}}}),
    el("div",{cls:"bar"},el("i",{style:"width:"+pct+"%"})),
    el("pre",{cls:"nt",textContent:stepLine(1)+"\n"+stepLine(2)}),el("p",{cls:"hint",textContent:cleanLine()}),
    el("div",{cls:"row",style:"margin:10px 0"},
      ...stepBtns(1),...stepBtns(2),el("button",{disabled:edRunning,textContent:"Chạy tự động cả hai bước",on:{click:()=>runEd(0)}}),...dedupBtns(),
      el("button",{textContent:"Xuất EPUB",on:{click:edEpub}}),el("button",{textContent:"Xuất .txt",on:{click:edTxt}}),el("button",{disabled:edRunning,textContent:"Làm sạch lại",title:"Xoá dòng trống, ký tự đánh dấu, ghi chú của AI và từ rác",on:{click:cleanAll}}),el("button",{disabled:edRunning,textContent:"Quét tên riêng",title:"Tìm tên riêng viết khác nhau giữa các chương",on:{click:()=>{edNames=scanNames();renderEd()}}})),
    edRangeBox(),globalThis.EpubPublish?.section(true)||"",el("div",{id:"edStatus",role:"status"}),keepRow(),authorRow());
  const ck=(k,l)=>el("label",{cls:"chk"},el("input",{type:"checkbox",checked:o[k],disabled:dis,on:{change:async e=>{o[k]=e.target.checked;await edSave()}}})," "+l);
  const ss=stylePick(ed.styleId,async id=>{ed.styleId=id;await edSave()},{none:"(Không dùng văn phong)",disabled:dis});
  const ta=(label,key,ph,h,kind)=>{const t=el("textarea",{value:ed[key]||"",placeholder:ph,disabled:dis,style:"min-height:"+h+"px",on:{change:async e=>{ed[key]=e.target.value;await edSave()}}});return[el("label",{textContent:label}),t,...(kind?[docBar(()=>t,kind)]:[])]};
  const opt=el("section",{},el("h2",{textContent:"Việc cần làm"}),
    ck("spell","Soát chính tả, dấu câu, lỗi ngữ pháp"),ck("compare","So sánh với bản gốc: bổ sung phần dịch thiếu, sửa dịch sai nghĩa"),
    ck("gloss","Thống nhất thuật ngữ và tên riêng theo bảng chuẩn"),ck("pron","Soát xưng hô và quan hệ giữa các nhân vật"),ck("notes","Ghi chú các thay đổi chính của mỗi chương"),
    el("div",{cls:"row"},el("div",{},el("label",{textContent:"Văn phong giữ khi sửa"}),ss),
      el("div",{},el("label",{textContent:"Model riêng cho biên tập"}),el("input",{value:ed.model||"",placeholder:"Để trống = model ở Kết nối AI",disabled:dis,on:{change:async e=>{ed.model=e.target.value;await edSave()}}}))),
    ...ta("Hướng dẫn thêm (tùy chọn)","extra","Ví dụ: giữ giọng cổ trang, không đổi cách xưng hô đã thống nhất…",70),
    ...ta("Bảng thuật ngữ và tên riêng (theo mẫu)","gl",GL_PH,160,"gl"),
    ...ta("Bảng nhân vật và xưng hô (theo mẫu)","chars",CH_PH,160,"chars"),
    ...ta("Từ hoặc cụm từ rác cần xoá (mỗi dòng một mục, dòng chứa cụm này sẽ bị xoá)","junk","Ví dụ: tên trang web, câu quảng cáo…",70));
  const list=el("section",{},el("h2",{textContent:"Các chương"}),el("p",{cls:"hint",textContent:"Chương chưa biên tập hoặc không chọn \"Dùng bản đã sửa\" sẽ giữ nguyên bản dịch cũ khi xuất file."}));
  const nT=edRows.filter(r=>CJK1.test(r.trTitle||"")).length;
  if(nT)list.append(el("button",{disabled:dis,textContent:`Dịch ${nT} tên chương còn chữ Trung`,on:{click:fixAllTitles}}));
  edRows.slice(0,edShow).forEach(r=>{
    const open=edOpen.has(r.id),badge=bdg(r);
    list.append(el("div",{cls:"tm",style:"grid-template-columns:2.4em 1fr auto auto"},el("span",{textContent:r.idx+1}),
      el("span",{textContent:(r.trTitle||"(không tên)")+" · "+badge+(r.raw?"":" · không có bản gốc")+(r.note?" · "+r.note:"")}),
      el("button",{textContent:open?"Đóng":"Xem",on:{click:()=>{open?edOpen.delete(r.id):edOpen.add(r.id);renderEd()}}}),
      el("button",{textContent:"Làm lại",disabled:dis,on:{click:()=>redoRow(r)}})));
    if(open){
      const d=el("div",{style:"margin:4px 0 12px"});d.append(titleRow(r,dis));
      if(r.out){
        d.append(el("label",{cls:"chk"},el("input",{type:"checkbox",checked:r.accept,on:{change:async e=>{r.accept=e.target.checked;await put("edch",r)}}})," Dùng bản đã sửa khi xuất file"));
        if(r.dupRemoved)d.append(el("p",{cls:"hint",textContent:"Đã loại bỏ "+r.dupRemoved+" câu/đoạn lặp sau bước 2"+(r.dupAI?" (có soát thêm bằng AI).":".")}));if(r.dupLog&&r.dupLog.length)d.append(el("pre",{cls:"nt",textContent:"Đã xoá vì giống đoạn đứng trước (giữ bản đầu):\n"+r.dupLog.map(x=>"• ("+x.s+"%) "+x.t).join("\n")}));if(r.warns&&r.warns.length)d.append(el("pre",{cls:"nt",textContent:"⚠ "+r.warns.join("\n⚠ ")}));if(r.rep)d.append(el("pre",{cls:"nt",textContent:"Độ bao phủ "+(r.rep.cov==null?"n/a":r.rep.cov+"%")+"\n"+(repLines(r.rep).join("\n")||"Không có ý thiếu, thừa hoặc sai.")}));if(r.notes)d.append(el("pre",{cls:"nt",textContent:r.notes}));
        d.append(el("div",{cls:"row",style:"align-items:center"},el("label",{textContent:"Bản đã sửa (có thể chỉnh tay)"}),el("button",{textContent:"Mở toàn màn hình",on:{click:()=>openFs(r)}}),copyBtn(()=>r.out)),hlArea(r.out,{style:"min-height:180px",onChange:async v=>{r.out=v;r.edited=true;await put("edch",r)}}));
      }
      d.append(el("div",{cls:"row",style:"align-items:center"},el("label",{textContent:"Bản dịch hiện có"}),copyBtn(()=>r.tr)),el("textarea",{value:r.tr,readOnly:true,style:"min-height:120px"}));
      if(r.raw)d.append(el("div",{cls:"row",style:"align-items:center"},el("label",{textContent:"Bản gốc"}),copyBtn(()=>r.raw)),el("textarea",{value:r.raw,readOnly:true,style:"min-height:120px"}));
      list.append(d);
    }
  });
  if(edRows.length>edShow)list.append(el("button",{textContent:`Hiện thêm (còn ${edRows.length-edShow} chương)`,on:{click:()=>{edShow+=50;renderEd()}}}));
  W.append(head,dedupBox(),renderReport(),namesBox(),opt,list);
}
$("edGo").onclick=async()=>{
  const ft=$("edTr").files[0],fr=$("edRaw").files[0];
  if(!ft){alert("Hãy chọn file bản dịch (.txt).");return}
  const jl=$("edJunk").value.split("\n"),st=zeroSt();
  const c1=cleanJunk(await readTxt(ft),jl,{keepHeading:true});addSt(st,c1.stats);
  const rt=c1.text,T=chaptersOf(rt);
  if(!T.length){alert("File bản dịch không có nội dung.");return}
  let R=[];
  if(fr){const c2=cleanJunk(await readTxt(fr),jl,{keepHeading:true});addSt(st,c2.stats);R=chaptersOf(c2.text)}
  const base={title:$("edTitle").value.trim()||ft.name.replace(/\.txt$/i,""),sl:$("edSl").value,tl:$("edTl").value,gl:$("edGl").value,chars:$("edChars").value,styleId:"",extra:"",model:"",junk:$("edJunk").value,from:"",opts:{spell:true,compare:true,gloss:true,pron:true,notes:true}};
  let rows,msg;
  if(fr&&R.length&&$("edRebuild").checked){
    const R2=(R.length>1&&R[0].title==="Phần đầu")?R.slice(1):R;
    const res=rebuildByRaw(R2,rt),s2=res.stats;rows=res.rows;
    msg=`Đã ghép lại theo bản gốc: ${rows.length} chương. ${s2.anch} chương khớp theo tiêu đề có sẵn, ${s2.split} chương chia theo độ dài${s2.off?`, ${s2.off} chương lệch độ dài cần kiểm tra`:""}${s2.noTr?`, ${s2.noTr} chương chưa có bản dịch`:""}.`;
  }else{
    const pr=align(R,T);rows=pr.map(({t,r})=>({rawTitle:r?r.title:"",trTitle:t.title,raw:r?r.text:"",tr:t.text}));
    const fx=fixBoundaries(rows),off=flagOutliers(rows);
    msg=`Đã tạo dự án: ${T.length} chương dịch, ${R.length} chương gốc, ghép được ${pr.filter(x=>x.r).length}.${fx?` Đã chia lại ranh giới ${fx} cặp chương.`:""}${off?` ${off} chương lệch độ dài cần kiểm tra.`:""}`;
  }
  addSt(st,cleanRows(rows,jl));
  await createProject(base,rows,st);edSay(msg+" "+cleanLine());
};
