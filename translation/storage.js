/* ---------- IndexedDB ---------- */
let db;
const openDB=()=>new Promise((ok,no)=>{const r=indexedDB.open("dichtruyen",3);r.onupgradeneeded=()=>{const d=r.result,h=n=>d.objectStoreNames.contains(n);if(!h("books"))d.createObjectStore("books",{keyPath:"id"});if(!h("styles"))d.createObjectStore("styles",{keyPath:"id"});if(!h("chunks"))d.createObjectStore("chunks",{keyPath:"id"}).createIndex("book","bookId");if(!h("eds"))d.createObjectStore("eds",{keyPath:"id"});if(!h("edch"))d.createObjectStore("edch",{keyPath:"id"}).createIndex("pid","pid");if(!h("kv"))d.createObjectStore("kv",{keyPath:"id"})};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=(st,m,fn)=>new Promise((ok,no)=>{
  const t=db.transaction(st,m);
  let r;
  t.oncomplete=()=>ok(r&&r.result);
  t.onabort=()=>no(t.error||new Error("Giao dịch IndexedDB bị hủy"));
  try{
    const names=Array.isArray(st)?st:[st];
    r=fn(...names.map(name=>t.objectStore(name)));
  }catch(e){
    // Nếu lệnh thứ hai ném lỗi đồng bộ, phải hủy cả lệnh đã xếp trước đó.
    t.abort();no(e);
  }
});
const put=(st,v)=>tx(st,"readwrite",s=>s.put(v));
const all=st=>tx(st,"readonly",s=>s.getAll());
