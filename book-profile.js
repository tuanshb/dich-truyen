// Hồ sơ đi cùng bản ghi sách. Không phụ thuộc model, giao diện hay khóa kết nối.
globalThis.BookProfile=(()=>{
  "use strict";
  const fields={
    genre:"Thể loại",voice:"Giọng kể",pov:"Điểm nhìn",language:"Ngôn ngữ và sắc thái",
    naming:"Cách dịch tên riêng",currency:"Tiền tệ và đơn vị",notes:"Chú thích lần đầu",sample:"Mẫu văn đã chọn"
  };
  const statuses={proposed:"Đề xuất",conflict:"Xung đột",locked:"Đã khóa"};
  const norm=s=>String(s??"").normalize("NFC").trim().toLowerCase();
  function string(value,max=180){
    if(value==null)return "";
    if(typeof value!=="string"||value.length>max)throw Error("Trường văn bản không hợp lệ hoặc vượt "+max+" ký tự.");
    return value.normalize("NFC").trim();
  }
  function list(a,limit=2000){
    if(a===undefined)return [];
    if(!Array.isArray(a)||a.length>limit)throw Error("Danh sách không hợp lệ hoặc vượt "+limit+" mục.");
    return a;
  }
  function names(a){return [...new Set(list(a,80).map(t=>string(t)).filter(Boolean))]}
  function status(r){
    const value=r.status??"proposed";
    if(typeof value!=="string"||!Object.prototype.hasOwnProperty.call(statuses,value))throw Error("Trạng thái quy ước không hợp lệ.");
    return value;
  }
  function number(n){
    if(!Number.isSafeInteger(n)||n<1)throw Error("Mốc chương phải là số nguyên dương.");
    return n;
  }
  function normalize(raw={}){
    if(!raw||typeof raw!=="object"||Array.isArray(raw)||("version" in raw&&raw.version!==1))throw Error("Phiên bản hồ sơ chưa được hỗ trợ.");
    const data={version:1,fields:{},locked:[],names:[],pairs:[]};
    for(const key of Object.keys(fields)){
      const value=string(raw.fields?.[key],key==="sample"?4000:600);
      if(value)data.fields[key]=value;
      if(list(raw.locked,20).includes(key))data.locked.push(key);
    }
    const seen=new Set();
    for(const row of list(raw.names)){
      const source=string(row.source),preferred=string(row.preferred);
      if(!source||!preferred)throw Error("Cần nhập tên gốc và tên chuẩn.");
      if(seen.has(norm(source)))throw Error("Tên gốc trùng: "+source);
      seen.add(norm(source));
      const allowed=names(row.allowed),rejected=names(row.rejected);
      const yes=new Set([preferred,...allowed].map(norm));
      if(rejected.some(t=>yes.has(norm(t))))throw Error("Dạng vừa cho phép vừa bị bác: "+source);
      data.names.push({source,preferred,allowed,rejected,status:status(row)});
    }
    const groups=new Map();
    for(const row of list(raw.pairs)){
      const a=string(row.a),b=string(row.b),ab=string(row.ab),ba=string(row.ba);
      const from=number(row.from??1),to=row.to==null?null:number(row.to),scene=string(row.scene);
      if(!a||!b||norm(a)===norm(b)||!ab||!ba||to!==null&&from>to)throw Error("Kiểm tra cặp nhân vật, hai cách gọi và khoảng chương.");
      const pair={a,b,ab,ba,from,to,scene,status:status(row)};
      const key=pairKey(pair),prev=groups.get(key)||[];
      if(prev.some(p=>norm(p.scene)===norm(scene)&&p.from<=(to??Infinity)&&from<=(p.to??Infinity)))
        throw Error("Hai mốc xưng hô chồng nhau cho "+a+" và "+b+". Hãy tách khoảng chương hoặc thêm dấu hiệu cảnh.");
      groups.set(key,[...prev,pair]);
      data.pairs.push(pair);
    }
    return data;
  }
  const pairKey=p=>JSON.stringify([norm(p.a),norm(p.b)].sort());
  function encode(profile,markdown=false,secrets=[]){
    const data=normalize(profile);
    const json=JSON.stringify(data,null,2);
    if(secrets.some(k=>k&&json.includes(JSON.stringify(k).slice(1,-1)))||/(?:sk-[\w-]{16,}|AIza[\w-]{30,}|Bearer\s+[A-Za-z0-9_.-]{16,})/i.test(json))
      throw Error("Phát hiện khóa kết nối trong hồ sơ. Hãy xóa trước khi xuất.");
    if(!markdown)return json;
    const lines=["# Hồ sơ dịch sách · v1","", "## Quy ước"];
    for(const [key,v] of Object.entries(data.fields))lines.push("- "+fields[key]+(data.locked.includes(key)?" (khóa)":"")+" — "+v.replace(/\n/g," "));
    for(const n of data.names)lines.push("- "+n.source+" → "+n.preferred+" ("+statuses[n.status]+")");
    for(const p of data.pairs)lines.push("- "+p.a+" ↔ "+p.b+" · "+p.ab+" / "+p.ba+" · chương "+p.from+"–"+(p.to??"cuối"));
    const fence=String.fromCharCode(96).repeat(3);
    return [...lines,"","## Dữ liệu nhập lại","Chỉnh khối JSON bên dưới để nhập thay đổi.",fence+"json",json,fence,""].join("\n");
  }
  function decode(text){
    const block=text.trim().match(/\x60{3}json\s*\r?\n([\s\S]*?)\r?\n\x60{3}\s*$/i);
    const obj=JSON.parse(block?block[1]:text.trim());
    if(obj?.version!==1||!obj.fields||typeof obj.fields!=="object"||Array.isArray(obj.fields))throw Error("Cần hồ sơ JSON hoặc Markdown phiên bản 1.");
    return normalize(obj);
  }
  function merge(current,incoming){
    const data=normalize(current),other=normalize(incoming),skipped=[];
    for(const [k,v] of Object.entries(other.fields)){
      if(data.locked.includes(k)){if(data.fields[k]!==v)skipped.push(fields[k]);continue}
      data.fields[k]=v;
      if(other.locked.includes(k))data.locked.push(k);
    }
    for(const n of other.names){
      const i=data.names.findIndex(x=>norm(x.source)===norm(n.source));
      if(i<0)data.names.push(n);
      else if(data.names[i].status==="locked")skipped.push(n.source);
      else data.names[i]=n;
    }
    for(const p of other.pairs){
      const i=data.pairs.findIndex(x=>pairKey(x)===pairKey(p)&&norm(x.scene)===norm(p.scene)&&x.from<=(p.to??Infinity)&&p.from<=(x.to??Infinity));
      if(i<0)data.pairs.push(p);
      else if(data.pairs[i].status==="locked"||data.pairs[i].from!==p.from||data.pairs[i].to!==p.to)skipped.push(p.a+" / "+p.b);
      else data.pairs[i]=p;
    }
    return {profile:normalize(data),skipped};
  }
  function proposal(current,raw){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("AI không trả về hồ sơ hợp lệ.");
    const changes={};
    for(const key of Object.keys(fields)){
      if(key!=="sample"&&!current.locked.includes(key)&&typeof raw[key]==="string"&&raw[key].trim())changes[key]=string(raw[key],600);
    }
    if(!Object.keys(changes).length)throw Error("Không có đề xuất mới cho các trường chưa khóa.");
    return normalize({...current,fields:{...current.fields,...changes}});
  }
  // Tra cứu theo thứ tự hiển thị chương, không theo thứ tự phản hồi của API.
  const indexes=new WeakMap();
  function chapter(cs,c){
    let index=indexes.get(cs);
    if(!index){
      index=new Map();
      for(const item of cs)if(!index.has(item.ch))index.set(item.ch,index.size+1);
      indexes.set(cs,index);
    }
    return index.get(c.ch)??c.ch+1;
  }
  const prepared=new WeakMap();
  function prepare(raw){
    if(!raw)return null;
    let value=prepared.get(raw);
    if(!value){
      const data=normalize(raw),locked=data.names.filter(n=>n.status==="locked");
      const pairs=data.pairs.filter(p=>p.status==="locked");
      value={data,locked,sources:new Set(locked.map(n=>norm(n.source))),pairs,pairKeys:new Set(pairs.map(pairKey))};
      prepared.set(raw,value);
    }
    return value;
  }
  function relevant(rules,src,no,hit){
    const selected=new Map(),ambiguous=new Set(),text=norm(src);
    for(const p of rules.pairs){
      if(no<p.from||(p.to&&no>p.to)||!hit(p.a,text)||!hit(p.b,text))continue;
      if(p.scene&&!text.includes(norm(p.scene)))continue;
      const key=pairKey(p),old=selected.get(key);
      if(old?.scene&&p.scene)ambiguous.add(key);
      if(!old||p.scene)selected.set(key,p);
    }
    return {names:rules.locked.filter(r=>hit(r.source,text)),pairs:[...selected].filter(([k])=>!ambiguous.has(k)).map(([,v])=>v),ambiguous:[...ambiguous].map(k=>selected.get(k))};
  }
  function prompt(raw,src,no,hit,activeRules){
    const rules=prepare(raw);
    if(!rules)return "";
    const {data}=rules,active=activeRules||relevant(rules,src,no,hit),lines=[];
    for(const [key,v] of Object.entries(data.fields)){
      lines.push((data.locked.includes(key)?"[LOCKED] ":"")+fields[key]+" = "+(key==="sample"?v.slice(0,700):v));
    }
    for(const r of active.names)lines.push("[LOCKED] "+r.source+" → "+r.preferred+(r.allowed.length?" | allowed: "+r.allowed.join(", "):"")+(r.rejected.length?" | avoid: "+r.rejected.join(", "):""));
    for(const r of active.pairs)lines.push("[LOCKED] "+r.a+" addresses "+r.b+" as "+r.ab+"; "+r.b+" addresses "+r.a+" as "+r.ba);
    if(!lines.length)return "";
    return "Book conventions. Locked rules override other style and glossary suggestions. The sample is for style only, never output it.\n"+lines.join("\n")+"\n\n";
  }
  function filterTerms(raw,items){
    const rules=prepare(raw);
    if(!rules||!Array.isArray(items))return items;
    const keys=rules.pairKeys;
    return items.filter(x=>!rules.sources.has(norm(x?.s))&&!(x?.a&&x?.b&&keys.has(pairKey(x))));
  }
  function scan(raw,cs,hit){
    const rules=prepare(raw),groups=new Map();
    if(!rules)return [];
    function note(rule,c,text){
      const no=chapter(cs,c),k=JSON.stringify([no,rule]);
      if(!groups.has(k))groups.set(k,{rule,no,count:0,examples:[]});
      const g=groups.get(k);g.count++;
      if(g.examples.length<3)g.examples.push({idx:c.idx,text:text.slice(0,160)});
    }
    for(const c of cs){
      if(!c.tr||c.tr==="(trống)")continue;
      const active=relevant(rules,c.src,chapter(cs,c),hit),tr=norm(c.tr);
      for(const r of active.names){
        const bad=r.rejected.find(s=>hit(s,tr));
        if(bad)note(r.source+" · dạng bị bác “"+bad+"” → "+r.preferred,c,c.tr);
        else if(![r.preferred,...r.allowed].some(s=>hit(s,tr)))note(r.source+" · chưa thấy "+r.preferred,c,c.tr);
      }
      for(const p of active.ambiguous)note(p.a+" ↔ "+p.b+" · nhiều ngoại lệ cảnh cùng khớp",c,c.src);
      for(const p of active.pairs){
        if(!/[“"「『]|^[ \t]*[—–-]/mu.test(c.src))continue;
        if(!hit(p.ab,tr)&&!hit(p.ba,tr))note(p.a+" ↔ "+p.b+" · kiểm tra “"+p.ab+" / "+p.ba+"”"+(p.scene?" ("+p.scene+")":""),c,c.tr);
      }
    }
    return [...groups.values()].sort((a,b)=>a.no-b.no||a.rule.localeCompare(b.rule,"vi"));
  }
  return {fields,statuses,norm,normalize,encode,decode,merge,proposal,chapter,prepare,relevant,prompt,filterTerms,scan};
})();
