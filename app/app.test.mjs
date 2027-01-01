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
const r3='../../m3_high_leverage/r3/';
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
  assert.deepEqual(evidence.twin,json('../../m3_high_leverage/Twin.json'));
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

import {dictionary,translate,locales} from './public/i18n.mjs';
import {duitNowSVG} from './public/duitnow.mjs';
import {whatsapp} from './public/share.mjs';

const donation=(id,rail='duitnow',gross=2000)=>({id,event:uuid(),order:uuid(),rail,gross});
const reverse=({id,order})=>({id,order,event:uuid()});

test('DuitNow minimum, integer validation, invalid rails, full cap and sticky declines',async t=>{
  const {call}=runtime(t),id=uuid();
  await call('batches',{id,opening:100,target:2200});
  for(const gross of [0,-1,1,99,100.1,'100',null])await call('donate',donation(id,'duitnow',gross),400);
  for(const rail of [null,false,[],{},'cash','DuitNow',''])await call('donate',donation(id,rail),400);
  const minimum=donation(id,'duitnow',100);
  const first=await call('donate',minimum);
  assert.deepEqual(first.entries,[{order:minimum.order,event:minimum.event,rail:'duitnow',gross:100,fee:0,net:100,refunded:false}]);
  await call('donate',{...minimum,rail:'card'},409);
  const exact=donation(id),over=donation(id);
  assert.equal((await call('donate',exact)).gap,0);
  await call('donate',over,409);
  assert.equal((await call('refund',reverse(exact))).gap,2000);
  await call('donate',over,409);
  await call('donate',{...over,event:uuid(),rail:'card'},409);
  assert.equal((await call('donate',donation(id))).settled,2200);
});

test('Event and order replays bind rail in both directions, including anonymous ledger replay',async t=>{
  const {call}=runtime(t),id=uuid();
  await call('batches',{id,opening:0,target:8000});
  for(const rail of ['card','duitnow']){
    const gift={...donation(id,rail),payer:uuid(),relay:'sample42'};
    const {payer,relay,...publicGift}=gift;
    const snapshot=await call('donate',gift);
    assert.equal(snapshot.duplicate,false);
    assert.equal((await call('donate',gift)).duplicate,true);
    assert.equal((await call('donate',{...gift,event:uuid()})).duplicate,true);
    assert.equal((await call('donate',{...publicGift,replay:true})).duplicate,true);
    const wrong=rail==='card'?'duitnow':'card';
    await call('donate',{...gift,rail:wrong},409);
    await call('donate',{...gift,rail:wrong,event:uuid()},409);
    await call('donate',{...publicGift,rail:wrong,replay:true},409);
    if(rail==='duitnow')await call('donate',{...gift,rail:undefined},409);
    assert.deepEqual(await call('batches/'+id),snapshot);
  }
});

test('Mixed rails deduplicate supporters and reverse net, original fees and referral credit correctly',async t=>{
  const {call,DB}=runtime(t),id=uuid(),payer=uuid(),relay='friends99';
  await call('batches',{id,opening:1000,target:10000});
  const qr={...donation(id),payer,relay},card={...donation(id,'card'),payer,relay};
  const other={...donation(id),payer:uuid(),relay};
  const lost=s=>s.entries.filter(e=>e.refunded).reduce((n,e)=>n+e.fee,0);
  assert.equal((await call('donate',qr)).relays[relay],1);
  const both=await call('donate',card);
  assert.equal(both.relays[relay],1);
  assert.equal(both.settled,4840);
  assert.equal(both.entries[1].fee,160);
  assert.equal(both.entries[1].net,1840);
  assert.ok(!Object.hasOwn(both.entries[1],'rail'));
  assert.equal((await call('donate',other)).relays[relay],2);
  const refund=reverse(qr),after=await call('refund',refund);
  assert.deepEqual([after.relays[relay],lost(after),after.settled],[2,0,4840]);
  assert.equal((await call('refund',refund)).duplicate,true);
  assert.equal((await DB.prepare("SELECT rail FROM ledger_events WHERE event_id=?").bind(refund.event).first()).rail,'duitnow');
  const afterCard=await call('refund',reverse(card));
  assert.deepEqual([afterCard.relays[relay],lost(afterCard),afterCard.settled],[1,160,3000]);
  const end=await call('refund',reverse(other));
  assert.deepEqual([end.relays[relay],lost(end),end.settled,end.gap],[0,160,1000,9000]);
  assert.ok(!JSON.stringify(end).includes(payer));
});

test('V1 SQLite fee CHECK is replaced atomically, preserving history, counters and uniqueness on reopen',async t=>{
  const file=join(temp(t),'v1.sqlite'),old=new DatabaseSync(file),id=uuid(),payer=uuid();
  const gift={...donation(id,'card'),payer,relay:'legacy1'};
  const refused=donation(id,'card',5000);
  const schema=read('schema.sql').toString()
    .replace(/^  (rail|date_utc) TEXT.*\n/gm,'')
    .replace(/AND net>0 AND\s+\(\(rail='card'.*?gross>=100\)\)\)/,'AND net>0 AND fee>=100)');
  assert.ok(!schema.includes('rail')&&schema.includes('net>0 AND fee>=100'));
  old.exec(schema);
  old.prepare("INSERT INTO batches VALUES(?,4000,500,'Food','[]')").run(id);
  const add=old.prepare("INSERT INTO ledger_events VALUES(?,?,?,?,'donate',?,?,?,?,?,?)");
  add.run(9,gift.event,id,gift.order,2000,160,1840,gift.relay,payer,'applied');
  add.run(12,refused.event,id,refused.order,5000,250,4750,null,null,'full');
  assert.throws(()=>add.run(13,uuid(),id,uuid(),100,0,100,null,null,'applied'),/CHECK/);
  old.prepare('INSERT INTO daily_writes VALUES(?,7)').run(new Date().toISOString().slice(0,10));
  old.close();
  let db=openDB(file);t.after(()=>db.close());
  const call=service(db);
  assert.equal((await call('health')).dailyWrites,7);
  const initial=await call('batches/'+id);
  assert.equal(initial.settled,2340);
  assert.equal(initial.relays.legacy1,1);
  assert.equal((await call('donate',gift)).duplicate,true);
  await call('donate',{...gift,rail:'duitnow',event:uuid()},409);
  await call('donate',refused,409);
  const qr=donation(id,'duitnow',1660);
  assert.equal((await call('donate',qr)).gap,0);
  const result=await call('refund',reverse(gift));
  assert.equal(result.gap,1840);
  assert.equal(result.relays.legacy1,0);
  db.close();db=openDB(file);
  assert.deepEqual(await service(db)('batches/'+id),result);
  assert.equal((await db.prepare('SELECT rail FROM ledger_events WHERE seq=?').bind(9).first()).rail,'card');
  assert.equal((await db.prepare('SELECT outcome FROM ledger_events WHERE seq=?').bind(12).first()).outcome,'full');
  assert.throws(()=>db.prepare("INSERT INTO ledger_events(event_id,batch_id,order_id,kind,gross,fee,net,outcome) VALUES(?,?,?,'donate',2000,160,1840,'applied')").bind(uuid(),id,gift.order).run(),/UNIQUE/);
});

test('D1 schema independently enforces refund and payment rail invariants',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  const id=uuid();
  db.exec(read('d1_schema.sql').toString());
  db.prepare('INSERT INTO batches(id,target,opening) VALUES(?,10000,0)').run(id);
  const insert=db.prepare("INSERT INTO ledger_events(event_id,batch_id,order_id,kind,rail,gross,fee,net,outcome) VALUES(?,?,?,?,?,?,?,?,'applied')");
  for(const values of [['card',2000,0,2000],['duitnow',2000,160,1840],['duitnow',99,0,99],
    ['duitnow',100,0,99],['card',100,100,0],['other',2000,160,1840]])
    assert.throws(()=>insert.run(uuid(),id,uuid(),'donate',...values),/CHECK/);
  assert.throws(()=>insert.run(uuid(),id,uuid(),'refund','duitnow',1,0,1),/CHECK/);
  insert.run(uuid(),id,uuid(),'donate','duitnow',100,0,100);
});

test('All localized keys, DOM bindings and interpolation slots agree across en, bm, zh',()=>{
  assert.deepEqual(locales,{en:'en',bm:'ms',zh:'zh-Hans'});
  const keys=Object.keys(dictionary.en);
  const slots=s=>[...s.matchAll(/\{(\d+)\}/g)].map(m=>m[1]).sort();
  for(const language of Object.keys(locales)){
    assert.deepEqual(Object.keys(dictionary[language]),keys);
    for(const key of keys){
      const s=dictionary[language][key];
      assert.ok(s?.trim(),language+' '+key);
      assert.deepEqual(slots(s),slots(dictionary.en[key]),key);
      assert.doesNotMatch(translate(language,key,0,1,2,3),/undefined|\{\d+\}|NaN/);
    }
  }
  for(const [,key] of read('public/index.html').toString().matchAll(/data-(?:i18n|label)="(\w+)"/g))
    assert.ok(keys.includes(key),key);
  assert.throws(()=>translate('zh','receipt',0),/parameter/);
  assert.equal(translate('bm','keep'),'Simpan gambar asal');
  assert.equal(translate('zh','keep'),'保留原图');
});

test('Decorative DuitNow SVG is deterministic, visibly marked, non-EMV and safe for interpolation',()=>{
  const id=uuid(),svg=duitNowSVG(id,2000);
  assert.equal(svg,duitNowSVG(id,2000));
  assert.notEqual(svg,duitNowSVG(uuid(),2000));
  assert.notEqual(svg,duitNowSVG(id,2001));
  assert.match(svg,/<text[^>]*>SIMULATION ONLY<\/text>/);
  assert.match(svg,/NON-SCANNABLE DEMO QR/);
  for(const lang of Object.keys(locales)){
    const image=duitNowSVG('<script>000201</script>',2000,lang);
    assert.doesNotMatch(image,/000201|EMVCo|6304|<script|href=|<image|foreignObject/i);
    assert.ok(image.includes(dictionary[lang].qrCaption));
  }
});

test('WhatsApp preview encodes only public terms, anonymous relay, localized caution and exact cap',()=>{
  const id=uuid(),code=relayCode(uuid()),payer=uuid(),order=uuid();
  for(const language of Object.keys(locales)){
    const input={origin:'http://127.0.0.1:8787/?payer=secret',language,id,code,target:8201,settled:4200,
      purpose:dictionary.en.purposeDefault,payer,order,session:uuid(),roster:[{Name:'PRIVATE'}],email:'private@example.com'};
    const {text,href,link}=whatsapp(input);
    assert.equal(link,'http://127.0.0.1:8787/?batch='+id+'&lang='+language+'#fund?ref='+code);
    assert.ok(href.startsWith('https://wa.me/?text='));
    assert.equal(new URL(href).searchParams.get('text'),text);
    for(const value of [link,'SIMULATION','RM 40.01','Willow House Rescue',dictionary[language].purposeDefault,
      dictionary[language].anti,dictionary[language].banner])assert.ok(text.includes(value),value);
    for(const value of [payer,order,input.session,input.email,'PRIVATE','secret'])assert.ok(!text.includes(value));
    const safe=whatsapp({...input,settled:9000,purpose:'Call +60 123456789 or private@example.com'});
    assert.match(safe.text,/RM 0\.00/);
    assert.doesNotMatch(safe.text,/123456789|@example/);
  }
});

test('V2 loopback and Worker assets serve all new modules with CSP and deny both manifest paths',async t=>{
  const {DB,request}=runtime(t),server=createServer(DB);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const local=path=>fetch('http://127.0.0.1:'+server.address().port+path);
    for(const get of [local,request]){
      const csp=(await get('/')).headers.get('Content-Security-Policy');
      assert.match(csp,/connect-src 'self'/);
      for(const file of ['i18n.mjs','duitnow.mjs','share.mjs','reconcile.mjs']){
        const response=await get('/'+file);
        assert.equal(response.status,200);
        assert.equal(response.headers.get('Content-Security-Policy'),csp);
        assert.match(response.headers.get('content-type'),/javascript/);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()),read('public/'+file));
      }
      for(const path of ['/manifest.json','/models/manifest.json','/db.mjs','/schema.sql'])
        assert.equal((await get(path)).status,404);
    }
  }finally{await new Promise(done=>server.close(done));}
});

import {receiptRef} from './public/intake.mjs';
import {buildReconcileCSV,buildOnePager} from './public/reconcile.mjs';
import {cardSource} from './public/share.mjs';

const statement={
  id:'abcd12ef-1234-4567-8901-abcdef012345',target:10000,opening:2000,
  roster:sample.slice(0,3),purpose:dictionary.en.care,
  entries:[
    {order:'order-1',dateUTC:'2026-12-19',rail:'duitnow',gross:2000,fee:0,net:2000,refunded:false},
    {order:'order-2',dateUTC:'2026-12-20',gross:2000,fee:160,net:1840,refunded:false},
    {order:'order-3',dateUTC:'2026-12-21',rail:'card',gross:2000,fee:160,net:1840,refunded:true}
  ]
};

test('Receipt numbers are stable, uppercase and one-based, including 4-digit sequences',()=>{
  assert.equal(receiptRef(statement.id,1),'CP-ABCD12EF-001');
  assert.equal(receiptRef(statement.id,12),'CP-ABCD12EF-012');
  assert.equal(receiptRef(statement.id,1001),'CP-ABCD12EF-1001');
  assert.equal(receiptRef(statement.id,1),receiptRef(statement.id.toUpperCase(),1));
});

test('UTC dates are opt-in, persisted across reopen and absent for undated V2 gifts',async t=>{
  const path=join(temp(t),'v2.sqlite'),legacy=new DatabaseSync(path),id=uuid();
  legacy.exec(read('schema.sql').toString().replace('  date_utc TEXT,',''));
  legacy.prepare('INSERT INTO batches(id,target,opening) VALUES(?,8000,0)').run(id);
  legacy.prepare("INSERT INTO ledger_events(event_id,batch_id,order_id,kind,gross,fee,net,outcome) VALUES(?,?,?,'donate',2000,160,1840,'applied')").run(uuid(),id,uuid());
  legacy.close();
  let db=openDB(path);
  t.after(()=>db.close());
  const gift=donation(id),before=new Date().toISOString().slice(0,10);
  const first=await service(db)('donate?dates=1',gift);
  const day=first.entries[1].dateUTC;
  assert.ok([before,new Date().toISOString().slice(0,10)].includes(day));
  assert.equal(first.entries[0].dateUTC,null);
  assert.match(buildReconcileCSV(first),/SIMULATION_ONLY,,CP-/);
  db.close();db=openDB(path);
  assert.ok(!Object.hasOwn((await service(db)('donate',gift)).entries[1],'dateUTC'));
  await service(db)('refund',reverse(gift));
  const latest=await service(db)('batches/'+id+'?dates=1');
  assert.equal(latest.entries.length,2);
  assert.deepEqual(latest.entries[1],{...first.entries[1],refunded:true});
});

test('Reconciliation CSV keeps original mixed-rail amounts, refund flags, CRLF and optional reference',()=>{
  const id=statement.id;
  const csv=buildReconcileCSV(statement);
  assert.deepEqual(csv.split('\r\n'),[
    'Simulation,Date_UTC,Reference_No,Batch_ID,Order_ID,Rail,Gross_RM,Fee_RM,Net_RM,Status,LHDN_44_6_Ref',
    'SIMULATION_ONLY,2026-12-19,CP-ABCD12EF-001,'+id+',order-1,DuitNow QR,20.00,0.00,20.00,Settled,',
    'SIMULATION_ONLY,2026-12-20,CP-ABCD12EF-002,'+id+',order-2,Card,20.00,1.60,18.40,Settled,',
    'SIMULATION_ONLY,2026-12-21,CP-ABCD12EF-003,'+id+',order-3,Card,20.00,1.60,18.40,Refunded,',''
  ]);
  assert.ok(buildReconcileCSV(statement,{taxRef:'Test, "A"\r\nline'}).includes(',"Test, ""A""\r\nline"\r\n'));
  for(const taxRef of ['=SUM(A1)','+123','-2','@name',' \t=1']){
    const rows=buildReconcileCSV(statement,{taxRef}).split('\r\n').slice(1,-1);
    assert.ok(rows.every(row=>row.endsWith(",'"+taxRef)));
  }
  assert.ok(buildReconcileCSV(statement,{taxRef:'=SUM(1,2)'}).includes(',"\'=SUM(1,2)"'));
});

test('One-pagers reconcile gross, full refunds, lost fees, opening funds and staff spending in all locales',()=>{
  for(const language of Object.keys(locales)){
    const tr=dictionary[language];
    const empty=buildOnePager({...statement,entries:[]},{},language);
    assert.equal(empty.totals.available,2000);
    assert.equal(empty.totals.spent,0);
    assert.equal(empty.totals.adopted,0);
    assert.equal(empty.totals.waiting,3);
    assert.ok(empty.text.includes(tr.notEntered));
    assert.equal(empty.reference,translate(language,'taxLine',tr.notEntered));
    const report=buildOnePager(statement,{medical:501,food:349,care:200,adopted:1,waiting:2,taxRef:'TEST-ONLY'},language);
    assert.deepEqual(report.totals,{gross:6000,refunds:2000,fees:320,lost:160,available:5680,
      spent:1050,unspent:4630,gap:4160,adopted:1,waiting:2});
    assert.ok(report.text.startsWith('['+tr.banner+']'));
    for(const part of [tr.care,tr.reportTitle,statement.id,'TEST-ONLY',tr.adopted+' · 1',tr.waitingCount+' · 2',
      'RM 60.00','RM 20.00','RM 3.20','RM 1.60','RM 56.80','RM 41.60','RM 5.01','RM 3.49','RM 2.00','RM 10.50','RM 46.30'])
      assert.ok(report.text.includes(part),part);
    assert.ok(report.href.startsWith('https://wa.me/?text='));
    assert.equal(new URL(report.href).searchParams.get('text'),report.text);
    assert.doesNotMatch(report.text,/order-|Milo|Luna|Pip/);
  }
  const loss=buildOnePager({...statement,opening:0,entries:[statement.entries[2]]});
  assert.equal(loss.totals.available,-160);
  assert.equal(loss.totals.gap,statement.target);
  assert.throws(()=>buildOnePager(statement,{food:-1}),/invalidReport/);
  assert.throws(()=>buildOnePager(statement,{waiting:1.5}),/invalidReport/);
});

test('Share choices use only the bundled cat by default, text, explicit dog or donor canvas',()=>{
  const owner={width:256,height:192};
  assert.equal(cardSource(),'milo.svg');
  assert.equal(cardSource('cat',owner),'milo.svg');
  assert.equal(cardSource('summary',owner),null);
  assert.equal(cardSource('dog',owner),'luna.svg');
  assert.equal(cardSource('uploaded',owner),owner);
  for(const key of ['uploaded','competition.jpg','unknown','bm','zh'])assert.equal(cardSource(key),'milo.svg');
  for(const key of ['cat','dog'])assert.doesNotMatch(read('public/'+cardSource(key)).toString(),/<image|href=|data:image/i);
});

test('V2.1 trilingual disclosures, separate rails and blank approval field',()=>{
  const html=read('public/index.html').toString();
  assert.match(html,/id="taxref"[^>]*maxlength="48" value=""/);
  assert.match(html,/id="native-review" data-i18n="nativeReview" hidden/);
  assert.equal(dictionary.bm.nativeReview,'Teks Bahasa Malaysia adalah draf awal dan menunggu semakan penutur jati. (Bahasa Malaysia copy awaits native-speaker review.)');
  assert.equal(dictionary.en.card,'Card (3% + RM 1)');
  assert.equal(dictionary.en.quote,'Per acquirer quote');
  assert.match(dictionary.en.illustrative,/Illustrative assumption, not measured/);
  for(const tr of Object.values(dictionary)){
    assert.deepEqual(Object.keys(tr),Object.keys(dictionary.en));
    assert.doesNotMatch(JSON.stringify(tr),/\/ FPX|FPX \/|four charges/i);
    for(const key of ['nativeReview','shareReport','cardMode','taxLabel','referenceNo','quote','exportCSV','illustrative'])
      assert.ok(tr[key].trim());
  }
});

import {sensitivityTable} from './public/sandbox.mjs';
test('Fixed 1,000-MAU sensitivity excludes the interactive reserve and uses per-gift card rounding',()=>{
  const rows=[...sensitivityTable().matchAll(/<tr>(.*?)<\/tr>/g)].map(([,row])=>
    [...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].slice(1).map(([,value])=>value));
  assert.deepEqual(rows,[
    ['0.5%','1.0%','2.0%'],['5','10','20'],
    ['RM 100.00','RM 200.00','RM 400.00'],['RM 100.00','RM 200.00','RM 400.00'],
    ['RM 92.00','RM 184.00','RM 368.00'],Array(3).fill('RM 0.00'),Array(3).fill('RM 22.50')
  ]);
});
