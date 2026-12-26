/* ---------- Backup ---------- */
$("bk").onclick=async()=>{
  const snapshot={};
  await tx(["books","chunks"],"readonly",(bs,cs)=>{
    bs.getAll().onsuccess=e=>{snapshot.books=e.target.result};
    cs.getAll().onsuccess=e=>{snapshot.chunks=e.target.result};
  });
  const d={v:1,at:new Date().toISOString(),...snapshot,styles:await all("styles"),eds:await all("eds"),edch:await all("edch")};
  if($("bkKeys").checked){d.keys=allKeys();d.keyNames=cfg.names||{};d.keyOff=cfg.off||{}}
  save(new Blob([JSON.stringify(d)],{type:"application/json"}),"dich-truyen-sao-luu-"+today()+".json");
};
$("rs").onclick=()=>{if(running){alert("Hãy dừng lượt dịch trước.");return}$("rsFile").click()};
$("rsFile").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";if(!f)return;
  try{
    const d=JSON.parse(await f.text());
    if(!d||!Array.isArray(d.books)||!Array.isArray(d.chunks))throw new Error("File không đúng định dạng sao lưu.");
    if(!confirm(`Khôi phục ${d.books.length} truyện, ${d.chunks.length} đoạn? Mục trùng ID sẽ bị ghi đè.`))return;
    if(globalThis.BookProfile)for(const b of d.books)if(b.profile)b.profile=BookProfile.normalize(b.profile);
    await restoreBooks(d);
    if(Array.isArray(d.styles))await tx("styles","readwrite",s=>d.styles.forEach(v=>s.put(v)));
    if(Array.isArray(d.eds))await tx("eds","readwrite",s=>d.eds.forEach(v=>s.put(v)));
    if(Array.isArray(d.edch))await tx("edch","readwrite",s=>d.edch.forEach(v=>s.put(v)));
    if(Array.isArray(d.keys)){cfg.names=Object.assign({},d.keyNames,cfg.names);cfg.off=Object.assign({},d.keyOff,cfg.off);setKeys([...allKeys(),...d.keys])}
    books=await all("books");styles=await all("styles");books.forEach(b=>b.pending=b.pending||[]);
    eds=await all("eds");ed=null;edRows=[];book=null;chunks=[];renderStyles();renderAll();renderEdLib();renderEd();alert("Đã khôi phục xong.");
  }catch(err){alert("Không khôi phục được: "+err.message)}
};
