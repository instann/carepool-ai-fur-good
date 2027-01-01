// Simulation only. All money is integer sen.
import {profile,remaining,fee as charge,validRelay,relayCode} from './public/intake.mjs';
export const securityHeaders={
  'Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
};
export const modelCache='public, max-age=31536000, immutable';
export const publicFiles=new Set(['index.html','style.css','client.mjs','intake.mjs','photos.mjs','engine.mjs',
  'i18n.mjs','duitnow.mjs','share.mjs','reconcile.mjs','study.mjs','sandbox.mjs','shelter.mjs','evidence.json','milo.svg','luna.svg','pip.svg','manis.svg']);
const available='COALESCE((SELECT writes FROM daily_writes WHERE day=?),0) < ?';
// A single INSERT ... SELECT serializes the balance check and the decision.
// Separate idempotency keys: unique event IDs, one applied action per order/kind.
const record = `
INSERT INTO ledger_events(event_id,batch_id,order_id,kind,gross,fee,net,relay,payer,rail,date_utc,outcome)
SELECT i.event_id,b.id,i.order_id,i.kind,i.gross,i.fee,i.net,i.relay,i.payer,
  CASE WHEN i.kind='refund' THEN COALESCE(d.rail,'card') ELSE i.rail END, date('now'),
  CASE
    WHEN d.batch_id <> b.id THEN 'conflict'
    WHEN i.kind='refund' AND d.outcome IS NOT 'applied' THEN 'missing'
    WHEN i.kind='refund' THEN CASE WHEN EXISTS(
      SELECT 1 FROM ledger_events r WHERE r.order_id=i.order_id
        AND r.kind='refund' AND r.outcome='applied'
    ) THEN 'duplicate' ELSE 'applied' END
    WHEN d.seq IS NOT NULL AND (d.gross<>i.gross OR d.relay IS NOT i.relay
      OR d.rail IS NOT i.rail OR d.payer IS NOT i.payer) THEN 'conflict'
    WHEN d.outcome='applied' THEN 'duplicate'
    WHEN d.outcome='full' OR i.net > b.target - b.opening - COALESCE((
      SELECT SUM(net) FROM receipts WHERE batch_id=b.id AND refunded=0
    ),0) THEN 'full'
    ELSE 'applied'
  END
FROM (SELECT ? AS event_id, ? AS batch_id, ? AS order_id, ? AS kind,
             ? AS gross, ? AS fee, ? AS net, ? AS relay, ? AS payer, ? AS rail) i
JOIN batches b ON b.id=i.batch_id
LEFT JOIN ledger_events d ON d.seq=(
  SELECT seq FROM ledger_events WHERE order_id=i.order_id AND kind='donate'
  ORDER BY seq LIMIT 1
)
WHERE ${available}
ON CONFLICT(event_id) DO NOTHING`;

const json = (body,status=200) => Response.json(body, {status,headers:{...securityHeaders,'Cache-Control':'no-store'}});
const error = (message,status=400) => json({error:message},status);
const uuid = x => typeof x==='string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
const amount = x => Number.isSafeInteger(x) && x>=0;

async function snapshot(db,id,duplicate=false,initial=null,dates=false) {
  // Read the totals and entries from one consistent snapshot.
  const {results} = await db.prepare(`
    SELECT b.target,b.opening,b.purpose,b.roster,r.order_id,r.event_id,r.gross,r.fee,r.net,r.refunded,
           d.relay,d.payer,d.rail,d.date_utc
      FROM batches b LEFT JOIN receipts r ON r.batch_id=b.id
      LEFT JOIN ledger_events d ON d.seq=r.seq
     WHERE b.id=? ORDER BY r.seq
  `).bind(id).all();
  if (!results.length) return error('Batch not found',409);
  const {target,opening,purpose,roster} = results[0];
  if (initial && (initial.target!==target || initial.opening!==opening ||
      initial.purpose!==purpose || initial.roster!==roster))
    return error('Batch terms are locked',409);
  const entries = results.filter(r=>r.order_id).map(r=>({
    order:r.order_id,event:r.event_id,gross:r.gross,fee:r.fee,net:r.net,refunded:!!r.refunded,
    ...(dates?{dateUTC:r.date_utc}:{}),
    ...(r.rail==='duitnow'?{rail:'duitnow'}:{}),
    ...(r.relay?{relay:r.relay}:{})
  }));
  const settled = entries.reduce((s,r)=>s+(r.refunded?0:r.net),opening);
  // Derive attribution from the same snapshot. Never return payer identifiers.
  const issuers=new Map(results.filter(r=>r.order_id).map(r=>[relayCode(r.order_id),r.payer]));
  const supporters=new Map();
  for(const r of results){
    if(!r.relay) continue;
    if(!supporters.has(r.relay)) supporters.set(r.relay,new Set());
    if(r.payer && !r.refunded && issuers.get(r.relay)!==r.payer) supporters.get(r.relay).add(r.payer);
  }
  const relays=Object.fromEntries([...supporters].map(([key,set])=>[key,set.size]));
  return json({id,target,opening,purpose,roster:JSON.parse(roster),settled,
    gap:remaining(target,settled),entries,relays,duplicate});
}

const capped=()=>json({
  error:'Daily free-tier write limit reached. Read-only mode active; RM 0 overage.',readOnly:true
},503);

function quota(db,setting){
  const day=new Date().toISOString().slice(0,10);
  const n=Number(setting??25000);
  const limit=Number.isSafeInteger(n)&&n>=0?n:0;
  return {
    async health(){
      const row=await db.prepare('SELECT writes FROM daily_writes WHERE day=?').bind(day).first();
      const dailyWrites=row?.writes??0;
      return {ok:true,mode:'simulation',readOnly:dailyWrites>=limit,dailyWrites,dailyWriteLimit:limit};
    },
    async write(sql,...values){
      // D1 batch is transactional. Both statements see the same UTC counter,
      // even if other requests passed the early read-only check concurrently.
      const [result,charge]=await db.batch([
        db.prepare(sql).bind(...values,day,limit),
        db.prepare(`INSERT INTO daily_writes(day,writes) SELECT ?,1 WHERE ${available}
          ON CONFLICT(day) DO UPDATE SET writes=writes+1`).bind(day,day,limit)
      ]);
      return charge.meta.changes===1?result.meta.changes:null;
    }
  };
}

const oneOf=(...list)=>value=>list.includes(value);
const integer=max=>value=>amount(value)&&value<=max;
const fields={
  session:x=>uuid(x)&&/[1-8]/.test(x[14])&&/[89ab]/i.test(x[19]),
  arm:oneOf('direct','pool','photo'),
  event:oneOf('view','consent','donate_sim','photo_used','photo_skipped','quiz','relay_copy','return_visit'),
  elapsed_ms:integer(3600000),amount_sen:integer(10000000),
  q1:oneOf('shelter','model','donors'),q2:oneOf('same_pool','matched_pet','unsure'),
  days_since_first:integer(30),from_relay:integer(1)
};
async function study(db,budget,body){
  if(!body||typeof body!=='object'||Array.isArray(body)||
     !['session','arm','event'].every(k=>Object.hasOwn(body,k))||
     !Object.entries(body).every(([k,v])=>Object.hasOwn(fields,k)&&fields[k](v)))
    return error('Invalid study event');
  body.session=body.session.toLowerCase();
  const consent=await db.prepare("SELECT arm FROM study_events WHERE session=? AND event='consent'")
    .bind(body.session).first();
  if(consent && consent.arm!==body.arm)return error('Study arm is locked',409);
  if(body.event!=='consent'&&!consent)return error('Start simulation first',409);
  const keys=Object.keys(fields);
  const changes=await budget.write(`INSERT INTO study_events(${keys.join(',')})
    SELECT ${keys.map(()=>'?').join(',')} WHERE ${available} ON CONFLICT DO NOTHING`,
    ...keys.map(k=>body[k]??null));
  if(changes===null)return capped();
  if(!changes&&!consent){
    const saved=await db.prepare("SELECT arm FROM study_events WHERE session=? AND event='consent'")
      .bind(body.session).first();
    if(saved?.arm!==body.arm)return error('Study arm is locked',409);
  }
  return json({ok:true});
}

async function dispatch(request,env) {
  const {pathname,origin,searchParams} = new URL(request.url);
  const dates=searchParams.get('dates')==='1';
  if(!pathname.startsWith('/api/')){
    const model=/^\/models\/(?:base|base100|core|high_pix|KD_pix|M2|dual_pix)\.mjs$/.test(pathname);
    if(!env.ASSETS||(!model&&pathname!=='/'&&!publicFiles.has(pathname.slice(1))))return error('Not found',404);
    const asset=await env.ASSETS.fetch(request);
    const headers=new Headers(asset.headers);
    for(const [name,value] of Object.entries(securityHeaders))headers.set(name,value);
    headers.set('Cache-Control',model?modelCache:'no-store');
    if(asset.ok&&pathname.endsWith('.mjs'))headers.set('Content-Type','text/javascript; charset=utf-8');
    return new Response(asset.body,{status:asset.status,statusText:asset.statusText,headers});
  }
  const db=env.DB,budget=quota(db,env.DAILY_WRITE_LIMIT);
  const route = /^\/api\/batches\/([^/]+)$/.exec(pathname);
  if (request.method==='GET' && route)
    return uuid(route[1]) ? snapshot(db,route[1].toLowerCase(),false,null,dates) : error('Invalid batch ID');
  if(request.method==='GET'&&pathname==='/api/health')return json(await budget.health());
  if(request.method==='GET'&&pathname==='/api/study/assignment'){
    // Only return an arm. No identifier is sent or written before consent.
    const {results}=await db.prepare("SELECT arm,COUNT(*) AS n FROM study_events WHERE event=? GROUP BY arm")
      .bind('consent').all();
    const sizes=new Map(results.map(r=>[r.arm,r.n]));
    const arms=['direct','pool','photo'],size=arm=>sizes.get(arm)||0;
    const min=Math.min(...arms.map(size)),ties=arms.filter(arm=>size(arm)===min);
    return json({arm:ties[Math.floor(Math.random()*ties.length)]});
  }
  if (request.method!=='POST' || !['/api/batches','/api/donate','/api/refund','/api/study'].includes(pathname))
    return error('Unsupported route',404);
  if((await budget.health()).readOnly)return capped();
  const source=request.headers.get('Origin');
  if(source && source!==origin)return error('Invalid origin',403);
  const max=pathname==='/api/batches'?65536:8192;
  if(Number(request.headers.get('Content-Length'))>max)return error('Request too large',413);
  let body;
  try {
    const raw=await request.text();
    if(raw.length>max)return error('Request too large',413);
    body=JSON.parse(raw);
  } catch { return error('Invalid JSON'); }
  if(pathname==='/api/study')return study(db,budget,body);
  if (!uuid(body?.id)) return error('Invalid batch ID');
  const id = body.id.toLowerCase();
  if (pathname==='/api/batches') {
    if (!amount(body.target) || !amount(body.opening)) return error('Use non-negative integer sen');
    const {purpose='',roster=[]}=body;
    if(typeof purpose!=='string'||purpose.length>180||!Array.isArray(roster)||roster.length>100)
      return error('Invalid purpose or roster');
    let encoded;
    try{ encoded=JSON.stringify(roster.map(profile)); }catch{ return error('Invalid intake profile'); }
    const changes=await budget.write(`INSERT INTO batches(id,target,opening,purpose,roster)
      SELECT ?,?,?,?,? WHERE ${available} ON CONFLICT(id) DO NOTHING`,
      id,body.target,body.opening,purpose,encoded);
    if(changes===null)return capped();
    return snapshot(db,id,changes===0,{...body,purpose,roster:encoded},dates);
  }

  if (!uuid(body.event) || !uuid(body.order)) return error('Invalid event or order ID');
  const event=body.event.toLowerCase(), order=body.order.toLowerCase();
  const refund=pathname==='/api/refund', kind=refund?'refund':'donate';
  if (refund && 'gross' in body) return error('Full refunds only');
  const gross=refund?0:body.gross;
  if (!amount(gross)) return error('Use non-negative integer sen');
  const {rail='card'}=body;
  if (!['card','duitnow'].includes(rail)) return error('Invalid payment rail');
  if (!refund && rail==='duitnow' && gross<100) return error('DuitNow minimum is RM 1.00');
  const fee=refund||rail==='duitnow'?0:charge(gross);
  const net=gross-fee;
  if (!refund && net<=0) {
    // A valid RM 1.00–1.03 QR gift is below the card minimum. Detect a
    // changed rail even when the card payload cannot be inserted.
    const previous=await db.prepare("SELECT rail FROM ledger_events WHERE order_id=? AND kind='donate' ORDER BY seq LIMIT 1")
      .bind(order).first();
    if(previous && previous.rail!==rail)return error('Order details do not match',409);
    return error('Donation does not cover fees');
  }

  let {relay=null,payer=null}=body;
  if('relay' in body && (refund||!validRelay(relay))) return error('Invalid relay');
  if('payer' in body && (refund||!(uuid(payer)||validRelay(payer)))) return error('Invalid payer');
  if(payer) payer=payer.toLowerCase();
  // A ledger replay requests the original callback without disclosing its payer.
  if(body.replay===true){
    if(refund||relay||payer) return error('Invalid replay');
    const original=await db.prepare("SELECT relay,payer FROM ledger_events WHERE event_id=? AND order_id=? AND batch_id=? AND gross=? AND kind='donate' AND outcome='applied'")
      .bind(event,order,id,gross).first();
    if(!original) return error('Replay details do not match',409);
    ({relay,payer}=original);
  }
  const changes=await budget.write(record,event,id,order,kind,gross,fee,net,relay,payer,rail);
  if(changes===null)return capped();
  const row=await db.prepare('SELECT batch_id,order_id,kind,gross,outcome,relay,payer,rail FROM ledger_events WHERE event_id=?')
    .bind(event).first();
  if (!row) return error('Batch not found',409);
  if (row.batch_id!==id || row.order_id!==order || row.kind!==kind || row.gross!==gross ||
      (!refund && row.rail!==rail) || row.relay!==relay || row.payer!==payer)
    return error('Event ID already used',409);
  if (row.outcome==='conflict') return error('Order details do not match',409);
  if (row.outcome==='missing') return error('No payment to refund',409);
  if (row.outcome==='full') return error('Donation exceeds remaining need',409);
  return snapshot(db,id,changes===0 || row.outcome==='duplicate',null,dates);
}

export default {
  async fetch(request,env) {
    try { return await dispatch(request,env); }
    catch { return error('Ledger unavailable. Retry the same event.',503); }
  }
};
