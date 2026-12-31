import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid,createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,cpSync,rmSync,mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {openStudy,revisit} from './public/study.mjs';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {verifiedModels,createServer} from './server.mjs';
import {openDB} from './db.mjs';
import worker from './worker.mjs';
import {rank,tier,signals} from './public/engine.mjs';
import {parseCSV,sampleCSV,fee,sen,fillGap,remaining,relayCode,profile} from './public/intake.mjs';
import {dimensions,scaled,cosine} from './public/photos.mjs';
import {predict as M2} from './models/M2.mjs';
import {predict as base100} from './models/base100.mjs';
import {score as core} from './models/core.mjs';
import {predictRGB} from './models/KD_pix.mjs';
import {predict as dual} from './models/dual_pix.mjs';
import {describe} from './models/base.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const read=path=>readFileSync(join(here,path));
const json=path=>JSON.parse(read(path));
const r3='../m3_high_leverage/r3/';
const inWorkspace=existsSync(join(here,r3));
const digest=file=>createHash('sha256').update(read(file)).digest('hex');
const sample=parseCSV(sampleCSV).pets;
function temp(t){
  const root=mkdtempSync(join(here,'.test-'));
  t.after(()=>rmSync(root,{force:true,recursive:true}));
  return root;
}

test('Seven exact R3 artifacts and shared dependency sizes, refuse altered files or manifest',t=>{
  const lock=inWorkspace?json(r3+'preregistration_lock.json'):null;
  assert.equal(digest('models/manifest.json'),'465e7c0394f52e961014a6645495c3184c86a276fbec8770beaace5aedfd6b41');
  const manifest=json('models/manifest.json'),models=verifiedModels();
  assert.equal(models.size,7);
  for(const [file,record] of Object.entries(manifest)){
    const bytes=models.get('/models/'+file);
    if(lock){
      assert.deepEqual(record,lock.artifacts[file]);
      assert.deepEqual(bytes,read(r3+file));
    }
    assert.deepEqual(bytes,read('public/models/'+file));
    assert.equal(bytes.length,record.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256);
  }
  const total=(...names)=>names.reduce((sum,name)=>sum+manifest[name+'.mjs'].bytes,0);
  const review=total('KD_pix','base','high_pix');
  assert.equal(total('core'),32590);
  assert.equal(review,102280);
  assert.equal(total('core')+review,134870);
  assert.equal(total('dual_pix')+review,499985);
  const dir=temp(t);
  cpSync(join(here,'models'),dir,{recursive:true});
  const broken=read('models/core.mjs');broken[100]^=1;
  writeFileSync(join(dir,'core.mjs'),broken);
  assert.throws(()=>verifiedModels(dir),/fingerprint mismatch/);
  writeFileSync(join(dir,'manifest.json'),'{}');
  assert.throws(()=>verifiedModels(dir),/manifest fingerprint/);
});

test('Synthetic profiles and frames against frozen Python arithmetic and R3 parity bounds',t=>{
  assert.equal(digest('parity.json'),'5485280912da021e2d2a94b551d26f7c78ee3a89c098868d45b7e128df06ef65');
  const expected=json('parity.json'),errors={};
  function check(key,actual,ref){
    const error=Math.abs(actual-ref);
    assert.ok(error<1e-12,key+' error '+error);
    errors[key]=Math.max(errors[key]||0,error);
  }
  sample.forEach((r,i)=>{
    const image=i%3?[Uint8Array.from({length:96*64*3},(_,k)=>(k*13+i*41)%256),96,64,384,256]:null;
    for(const [name,fn] of Object.entries({M2,base100,core}))check(name,fn(r),expected[name][i]);
    const result=dual(r,image);
    for(const [name,h] of Object.entries({TV2_pix:result.day31,TV3_pix:result.day100})){
      check(name,h.probability,expected[name][i]);
      assert.equal(h.logit,h.intercept+h.table+h.text+h.photo);
    }
    if(!image)return assert.equal(result.review,null);
    const values=predictRGB(...image);
    assert.equal(values.length,13);
    values.forEach((value,k)=>check('KD_pix',value,expected.KD_pix[i][k]));
    for(const [key,[index]] of Object.entries(signals))assert.equal(values[index],result.review[key]);
  });
  if(inWorkspace){
    const metrics=json(r3+'round3_metrics.json');
    for(const key of ['core','M2','TV2_pix','TV3_pix','base100'])
      assert.ok(metrics.historical.parity.maxErrors[key]<1e-12);
    assert.ok(metrics.recommendation.allVisionMaxErrorDev<1e-12);
  }
  assert.throws(()=>dual({...sample[0],Quantity:2}));
  t.diagnostic(JSON.stringify(errors));
});

test('Only numeric aggregate evidence, all budget policies and paired intervals match R3',()=>{
  const evidence=json('public/evidence.json');
  assert.doesNotMatch(JSON.stringify(evidence),/PetID|RescuerID|Description/i);
  function numeric(obj){
    if(typeof obj==='object')Object.values(obj).forEach(numeric);
    else assert.ok(Number.isFinite(obj));
  }
  numeric(evidence);
  assert.equal(digest('public/evidence.json'),'aa29a895868b30191b60173c3aac47cedf15499b70bc6c9129f3615121caa7cd');
  if(!inWorkspace)return;
  assert.deepEqual(evidence.twin,json('../m3_high_leverage/Twin.json'));
  const source=json(r3+'round3_metrics.json').historical;
  for(const group of ['full','filtered'])for(const pct of ['20','30']){
    const ref=source[group].allocation[pct],data=evidence[group][pct];
    for(const k of ['groups','rows','slots'])assert.equal(data[k],ref[k]);
    for(const k of ['R31','R100','per1000'])assert.deepEqual(data.vsM2[k],ref.policies.core.vsM2[k]);
    for(const [key,row] of Object.entries(ref.policies))
      for(const k of ['R31','R100','per1000'])assert.deepEqual(data.policies[key][k],[row[k],...row.vscore[k].CI]);
  }
});

const header='Name,Type,Age,MaturitySize,Quantity,Description\r\n';
test('Intake BOM, escaped quotes, multiline notes, trailing empty fields and manual holds',()=>{
  const {pets,manual}=parseCSV('\uFEFF'+header+'"Pip, ""Jr""",Cat,5,1,1,"two\r\nlines"\r\nPair,1,9,2,2,\nLuna,1,12,2,1,');
  assert.equal(pets.length,2);
  assert.equal(pets[0].Name,'Pip, "Jr"');
  assert.equal(pets[0].Description,'two\r\nlines');
  assert.equal(pets[1].Description,'');
  assert.equal(manual.length,1);
  assert.match(manual[0],/Quantity 2/);
  assert.equal(sample.length,8);
});
test('Malformed imports and invalid core fields fail before inference',()=>{
  for(const bad of ['P,Cat,,1,1,','P,2,2,2,0,','P,1,0,5,1,','P,1,1,1,1','P,1,1,1,1,"open',
    'P,1,1,1,1,"x"garbage','P,2,3.4,1,1,','P,2,1,1,1,x"y','P,3,1,1,1,',',Cat,5,1,1,'])
    assert.throws(()=>parseCSV(header+bad));
  assert.throws(()=>parseCSV('Name,Type,Quantity\nA,1,1'),/Missing column/);
  assert.throws(()=>parseCSV('Name,Name\nP,P'),/duplicate/);
  assert.throws(()=>profile({...sample[0],Sterilized:5}));
  assert.throws(()=>profile({...sample[0],Quantity:2}));
});
test('Safe canvas sizing, corrupt inputs, 772 features and batch-only tabular shortlist',()=>{
  assert.deepEqual(scaled(1024,640),[256,160]);
  assert.deepEqual(scaled(32,32),[32,32]);
  for(const pair of [[8193,400],[6000,5000],[256,31],[1024,127],[0,32]])
    assert.throws(()=>scaled(...pair));
  assert.throws(()=>dimensions(new ArrayBuffer(14)));
  const png=new ArrayBuffer(24),d=new DataView(png);
  for(const [i,x] of [[0,0x89504e47],[12,0x49484452],[16,90000],[20,500]])d.setUint32(i,x);
  assert.throws(()=>scaled(...dimensions(png)));
  const v=describe(new Uint8Array(64*64*3).fill(70));
  assert.equal(v.length,772);assert.ok(Math.abs(cosine(v,v)-1)<1e-12);
  const top=rows=>tier(rank(rows).value).map(x=>x.i);
  assert.equal(top(sample).length,2);
  assert.deepEqual(top(sample),top(sample.map(r=>({...r,Description:'other',photo:v}))));
  assert.deepEqual(top(sample.slice(0,3)),[1]);
  assert.deepEqual(top([sample[0],sample[0]]),[0,1]);
});
test('Exact sen parsing, fill-gap rounding and manual cap independent of scores',()=>{
  assert.equal(sen('1.04'),104);assert.equal(sen('0.1'),10);
  for(const v of ['1e2','-1','2.111','', 'NaN'])assert.ok(Number.isNaN(sen(v)));
  for(let gap=1;gap<20000;gap++){const n=fillGap(gap);assert.equal(n-fee(n),gap);}
  assert.equal(remaining(311,500),0);
  assert.equal(remaining(400,233),167);
  for(const file of ['client','intake','shelter','engine','sandbox','photos','study'])
    assert.doesNotMatch(read('public/'+file+'.mjs').toString(),/gapSen/);
});

function service(DB){
  return async(path,body,status=200)=>{
    const req=new Request('http://localhost/api/'+path,body?{method:'POST',body:JSON.stringify(body)}:{});
    const res=await worker.fetch(req,{DB}),out=await res.json();
    assert.equal(res.status,status,JSON.stringify(out));
    return out;
  };
}
test('Relay attribution dedupes across orders, refunds, replays and reopen without leaking payer',async t=>{
  const path=join(temp(t),'test.sqlite');
  let db=openDB(path),call=service(db);
  t.after(()=>db.close());
  const id=uuid(),payer=uuid(),relay='helper99';
  const gift=(who=payer)=>({id,order:uuid(),event:uuid(),gross:1000,relay,payer:who});
  const refund=p=>({id,event:uuid(),order:p.order});
  await call('batches',{id,target:10000,opening:0});
  const a=gift(),b=gift(),c=gift('unique2');
  const first=await call('donate',a);
  assert.deepEqual(first.relays,{helper99:1});
  assert.ok(!JSON.stringify(first).includes(payer));
  assert.equal((await call('donate',a)).duplicate,true);
  assert.equal((await call('donate',{...a,event:uuid()})).duplicate,true);
  for(const patch of [{payer:uuid()},{relay:'changed'}]){
    await call('donate',{...a,...patch},409);
    await call('donate',{...a,event:uuid(),...patch},409);
  }
  for(const v of ['!','Bad123','abc','a'.repeat(25),null,18,[]]){
    await call('donate',{...gift(),relay:v},400);
    await call('donate',{...gift(),payer:v},400);
  }
  assert.equal((await call('donate',b)).relays[relay],1);
  assert.equal((await call('donate',c)).relays[relay],2);
  const unknown=gift();delete unknown.payer;
  assert.equal((await call('donate',unknown)).relays[relay],2);
  const own=relayCode(a.order);
  assert.equal((await call('donate',{...gift(),relay:own})).relays[own],0);
  assert.equal((await call('donate',{...gift('unique2'),relay:own})).relays[own],1);
  const reverse=refund(a);
  assert.equal((await call('refund',reverse)).relays[relay],2);
  assert.equal((await call('refund',reverse)).duplicate,true);
  assert.equal((await call('refund',refund(b))).relays[relay],1);
  db.close();db=openDB(path);call=service(db);
  assert.equal((await call('donate',a)).relays[relay],1);
  assert.equal((await call('refund',refund(c))).relays[relay],0);
  assert.deepEqual((await call('batches/'+id)).relays,{[relay]:0,[own]:1});
});

test('Pre-M4 SQLite migration preserves balances and old payment event shape',async t=>{
  const path=join(temp(t),'legacy.sqlite'),legacy=new DatabaseSync(path);
  legacy.exec('CREATE TABLE batches(id TEXT PRIMARY KEY,target INTEGER,opening INTEGER); CREATE TABLE ledger_events(seq INTEGER PRIMARY KEY,event_id TEXT UNIQUE,batch_id TEXT,order_id TEXT,kind TEXT,gross INTEGER,fee INTEGER,net INTEGER,outcome TEXT)');
  const id=uuid(),event=uuid(),order=uuid();
  legacy.prepare('INSERT INTO batches VALUES(?,?,?)').run(id,5000,1000);
  legacy.prepare("INSERT INTO ledger_events VALUES(1,?,?,?,'donate',2000,160,1840,'applied')").run(event,id,order);
  legacy.close();
  const db=openDB(path);t.after(()=>db.close());
  const result=await service(db)('batches/'+id);
  assert.equal(result.settled,2840);
  assert.deepEqual(result.entries,[{order,event,fee:160,gross:2000,net:1840,refunded:false}]);
});

test('Loopback HTTP CSP, model allowlist, locked publication, settlement and replay',async t=>{
  const db=openDB(':memory:'),server=createServer(db);
  t.after(async()=>{await new Promise(done=>server.close(done));db.close();});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const request=(route,init)=>fetch('http://127.0.0.1:'+server.address().port+route,init);
  const home=await request('/');
  assert.equal(home.status,200);
  const csp=home.headers.get('content-security-policy');
  for(const rule of ["default-src 'self'","connect-src 'self'","img-src 'self' data: blob:","object-src 'none'","base-uri 'none'","frame-ancestors 'none'"])
    assert.ok(csp.split('; ').includes(rule));
  const html=await home.text();
  for(const tab of ['fund','shelter','sandbox','ledger','costs-panel'])assert.ok(html.includes('id="'+tab+'"'));
  for(const route of ['/server.mjs','/worker.mjs','/inference.mjs','/models/manifest.json','/models/T2.mjs','/models/%2Fcore.mjs','/.local/carepool.sqlite','/data/x','/parity.json'])
    assert.equal((await request(route)).status,404,route);
  assert.equal((await request('/',{headers:{Origin:'http://localhost'}})).status,403);
  for(const [route,buf] of verifiedModels()){
    const response=await request(route);
    assert.match(response.headers.get('content-type'),/javascript/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),buf);
  }
  for(const file of ['client.mjs','study.mjs','style.css','sandbox.mjs','engine.mjs','intake.mjs','shelter.mjs','photos.mjs','evidence.json','milo.svg','manis.svg'])
    assert.equal((await request('/'+file)).status,200,file);
  const post=async(path,body,status=200)=>{
    const r=await request('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(r.status,status);return r.json();
  };
  const id=uuid(),batch={id,target:2000,opening:160,purpose:'Food',roster:sample};
  const first=await post('batches',batch);
  assert.equal(first.gap,1840);assert.equal(first.roster.length,8);
  assert.ok(!JSON.stringify(first).includes('Description'));
  await post('batches',{...batch,purpose:'Changed'},409);
  await post('batches',{...batch,roster:[]},409);
  await post('batches',{...batch,id:uuid(),roster:[{Name:'invalid'}]},400);
  const pay={id,event:uuid(),order:uuid(),gross:2000},relay='abc123';
  assert.equal((await post('donate',{...pay,relay,payer:uuid()})).gap,0);
  assert.equal((await post('donate',{...pay,replay:true})).duplicate,true);
  await post('donate',{...pay,replay:true,gross:1800},409);
  await post('donate',{...pay,order:uuid(),event:uuid(),relay,payer:uuid()},409);
  assert.equal((await (await request('/api/batches/'+id)).json()).relays[relay],1);
  const reversed=await post('refund',{id,order:pay.order,event:uuid()});
  assert.equal(reversed.relays[relay],0);
  assert.equal(reversed.gap,1840);
});

function runtime(t,limit='25000'){
  const DB=openDB(':memory:');
  t.after(()=>DB.close());
  const ASSETS={async fetch(request){
    const path=new URL(request.url).pathname;
    assert.ok(!path.startsWith('/api/'));
    const file='public'+(path==='/'?'/index.html':path);
    return existsSync(join(here,file))?new Response(read(file)):new Response(null,{status:404});
  }};
  const env={DB,ASSETS,DAILY_WRITE_LIMIT:limit};
  const request=(path,body)=>worker.fetch(new Request('https://localhost'+path,body===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }),env);
  async function call(path,body,status=200){
    const result=await request('/api/'+path,body);
    assert.equal(result.headers.get('Cache-Control'),'no-store');
    const out=await result.json();
    assert.equal(result.status,status,JSON.stringify(out));
    return out;
  }
  return {DB,request,call};
}

test('Worker + ASSETS contract, security headers, schema sync and public model allowlist',async t=>{
  const {request,call}=runtime(t);
  assert.deepEqual(read('schema.sql'),read('d1_schema.sql'));
  const config=read('wrangler.toml').toString();
  for(const line of ['name = "carepool-demo"','main = "worker.mjs"','compatibility_date = "2026-12-01"',
    'directory = "./public"','binding = "ASSETS"','run_worker_first = ["/api/*"]','binding = "DB"',
    'database_name = "carepool-ledger"','DAILY_WRITE_LIMIT = "25000"'])
    assert.ok(config.includes(line));
  assert.match(config,/database_id = "(REPLACE_WITH_D1_DATABASE_ID|[a-f0-9-]{36})"/i);
  const home=await request('/');
  assert.equal(home.status,200);
  assert.equal(home.headers.get('Cache-Control'),'no-store');
  const headers=read('public/_headers').toString();
  for(const key of ['Content-Security-Policy','X-Content-Type-Options','Referrer-Policy']){
    assert.ok(headers.includes(key+': '+home.headers.get(key)));
    assert.equal((await request('/api/health')).headers.get(key),home.headers.get(key));
  }
  assert.match(home.headers.get('Content-Security-Policy'),/form-action 'self'/);
  assert.equal(home.headers.get('X-Content-Type-Options'),'nosniff');
  assert.equal(home.headers.get('Referrer-Policy'),'no-referrer');
  for(const [path,bytes] of verifiedModels()){
    const model=await request(path);
    assert.match(model.headers.get('Content-Type'),/javascript/);
    assert.match(model.headers.get('Cache-Control'),/31536000, immutable/);
    assert.deepEqual(Buffer.from(await model.arrayBuffer()),bytes);
  }
  assert.equal((await request('/models/manifest.json')).status,404);
  await call('missing',undefined,404);
  const copy=temp(t);
  cpSync(join(here,'public/models'),copy,{recursive:true});
  writeFileSync(join(copy,'core.mjs'),'broken');
  assert.throws(()=>verifiedModels(undefined,copy),/Public model fingerprint/);
  writeFileSync(join(copy,'manifest.json'),'{}');
  assert.throws(()=>verifiedModels(undefined,copy),/allowlist/);
});

test('UTC write 4 halts at 3 on all POST routes, reads and static inference stay available',async t=>{
  const {DB,call,request}=runtime(t,'3');
  await DB.prepare('INSERT INTO daily_writes VALUES(?,?)').bind('2000-01-01',25000).run();
  const health={ok:true,mode:'simulation',readOnly:false,dailyWrites:0,dailyWriteLimit:3};
  assert.deepEqual(await call('health'),health);
  const id=uuid(),order=uuid(),event=uuid();
  await call('batches',{id,opening:0,target:5000});
  await call('donate',{id,event,order,gross:2000});
  await call('study',{session:uuid(),arm:'direct',event:'consent'});
  for(const path of ['refund','study','donate','batches'])
    assert.deepEqual(await call(path,{id,event:uuid(),order},503),{
      error:'Daily free-tier write limit reached. Read-only mode active; RM 0 overage.',readOnly:true});
  assert.deepEqual(await call('health'),{...health,dailyWrites:3,readOnly:true});
  assert.equal((await call('batches/'+id)).settled,1840);
  assert.equal((await request('/models/core.mjs')).status,200);
  assert.ok(Number.isFinite(core(sample[0])));
});

test('Racing writers cannot overrun a low limit, failed batches roll back',async t=>{
  const {DB,call,request}=runtime(t,'3');
  const responses=await Promise.all(Array.from({length:40},()=>request('/api/batches',{id:uuid(),opening:0,target:5000})));
  assert.equal(responses.filter(r=>r.status===200).length,3);
  assert.equal(responses.filter(r=>r.status===503).length,37);
  assert.equal((await call('health')).dailyWrites,3);
  assert.equal((await DB.prepare('SELECT COUNT(*) n FROM batches').bind().first()).n,3);
  await assert.rejects(DB.batch([1,-1].map(n=>DB.prepare("INSERT INTO daily_writes VALUES(?,?)").bind('day'+n,n))));
  assert.equal(await DB.prepare('SELECT * FROM daily_writes WHERE day=?').bind('day1').first(),null);
});

test('Pre-M5 database adds study and day counters without changing receipts',async t=>{
  const path=join(temp(t),'before.db'),before=new DatabaseSync(path);
  before.exec(read('schema.sql').toString().split('CREATE TABLE IF NOT EXISTS daily_writes')[0]);
  const id=uuid();
  before.prepare('INSERT INTO batches(id,target,opening) VALUES(?,?,?)').run(id,5000,1000);
  before.prepare("INSERT INTO ledger_events(event_id,batch_id,order_id,kind,gross,fee,net,outcome) VALUES(?,?,?,'donate',2000,160,1840,'applied')").run(uuid(),id,uuid());
  before.close();
  const db=openDB(path);
  const call=service(db);
  assert.equal((await call('batches/'+id)).settled,2840);
  assert.equal((await call('health')).dailyWriteLimit,25000);
  await call('study',{session:uuid(),arm:'direct',event:'consent'});
  db.close();
  const reopened=openDB(path);t.after(()=>reopened.close());
  assert.equal((await service(reopened)('health')).dailyWrites,1);
  assert.equal((await reopened.prepare('SELECT COUNT(*) n FROM study_events').bind().first()).n,1);
  assert.equal((await service(reopened)('batches/'+id)).settled,2840);
});

test('Study refuses extra fields, unconsented actions, bad UUIDs, free text and wrong types',async t=>{
  const {call,DB}=runtime(t);
  const base={session:uuid(),arm:'pool',event:'consent'};
  await call('study',{...base,event:'view'},409);
  for(const patch of [{session:'not a UUID'},{session:123},{session:'0'.repeat(36)},{arm:'test'},
    {event:'note'},{event:['view']},{q1:null},{q1:'name'},{q2:'email'},{from_relay:true},
    {ip:'unknown'},{name:''},{email:''},{userAgent:''},{constructor:1},{['__proto__']:{}},
    {elapsed_ms:3600001},{amount_sen:10000001},{days_since_first:31},{from_relay:2}])
    await call('study',{...base,...patch},400);
  for(const key of ['elapsed_ms','amount_sen','days_since_first','from_relay'])
    for(const value of [-1,0.5,'1',null,false,[],{}])await call('study',{...base,[key]:value},400);
  for(const bad of [null,[],{},'message'])await call('study',bad,400);
  assert.equal((await call('health')).dailyWrites,0);
  await call('study',base);
  await call('study',base);
  await call('study',{...base,arm:'photo'},409);
  await call('study',{...base,event:'quiz',q1:'donors',q2:'matched_pet',elapsed_ms:3600000,amount_sen:10000000,days_since_first:30,from_relay:1});
  assert.equal((await DB.prepare('SELECT COUNT(*) n FROM study_events').bind().first()).n,2);
});

test('Worker study lifecycle, stable balanced assignment, photo choices and UTC relay returns',async t=>{
  const {call,DB}=runtime(t);
  const storage=()=>{const map=new Map();return {getItem:key=>map.get(key),setItem:(k,v)=>map.set(k,v)};};
  const open=(store,search)=>openStudy(new URL('https://localhost/'+search),store,call,assert.fail);
  const seen=new Set();
  for(let i=0;i<3;i++){
    const store=storage();
    assert.equal(await open(store,''),null);
    assert.equal(store.getItem('carepool.study'),undefined);
    const study=await open(store,'?study=1');
    assert.equal(study.ready,false);
    const state=JSON.parse(store.getItem('carepool.study'));
    assert.equal((await open(store,'?study=1')).arm,study.arm);
    assert.equal(state.cohort_day,new Date().toISOString().slice(0,10));
    const events=async()=> (await DB.prepare('SELECT * FROM study_events WHERE session=? ORDER BY seq').bind(state.session_id).all()).results;
    await study.gift(2000);
    assert.deepEqual(await events(),[]);
    seen.add(study.arm);
    await study.consent();
    assert.equal(study.ready,true);
    const id=uuid();
    await call('batches',{id,target:8000,opening:2000,roster:sample.slice(0,3)});
    assert.equal((await call('donate',{id,gross:2000,event:uuid(),order:uuid()})).gap,4160);
    await study.story(true);await study.gift(2000);
    assert.ok(await study.quiz('shelter','same_pool'));
    await study.copied();
    if(study.arm==='photo'){await study.story(false);await study.gift(1000);}
    const saved=JSON.parse(store.getItem('carepool.study'));
    saved.cohort_day=new Date(Date.now()-7*86400000).toISOString().slice(0,10);
    store.setItem('carepool.study',JSON.stringify(saved));
    assert.ok((await open(store,'?study=1#fund?ref=abc123')).ready);
    await new Promise(resolve=>setImmediate(resolve));
    const rows=await events();
    assert.deepEqual(rows.map(r=>r.event),['consent','view',...(study.arm==='photo'?['photo_used']:[]),'donate_sim',
      'quiz','relay_copy',...(study.arm==='photo'?['photo_skipped','donate_sim']:[]),'view','return_visit']);
    assert.equal(rows.at(-1).days_since_first,7);
    assert.equal(rows.at(-1).from_relay,1);
    assert.equal(rows.find(r=>r.event==='donate_sim').amount_sen,2000);
    assert.equal((await open(store,'?arm='+study.arm)).arm,study.arm);
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(seen.size,3);
  const skip=await open(storage(),'?arm=photo');
  await skip.consent();
  await skip.gift(1000);
  assert.equal((await DB.prepare('SELECT event FROM study_events ORDER BY seq DESC LIMIT 1').bind().first()).event,'photo_skipped');
  assert.deepEqual(revisit('2027-01-01','2027-01-01',true,false),{days_since_first:0,from_relay:0});
  assert.equal(revisit('2027-01-01','2027-02-01',true,true),null);
  assert.equal(revisit('2027-01-01','2027-01-01',false,false),null);
});

test('Exporter on 45 synthetic sessions matches exact Wilson intervals and D1/SQLite summaries',t=>{
  const dir=temp(t),path=join(dir,'study.db'),dump=join(dir,'study.json');
  const db=new DatabaseSync(path);
  db.exec(read('d1_schema.sql').toString());
  const insert=db.prepare('INSERT INTO study_events(session,arm,event,elapsed_ms,q1,q2,days_since_first,from_relay) VALUES(?,?,?,?,?,?,?,?)');
  for(const [j,arm] of ['direct','pool','photo'].entries()){
    for(let i=0;i<15;i++){
      const id=uuid();
      const add=(event,ms=null,a=null,b=null,d=null,r=null)=>insert.run(id,arm,event,ms,a,b,d,r);
      add('consent');
      if(i<9+j*3){
        add('donate_sim',1000*(j*20+i+1));
        add('donate_sim',3600000);
        add('quiz',null,i%3===0?'model':'shelter',i%3===1?'unsure':'same_pool');
        add('quiz',null,'shelter','same_pool');
        if(j===2)add(i<9?'photo_used':'photo_skipped');
      }
      for(const day of [0,8])add('return_visit',null,null,null,day,1);
      if(i<3*(j+1))for(const day of [1,7])add('return_visit',null,null,null,day,+(i<=j));
    }
  }
  insert.run(uuid(),'photo','donate_sim',1,null,null,null,null);
  const results=db.prepare('SELECT * FROM study_events ORDER BY seq DESC').all();db.close();
  writeFileSync(dump,JSON.stringify([{success:true,results,meta:{}}]));
  const run=(flag,file)=>execFileSync(process.execPath,[join(here,'../scripts/export_study_summary.mjs'),flag,file],
    {encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const md=run('--db',path);
  assert.equal(md,run('--json',dump));
  assert.deepEqual(md.split('\n').slice(2,6),[
    '| direct | 15 | 60.0% [35.7%, 80.2%] | 9 | 66.7% | 66.7% | 33.3% | — | 5.0 | 20.0% | 1 |',
    '| pool | 15 | 80.0% [54.8%, 93.0%] | 12 | 66.7% | 66.7% | 33.3% | — | 26.5 | 40.0% | 2 |',
    '| photo | 15 | 100.0% [79.6%, 100.0%] | 15 | 66.7% | 66.7% | 33.3% | 60.0% / 40.0% | 48.0 | 60.0% | 3 |',
    '| Total | 45 | 80.0% [66.2%, 89.1%] | 36 | 66.7% | 66.7% | 33.3% | 60.0% / 40.0% | 29.5 | 40.0% | 6 |'
  ]);
  assert.ok(md.includes('Simulated sandbox study only; no real money or personal data collected'));
  assert.ok(!md.includes(results[0].session));
  t.diagnostic(md);
});
