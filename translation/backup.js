/* ---------- Backup ---------- */
const backupStores=["books","chunks","styles","eds","edch"];
$("bk").onclick=async()=>{
  const d={v:1,at:new Date().toISOString()};
  // Chụp cả năm kho tại cùng một thời điểm. Không sao lưu cache và sổ chi phí.
  if($("bkKeys").checked){d.keys=allKeys();d.keyNames={...cfg.names};d.keyOff={...cfg.off}}
  try{
    await tx(backupStores,"readonly",(...stores)=>{
      stores.forEach((s,i)=>{s.getAll().onsuccess=e=>{d[backupStores[i]]=e.target.result}});
    });
    save(new Blob([JSON.stringify(d)],{type:"application/json"}),"dich-truyen-sao-luu-"+today()+".json");
  }catch(err){alert("Không sao lưu được. "+err.message)}
};
let restoring=false;
function canRestore(){
  if(restoring||running||edRunning){
    alert("Hãy chờ khôi phục xong hoặc dừng lượt dịch, đối chiếu và biên tập trước.");
    return false;
  }
  return true;
}
$("rs").onclick=()=>{if(canRestore())$("rsFile").click()};
$("rsFile").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";
  if(!f||!canRestore())return;
  let locked=false,committed=false;
  try{
    const d=JSON.parse(await f.text());
    if(!canRestore())return;
    if(!d||!Array.isArray(d.books)||!Array.isArray(d.chunks)||
       backupStores.some(key=>key in d&&!Array.isArray(d[key]))||
       d.keys!=null&&(!Array.isArray(d.keys)||d.keys.some(k=>typeof k!=="string")))
      throw Error("File không đúng định dạng sao lưu.");
    if(!confirm(`Khôi phục ${d.books.length} truyện, ${d.chunks.length} đoạn? Mục trùng ID sẽ bị ghi đè.`))return;
    locked=restoring=true;
    for(const panel of appPanels)panel.inert=true;
    if(globalThis.BookProfile)for(const b of d.books)if(b.profile)b.profile=BookProfile.normalize(b.profile);
    await restoreBooks(d);
    committed=true;
    // Tùy chọn khóa thuộc localStorage, chỉ ghép sau khi IndexedDB đã ghi thành công.
    if(Array.isArray(d.keys)){cfg.names=Object.assign({},d.keyNames,cfg.names);cfg.off=Object.assign({},d.keyOff,cfg.off);setKeys([...allKeys(),...d.keys])}
    [books,styles,eds]=await Promise.all([all("books"),all("styles"),all("eds")]);
    books.forEach(b=>b.pending=b.pending||[]);
    ed=null;edRows=[];book=null;chunks=[];
    renderStyles();renderAll();renderEdLib();renderEd();
    alert("Đã khôi phục xong.");
  }catch(err){
    alert((committed?"Đã ghi dữ liệu. Hãy tải lại trang để kiểm tra. ":"Không khôi phục được. ")+err.message);
  }finally{
    if(locked){
      restoring=false;
      for(const panel of appPanels)panel.inert=false;
    }
  }
};
