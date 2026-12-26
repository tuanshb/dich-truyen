/* ---------- State ---------- */
const PRESET={gemini:["","gemini-2.5-flash"],openai:["https://api.openai.com/v1","gpt-4o-mini"],deepseek:["https://api.deepseek.com/v1","deepseek-chat"],openrouter:["https://openrouter.ai/api/v1","openai/gpt-oss-120b:free"],custom:["",""]};
let cfg={memory:false,contextTokens:800,windowTokens:16384,prov:"gemini",key:"",model:"gemini-2.5-flash",base:"",delay:6,cap:0,max:3000,extract:true,sum:true,rpm:0,threads:3,passes:1,prescan:true,auto:true,rand:true,model2:"",tmo:100,rpd:0,tpm:0};
let books=[],styles=[],book=null,chunks=[],curCh=0,running=false,abort=null;
try{Object.assign(cfg,JSON.parse(localStorage.getItem("dichtruyen:cfg")||"{}"))}catch(e){}
const saveCfg=()=>{try{localStorage.setItem("dichtruyen:cfg",JSON.stringify(cfg))}catch(e){}};
const today=()=>new Date().toISOString().slice(0,10);
function usage(){try{const u=JSON.parse(localStorage.getItem("dichtruyen:use")||"{}");return u.d===today()?u:{d:today(),n:0}}catch(e){return{d:today(),n:0}}}
function bump(){const u=usage();u.n++;try{localStorage.setItem("dichtruyen:use",JSON.stringify(u))}catch(e){}showUse();updateBanner()}
function showUse(){$("use").textContent=`Hôm nay đã gọi ${usage().n} lượt${cfg.cap>0?" / "+cfg.cap:""}.`}
const SEED=[
["Tiên hiệp / kiếm hiệp","Giọng cổ trang. Ưu tiên từ Hán Việt cho tên người, địa danh, tông môn, cảnh giới, công pháp, pháp bảo (ví dụ: Luyện Khí, Trúc Cơ, Kim Đan). Xưng hô theo vai vế: ta/ngươi, huynh/đệ, sư phụ/đệ tử, tiền bối/vãn bối; nhân vật chính xưng 'ta'. Câu văn trang trọng, nhịp chắc, miêu tả giao đấu dứt khoát. Giữ nguyên tên riêng đã có trong thuật ngữ. Không dùng từ lóng hiện đại."],
["Ngôn tình hiện đại","Văn phong mềm mại, tự nhiên, thuần Việt. Xưng hô đời thường: anh/em, tôi/cậu, mình/bạn tuỳ quan hệ và độ thân thiết. Giữ sắc thái cảm xúc và những khoảng lặng trong lời thoại. Tránh Hán Việt nặng nề, tránh câu dài lê thê. Tên riêng giữ theo phiên âm quen thuộc hoặc theo thuật ngữ."],
["Đô thị / hệ thống / hài","Giọng hiện đại, nhanh, hơi hài hước. Dùng từ ngữ đời thường, được phép dùng khẩu ngữ phù hợp. Giữ nguyên các thuật ngữ game/hệ thống (cấp độ, kỹ năng, nhiệm vụ) theo bảng thuật ngữ. Lời thoại ngắn gọn, đúng chất nhân vật, không văn vẻ hoá."],
["Fantasy phương Tây / light novel","Giọng kể rõ ràng, giàu hình ảnh nhưng không cổ trang. Tên người và địa danh giữ nguyên dạng Latin hoặc phiên âm chuẩn, không Hán Việt hoá. Xưng hô dịch theo bối cảnh: bệ hạ, đại nhân, ngài, cậu, cô. Giữ nguyên danh xưng phép thuật, chủng tộc theo thuật ngữ. Với light novel, giữ nhịp độc thoại nội tâm và tiếng lóng của nhân vật."]];
