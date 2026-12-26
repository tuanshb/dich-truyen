import {appSource} from './app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Node không có DOMParser. Dùng bộ phân tích XML của Python 3 trong kiểm thử,
// chỉ mô phỏng các thao tác đọc DOM, vẫn kiểm tra namespace và lỗi cú pháp.
const xmlCache=new Map();
class DOMParser{
  parseFromString(input){
    if(!xmlCache.has(input)){
      const json=execFileSync('python3',['-c',`import json,sys,xml.etree.ElementTree as et
def tree(n):
 return [n.tag,n.attrib,''.join(n.itertext()),list(map(tree,n)),n.text,n.tail]
try: print(json.dumps(tree(et.fromstring(sys.stdin.buffer.read()))))
except et.ParseError: print(json.dumps(["parsererror",{},"",[]]))`],{input,encoding:'utf8'});
      xmlCache.set(input,JSON.parse(json));
    }
    function make([tag,attrs,textContent,list,text]){
      const children=list.map(make);
      const all=children.flatMap(n=>[n,...n.getElementsByTagNameNS('*','*')]);
      const leaf=s=>s?[{nodeType:3,nodeValue:s}]:[];
      const childNodes=[...leaf(text),...children.flatMap((n,i)=>[n,...leaf(list[i][5])])];
      return {nodeType:1,childNodes,localName:tag.split('}').pop(),namespaceURI:tag.startsWith('{')?tag.slice(1).split('}')[0]:'',
        getAttribute:k=>attrs[k]??null,getAttributeNS:(ns,k)=>attrs['{'+ns+'}'+k]??null,textContent,children,
        getElementsByTagNameNS:(ns,name)=>all.filter(n=>(ns==='*'||ns===n.namespaceURI)&&(name==='*'||name===n.localName))};
    }
    const doc=make(['document',{},'',[xmlCache.get(input)]]);
    doc.documentElement=doc.children[0];
    return doc;
  }
}
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const html=appSource(),line=s=>html.split('\n').find(x=>x.startsWith(s));
const part=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j)};
const script=new vm.Script([
  read('book-input.js'),read('epub-check.js'),read('epub-publish.js'),
  ...['const isTr=','const joinCs=','const cleanText=','const CJKG=','const hanCount=','const bestTxt='].map(line),
  part('const SEP_LINE=','const glCache='),line('const glCache='),line('function glDoc('),
  part('const fold=', 'async function dedupAI('),part('function alignParas(', 'function makeSegs('),
  part('const qaCjk=', 'function qaText()'),part('const active=', 'const say='),
  part('const crcT=', 'function save(blob,'),part('const EPUB_CSS=', '/* ---------- UI ----------'),
  part('const expList=', 'function rangeBox'),part('async function exportEpub','function exportTxt'),
  part('function postProc(', 'function typoSection('),
  'const originalZip=zip;zip=files=>{globalThis.files=files;return originalZip(files)};globalThis.css=EPUB_CSS;'
].join('\n'));
function app(){
  const ctx=vm.createContext({
    DOMParser,TextDecoder,TextEncoder,Uint8Array,Blob,self:{crypto},expDich:{all:true},expEd:{all:true},
    book:{id:'b',title:'Gió & mưa',author:'An <Lê>',tl:'Tiếng Việt',total:3,check:{kept:3}},
    chunks:[
      {idx:0,ch:0,title:'Mở đầu',src:'Intro',tr:''},
      {idx:1,ch:1,title:'Một',src:'Rain',tr:'Mưa & gió <x>.\nĐường về.'},
      {idx:2,ch:2,title:'Hai',src:'Sun',tr:'Nắng.'}
    ],coverBytes:async()=>null,save:(blob,name)=>ctx.saved={blob,name},say:()=>{}
  });
  script.runInContext(ctx);
  ctx.run=async(edit=false)=>{
    const data=ctx.EpubPublish.snapshot(edit);
    const result=await ctx.EpubPublish.prepare(data);
    return {data,result};
  };
  return ctx;
}
test('Hoàn chỉnh mở lại ZIP, giữ dấu, ký tự XML và quy tắc chọn chương',async()=>{
  const a=app(),{data,result:r}=await a.run();
  assert.equal(r.errors.length,0,r.errors.join());
  assert.equal(r.stats.chapters,2);
  assert.equal(r.name,'Gió & mưa (hoàn chỉnh).epub');
  assert.match(a.EpubPublish.describe(data,r),/Không tạo được bìa/);
  const imported=await a.BookInput.epub(await r.blob.arrayBuffer());
  assert.equal(imported.title,data.title);
  assert.equal(imported.text,'# Gió & mưa\n## Một\nMưa & gió <x>.\nĐường về.\n## Hai\nNắng.');
});
test('Chặn thiếu đoạn, khoảng trắng, nội dung rỗng sau quy tắc và dữ liệu thiếu chương',async()=>{
  for(const value of ['',' (trống) ',' \u200b ','X']){
    const a=app();
    a.chunks[1].tr=value;
    a.book.rules=[{f:'X',r:''}];
    const {result:r}=await a.run();
    assert.ok(!r.blob&&r.errors[0].includes('Chương 1'));
    assert.equal(a.files,undefined);
  }
  const a=app();a.chunks.pop();
  assert.match((await a.run()).result.errors.join(),/Số chương/);
  a.chunks[1].idx=3;
  assert.match((await a.run()).result.errors.join(),/không liên tục/);
});
test('Cho phép xuất đủ một phần dù chương ngoài phạm vi chưa hoàn thành, vẫn cảnh báo QA và AI',async()=>{
  const a=app();a.chunks[1].tr='';a.expDich={all:false,from:2,to:2};
  const c=a.chunks[2];c.src='12 13 14 15';c.review={source:c.src,head:c.tr,pending:[{}],audit:{issues:[{}]}};
  const {result:r}=await a.run();
  assert.equal(r.stats.chapters,1);
  assert.match(r.name,/chương 2-2/);
  assert.match(r.warnings.join(),/Thiếu số liệu/);
  assert.match(r.warnings.join(),/2 vấn đề/);
  c.review.audit.checked=1;
  assert.match(a.EpubPublish.snapshot(false).warnings.join(),/1 vấn đề/);
  c.tr='Mới';
  assert.match(a.EpubPublish.snapshot(false).warnings.join(),/đã cũ/);
  await a.exportEpub();
  assert.match(a.saved.name,/nháp - 1 trên 2/);
});
test('Xuất nhanh từ thư viện chỉ dùng quy tắc của sách đích',async()=>{
  const a=app();a.book.rules=[{f:'Mưa',r:'Sai'}];
  await a.exportEpub({...a.book,rules:[{f:'Mưa',r:'Đúng'}]},a.chunks);
  assert.match(a.files.find(x=>x.n.endsWith('/c1.xhtml')).d,/Đúng/);
});
test('Biên tập tôn trọng thao tác từ chối bản sửa và không bỏ qua chương trống',async()=>{
  const a=app();a.ed={id:'e',title:'Một',tl:'English',n:2};
  a.edRows=[{idx:0,tr:'Root',out2:'New',accept:false,status:'warn'},{idx:1,tr:'',out:''}];
  assert.match((await a.run(true)).result.errors.join(),/Chương 2/);
  a.expEd={all:false,from:1,to:1};
  const {data,result}=await a.run(true);
  assert.equal(data.chs[0].text,'Root');
  assert.equal(data.lang,'en');assert.ok(result.blob);
  assert.match(result.warnings.join(),/Cần xem lại/);
});
test('Kiểm tra ảnh hỏng, ảnh không giải mã được và giải phóng bitmap',async()=>{
  const a=app();
  a.coverBytes=async()=>new Uint8Array([1,2,3]);
  assert.match((await a.run()).result.errors.join(),/Hỏng ảnh/);
  a.coverBytes=async()=>new Uint8Array([255,216,0,255,217]);
  a.createImageBitmap=async()=>{throw Error('decode')};
  assert.match((await a.run()).result.errors.join(),/giải mã/);
  let closed=false;
  a.createImageBitmap=async()=>({width:30,height:40,close:()=>{closed=true}});
  assert.equal((await a.run()).result.stats.images,1);
  assert.ok(closed);
});
async function fixture(){
  const a=app();a.chunks[1].tr='Nhớ [^a] và [^a].\n[^a]: Ghi chú.';
  const {data,result:r}=await a.run();
  assert.equal(r.errors.length,0,r.errors.join());
  assert.equal(r.stats.notes,1);
  const original=a.files;
  const verify=(blob,options={})=>a.EpubCheck.verify(blob,{...data,uid:r.uid,css:a.css,...options});
  return {a,r,verify,change:(name,from,to,options)=>{
    const files=structuredClone(original),f=files.find(f=>f.n==='OEBPS/'+name);
    assert.ok(f.d.includes(from),from);
    f.d=f.d.replace(from,to);
    return verify(a.zip(files),options);
  }};
}
test('Không xuất khi thiếu đích chú thích, trùng định nghĩa hoặc mất một trong hai đường quay lại',async()=>{
  const {a,change,r}=await fixture();
  const {text}=await a.BookInput.epub(await r.blob.arrayBuffer());
  assert.equal(text,'# Gió & mưa\n## Một\nNhớ [^a] và [^a].\n[^a]: Ghi chú.\n## Hai\nNắng.');
  await assert.rejects(change('c1.xhtml','#ref-2','#ref-1'),/quay lại/);
  await assert.rejects(change('c1.xhtml','id="fn-a"','id="fn-b"'),/chú thích/);
  for(const tr of ['Mất [^a]','[^b]: Không ai trỏ','Ký hiệu [^a]\n[^a]: A\n[^a]: B']){
    a.chunks[1].tr=tr;
    const {result}=await a.run();
    assert.ok(!result.blob);assert.match(result.errors[0],/chú thích/i);
  }
});
test('Từ chối ZIP bị cắt, sai CRC và tệp có thư mục ZIP trùng đường dẫn',async()=>{
  const {a,r,verify}=await fixture(),bytes=new Uint8Array(await r.blob.arrayBuffer());
  await assert.rejects(verify(r.blob.slice(0,-1)),/ZIP/);
  bytes[40]^=1;
  await assert.rejects(verify(new Blob([bytes])),/CRC/);
  const original=a.files;
  await assert.rejects(verify(a.zip([...original,original[1]])),/trùng/);
  await assert.rejects(verify(a.zip(original.filter(x=>!x.n.endsWith('/c1.xhtml')))),/Thiếu/);
});
test('Đóng lại ZIP có CRC hợp lệ vẫn phát hiện sai nội dung, metadata, spine, mục lục, CSS và đích liên kết',async()=>{
  const {change}=await fixture();
  for(const [file,old,replacement,msg] of [
    ['c2.xhtml','Nắng.','Sai.',/Nội dung/],
    ['c2.xhtml','</body>','</x>',/XML/],
    ['content.opf','idref="c1"','idref="c2"',/Spine/],
    ['content.opf','<dc:language>vi','<dc:language>en',/Metadata/],
    ['content.opf','<dc:creator>An','<dc:creator>Na',/Metadata/],
    ['nav.xhtml','>Một<','>Hai<',/Mục lục EPUB/],
    ['toc.ncx','src="c2.xhtml"','src="c1.xhtml"',/NCX/],
    ['nav.xhtml','href="c1.xhtml">Bắt','href="c1.xhtml#mat">Bắt',/Thiếu đích liên kết/],
    ['style.css','Georgia','X',/CSS/],
    ['c1.xhtml','style.css','gone.css',/CSS/]
  ])await assert.rejects(change(file,old,replacement),msg);
});
test('Tham chiếu font trong CSS phải có tệp hợp lệ',async()=>{
  const {a,verify}=await fixture();
  const css=a.css+'\n@font-face{font-family:X;src:url("x.woff2")}';
  const files=structuredClone(a.files);
  files.find(f=>f.n.endsWith('.css')).d=css;
  await assert.rejects(verify(a.zip(files),{css}),/Liên kết hỏng/);
  const opf=files.find(f=>f.n.endsWith('.opf'));
  opf.d=opf.d.replace('</manifest>','<item id="font" href="x.woff2" media-type="font/woff2"/></manifest>');
  files.push({n:'OEBPS/x.woff2',d:'wrong'});
  await assert.rejects(verify(a.zip(files),{css}),/Sai định dạng font/);
});
test('Gói Xuất bản báo thiếu kiểm định AI mà không tự gọi API hoặc chặn xuất',async()=>{
  const a=app();a.cfg={ops:{enabled:true,plan:'publish'}};
  const {result}=await a.run();
  assert.ok(result.blob);assert.match(result.warnings.join(),/2 đoạn chưa được kiểm định AI/);
});
test('Chỉ tải bản đã kiểm tra, buộc kiểm tra lại nếu phạm vi hoặc văn bản thay đổi',async()=>{
  const a=app();
  a.el=(tag,props,...children)=>({tag,...props,children,append(node){children.push(node)}});
  const [button,,status,actions]=a.EpubPublish.section(false).children;
  await button.on.click();
  const [download,report]=actions.children;
  download.on.click();
  assert.match(a.saved.name,/hoàn chỉnh/);
  report.on.click();
  assert.match(await a.saved.blob.text(),/Đã mở lại EPUB/);
  a.saved=null;
  a.expDich={all:false,from:1,to:1};
  download.on.click();
  assert.match(status.textContent,/đã đổi/);assert.equal(a.saved,null);
  a.expDich={all:true};a.chunks[1].tr='Đã sửa';
  download.on.click();assert.equal(a.saved,null);
});
test('Thiếu chương chỉ được tải báo cáo lỗi, không có nút tải EPUB hoàn chỉnh',async()=>{
  const a=app();a.chunks[1].tr='';
  a.el=(tag,props,...children)=>({tag,...props,children,append(node){children.push(node)}});
  const [button,,status,actions]=a.EpubPublish.section(false).children;
  await button.on.click();
  assert.match(status.textContent,/Chưa dịch xong/);
  assert.equal(actions.children.length,1);
  actions.children[0].on.click();assert.equal(a.saved.name,'kiem-tra-epub.txt');
});
