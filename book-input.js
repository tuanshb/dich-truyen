// Chỉ lấy văn bản theo spine. Không gắn XHTML của sách vào DOM ứng dụng.
globalThis.BookInput=(()=>{
  "use strict";
  const limit=64*1024*1024;
  const decode=new TextDecoder();
  // Cùng cách tra thư mục trung tâm như reader.html, giới hạn dữ liệu giải nén.
  function archive(buffer){
    const data=new Uint8Array(buffer),view=new DataView(buffer);
    const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
    let end=data.length-22;
    while(end>=Math.max(0,data.length-65557)&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==data.length))end--;
    if(end<Math.max(0,data.length-65557))throw Error("Tệp EPUB không có thư mục ZIP hợp lệ.");
    const entries=new Map();
    let p=u32(end+16),remaining=limit;
    for(let i=0;i<u16(end+10);i++){
      if(u32(p)!==0x02014b50)throw Error("Lỗi danh mục ZIP của EPUB.");
      const len=u16(p+28),key=decode.decode(data.subarray(p+46,p+46+len));
      if(entries.has(key))throw Error("EPUB có đường dẫn trùng: "+key);
      entries.set(key,{offset:u32(p+42),method:u16(p+10),size:u32(p+24),bytes:u32(p+20),encrypted:u16(p+8)&1});
      p+=46+len+u16(p+30)+u16(p+32);
    }
    return async path=>{
      const e=entries.get(path);
      if(!e)throw Error("EPUB thiếu tệp "+path);
      if(e.encrypted)throw Error("Không hỗ trợ nội dung được mã hóa.");
      const offset=e.offset,start=offset+30+u16(offset+26)+u16(offset+28);
      if(u32(offset)!==0x04034b50||start+e.bytes>data.length||e.size>remaining)throw Error("EPUB bị lỗi hoặc văn bản vượt 64 MiB.");
      const bytes=data.subarray(start,start+e.bytes);
      remaining-=e.size;
      if(e.method===0&&e.size===e.bytes)return decode.decode(bytes);
      if(e.method!==8||!globalThis.DecompressionStream)throw Error("Trình duyệt không hỗ trợ kiểu nén của EPUB này.");
      const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const decoder=new TextDecoder(),parts=[];
      let size=0;
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.length;
        if(size>e.size){await reader.cancel();throw Error("Dung lượng giải nén khác khai báo.");}
        parts.push(decoder.decode(value,{stream:true}));
      }
      if(size!==e.size)throw Error("Nội dung EPUB không đầy đủ.");
      parts.push(decoder.decode());
      return parts.join("");
    };
  }
  function resolve(base,href){
    if(!href||/^\w+:|^\/\//.test(href))throw Error("Đường dẫn EPUB không hợp lệ.");
    const path=decodeURIComponent(href.split(/[?#]/)[0]);
    const parts=path.startsWith("/")?[]:base.split("/").slice(0,-1);
    for(const part of path.split("/")){
      if(part===".."){if(!parts.length)throw Error("Đường dẫn EPUB vượt thư mục gốc.");parts.pop()}
      else if(part&&part!==".")parts.push(part);
    }
    return parts.join("/");
  }
  const all=(doc,name)=>Array.from(doc.getElementsByTagNameNS("*",name));
  function xml(text){
    if(/<!ENTITY/i.test(text))throw Error("EPUB có khai báo thực thể XML không được hỗ trợ.");
    const doc=new DOMParser().parseFromString(text.replace(/&nbsp;/g,"&#160;"),"application/xml");
    if(all(doc,"parsererror").length)throw Error("Không đọc được cấu trúc XML của EPUB.");
    return doc;
  }
  function spine(opf,path){
    const manifest=new Map(all(opf,"item").map(node=>[node.getAttribute("id"),node]));
    const result=[];
    for(const ref of all(opf,"itemref")){
      if(ref.getAttribute("linear")==="no")continue;
      const node=manifest.get(ref.getAttribute("idref"));
      if(!node)throw Error("Mục trong spine không có trong danh mục EPUB.");
      if(/\bnav\b/.test(node.getAttribute("properties")||""))continue;
      if(!/html/i.test(node.getAttribute("media-type")||""))continue;
      result.push(resolve(path,node.getAttribute("href")));
    }
    if(!result.length)throw Error("Không tìm thấy chương văn bản trong spine.");
    return result;
  }
  // Giữ ranh giới của tiêu đề XHTML trước khi chuyển về văn bản phẳng.
  // Một số sách gộp nhiều mục đánh số vào cùng một tệp trong spine.
  function headingText(node){
    if(node.nodeType===3||node.nodeType===4)return node.nodeValue;
    if(node.localName==="br")return " ";
    if(/^(?:script|style|svg|noscript|iframe|object|template)$/i.test(node.localName))return "";
    return Array.from(node.childNodes,headingText).join("");
  }
  function extract(doc,outline,legacy=false){
    const body=all(doc,"body")[0];
    if(!body)throw Error("Chương EPUB thiếu phần thân.");
    const lines=[];
    let line="",title="";
    function flush(){
      const text=line.replace(/\s+/gu," ").trim();
      if(text)lines.push(text);
      line="";
    }
    function walk(node){
      if(node.nodeType===3||node.nodeType===4){line+=node.nodeValue;return}
      const tag=node.localName;
      if(tag==="a"&&node.getAttribute?.("role")==="doc-backlink"&&/^↩\d+$/.test(node.textContent))return;
      if(!tag||/^(?:script|style|nav|svg|noscript|iframe|object|template)$/i.test(tag))return;
      if(/^h[1-6]$/.test(tag)){
        flush();
        const t=(legacy?node.textContent:headingText(node)).replace(/\s+/gu," ").trim();
        if(!t)return;
        const first=!title&&!lines.length;
        outline?.push({level:+tag[1],at:lines.length,first,t});
        if(first){title=t;return}
        if(!legacy){lines.push(t);return}
      }
      const block=/^(?:p|br|div|section|article|li|h[1-6]|blockquote|hr|tr|td|pre|figcaption|dt|dd)$/i.test(tag);
      if(block)flush();
      for(const child of node.childNodes)walk(child);
      if(block)flush();
    }
    walk(body);flush();
    return {title,lines};
  }
  function splitPage(page,outline,warnings,key){
    // Chỉ tách các tiêu đề cùng cấp. Số trong đoạn văn, năm và số phần
    // không phải là mốc. Không bỏ phần dẫn trước mốc đầu tiên.
    const markers=[];
    for(const h of outline){
      const m=h.t.match(/^(?:(?:chapter|chương|section|mục)\s+)?(\d{1,3})[.)]?$/iu);
      if(m)markers.push({...h,num:+m[1]});
    }
    if(markers.length<2)return null;
    // Không nhầm số chương cha với các mục đánh số bên trong.
    const counts=new Map();
    for(const {level} of markers)counts.set(level,(counts.get(level)||0)+1);
    const level=[1,2,3,4,5,6].find(n=>counts.get(n)>=2);
    if(!level)return null;
    const cuts=markers.filter(h=>h.level===level);
    if(!cuts.some((h,i)=>i&&h.num>cuts[i-1].num))return null;
    if(outline.some(h=>h.level<level&&h.at>cuts[0].at))return null;
    const result=[],parent=cuts[0].first?"":page.title;
    if(cuts[0].at)result.push({title:parent,lines:page.lines.slice(0,cuts[0].at)});
    for(const [i,h] of cuts.entries()){
      const lines=page.lines.slice(h.at+(h.first?0:1),cuts[i+1]?.at);
      if(!lines.length){
        warnings.push("Tiêu đề không có nội dung, giữ nguyên tệp "+key);
        return null;
      }
      const label=/^\d/.test(h.t)?"Mục "+h.t:h.t;
      result.push({title:label+(parent?" · "+parent:""),lines,numbered:true});
    }
    return result;
  }
  function isImageFrontmatter(doc){
    const body=all(doc,"body")[0];
    if(!all(body,"img").length&&!all(body,"image").length)return false;
    return [body,...all(body,"*")].some(n=>
      /(?:^|\s)(?:cover|titlepage|title-page)(?:\s|$)/i.test(
        [n.getAttribute("class"),n.getAttributeNS?.("http://www.idpf.org/2007/ops","type"),n.getAttribute("id")].join(" ")));
  }
  async function epub(buffer,{legacy=false}={}){
    const read=archive(buffer),container=xml(await read("META-INF/container.xml"));
    const path=resolve("",all(container,"rootfile")[0]?.getAttribute("full-path"));
    const opf=xml(await read(path)),paths=spine(opf,path);
    const title=all(opf,"title")[0]?.textContent.replace(/\s+/gu," ").trim()||"";
    const author=all(opf,"creator")[0]?.textContent.replace(/\s+/gu," ").trim()||"";
    const sections=[],files=[],warnings=[],seen=new Set();
    let numbered=0,splitFiles=0;
    for(const [index,key] of paths.entries()){
      if(seen.has(key))warnings.push("Spine lặp tệp "+key);
      seen.add(key);
      const outline=[];
      let page,doc;
      try{doc=xml(await read(key));page=extract(doc,outline,legacy)}catch(e){throw Error(key+" · "+e.message)}
      // Trang tên do chính ứng dụng xuất không phải là một chương truyện.
      if(/(?:^|\/)titlepage\.xhtml$/i.test(key)&&page.title===title&&
          (page.lines.length===1||page.lines.length===2&&author&&page.lines[0]===author)&&
          /^(?:Bản dịch|Translation)$/.test(page.lines.at(-1)))continue;
      if(!page.lines.length){
        if(!page.title&&isImageFrontmatter(doc))continue;
        warnings.push("Không có thân bài hoặc cần OCR: "+key);
        if(!page.title)continue;
        page.lines.push(page.title);page.title="";
      }
      const fallback=(legacy?"Phần ":"Tệp ")+(index+1);
      const render=({title,lines})=>"## "+(title||fallback)+"\n"+lines.map(t=>t.replace(/^#/,"\\#")).join("\n");
      const whole=render(page);
      files.push(whole);
      const parts=splitPage(page,outline,warnings,key);
      if(parts&&legacy){
        numbered+=parts.filter(part=>part.numbered).length;
        sections.push(whole);
      }else if(parts){
        splitFiles++;
        for(const part of parts){
          sections.push(render(part));
          if(part.numbered)numbered++;
        }
      }else sections.push(whole);
    }
    if(!sections.length)throw Error("EPUB không có văn bản đọc được. Có thể cần OCR.");
    const prefix="# "+(title||"EPUB")+"\n";
    const data={title,text:prefix+sections.join("\n"),warnings,format:"epub"};
    if(legacy&&numbered)data.warnings.push(`Đối chiếu theo bố cục cũ. Có ${numbered} mục đánh số bên trong các tệp, bản đã lưu vẫn được giữ nguyên.`);
    if(splitFiles){
      data.byFile=prefix+files.join("\n");
      data.structure={numbered,splitFiles,files:files.length,other:sections.length-numbered};
    }
    return data;
  }
  async function open(file,readText,options){
    if(/\.epub$/i.test(file.name))return epub(await file.arrayBuffer(),options);
    return {text:await readText(file),title:"",warnings:[],format:/\.(?:md|markdown)$/i.test(file.name)?"md":"txt"};
  }
  function audit(parsed){
    const seen=new Map(),dups=[],ocr=[],gaps=[];
    let n=0;
    for(const [i,ch] of parsed.use.entries()){
      let hasText=false;
      for(const raw of ch.b){
        const text=raw.trim().replace(/\s+/g," ");
        if(!text)continue;
        n++;hasText=true;
        const pos="chương "+(i+1)+", đoạn "+n;
        if(text.length>=60){
          if(seen.has(text))dups.push(pos+" trùng "+seen.get(text));
          else seen.set(text,pos);
        }
        if(/\ufffd|[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(text)||(text.match(/\p{L}\d\p{L}/gu)||[]).length>=2)ocr.push(pos);
      }
      if(!hasText)gaps.push(ch.t);
    }
    const warnings=[];
    for(const [label,a] of [["Chương trống",gaps],["Đoạn có thể trùng",dups],["Có thể lỗi OCR hoặc mã hóa",ocr]])
      if(a.length)warnings.push(label+" ("+a.length+") · "+a.slice(0,3).join(", "));
    if(parsed.drop)warnings.push("Có nội dung trước tiêu đề bị loại khi tách. Kiểm tra phần mở đầu.");
    return warnings;
  }
  // So với tệp gốc sau khi bỏ khoảng trắng, không phụ thuộc vị trí cắt khối.
  function firstDifference(lines,chunks){
    const compact=s=>s.replace(/\s+/gu,"");
    const expected=lines.map(compact).filter(Boolean),actual=compact(chunks.map(c=>c.src).join(""));
    let pos=0;
    for(const [i,line] of expected.entries()){
      if(actual.startsWith(line,pos)){pos+=line.length;continue}
      if(expected[i+1]&&actual.startsWith(expected[i+1],pos))return "có thể thiếu đoạn "+(i+1);
      if(i>0&&actual.startsWith(expected[i-1],pos))return "có thể lặp đoạn "+i;
      return "khác từ đoạn "+(i+1);
    }
    return pos<actual.length?"dư nội dung sau đoạn "+expected.length:"";
  }
  return {archive,resolve,spine,extract,epub,open,audit,firstDifference};
})();
