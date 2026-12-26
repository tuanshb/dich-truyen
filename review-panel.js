// Tích hợp đối chiếu trên các đoạn của tab Dịch truyện. Dùng chung hàng đợi API và IndexedDB.
globalThis.ReviewPanel=(()=>{
  "use strict";
  const R=globalThis.ReviewEngine;
  const modes={careful:"Thận trọng",smart:"Tự động thông minh",max:"Tự động tối đa"};
  const scopes={offline:"Chỉ quét và sửa kỹ thuật",suspect:"AI xét đoạn có cảnh báo",all:"AI xét mọi đoạn đã dịch"};
  const prefs=b=>({mode:"smart",scope:"suspect",series:"",autoRun:false,choices:[],...b.reviewPrefs});
  const hint=textContent=>el("p",{cls:"hint",textContent});
  const text=(tag,textContent)=>el(tag,{textContent});
  const selected=(c,q)=>q&&q.source===c.src&&q.head===c.tr;
  const signature=b=>JSON.stringify([b.profile,b.gl||"",b.chars||"",b.tl,b.sl,b.ownGl||false,b.reviewPrefs]);
  const stale=()=>Error("Dữ liệu đã thay đổi. Hãy mở lại truyện trước khi tiếp tục.");
  // So sánh lại ngay trong giao dịch ghi để phát hiện cả thay đổi từ tab khác.
  async function store(owner,changes,options,expected){
    if(book!==owner||signature(owner)!==expected)throw stale();
    const updated=Date.now(),changed=changes.some(({c,q})=>c.tr!==q.head);
    let failure;
    try{
      await tx(["books","chunks"],"readwrite",(bs,cs)=>{
        const request=bs.get(owner.id);
        function check(req,fn){
          req.onsuccess=()=>{
            try{fn(req.result)}
            catch(e){failure=e;req.transaction.abort()}
          };
        }
        check(request,b=>{
          if(!b||signature(b)!==expected)throw stale();
          if(options)b.reviewPrefs=options;
          if(changed)delete b.report;
          bs.put({...b,updated});
        });
        for(const {c,q} of changes){
          const before={tr:c.tr,src:c.src,stamp:c.review?.stamp};
          q.stamp=(before.stamp||0)+1;
          check(cs.get(c.id),row=>{
            if(!row||row.bookId!==owner.id||row.tr!==before.tr||row.src!==before.src||
              row.review?.stamp!==before.stamp||row.ch!==c.ch||row.idx!==c.idx)throw stale();
            if(row.tr!==q.head)delete row.sum;
            cs.put({...row,tr:q.head,review:q});
          });
        }
      });
    }catch(e){throw failure||e}
    for(const {c,q} of changes){
      if(c.tr!==q.head)delete c.sum;
      c.tr=q.head;c.review=q;
    }
    if(changed){delete owner.report;rhoC.b=null}
    if(options)owner.reviewPrefs=options;
    owner.updated=updated;
  }
  async function space(list){
    const storage=globalThis.navigator?.storage;
    if(!storage?.estimate)return;
    const info=await storage.estimate().catch(()=>null);
    if(!info?.quota)return;
    const reserve=list.reduce((n,c)=>n+6*(c.src.length+c.tr.length)+2048,0);
    if(info.quota-info.usage<reserve)throw Error("Không đủ dung lượng dự kiến để lưu lịch sử. Hãy sao lưu và giải phóng bộ nhớ.");
  }
  function choices(b,opt){
    const saved=new Map();
    if(opt.series&&!b.ownGl)for(const other of books){
      if(other===b||other.ownGl||other.reviewPrefs?.series!==opt.series)continue;
      for(const x of other.reviewPrefs.choices||[])if(x.scope==="series"){
        saved.set(x.key,saved.has(x.key)&&saved.get(x.key)!==x.action?"conflict":x.action);
      }
    }
    for(const x of opt.choices)saved.set(x.key,x.action);
    return saved;
  }
  const facts=t=>JSON.stringify([qaMoney,qaDates,qaMeasures].map(parse=>parse(t).map(x=>x.key)));
  function planOptions(opt){
    if(!cfg.ops?.enabled)return opt;
    if(!globalThis.ApiOps)throw Error("Chưa tải được kiểm soát chi phí.");
    return {...opt,scope:ApiOps.scope(cfg.ops.plan),publish:cfg.ops.plan==="publish"};
  }
  function context(b,c,opt,memory,force=false){
    const P=globalThis.BookProfile;
    if(b.profile&&!P)throw Error("Chưa tải được quy ước sách.");
    const data=b.profile?P.prepare(b.profile):null,no=data?P.chapter(chunks,c):0;
    const rel=data?P.relevant(data,c.src,no,hitText):{names:[],pairs:[],ambiguous:[]};
    const locked=t=>{
      const issues=[],low=t.normalize("NFC").toLowerCase();
      for(const n of rel.names)if(n.rejected.some(x=>hitText(x,low))||![n.preferred,...n.allowed].some(x=>hitText(x,low)))issues.push("Kiểm tra tên khóa "+n.preferred);
      for(const p of rel.pairs)if(/[“"「『]|^[ \t]*[—–-]/mu.test(c.src)&&!hitText(p.ab,low)&&!hitText(p.ba,low))issues.push("Kiểm tra xưng hô "+p.ab+" / "+p.ba);
      if(rel.ambiguous.length)issues.push("Nhiều quy ước cảnh cùng khớp");
      return issues;
    };
    const warnings=t=>{
      const out=locked(t);
      const missing=qaMissingNumbers(c.src,t).gone;
      if(!missing.length&&/\d/.test(c.src)&&!/[0-9]/.test(t))out.push("Kiểm tra số viết bằng chữ");
      if(missing.length)out.push("Kiểm tra số "+missing.slice(0,6).join(", "));
      qaLanguage(c.src,t,[{...c,tr:t}],out);qaDetails(c.src,t,out);
      if(!tlCjk()&&HAN.test(t))out.push("Còn chữ Hán");
      if(c.src.split("\n").length>=3&&t.split("\n").length<c.src.split("\n").length*.7)out.push("Kiểm tra số đoạn văn");
      return out;
    };
    const low=c.src.toLowerCase(),gl=glBlock(b.gl,low,{names:true,compact:true,locked:data?.sources});
    const rules=[data?P.prompt(b.profile,c.src,no,hitText,rel):"",
      ...charsBlock(b.chars,low,rel.pairs,true),...gl].filter(Boolean).join("\n");
    const nameForms=rel.names.flatMap(n=>[n.preferred,...n.allowed,...n.rejected]);
    const protectedWords=[...nameForms,...rel.pairs.flatMap(p=>[p.ab,p.ba]),
      ...gl.map(line=>line.split(" = ")[1]).filter(Boolean)];
    const model=cfg.model.trim(),second=fbList().find(x=>x!==model);
    const ai=opt.scope!=="offline";
    return {mode:opt.mode,ai,memory,locked,nameForms,protected:protectedWords,ambiguous:rel.ambiguous.length>0,
      job:JSON.stringify([1,opt.mode,opt.scope,ai?model:"",ai?second:"",rules,b.tl,b.sl]),
      facts,rules,warnings:warnings(c.tr),scan:warnings,
      publish:!!opt.publish,
      async ask(stage,sys,user,accept){
        if(!cfg.ops?.enabled&&!capLeft())throw {cap:true};
        if(abort.signal.aborted)throw new DOMException("Dừng","AbortError");
        const meta={temp:.1,maxOut:4096};
        const raw=await ask(sys,user,abort.signal,stage==="verify"&&second?second:model,{meta,review:true,task:stage,force,accept,
          context:[c.idx,b.profileRevision,opt.mode],independent:!!second,hard:stage==="compare"&&(warnings(c.tr).length>0||c.src.length>3500)});
        if(meta.trunc)throw Error("Kết quả bị cắt");
        return raw;
      }
    };
  }
  let opened=false,history=false,limit=30,status="",viewBook;
  async function run(b,opt,force=false){
    opt=planOptions(opt);
    const expected=signature(b),list=active().filter(isTr);
    const config=cfg.ops?.enabled?await ApiOps.cacheKey([cfg.prov,cfg.base,cfg.ops.easy,cfg.ops.hard,opt.publish,b.profileRevision]).catch(()=>null):null;
    if(!list.length)return "Chưa có đoạn nào đã dịch.";
    if(!Object.hasOwn(scopes,opt.scope)||!Object.hasOwn(modes,opt.mode))throw Error("Cần chọn lại chế độ đối chiếu.");
    const ai=opt.scope!=="offline";
    if(ai&&(!keys().length||!cfg.model.trim()))throw Error("Cần key và model cho chế độ AI. Có thể chọn quét kỹ thuật trên máy.");
    if(ai&&b.tl&&!/việt|vietnamese|^vi$/i.test(b.tl))throw Error("Chế độ biên tập AI này dành cho bản dịch tiếng Việt.");
    const reserve=force?list:list.filter(c=>!selected(c,c.review)||c.review.error);
    if(reserve.length)await space(reserve);
    const memory=choices(b,opt);
    let saved=0,failed=0,skipped=0,edits=0;
    for(const c of list){
      if(abort.signal.aborted)throw new DOMException("Dừng","AbortError");
      if(book!==b||signature(b)!==expected)throw stale();
      if(c.review&&c.review.source!==c.src){failed++;continue}
      const ctx=context(b,c,opt,memory,force);
      if(cfg.ops?.enabled)ctx.job=JSON.stringify([ctx.job,config||[cfg.prov,cfg.ops.easy,cfg.ops.hard,b.profileRevision],opt.publish]);
      const current=selected(c,c.review);
      if(opt.scope==="suspect"&&!ctx.warnings.length&&!c.review?.error)ctx.ai=false;
      if(current&&!force&&c.review.job===ctx.job&&!c.review.error&&(!opt.publish||c.review.audit&&!c.review.audit.stale)){skipped++;continue}
      say(`Đối chiếu đoạn ${c.idx+1} · đã lưu ${saved} · lỗi ${failed}`);
      const startRev=c.review?.rev||0,prior=c.review,src=c.src,tr=c.tr;
      let q,limitError;
      try{q=await R.process(c,{...ctx,force})}
      catch(e){if(!e.budget||!e.progress)throw e;q=e.progress;limitError=e}
      if(c.src!==src||c.tr!==tr||c.review!==prior)throw stale();
      if(!q){skipped++;continue}
      if(!ctx.ai&&!c.review&&!q.log.length&&!q.alerts.length&&!q.error){skipped++;continue}
      if(abort.signal.aborted)throw new DOMException("Dừng","AbortError");
      await store(b,[{c,q}],null,expected);
      if(limitError)throw limitError;
      edits+=q.log.filter(e=>e.inverse&&e.rev>startRev&&e.stage!=="user"&&!e.undoOf).length;
      if(q.error)failed++;
      saved++;
      if(ctx.ai&&cfg.delay>0&&c!==list.at(-1))await sleep(cfg.delay*1000,abort.signal);
    }
    return `Đã lưu ${saved} đoạn · bỏ qua ${skipped} đoạn không đổi · tự sửa ${edits} lỗi · ${failed} đoạn cần thử lại.`;
  }
  async function perform(fn){
    if(running||!book||globalThis.BookProfileUI&&!BookProfileUI.ready(book))return;
    running=true;abort=new AbortController();lock();opened=true;renderAll();
    try{status=await fn()||"Đã lưu."}
    catch(e){status=e.name==="AbortError"?"Đã dừng, giữ các đoạn đã lưu.":e.quota||e.cap?"Đã đến hạn mức, có thể tiếp tục sau.":e.message||"Không thể lưu thay đổi."}
    finally{running=false;unlock();renderAll();say(status)}
  }
  function button(label,fn,cls=""){
    return el("button",{type:"button",textContent:label,cls,disabled:running,on:{click:()=>perform(fn)}});
  }
  function select(labels,value){
    return el("select",{disabled:running},...Object.entries(labels).map(([k,v])=>el("option",{value:k,textContent:v,selected:k===value})));
  }
  const unresolved=q=>q.audit&&!q.audit.checked&&!q.audit.stale?q.audit.issues:[];
  function report(list){
    let checked=0,waiting=0;
    const lines=[];
    for(const c of list){
      const q=c.review,where="Đoạn "+(c.idx+1)+" · "+c.title;
      if(!isTr(c)||!selected(c,q)||!q.audit||q.audit.stale||q.error){
        lines.push(where+" · chưa kiểm định bản hiện tại");continue;
      }
      checked++;
      const pending=[...q.alerts,...q.pending.map(p=>p.block||p.reason),...unresolved(q).map(x=>"Dòng "+x.line+" · "+x.quote+" · "+x.reason)];
      waiting+=pending.length;
      if(pending.length)lines.push(where,...pending.map(x=>"- "+x));
      if(q.audit.checked)lines.push(where+" · đã duyệt ngoại lệ quan trọng");
    }
    return ["Kiểm định nội dung · "+checked+"/"+list.length+" đoạn · "+waiting+" việc tồn",...lines].join("\n");
  }
  function section(b){
    if(viewBook!==b){viewBook=b;opened=false;history=false;limit=30;status=""}
    const opt=prefs(b),root=el("details",{open:opened,cls:"bp rv"});
    const all=chunks.filter(c=>c.review),current=all.filter(c=>selected(c,c.review));
    const pending=current.flatMap(c=>c.review.pending.map(p=>({c,p})));
    const alerts=current.filter(c=>c.review.alerts?.length||c.review.error||unresolved(c.review).length||c.review.audit?.stale);
    const outstanding=pending.length+alerts.length+all.length-current.length;
    root.append(text("summary",`Đối chiếu và tự sửa · ${outstanding} việc cần xem`));
    root.ontoggle=()=>{if(root.isConnected)opened=root.open};
    const mode=select(modes,opt.mode),scope=select(scopes,opt.scope);
    if(cfg.ops?.enabled&&globalThis.ApiOps){
      scope.value=ApiOps.scope(cfg.ops.plan);scope.disabled=true;
      root.append(hint("Phạm vi theo cấu hình chi phí · "+ApiOps.plans[cfg.ops.plan]));
    }
    if(current.some(c=>c.review.audit)||cfg.ops?.enabled&&cfg.ops.plan==="publish"){
      root.append(el("button",{textContent:"Tải báo cáo kiểm định",disabled:running,on:{click:()=>save(new Blob([report(active())],{type:"text/plain;charset=utf-8"}),"kiem-dinh.txt")}}));
    }
    const series=el("input",{placeholder:"Tên bộ truyện (tùy chọn)",value:opt.series,maxLength:100,disabled:running||!!b.ownGl});
    const auto=el("input",{type:"checkbox",checked:opt.autoRun,disabled:running});
    const read=()=>({...opt,mode:mode.value,scope:cfg.ops?.enabled?opt.scope:scope.value,autoRun:auto.checked,series:b.ownGl?"":series.value.trim()});
    async function configure(start=false,force=false){
      const options=read();
      if(force&&!confirm("Xét lại cả đoạn đã xong, thay các đề xuất chưa duyệt trong phạm vi quét? Chế độ AI phát sinh thêm lượt gọi."))return "Giữ nguyên.";
      if(JSON.stringify(options)!==JSON.stringify(opt))await store(b,[],options,signature(b));
      return start?run(b,options,force):"Đã lưu tùy chọn của truyện.";
    }
    root.append(hint("Tự sửa kỹ thuật trên máy. AI đối chiếu rồi biên tập, có thể gọi thêm để xác minh. Chế độ tối đa cho phép phân xử thêm một lượt khi bất đồng. Chỉ sửa bản dịch trong tab này."),
      el("div",{cls:"row"},el("label",{},"Mức tự động",mode),el("label",{},"Phạm vi",scope)),
      el("label",{},"Ghi nhớ theo bộ",series),el("label",{},auto," Tự chạy sau khi dịch xong sách này (AI có thể tính phí)"),
      el("div",{cls:"row"},button("Chạy / tiếp tục",()=>configure(true),"p"),button("Lưu tùy chọn",()=>configure()),button("Xét lại từ đầu",()=>configure(true,true))),
      hint(status));
    if(!all.length||running)return root;
    const chNo=c=>globalThis.BookProfile?BookProfile.chapter(chunks,c):c.ch+1;
    const loc=(c,p)=>`Chương ${chNo(c)} · đoạn ${c.idx+1}`+(p?` · ký tự ${p.at+1}`:"");
    const grouped=new Map();
    for(const item of pending){
      const {c,p}=item;
      const k=p.block||p.kind==="unclear"||p.check&&p.check.decision!=="yes"?c.id+":"+p.id:R.key(p);
      if(!grouped.has(k))grouped.set(k,[]);
      grouped.get(k).push(item);
    }
    async function decide(items,action,remember,manual){
      const expected=signature(b),drafts=new Map(),p0=items[0].p;
      for(const {c,p} of items){
        if(!selected(c,c.review)||!c.review.pending.includes(p))throw stale();
        if(!drafts.has(c))drafts.set(c,R.begin(c));
        const q=drafts.get(c),ctx=context(b,c,opt);
        R.decide(q,p.id,action,ctx,manual);
        q.alerts=ctx.scan(q.head);
      }
      let next=null;
      if(remember!=="none"&&action!=="edit"){
        const key=R.key(p0);
        next={...opt,choices:[...opt.choices.filter(x=>x.key!==key),{key,action,scope:remember}]};
      }
      await store(b,Array.from(drafts,([c,q])=>({c,q})),next,expected);
      return `Đã xử lý ${items.length} đề xuất.`;
    }
    async function reverse(list,predicate,includeManual=false){
      const changes=[];let n=0,skipped=0;
      for(const c of list){
        if(!selected(c,c.review)){skipped++;continue}
        const q=R.begin(c),result=R.undo(q,predicate,includeManual);
        if(result.count){q.alerts=context(b,c,opt).scan(q.head);changes.push({c,q})}
        n+=result.count;skipped+=result.skipped;
      }
      if(changes.length)await store(b,changes,null,signature(b));
      return `Đã hoàn tác ${n} thay đổi · bỏ qua ${skipped} xung đột.`;
    }
    function toggle(label,fn){return el("button",{type:"button",textContent:label,disabled:running,on:{click:()=>{fn();renderWs()}}})}
    root.append(toggle(history?"Chỉ hiện việc tồn":"Mở toàn bộ lịch sử",()=>{history=!history;limit=30}));
    if(history){
      const kind=select(R.kinds,"technical");
      root.append(el("div",{cls:"row"},kind,button("Hoàn tác loại này",()=>reverse(all,x=>x.kind===kind.value)),
        button("Hoàn tác cả sách",()=>confirm("Hoàn tác các sửa đổi của chế độ này trên toàn sách?")?reverse(all,()=>true):"Giữ nguyên.")));
      for(const c of all.slice(0,limit)){
        const q=c.review,d=el("details",{},text("summary",loc(c)+" · "+q.log.length+" mục"));
        d.append(text("p","Gốc · "+q.source),text("p","Bản đầu · "+q.first),
          button("Hoàn tác chương",()=>reverse(all.filter(x=>x.ch===c.ch),()=>true)));
        for(const m of q.marks){
          const view=el("details",{},text("summary",R.stages[m.stage]+" · #"+m.rev));
          view.ontoggle=()=>{if(view.open&&view.childElementCount===1)view.append(text("p",R.snapshot(q,m.rev)))};
          d.append(view);
        }
        for(const e of q.log.slice().reverse()){
          d.append(text("p",`#${e.rev} · ${loc(c,e)} · ${e.action==="reject"?"Từ chối":R.stages[e.stage]} · ${e.reason}`),text("pre",e.before+" → "+e.after));
          if(e.inverse&&!e.undoOf&&e.kind!=="external"&&!q.log.some(x=>x.undoOf===e.rev))d.append(button("Hoàn tác #"+e.rev,()=>reverse([c],x=>x.rev===e.rev,true)));
        }
        root.append(d);
      }
    }else{
      for(const c of all.filter(x=>!selected(x,x.review)).slice(0,limit))root.append(hint(loc(c)+" · bản dịch đã đổi, chạy lại để cập nhật."));
      for(const c of alerts.slice(0,limit)){
        const q=c.review;
        root.append(text("p",loc(c)+" · "+(q.error?R.stages[q.error]+" chưa xong. Bấm Chạy / tiếp tục. ":"")+(q.alerts||[]).join(" · ")),
          el("details",{},text("summary","Xem song ngữ"),text("p",c.src),text("p",c.tr)));
        if(q.audit?.stale)root.append(hint("Bản dịch đã thay đổi. Chạy lại kiểm định."));
        if(unresolved(q).length){
          for(const x of unresolved(q))root.append(text("p","Quan trọng · dòng "+x.line+" · "+x.quote+" · "+x.reason));
          root.append(button("Đã duyệt ngoại lệ quan trọng của đoạn",async()=>{
            const draft=R.begin(c);draft.audit.checked=Date.now();
            await store(b,[{c,q:draft}],null,signature(b));
          }));
        }
        if(q.alerts?.length)root.append(button("Đã kiểm tra cảnh báo",async()=>{
          const draft=R.begin(c);draft.alerts=[];await store(b,[{c,q:draft}],null,signature(b));
        }));
      }
      for(const group of Array.from(grouped.values()).slice(0,limit)){
        const {p}=group[0],d=el("details",{},text("summary",R.kinds[p.kind]+" · "+group.length+" vị trí · "+p.before.slice(0,65)));
        root.append(d);
        d.ontoggle=()=>{
          if(!d.open||d.childElementCount>1)return;
          const remember=select({none:"Không ghi nhớ",book:"Nhớ cho sách này",...(!b.ownGl&&opt.series?{series:"Nhớ cho bộ "+opt.series}:{})},"none");
          const boxes=[];
          d.append(remember,hint("Bỏ chọn vị trí ngoại lệ để giữ lại trong hàng đợi."));
          if(p.block)d.append(hint("Đã chặn tự sửa. Kiểm tra nguyên tác trước khi nhập sửa tay."));
          for(const item of group){
            const {c,p}=item,box=el("input",{type:"checkbox",checked:true,disabled:running});
            boxes.push({item,box});
            const edit=el("textarea",{value:p.after,disabled:running,"aria-label":"Nội dung thay thế"});
            d.append(el("label",{},box," "+loc(c,p)),text("p","Gốc · "+c.src),text("p","Ngữ cảnh · "+c.tr.slice(Math.max(0,p.at-70),p.at+p.before.length+70)),text("p","Trước · "+p.before),text("p","Sau · "+p.after),
              hint([p.reason,p.block,p.check?.reason,p.judge?.reason].filter(Boolean).join(" · ")),edit,
              el("div",{cls:"row"},button("Lưu sửa tay",()=>decide([item],"edit","none",edit.value)),button("Từ chối",()=>decide([item],"reject",remember.value))));
          }
          const bulk=action=>{
            const items=boxes.filter(x=>x.box.checked).map(x=>x.item);
            return items.length?decide(items,action,remember.value):"Chưa chọn vị trí nào.";
          };
          if(!p.block)d.append(button("Duyệt các vị trí đã chọn",()=>bulk("approve"),"p"));
          if(group.length>1)d.append(button("Từ chối các vị trí đã chọn",()=>bulk("reject")));
        };
      }
      if(!outstanding)root.append(hint("Không còn việc cần duyệt."));
    }
    if((history?all.length:Math.max(alerts.length,grouped.size,all.length-current.length))>limit)root.append(toggle("Xem thêm",()=>{limit+=30}));
    return root;
  }
  return {section,run,store,context,choices,space,report,planOptions};
})();
