// Sổ theo ngày và cache cục bộ, dùng kho kv có sẵn. Không lưu khóa API.
globalThis.ApiOps=(()=>{
  "use strict";
  const plans={economy:"Tiết kiệm",standard:"Tiêu chuẩn",quality:"Chất lượng cao",publish:"Xuất bản"};
  const defaults={enabled:false,plan:"standard",cache:true,easy:"",hard:"",prices:"",tokens:0,cost:0,attempts:3,parallel:3,output:8192,timeout:100};
  const stop=message=>Object.assign(Error(message),{budget:true});
  const canceled=()=>new DOMException("Dừng","AbortError");
  function prices(text){
    const map=new Map();
    for(const row of text.split(/\r?\n/)){
      if(!row.trim())continue;
      const fields=row.split("|").map(s=>s.trim()),[name,i,o]=fields;
      if(!name||fields.length!==3||map.has(name)||![i,o].every(v=>/^\d+(?:\.\d+)?$/.test(v)&&+v<=1e9))
        throw stop("Kiểm tra bảng giá. Mỗi dòng cần tên model | giá vào | giá ra, không lặp model.");
      map.set(name,{i:+i,o:+o});
    }
    return map;
  }
  function settings(raw){
    const p={...defaults,...raw};
    if(!Object.hasOwn(plans,p.plan))throw stop("Cấu hình chi phí không hợp lệ.");
    for(const [key,min,max] of [["tokens",0,1e12],["cost",0,1e9],["attempts",1,20],["parallel",1,50],["output",64,65536],["timeout",1,1800]]){
      if(!Number.isFinite(p[key])||p[key]<min||p[key]>max||key!=="cost"&&!Number.isInteger(p[key]))
        throw stop("Giá trị "+key+" phải từ "+min+" đến "+max+".");
    }
    const rates=prices(p.prices);
    if(p.cost&&!rates.size)throw stop("Cần bảng giá khi bật trần tiền.");
    return p;
  }
  function scope(plan){
    return {economy:"offline",standard:"suspect",quality:"all",publish:"all"}[plan];
  }
  function route(p,model,opt){
    if(!p?.enabled||opt.explicit||!opt.task)return model;
    if(opt.task==="verify"&&opt.independent)return model;
    const hard=opt.hard||["verify","judge","audit"].includes(opt.task);
    return (hard?p.hard:p.easy)?.trim()||model;
  }
  function rate(p,model){
    // Nhà cung cấp có thể tự chọn trong danh sách OpenRouter.
    const map=prices(p.prices),rows=model.split(",").map(m=>map.get(m.trim()));
    if(rows.some(x=>!x)){
      if(p.cost)throw stop("Thiếu đơn giá model. Đã dừng trước khi gọi API.");
      return null;
    }
    return {i:Math.max(...rows.map(x=>x.i)),o:Math.max(...rows.map(x=>x.o))};
  }
  const fee=(r,i,o)=>r?Math.ceil(r.i*i+r.o*o):0; // phần triệu đơn vị tiền
  const blank=()=>({tokens:0,micro:0,calls:0,unpriced:0,unknown:0,active:0,input:0,output:0});
  function database(getDB){
    // get và put phải nằm trong cùng giao dịch, kể cả khi mở nhiều tab.
    function access(id,mutate){
      return new Promise((resolve,reject)=>{
        const t=getDB().transaction("kv",mutate?"readwrite":"readonly"),s=t.objectStore("kv");
        const r=s.get(id);let result,failure;
        t.oncomplete=()=>resolve(result);
        t.onabort=()=>reject(failure||t.error||stop("Không thể ghi ngân sách."));
        r.onsuccess=()=>{
          try{
            result=r.result?.v;
            if(mutate){result=mutate(result);s.put({id,v:result})}
          }catch(e){failure=e;t.abort()}
        };
      });
    }
    return {access,clear:()=>new Promise((resolve,reject)=>{
      const t=getDB().transaction("kv","readwrite");
      t.oncomplete=()=>resolve();t.onabort=()=>reject(t.error);
      t.objectStore("kv").delete(IDBKeyRange.bound("ops-cache:","ops-cache:\uffff"));
    })};
  }
  const validUsage=u=>Number.isSafeInteger(u?.i)&&u.i>0&&Number.isSafeInteger(u.o)&&u.o>=0&&!u.incomplete;
  const bytes=s=>new TextEncoder().encode(s).length;
  const dayKey=day=>"ops-day:"+day;
  async function cacheKey(spec){
    if(!globalThis.crypto?.subtle)return null;
    const b=new TextEncoder().encode(JSON.stringify(spec));
    const digest=await crypto.subtle.digest("SHA-256",b);
    return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  }
  function create(storage){
    let active=0,hits=0;
    const queue=[],busy=new Map();
    const read=async day=>(await storage.access(dayKey(day)))||blank();
    function pump(){
      while(queue.length&&active<queue[0].limit){
        const item=queue.shift();
        item.signal?.removeEventListener("abort",item.cancel);
        active++;item.resolve();
      }
    }
    async function slot(limit,signal,fn){
      if(signal?.aborted)throw canceled();
      await new Promise((resolve,reject)=>{
        const item={resolve,limit,signal};
        item.cancel=()=>{queue.splice(queue.indexOf(item),1);reject(canceled());pump()};
        signal?.addEventListener("abort",item.cancel,{once:true});queue.push(item);pump();
      });
      try{if(signal?.aborted)throw canceled();return await fn()}
      finally{active--;pump()}
    }
    async function ledger(id,change){
      try{return await storage.access(id,previous=>change(previous||blank()))}
      catch(e){if(e.budget)throw e;throw stop("Không cập nhật được sổ ngân sách. Tạm dừng gọi API.")}
    }
    async function meter(p,request,send){
      const {sys,user,model,signal,meta,day,cap,used}=request;
      const r=rate(p,model),id=dayKey(day);
      // UTF-8 và phần đệm khung tin nhắn là dự toán bảo thủ. Giữ đủ chỗ cho đầu ra.
      const input=bytes(sys)+bytes(user)+256,output=Math.min(meta.maxOut||p.output,p.output);
      const predicted=input+output,cost=fee(r,input,output);
      if(!Number.isSafeInteger(predicted)||!Number.isSafeInteger(cost))throw stop("Dự toán vượt phạm vi tính toán.");
      meta.maxOut=output;meta.limited=true;meta.u=null;meta.trunc=false;
      await ledger(id,d=>{
        if(cap>0&&Math.max(d.calls,used||0)>=cap)throw stop("Đã đủ lượt gọi hôm nay.");
        if(p.tokens&&d.tokens+predicted>p.tokens)throw stop("Không đủ ngân sách token cho lượt tiếp theo.");
        if(p.cost&&d.unpriced)throw stop("Hôm nay có lượt chưa định giá. Không thể xác định ngân sách tiền còn lại.");
        if(p.cost&&d.micro+cost>Math.floor(p.cost*1e6))throw stop("Không đủ ngân sách tiền cho lượt tiếp theo.");
        return {...d,calls:Math.max(d.calls,used||0)+1,active:d.active+1,tokens:d.tokens+predicted,
          micro:d.micro+cost,unpriced:d.unpriced+Number(!r)};
      });
      let sent=false,denied=false,timer;
      const controller=new AbortController(),cancel=()=>controller.abort();
      try{
        if(signal?.aborted)throw canceled();
        signal?.addEventListener("abort",cancel,{once:true});
        timer=setTimeout(()=>controller.abort(new DOMException("Hết thời gian chờ","TimeoutError")),p.timeout*1000);
        sent=true;
        const out=await send(controller.signal);
        if(controller.signal.aborted)throw controller.signal.reason||canceled();
        return out;
      }catch(e){
        denied=[400,401,403,404,429].includes(e.status);
        if(controller.signal.aborted&&!signal?.aborted)throw new DOMException("Hết thời gian chờ","TimeoutError");
        throw e;
      }finally{
        clearTimeout(timer);signal?.removeEventListener("abort",cancel);
        const u=validUsage(meta.u)?meta.u:!sent||denied?{i:0,o:0}:null;
        await ledger(id,d=>({...d,active:d.active-1,calls:d.calls-Number(!sent),unknown:d.unknown+Number(!u),
          unpriced:d.unpriced-Number(!r&&u?.i===0),
          tokens:d.tokens+(u?u.i+u.o-predicted:0),micro:d.micro+(u?fee(r,u.i,u.o)-cost:0),
          input:d.input+(u?.i||0),output:d.output+(u?.o||0)}));
      }
    }
    // Một ô cho mỗi tiền tố, luôn so toàn bộ mã. Tối đa 256 phản hồi trên thiết bị.
    const cell=k=>"ops-cache:"+k.slice(0,2);
    async function cached(key,fn,signal,accept){
      if(!key)return fn(null);
      while(busy.has(key)){
        await busy.get(key);
        if(signal?.aborted)throw canceled();
      }
      let release;
      busy.set(key,new Promise(done=>release=done));
      try{
        const row=await storage.access(cell(key)).catch(()=>null);
        if(signal?.aborted)throw canceled();
        if(row?.key===key&&row.until>Date.now()&&typeof row.out==="string"){
          let valid=true;
          try{if(accept)valid=accept(row.out)}catch{valid=false}
          if(valid){hits++;return {out:row.out,hit:true}}
        }
        return await fn(async out=>{
          if(!out?.trim()||bytes(out)>100000)return;
          await storage.access(cell(key),()=>({key,out,until:Date.now()+7*864e5})).catch(()=>{});
        });
      }finally{busy.delete(key);release()}
    }
    return {meter,read,slot,cached,hits:()=>hits,clear:storage.clear};
  }
  return {plans,defaults,scope,settings,route,create,database,cacheKey,stop};
})();
