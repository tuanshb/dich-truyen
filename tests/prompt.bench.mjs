// Mặc định chỉ đo prompt trên máy. --live gửi 6 yêu cầu với cùng model, chỉ dùng dữ liệu mẫu dưới đây.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import '../book-profile.js';
import '../translation-memory.js';
const html=readFileSync(new URL('../dich-truyen.html',import.meta.url),'utf8');
const section=(a,b)=>{
  const i=html.indexOf(a),j=html.indexOf(b,i);
  if(i<0||j<=i)throw Error('Không tìm thấy '+a);
  return html.slice(i,j);
};
const line=a=>html.split('\n').find(s=>s.startsWith(a));
const code=[
  line('const CH='),line('const HAN='),line('const estTok='),line('const autoFix='),
  section('const SEP_LINE=', 'function appendGlossary('),
  section('const STOPN=', '/* ----- Mẫu, nhập file'),
  section('const fail=', '/* allKeys:'),
  section('let GLM=', 'let rhoC='),
  section('function glSubHan(', 'async function retryBad('),
  section('const LOW=.85;', '/* ---------- Run ---------- */'),
  section('async function translateAll()', '/* Vẽ lại giao diện'),
  line('const chapters='),line('const bookText='),section('function addTerms(', 'const bookText='),
  section('function estSection()', 'function renderWs()'),
  'globalThis.estimate=estTok;globalThis.joinSource=cs=>joinCs(cs,"src");globalThis.cap=outCap;'
].join('\n');
export function appContext(){
  const app=vm.createContext({
    BookProfile,TranslationMemory,book:{id:'b',tl:'Tiếng Việt',sl:'English',gl:'',chars:'',ownGl:true},
    cfg:{memory:true,model:'mock',extract:true,auto:true,sum:true,contextTokens:800,max:3000},
    chunks:[],styles:[],lastTrunc:false,running:false,LS:{},inflight:0,logw(){},say(){},renderSoon(){},
    trimOverlap:(_,s)=>s,hvFix:t=>t,tlCjk:()=>false,bookRho:()=>null,qaUnits:()=>0,capLeft:()=>true,
    active:()=>app.chunks,qaMedian:()=>null,qaAddRatio(){},qaLog(){},cacheRatio(){},rhoC:{n:0},
    pool:async(q,fn)=>Promise.all(q.map(cs=>fn(cs,()=>false))),
    backfillSum:()=>{throw Error('Không được gọi bù tóm tắt')},
    tx:async(a,b,fn)=>fn({put(){}},{put(){}})
  });
  vm.runInContext(code,app);
  return app;
}
const samples=[
  {genre:'Pháp lý',src:'Elaine did not waive her right to appeal. The court gave her 14 days to file the motion.',
    name:'Elaine',target:'Elaine',gl:'motion = đơn kiến nghị\nappeal = kháng cáo',
    checks:[/không|chưa/i,/14|mười bốn/i,/kháng cáo/i,/từ bỏ|khước từ/i]},
  {genre:'Fantasy',src:'Kael carried the Moonstone across the bridge. The seal could only be broken at dawn.',
    name:'Kael',target:'Kael',gl:'Moonstone = Nguyệt Thạch\nseal = phong ấn',
    checks:[/chỉ/i,/bình minh|rạng đông|hừng đông/i,/phong ấn/i,/Nguyệt Thạch/]},
  {genre:'Đối thoại',src:'“Will you come back, Paul?” Anna asked.\n“I will, Anna. Wait for me.”',
    name:'Anna',target:'Anna',gl:'Paul = Paul',pair:{a:'Anna',b:'Paul',ab:'anh',ba:'em',status:'locked',from:1},
    checks:[/về|trở lại|quay lại/i,/đợi|chờ/i]}
];
export function fixture(i){
  const a=appContext(),s=samples[i];
  a.book.gl=s.gl;
  a.book.chars=s.name+' | nhân vật chính | |';
  a.book.profile={fields:{genre:s.genre,voice:'Rõ ràng, tự nhiên'},names:[{source:s.name,preferred:s.target,status:'locked'}],pairs:s.pair?[s.pair]:[]};
  a.styles=[{prompt:'Giữ nhịp câu và giọng kể của nguyên tác. Không diễn giải thêm.'}];
  a.chunks=[{ch:0,idx:0,title:'Chapter 1',src:s.src,tr:''}];
  return a;
}
export function flags(i,t){
  const s=samples[i],lines=t.trim().split(/\n+/);
  return {meaning:s.checks.filter(re=>!re.test(t)).map(re=>re.source),
    name:[s.target,...(s.pair?['Paul']:[])].filter(n=>!t.includes(n)),
    address:s.pair?Number(!/\banh\b/i.test(lines[0])||!/^.*\bem\b/im.test(lines.slice(1).join('\n'))):null};
}
async function benchmark(){
  const live=process.argv.includes('--live');
  const {DICH_QA_KEY:key,DICH_QA_MODEL:model}=process.env;
  if(live&&(!key||!model||model.includes(',')))throw Error('Cần DICH_QA_KEY và một DICH_QA_MODEL Gemini.');
  let reported;
  for(const [i,s] of samples.entries()){
    const app=fixture(i),c=app.chunks[0],job=app.startMemory(app.chunks);
    const request=async(sys,user,sg,m,{meta})=>{
      const row={genre:s.genre,version,estimatedInput:app.estimate(sys)+app.estimate(user)};
      if(!live){console.log(JSON.stringify(row));return 'Mẫu'}
      app.cfg.prov='gemini';
      app.fetch=async(url,opt)=>{
        const r=await fetch(url,opt);
        if(!r.ok)throw Error('API trả về HTTP '+r.status);
        const json=await r.json();
        if(!json.modelVersion||reported&&reported!==json.modelVersion)throw Error('Chưa xác nhận được cùng phiên bản model.');
        reported=json.modelVersion;
        return {ok:true,json:async()=>json};
      };
      const raw=await app.callAI(sys,user,AbortSignal.timeout(90000),key,m,meta);
      if(meta.trunc||!meta.u?.i||!raw.trim())throw Error('Thiếu số liệu hoặc đầu ra không đầy đủ.');
      result={...row,model:reported,input:meta.u.i,output:meta.u.o,cache:meta.u.c};
      return raw;
    };
    app.ask=request;
    let version,result;
    for(version of ['v36','v37']){
      const {tr}=await app.translateOnce(c,null,0,false,model,app.chunks,version==='v37'?job:null);
      if(live)console.log(JSON.stringify({...result,flags:flags(i,tr),src:c.src,tr}));
    }
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await benchmark();
