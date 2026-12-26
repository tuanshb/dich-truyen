// Cấu hình chung cho trang Dịch truyện. Mức duyệt và lựa chọn chạy tự động vẫn thuộc từng sách.
globalThis.ApiOpsUI=(()=>{
  "use strict";
  const A=globalThis.ApiOps;
  if(!A)return null;
  const manager=A.create(A.database(()=>db));
  let note,timer,busy=0;
  async function refresh(){
    if(!note)return;
    try{
      const d=await manager.read(today());
      note.textContent=`Hôm nay · ${d.calls} lượt · ${d.input} token vào, ${d.output} ra · tính cả dự phòng ${d.tokens} token · chi phí theo giá nhập ${(d.micro/1e6).toFixed(6)} · ${manager.hits()} lần dùng cache trong phiên.`+
        (d.unpriced?" Có "+d.unpriced+" lượt chưa có giá.":"")+
        (d.unknown||d.active?" Đang giữ dự phòng cho "+(d.unknown+d.active)+" lượt chưa rõ mức dùng.":"");
    }catch{note.textContent="Chưa đọc được sổ chi phí trên máy."}
  }
  function update(){clearTimeout(timer);timer=setTimeout(refresh,200)}
  function mount(){
    const root=$("opsPanel"),initial={...A.defaults,...cfg.ops},inputs={};
    function input(key,label,type,attrs={}){
      const e=type==="select"?el("select",{},...Object.entries(A.plans).map(([value,textContent])=>el("option",{value,textContent,selected:value===initial[key]}))):
        el(type==="textarea"?"textarea":"input",{...(type==="textarea"?{}:{type}),...attrs});
      if(type==="checkbox")e.checked=initial[key];else e.value=initial[key];
      inputs[key]=e;
      root.append(type==="checkbox"?el("label",{},e," "+label):el("label",{},label,e));
    }
    input("enabled","Bật kiểm soát API cho trang này","checkbox");
    input("plan","Cấu hình chi phí","select");
    root.append(el("p",{cls:"hint",textContent:"Tiết kiệm quét tại máy. Tiêu chuẩn dùng hồ sơ đã lưu và AI xét đoạn nghi vấn. Chất lượng cao xét toàn văn. Xuất bản kiểm định thêm từng đoạn. Chỉ chạy khi bạn chọn đối chiếu hoặc bật tự chạy cho sách."}));
    input("easy","Model đoạn dễ (trống dùng model chính)","text");
    input("hard","Model đoạn khó và phân xử","text");
    input("tokens","Tổng token mỗi ngày (0 = không giới hạn)","number",{min:0});
    input("cost","Trần tiền mỗi ngày (0 = không giới hạn)","number",{min:0,step:"any"});
    input("prices","Giá mỗi triệu token, mỗi model một dòng","textarea",{placeholder:"model | giá vào | giá ra",rows:3});
    input("output","Token đầu ra tối đa mỗi yêu cầu","number",{min:64,max:65536});
    input("parallel","Số yêu cầu đồng thời trong tab","number",{min:1,max:50});
    input("attempts","Tối đa lần gửi mỗi yêu cầu, kể cả thử lại","number",{min:1,max:20});
    input("timeout","Thời gian chờ mỗi lần gửi (giây)","number",{min:1,max:1800});
    input("cache","Dùng lại phản hồi hợp lệ trên máy trong 7 ngày","checkbox");
    note=el("p",{cls:"hint",role:"status"});
    const message=el("p",{role:"status"});
    function apply(){
      try{
        if(busy||running||edRunning||checking||mdBusy)throw Error("Chờ tác vụ đang chạy kết thúc để đổi cấu hình.");
        const raw={};
        for(const [k,e] of Object.entries(inputs)){
          if(e.type==="number"&&(!e.value||!e.checkValidity()))throw Error("Kiểm tra các giới hạn đã nhập.");
          raw[k]=e.type==="number"?Number(e.value):e.type==="checkbox"?e.checked:e.value.trim();
        }
        if([raw.easy,raw.hard,raw.prices].some(t=>allKeys().some(k=>k.length>=8&&t.includes(k))))throw Error("Không nhập khóa API vào tên model hoặc bảng giá.");
        const next=raw.enabled?A.settings(raw):raw;
        localStorage.setItem("dichtruyen:cfg",JSON.stringify({...cfg,ops:next}));
        cfg.ops=next;message.textContent=next.enabled?"Đã bật · "+A.plans[next.plan]:"Đã tắt kiểm soát API.";
        renderWs();refresh();
      }catch(e){message.textContent=e.message}
    }
    const clear=async()=>{
      if(busy||running||edRunning){message.textContent="Chờ tác vụ kết thúc trước khi xóa cache.";return}
      try{await manager.clear();message.textContent="Đã xóa cache. Sổ chi phí vẫn được giữ."}
      catch{message.textContent="Không xóa được cache."}
    };
    root.append(el("p",{cls:"hint",textContent:"Ngày mới bắt đầu lúc 07 giờ Việt Nam (UTC+7). Giới hạn tính từ khi bật trên trình duyệt này. Dự phòng cả đầu ra trước mỗi lượt gọi. Nhập giá cùng đơn vị tiền cho tất cả model, kể cả dự phòng. Giá này độc lập với ô ước tính chi phí. Cache chứa bản dịch trên thiết bị."}),
      el("div",{cls:"row"},el("button",{cls:"p",textContent:"Áp dụng",on:{click:apply}}),el("button",{textContent:"Xóa cache",on:{click:clear}})),message,note);
    root.ontoggle=refresh;refresh();
  }
  async function dispatch(sys,user,signal,mdl,opt,execute){
    const p=A.settings(cfg.ops),meta=opt.meta||(opt.meta={});
    if(cfg.tmo>0)p.timeout=Math.min(cfg.tmo,p.timeout);
    const provider=cfg.prov,base=cfg.base,primary=cfg.model;
    const target=A.route(p,mdl||primary,opt);
    const picked=()=>opt.explicit?target:pickModel(target!==primary&&OV.fb?null:target);
    const first=picked();
    const policy={p,picked,attempts:0,async send(model,call){
      if(++policy.attempts>p.attempts)throw A.stop("Đã hết số lần gửi cho yêu cầu này.");
      policy.model=model;
      return manager.slot(p.parallel,signal,()=>{
        if(provider!==cfg.prov||base!==cfg.base||primary!==cfg.model)throw A.stop("Kết nối AI đã đổi, hãy chạy tiếp.");
        return manager.meter(p,{sys,user,model,meta,day:today(),cap:cfg.cap,used:usage().n,signal},call);
      });
    }};
    busy++;
    try{
      const key=p.cache&&opt.accept&&!opt.force&&!first.includes(",")?await A.cacheKey(["ops-1",APP_VER,provider,base,first,book?.id,book?.profileRevision,
        opt.task,opt.context,meta.temp??.4,meta.maxOut,p.output,sys,user]).catch(()=>null):null;
      const result=await manager.cached(key,async save=>{
        const out=await execute(policy);
        if(save&&policy.model===first&&!meta.trunc&&!allKeys().some(k=>k&&out.includes(k))){
          try{if(opt.accept(out))await save(out)}catch{/* Kết quả không hợp lệ vẫn đi qua kiểm tra của tác vụ. */}
        }
        return {out};
      },signal,opt.accept);
      if(result.hit){
        meta.u=null;meta.trunc=false;lastTrunc=false;
        logw("i","Đã dùng cache cục bộ, không gọi API.");
      }
      return result.out;
    }finally{busy--;update()}
  }
  // Lượt kiểm tra có sinh văn bản cũng phải được tính vào sổ.
  async function probe(model,signal,call){
    const p=A.settings(cfg.ops),meta={maxOut:8};
    busy++;
    try{
      return await manager.slot(p.parallel,signal,()=>manager.meter(p,{sys:"",user:"Hi",model,meta,day:today(),cap:cfg.cap,used:usage().n,signal},async sig=>{
        bump();
        const r=await call(sig),j=await r.clone().json().catch(()=>({}));
        if(!r.ok)throw fail(r,j);
        const u=j.usageMetadata||j.usage;
        if(u)meta.u={incomplete:u.completion_tokens==null&&u.candidatesTokenCount==null,i:u.promptTokenCount??u.prompt_tokens,o:u.completion_tokens??(u.candidatesTokenCount||0)+(u.thoughtsTokenCount||0)};
        return r;
      }));
    }finally{busy--;update()}
  }
  return {mount,dispatch,probe,refresh};
})();
