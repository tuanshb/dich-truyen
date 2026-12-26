/* ---------- Export ---------- */
const crcT=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=b=>{let c=~0;for(let i=0;i<b.length;i++)c=crcT[(c^b[i])&255]^(c>>>8);return ~c>>>0};
function zip(files){
  const enc=new TextEncoder(),parts=[],cd=[];let off=0,cs=0;
  for(const f of files){
    const nm=enc.encode(f.n),d=f.d instanceof Uint8Array?f.d:enc.encode(f.d),c=crc(d);
    const h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(12,0x21,true);h.setUint32(14,c,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nm.length,true);
    parts.push(h.buffer,nm,d);
    const g=new DataView(new ArrayBuffer(46));
    g.setUint32(0,0x02014b50,true);g.setUint16(4,20,true);g.setUint16(6,20,true);g.setUint16(8,0x0800,true);g.setUint16(14,0x21,true);g.setUint32(16,c,true);g.setUint32(20,d.length,true);g.setUint32(24,d.length,true);g.setUint16(28,nm.length,true);g.setUint32(42,off,true);
    cd.push(g.buffer,nm);cs+=46+nm.length;off+=30+nm.length+d.length;
  }
  const e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cd,e.buffer],{type:"application/epub+zip"});
}
const esc=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const chapters=(cs=chunks)=>{const m=new Map();for(const c of cs){if(!m.has(c.ch))m.set(c.ch,{title:c.title,cs:[]});if(c.titleTr)m.get(c.ch).title=c.titleTr;m.get(c.ch).cs.push(c)}return[...m.values()]};
const doneChs=(cs=chunks)=>{const all=chapters(cs),multi=all.length>1;return all.filter(x=>x.cs.every(isTr)&&!(multi&&x.cs[0].title==="Mở đầu"))};
function save(blob,name){const a=el("a",{href:URL.createObjectURL(blob),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
/* EPUB 3 có mục lục (nav + NCX), trang bìa tên truyện, CSS căn đều hai bên lề, mỗi chương bắt đầu một trang mới */
const EPUB_CSS=`html,body{margin:0;padding:0}
body{font-family:Georgia,"Times New Roman",serif;line-height:1.75;color:#1a1a1a;margin:0 5%;text-align:justify;text-justify:inter-word;hyphens:auto;-webkit-hyphens:auto}
h1.title{font-size:2em;text-align:center;margin:30% 0 .6em;line-height:1.3;font-weight:bold}
p.sub{text-align:center;text-indent:0;margin:0 0 .4em;color:#555}
h2.chap{font-size:1.35em;text-align:center;margin:1.4em 0 1.6em;line-height:1.35;font-weight:bold;text-align-last:center}
h2.chap+p{text-indent:0}
p{margin:0 0 .65em;text-indent:2em;orphans:2;widows:2}
nav ol{list-style:none;padding-left:0;margin:0}
nav ol ol{padding-left:1.4em}
nav li{margin:.45em 0;text-align:left}
h1.toc{text-align:center;font-size:1.6em;margin:1em 0 1em}`;
function epubFrom(title,tl,chs,cover,suffix){
  const {blob,name}=buildEpub(title,tl,chs,cover,suffix);
  save(blob,name);
}
function buildEpub(title,tl,chs,cover,suffix,options={}){
  const lang=options.lang||(/việt/i.test(tl)?"vi":"en"),author=options.author||"";
  const uid=self.crypto?.randomUUID?"urn:uuid:"+self.crypto.randomUUID():"dich-truyen-"+Date.now();
  const iso=new Date().toISOString().slice(0,19)+"Z",n=chs.length;
  const X=(body,ttl,extraHead="")=>`<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">\n<head><meta charset="utf-8"/><title>${esc(ttl)}</title><link rel="stylesheet" type="text/css" href="style.css"/>${extraHead}</head>\n<body>${body}</body>\n</html>`;
  const paras=options.paragraphs||(t=>cleanText(t).split("\n").filter(Boolean).map(p=>`<p>${esc(p)}</p>`).join(""));
  const files=[{n:"mimetype",d:"application/epub+zip"},
    {n:"META-INF/container.xml",d:`<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`},
    {n:"OEBPS/style.css",d:EPUB_CSS}];
  if(cover){files.push({n:"OEBPS/cover.jpg",d:cover});files.push({n:"OEBPS/cover.xhtml",d:X(`<section epub:type="cover"><img src="cover.jpg" alt="Bìa" style="width:100%;height:auto"/></section>`,title)})}
  files.push({n:"OEBPS/titlepage.xhtml",d:X(`<section epub:type="titlepage"><h1 class="title">${esc(title)}</h1>${author?`<p class="sub">${esc(author)}</p>`:""}<p class="sub">${lang==="vi"?"Bản dịch":"Translation"}</p></section>`,title)});
  chs.forEach((c,i)=>files.push({n:`OEBPS/c${i+1}.xhtml`,d:X(`<section epub:type="chapter"><h2 class="chap" id="c${i+1}">${esc(c.title)}</h2>${paras(c.text)}</section>`,c.title)}));
  const navItems=chs.map((c,i)=>`<li><a href="c${i+1}.xhtml">${esc(c.title)}</a></li>`).join("");
  files.push({n:"OEBPS/nav.xhtml",d:X(`<nav epub:type="toc" id="toc"><h1 class="toc">${lang==="vi"?"Mục lục":"Contents"}</h1><ol><li><a href="titlepage.xhtml">${esc(title)}</a></li>${navItems}</ol></nav><nav epub:type="landmarks" hidden="hidden"><ol><li><a epub:type="bodymatter" href="c1.xhtml">${lang==="vi"?"Bắt đầu đọc":"Start reading"}</a></li></ol></nav>`,lang==="vi"?"Mục lục":"Contents")});
  const ncxPts=[{t:title,src:"titlepage.xhtml"},...chs.map((c,i)=>({t:c.title,src:`c${i+1}.xhtml`}))].map((p,i)=>`<navPoint id="np${i+1}" playOrder="${i+1}"><navLabel><text>${esc(p.t)}</text></navLabel><content src="${p.src}"/></navPoint>`).join("");
  files.push({n:"OEBPS/toc.ncx",d:`<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>${esc(title)}</text></docTitle><navMap>${ncxPts}</navMap></ncx>`});
  const man=chs.map((c,i)=>`<item id="c${i+1}" href="c${i+1}.xhtml" media-type="application/xhtml+xml"/>`).join("");
  const spine=chs.map((c,i)=>`<itemref idref="c${i+1}"/>`).join("");
  files.push({n:"OEBPS/content.opf",d:`<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${uid}</dc:identifier><dc:title>${esc(title)}</dc:title>${author?`<dc:creator>${esc(author)}</dc:creator>`:""}<dc:language>${lang}</dc:language><meta property="dcterms:modified">${iso}</meta>${cover?'<meta name="cover" content="cover-img"/>':""}</metadata><manifest>${cover?'<item id="cover-img" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/><item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>':""}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/><item id="title" href="titlepage.xhtml" media-type="application/xhtml+xml"/>${man}</manifest><spine toc="ncx">${cover?'<itemref idref="cover"/>':""}<itemref idref="title"/>${spine}</spine></package>`});
  return {blob:zip(files),uid,name:title.replace(/[\\/:*?"<>|]+/g,"_")+(suffix||"")+".epub"};
}
