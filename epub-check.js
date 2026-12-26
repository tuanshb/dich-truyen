// Chỉ kiểm tra EPUB do buildEpub vừa tạo. ZIP lưu nguyên dữ liệu, không dùng ZIP64.
globalThis.EpubCheck=(()=>{
  "use strict";
  const decoder=new TextDecoder("utf-8",{fatal:true});
  const check=(ok,why)=>{if(!ok)throw Error(why)};
  function unpack(buffer){
    const bytes=new Uint8Array(buffer),v=new DataView(buffer),end=bytes.length-22;
    const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
    check(end>=0&&u32(end)===0x06054b50&&!u16(end+20)&&!u32(end+4),"Thiếu phần cuối ZIP.");
    const start=u32(end+16),count=u16(end+10),files=new Map();
    check(start+u32(end+12)===end&&count===u16(end+8),"Sai kích thước thư mục ZIP.");
    let p=start,local=0;
    for(let i=0;i<count;i++){
      check(p+46<=end&&u32(p)===0x02014b50&&u32(p+42)===local&&local+30<=start&&u32(local)===0x04034b50,
        "Sai vị trí mục ZIP số "+(i+1));
      const length=u16(p+28),size=u32(p+24),offset=local+30+length;
      check(p+46+length<=end&&offset+size<=start&&u16(local+26)===length&&
        !u16(p+30)&&!u16(p+32)&&!u16(local+28)&&u16(p+8)===2048&&u16(local+6)===2048&&
        !u16(p+10)&&!u16(local+8)&&[u32(p+20),u32(local+18),u32(local+22)].every(n=>n===size),
        "Cấu trúc ZIP khác định dạng xuất.");
      const key=decoder.decode(bytes.subarray(p+46,p+46+length)),body=bytes.subarray(offset,offset+size);
      check(key===decoder.decode(bytes.subarray(local+30,offset))&&!files.has(key)&&
        !key.includes("\\")&&key.split("/").every(x=>x&&x!=="."&&x!==".."),"Đường dẫn ZIP sai hoặc trùng · "+key);
      check(crc(body)===u32(p+16)&&u32(local+14)===u32(p+16),"Sai CRC · "+key);
      if(!i)check(key==="mimetype"&&size===20&&decoder.decode(body)==="application/epub+zip","Sai mimetype EPUB.");
      files.set(key,body);
      p+=46+length;
      local=offset+size;
    }
    check(count&&p===end&&local===start,"ZIP thiếu hoặc thừa dữ liệu.");
    return files;
  }
  const all=(node,tag,ns="*")=>Array.from(node.getElementsByTagNameNS(ns,tag));
  const attr=(node,key)=>node?.getAttribute(key)||"";
  const type=node=>node?.getAttributeNS("http://www.idpf.org/2007/ops","type");
  const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  function xml(files,key,root,ns){
    check(files.has(key),"Thiếu tệp "+key);
    const src=decoder.decode(files.get(key));
    check(!/<!ENTITY/i.test(src),"Khai báo thực thể XML · "+key);
    const doc=new DOMParser().parseFromString(src,"application/xml");
    check(!all(doc,"parsererror").length&&doc.documentElement.localName===root&&doc.documentElement.namespaceURI===ns,
      "XML hoặc không gian tên không hợp lệ · "+key);
    return doc;
  }
  function one(node,tag,ns){
    const nodes=all(node,tag,ns);
    check(nodes.length===1,"Thiếu hoặc trùng phần tử "+tag);
    return nodes[0];
  }
  async function image(bytes,key,warnings){
    const n=bytes.length;
    check(n>4&&bytes[0]===255&&bytes[1]===216&&bytes[n-2]===255&&bytes[n-1]===217,"Hỏng ảnh JPEG · "+key);
    const blob=new Blob([bytes],{type:"image/jpeg"});
    try{
      if(globalThis.createImageBitmap){
        const bitmap=await createImageBitmap(blob);
        try{check(bitmap.width&&bitmap.height,"Ảnh trống")}finally{bitmap.close()}
      }else if(globalThis.Image){
        const url=URL.createObjectURL(blob);
        try{const img=new Image();img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
      }else warnings.push("Chưa giải mã ảnh trên thiết bị này · "+key);
    }catch{throw Error("Không giải mã được ảnh · "+key)}
  }
  async function font(bytes,key,mime,warnings){
    const magic=String.fromCharCode(...bytes.subarray(0,4));
    const expected={"font/woff":"wOFF","font/woff2":"wOF2","font/otf":"OTTO","font/ttf":"\x00\x01\x00\x00"};
    check(bytes.length>=12&&magic===expected[mime],"Sai định dạng font · "+key);
    if(globalThis.FontFace){
      try{await new FontFace("KiemTraEPUB",bytes).load()}catch{throw Error("Không đọc được font · "+key)}
    }else warnings.push("Chưa giải mã font trên thiết bị này · "+key);
  }
  function inspectNotes(doc,key,text){
    const refs=all(doc,"a").filter(a=>type(a)==="noteref");
    const notes=all(doc,"aside").filter(a=>type(a)==="footnote");
    const tokens=text.match(/\[\^[a-zA-Z0-9_-]{1,64}\]/g)||[];
    check(tokens.length===refs.length+notes.length,"Thiếu liên kết chú thích · "+key);
    const returns=new Map();
    for(const ref of refs){
      const target=attr(ref,"href"),id=attr(ref,"id");
      check(id&&target==="#fn-"+ref.textContent.slice(2,-1),"Sai liên kết chú thích · "+key);
      if(!returns.has(target))returns.set(target,[]);
      returns.get(target).push("#"+id);
    }
    for(const note of notes){
      const id="#"+attr(note,"id"),back=all(note,"a").filter(a=>attr(a,"role")==="doc-backlink");
      check(one(note,"p").textContent.startsWith("[^"+id.slice(4)+"]:")&&returns.has(id)&&
        same(back.map(a=>attr(a,"href")),returns.get(id)),"Sai liên kết quay lại chú thích · "+key);
      returns.delete(id);
    }
    check(!returns.size,"Thiếu đích chú thích · "+key);
    return notes.length;
  }
  async function verify(blob,expected,warnings=[]){
    const {title,author,lang,uid,chs,cover,css}=expected;
    check(chs.length>0,"Không có chương.");
    const files=unpack(await blob.arrayBuffer());
    const stats={chapters:chs.length,files:files.size,images:0,fonts:0,notes:0};
    const container=xml(files,"META-INF/container.xml","container","urn:oasis:names:tc:opendocument:xmlns:container");
    const root=one(container,"rootfile"),opf=attr(root,"full-path");
    check(opf==="OEBPS/content.opf"&&attr(root,"media-type")==="application/oebps-package+xml","Sai đường dẫn OPF.");
    const pkg=xml(files,opf,"package","http://www.idpf.org/2007/opf");
    const meta=one(pkg,"metadata"),dc="http://purl.org/dc/elements/1.1/",identifier=one(meta,"identifier",dc);
    const modified=all(meta,"meta").filter(m=>attr(m,"property")==="dcterms:modified");
    check(attr(pkg.documentElement,"version")==="3.0"&&attr(pkg.documentElement,"unique-identifier")==="bookid"&&
      attr(identifier,"id")==="bookid"&&identifier.textContent===uid&&one(meta,"title",dc).textContent===title&&
      one(meta,"language",dc).textContent===lang&&same(all(meta,"creator",dc).map(n=>n.textContent),author?[author]:[])&&
      modified.length===1&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(modified[0].textContent)&&
      Number.isFinite(Date.parse(modified[0].textContent)),"Metadata OPF không khớp.");
    const manifest=new Map(),media=new Map(),resolve=BookInput.resolve;
    for(const item of all(one(pkg,"manifest"),"item")){
      const id=attr(item,"id"),path=resolve(opf,attr(item,"href")),mime=attr(item,"media-type");
      check(id&&mime&&!manifest.has(id)&&!media.has(path)&&path.startsWith("OEBPS/")&&path!==opf&&files.has(path),
        "Thiếu hoặc trùng tài nguyên · "+path);
      manifest.set(id,item);
      media.set(path,mime);
    }
    check(media.size+3===files.size,"Có tệp ngoài danh mục OPF.");
    function requireItem(id,name,mime,property=""){
      const item=manifest.get(id);
      check(attr(item,"href")===name&&attr(item,"media-type")===mime&&attr(item,"properties")===property,
        "Sai khai báo OPF · "+id);
    }
    const html="application/xhtml+xml",xhtml="http://www.w3.org/1999/xhtml";
    requireItem("title","titlepage.xhtml",html);
    requireItem("nav","nav.xhtml",html,"nav");
    requireItem("ncx","toc.ncx","application/x-dtbncx+xml");
    requireItem("css","style.css","text/css");
    const covers=all(meta,"meta").filter(m=>attr(m,"name")==="cover");
    if(cover){
      requireItem("cover","cover.xhtml",html);
      requireItem("cover-img","cover.jpg","image/jpeg","cover-image");
      check(covers.length===1&&attr(covers[0],"content")==="cover-img"&&same(files.get("OEBPS/cover.jpg"),cover),"Ảnh bìa không khớp.");
    }else check(!covers.length&&!manifest.has("cover")&&!manifest.has("cover-img"),"Bìa khai báo sai.");
    const ids=chs.map((_,i)=>"c"+(i+1));
    ids.forEach(id=>requireItem(id,id+".xhtml",html));
    const spine=one(pkg,"spine"),order=[...(cover?["cover"]:[]),"title",...ids];
    check(attr(spine,"toc")==="ncx"&&same(all(spine,"itemref").map(n=>attr(n,"idref")),order),"Spine sai thứ tự hoặc thiếu chương.");
    const hrefs=["titlepage.xhtml",...ids.map(id=>id+".xhtml")],labels=[title,...chs.map(c=>c.title)];
    const ncx=xml(files,"OEBPS/toc.ncx","ncx","http://www.daisy.org/z3986/2005/ncx/");
    const points=all(one(ncx,"navMap"),"navPoint");
    check(attr(all(ncx,"meta").find(m=>attr(m,"name")==="dtb:uid"),"content")===uid&&one(ncx,"docTitle").textContent===title&&
      points.length===labels.length&&points.every((n,i)=>attr(n,"playOrder")===String(i+1)&&
        one(n,"navLabel").textContent===labels[i]&&attr(one(n,"content"),"src")===hrefs[i]),"Mục lục NCX không khớp.");
    const anchors=new Map(),links=[],used=new Set();
    function link(key,value,kind){
      const [file,fragment]=value.split("#");
      const path=file?resolve(key,file):key,mime=media.get(path);
      check(value&&mime?.startsWith(kind),"Liên kết hỏng · "+key+" → "+value);
      if(fragment)links.push({path,id:decodeURIComponent(fragment)});
      used.add(path);
    }
    const chapterIndex=new Map(ids.map((id,i)=>["OEBPS/"+id+".xhtml",i]));
    for(const [key,mime] of media){
      const bytes=files.get(key);
      if(mime==="image/jpeg"){await image(bytes,key,warnings);stats.images++;continue}
      if(mime.startsWith("font/")){await font(bytes,key,mime,warnings);stats.fonts++;continue}
      if(mime==="text/css"){
        const style=decoder.decode(bytes);
        check(key==="OEBPS/style.css"&&style.trim()&&style===css,"CSS bị thiếu hoặc thay đổi.");
        for(const m of style.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi))link(key,m[1],"");
        continue;
      }
      if(key==="OEBPS/toc.ncx")continue;
      check(mime===html,"Tài nguyên chưa hỗ trợ · "+key);
      const doc=xml(files,key,"html",xhtml),body=one(doc,"body"),seen=new Set();
      anchors.set(key,seen);
      check(attr(doc.documentElement,"lang")===lang&&all(one(doc,"head"),"link").some(n=>
        attr(n,"rel")==="stylesheet"&&attr(n,"href")==="style.css"),"Sai ngôn ngữ hoặc liên kết CSS · "+key);
      for(const node of all(doc,"*")){
        const id=attr(node,"id");
        if(id){check(!seen.has(id),"Trùng điểm neo · "+key+"#"+id);seen.add(id)}
        check(node.namespaceURI===xhtml,"Sai không gian tên XHTML · "+key);
        if(node.localName==="a")link(key,attr(node,"href"),html);
        if(node.localName==="img")link(key,attr(node,"src"),"image/");
        if(node.localName==="link")link(key,attr(node,"href"),"text/css");
      }
      if(key==="OEBPS/nav.xhtml"){
        const toc=all(body,"nav").filter(n=>type(n)==="toc"),items=toc.length===1?all(toc[0],"a"):[];
        check(same(items.map(n=>attr(n,"href")),hrefs)&&same(items.map(n=>n.textContent),labels),"Mục lục EPUB không khớp.");
      }else if(key==="OEBPS/cover.xhtml"){
        check(attr(one(body,"img"),"src")==="cover.jpg","Sai ảnh trang bìa.");
      }else if(key==="OEBPS/titlepage.xhtml"){
        check(one(body,"h1").textContent===title&&(!author||all(body,"p")[0]?.textContent===author),"Sai trang tên.");
      }else{
        const c=chs[chapterIndex.get(key)];
        const section=one(body,"section");
        check(c&&type(section)==="chapter"&&one(doc,"title").textContent===c.title&&one(section,"h2").textContent===c.title&&
          same(all(section,"p").map(n=>n.textContent),c.text.split("\n")),"Nội dung hoặc tiêu đề không khớp · "+key);
        stats.notes+=inspectNotes(body,key,c.text);
      }
    }
    for(const {path,id} of links)check(anchors.get(path)?.has(id),"Thiếu đích liên kết · "+path+"#"+id);
    for(const [key,mime] of media)if(/^(image|font)\//.test(mime))check(used.has(key),"Tài nguyên không được dùng · "+key);
    return stats;
  }
  return {verify};
})();
