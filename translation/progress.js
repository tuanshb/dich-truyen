/* ---------- Run ---------- */
const active=()=>chunks.some(c=>c.title!=="Mở đầu")
  ?chunks.filter(c=>c.title!=="Mở đầu"):chunks.slice();
function progressOf(list){
  // Chỉ tính phần mở đầu khi sách không có chương khác.
  let total=0,done=0,introDone=0;
  for(const c of list){
    if(c.title==="Mở đầu"){if(isTr(c))introDone++;continue}
    total++;
    if(isTr(c))done++;
  }
  return {done:total?done:introDone,total:total||list.length};
}
function sync(){Object.assign(book,progressOf(chunks))}
// Chỉ công bố dữ liệu mới khi cả nội dung và tiến độ đã ghi thành công.
async function saveBookChunks(b,list,{changed=list,remove=[],fields={}}={}){
  const delta={...fields,...progressOf(list)};
  await tx(["chunks","books"],"readwrite",(cs,bs)=>{
    for(const id of remove)cs.delete(id);
    for(const c of changed)cs.put(c);
    bs.put({...b,...delta});
  });
  Object.assign(b,delta);
  if(b===book)rhoC.b=null;
}
async function editChunks(items,edit,fields={}){
  const b=book,selected=new Set(items),changed=[];
  const list=chunks.map(c=>{
    if(!selected.has(c))return c;
    const copy={...c};
    edit(copy);
    if(copy.tr!==c.tr&&copy.sum===c.sum)delete copy.sum;
    changed.push(copy);return copy;
  });
  await saveBookChunks(b,list,{changed,fields:{updated:Date.now(),...fields}});
  if(book===b)chunks=list;
}
// Khôi phục theo ID như trước. Đếm trên dữ liệu sau khi ghép, kể cả đoạn có sẵn.
async function restoreBooks(data){
  rhoC.b=null;
  // Các bản sao cũ có thể chỉ chứa truyện và đoạn. Mọi kho có mặt cùng ghi hoặc cùng hủy.
  const extra=["styles","eds","edch"].filter(name=>Array.isArray(data[name]));
  await tx(["chunks","books",...extra],"readwrite",(cs,bs,...stores)=>{
    for(const c of data.chunks)cs.put(c);
    stores.forEach((store,i)=>{for(const row of data[extra[i]])store.put(row)});
    const index=cs.index("book");
    for(const b of data.books){
      const request=index.getAll(b.id);
      request.onsuccess=()=>bs.put({...b,...progressOf(request.result)});
    }
  });
}
