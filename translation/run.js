const say=(t,e)=>{const s=$("status");if(s){s.textContent=t;s.className=e?"e":""}else if(t)alert(t)};
let wl=null;
function unlock(){try{wl&&wl.release()}catch(e){}wl=null}
async function run(){
  if(running||!book)return;
  if(book.profile&&!globalThis.BookProfile){say("Chưa tải được quy ước đã lưu. Hãy tải lại trang.",1);return}
  if(globalThis.BookProfileUI&&!BookProfileUI.ready(book))return;
  if(!keys().length||!cfg.model.trim()){say("Hãy nhập API key và model ở mục Kết nối AI.",1);return}
  running=true;abort=new AbortController();lock();renderAll();
  OV.n=OV.until=OV.fb=OV.thr=OV.okc=OV.pm=OV.pn=OV.pb=0;G429=[];if(window.HanViet&&!tlCjk())HanViet.load().catch(()=>{});LS.calls=LS.ok=LS.err=LS.retry=LS.bad=0;const t0run=Date.now(),done0=chunks.filter(isTr).length,tk0={i:TK.i,o:TK.o,c:TK.c};logw("i",`Bắt đầu dịch · ${cfg.prov}/${cfg.model.trim()} · ${keys().length} key · còn ${active().filter(x=>!isTr(x)).length} đoạn chưa dịch.`);
  try{
    if(cfg.memory){
      if(!globalThis.TranslationMemory||!globalThis.BookProfile)throw Error("Chưa tải được bộ nhớ v37. Hãy tải lại trang hoặc tắt chế độ này.");
      const lim=TranslationMemory.limits(cfg);
      logw("i",`Prompt v37 · ngữ cảnh ≤ ${lim.budget} · nguồn ≤ ${lim.source} token ước tính mỗi đoạn.`);
    }
    if(cfg.memory||cfg.rand||liteCap()){if(liteCap())logw("i","Model lite: chia đoạn chưa dịch tối đa 3000 chữ để giữ văn phong.");await rechunk()}
    try{const c=await cleanFlagged();if(c.lines.length||c.kho)logw("ok",`Đã gỡ ${c.lines.length} thuật ngữ gợi ý nhầm khỏi bảng của ${c.books} truyện${c.kho?" và "+c.kho+" mục khỏi kho chung":""} (vd ${c.lines.slice(0,4).map(x=>x.s+"→"+x.t).join(", ")}).`)}catch(e){logw("wr","Không dọn được thuật ngữ gợi ý nhầm: "+e.message)}
    if(book.ownGl)logw("i","Truyện này chỉ dùng bảng thuật ngữ riêng: bỏ qua kho chung và từ điển đã lưu.");
    else try{await khoSuggest()}catch(e){logw("wr","Không dò được kho thuật ngữ chung: "+e.message)}
    if(cfg.prescan&&cfg.auto&&active().some(c=>!isTr(c)))await preScan();
    await translateAll();
    if(active().every(isTr)){
      say("Đã dịch xong nội dung. Đang dịch tên chương…");try{await translateTitles(true)}catch(e){if(e.budget)throw e}
      say("Hoàn tất toàn bộ truyện.");logw("ok","Hoàn tất toàn bộ truyện.");
      if(book.reviewPrefs?.autoRun&&!abort.signal.aborted){
        if(!globalThis.ReviewPanel||!globalThis.ReviewEngine)throw Error("Đã dịch xong nhưng chưa tải được đối chiếu tự động.");
        const result=await ReviewPanel.run(book,book.reviewPrefs);
        say(result);logw("i",result);
      }
    }
  }catch(e){
    if(e.name==="AbortError")say("Đã dừng. Tiến độ đã lưu.");
    else if(e.cap)say(`Đã dùng đủ ${cfg.cap} lượt hôm nay. Tiến độ đã lưu, hãy quay lại vào ngày mai.`);
    else if(e.quota){say("Có vẻ đã hết hạn mức của key. Tiến độ đã lưu, hãy bấm Dịch tiếp sau khi hạn mức được làm mới.",1);logw("er","Dừng vì hết hạn mức của key. Hãy bấm Dịch tiếp sau khi hạn mức được làm mới.")}
    else if(e.saveFailed){say(e.message+". Kiểm tra dung lượng lưu trữ rồi bấm Dịch tiếp để thử lại.",1);logw("er",e.message)}
    else{say("Lỗi: "+e.message+". Tiến độ đã lưu, bấm Dịch tiếp để thử lại.",1);logw("er","Dừng do lỗi: "+e.message)}
  }
  {const d=chunks.filter(isTr).length-done0,sec=Math.max(1,Math.round((Date.now()-t0run)/1000)),ti=TK.i-tk0.i,to=TK.o-tk0.o,tc=TK.c-tk0.c;
    logw("i",`Kết thúc lượt dịch · ${LS.ok} thành công, ${LS.err} lỗi, ${LS.retry} lần thử lại · ${d} đoạn mới dịch, ${LS.bad||0} kết quả bị loại do không hợp lệ · ${fmtS(sec)}`+(ti+to?` · token vào ${ti} (cache ${ti?Math.round(tc/ti*100):0}%), ra ${to}`:"")+".")}
  try{await qaSave(true)}catch(e){logw("er","Không lập được báo cáo: "+e.message)}
  await khoAfterRun();
  running=false;unlock();renderAll();
}
