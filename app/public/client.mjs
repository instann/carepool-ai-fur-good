import {sen,fee,fillGap,profile,parseCSV,sampleCSV,relayCode,validRelay} from './intake.mjs';
import {$,rm,rank,tier,animal,warning,engine,toggle,visual} from './engine.mjs';
import {photoInput,art,icon,cosine,shareCard,fixture} from './photos.mjs';
import {workbench} from './shelter.mjs';
import {sandbox} from './sandbox.mjs';
import {openStudy} from './study.mjs';

history.scrollRestoration='manual';
const uuid=()=>crypto.randomUUID();
const payer=localStorage.getItem('carepool.payer')||uuid();
localStorage.setItem('carepool.payer',payer);
let readOnly=false;
const study=await openStudy(new URL(location.href),localStorage,api,notify);
const direct=study?.arm==='direct';
const archive=study?'carepool.simulation.'+study.arm:'carepool.m4',saved=localStorage.getItem(archive);
let list=JSON.parse(saved||'null')||
  (study?[]:JSON.parse(localStorage.getItem('carepool.v1')||'[]').map(({id})=>({id})));
const extras=new Map(); // Never transmit shelter photos or notes.
let account,busy=false,toast,pending,receipt,ref,matchSeq=0;
function notify(text){
  clearTimeout(toast); $('notice').textContent=text;$('notice').hidden=false;
  toast=setTimeout(()=>$('notice').hidden=true,5000);
}
async function task(fn){
  if(busy)return;
  busy=true;
  try{await fn();}
  catch(e){ notify(e.message); }
  finally{busy=false;}
}
async function api(route,obj){
  let resp;
  try{
    resp=await fetch('/api/'+route,obj?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)}:{});
  } catch {throw Error('Local service unavailable. Check your ledger before retrying.');}
  const payload=await resp.json();
  if(!resp.ok) {
    if(payload.readOnly){
      readOnly=true;
      $('give').disabled=true;
      $('hint').textContent=payload.error;
    }
    throw Object.assign(Error(payload.error||'Could not update ledger'),{status:resp.status});
  }
  return payload;
}

const defaultTerms=()=>({id:uuid(),target:8000,opening:2000,
  purpose:'Help cover another month of food and daily care for pets still waiting for a home.',
  roster:parseCSV(sampleCSV).pets.slice(0,3).map(profile)});
// Identical approved terms per participant keep one gift from exhausting another person's cap.
function previewBatch(){
  const terms=defaultTerms();
  return {...terms,settled:terms.opening,gap:terms.target-terms.opening,entries:[],relays:{},preview:true};
}
function select(result){
  account=result;
  if(!result.preview){
    list=[{id:result.id,target:result.target},...list.filter(v=>v.id!==result.id)];
    localStorage.setItem(archive,JSON.stringify(list));
  }
  pending=receipt=null;
  matchSeq++;
  owner.cancel();
  $('story').open=false;$('share').hidden=true;$('match').textContent='';
  $('gross').value='20';
  render();
}
async function publish(terms,local=[]){
  const result=await api('batches',terms);
  extras.set(result.id,local);
  ref=null;
  history.replaceState(null,'','/#fund');
  select(result);
  route();
}
function renderPets(){
  const {roster,id}=account;
  const ranked=rank(roster).value;
  $('batch-label').textContent=direct?'Shelter approved':roster.length+' approved · '+(study?'Willow House':id.slice(0,8));
  $('story').hidden=!roster.length||!!(study&&(study.arm!=='photo'||!study.ready));
  if(direct&&ranked.length){
    const name=ranked[0].row.Name;
    document.querySelector('#fund h1').textContent='A gift for '+name+'.';
    $('purpose').textContent='Help cover food and daily care for '+name+' while waiting for a home.';
  }
  $('pets').innerHTML=(direct?ranked.slice(0,1):ranked).map(item=>{
    const extra=extras.get(id)?.[item.i];
    return '<div class="pet">'+animal(item,warning({...item.row,Description:extra?.note},extra?.photo))+'</div>';
  }).join('')||'<p class="muted">Archived batch · No published profiles.</p>';
}
function count(token){return Object.hasOwn(account.relays,token)?account.relays[token]:0;}
function render(){
  const {target,gap,settled,entries,opening,id,purpose}=account;
  $('purpose').textContent=purpose||'Archived care fund';
  $('math').textContent='Verified cost cap B · '+rm(target)+'. Confirmed net S · '+rm(settled)+' (including '+rm(opening)+' at opening).';
  renderPets();
  $('ref').hidden=!ref;
  $('ref').textContent=ref?'Relay · '+ref+' · '+count(ref)+' verified supporters':'';
  $('remaining').textContent=rm(account.gap);
  $('covered').textContent=rm(settled)+' covered';
  $('goal').textContent=rm(target)+' cap';
  $('bar').value=target?Math.min(1,settled/target):1;
  $('batches').replaceChildren(...list.map(b=>new Option('Batch '+b.id.slice(0,8)+(b.target==null?'':' · '+rm(b.target)),b.id)));
  const tokens=new Set([...entries.map(e=>relayCode(e.order)),...Object.keys(account.relays)]);
  $('attribution').innerHTML=tokens.size?'<table><thead><tr><th>Relay token</th><th>Verified supporters</th></tr></thead><tbody>'+
    [...tokens].map(token=>'<tr><td>'+token+'</td><td>'+count(token)+'</td></tr>').join('')+'</tbody></table>':'<p class="muted">No relay links yet.</p>';
  const order=entries.find(e=>e.order===receipt);
  $('thanks').hidden=!order;$('gift').hidden=!!order;
  if(order){
    const code=relayCode(order.order);
    $('receipt').textContent='Order '+order.order.slice(0,8)+' · '+rm(order.gross)+' gift − '+rm(order.fee)+' fee · '+rm(order.net)+(order.refunded?' reversed':' credited')+'. No real charge.';
    $('relay').value=location.origin+'/?'+(study?'study=1&':'')+'batch='+id+'#fund?ref='+code;
    $('supporters').textContent=count(code)+' verified supporters';
  }
  const lost=entries.reduce((v,e)=>v+(e.refunded?e.fee:0),0);
  $('balances').innerHTML=[['Opening balance',opening],['Net covered',settled],['Remaining cap',gap],['Fees on refunds',lost]]
    .map(([label,n])=>'<div><small>'+label+'</small><b>'+rm(n)+'</b></div>').join('');
  $('entries').innerHTML=entries.length ? entries.map((e,i)=>
    '<div class="row receipt"><div><strong>Order '+e.order.slice(0,8)+' · '+(e.refunded?'Refunded':rm(e.net)+' credited')+'</strong>'+
    '<p class="muted">'+rm(e.gross)+' gift − '+rm(e.fee)+' fee'+(e.refunded?' · Net credit reversed':'')+'</p>'+
    (e.relay?'<small>Referred by '+e.relay+'</small>':'')+'</div>'+
    '<div><button class="link" data-play="'+i+'">Replay callback</button>'+
    '<button class="link" data-refund="'+i+'" '+(e.refunded?'disabled':'')+'>Refund</button></div></div>').join('')
    : '<p>No simulated gifts in this batch. <a href="#fund" class="link">Try a gift →</a></p>';
  previewGift();
}
function previewGift(){
  if(!account)return;
  const n=sen($('gross').value), valid=Number.isSafeInteger(n)&&$('gross').checkValidity(),net=valid?n-fee(n):0;
  $('fees').textContent=valid?'Fee '+rm(fee(n)):'Enter an amount';
  $('net').textContent=valid?'Shelter gets '+rm(net):'';
  $('hint').textContent=!account.gap?'Fully funded. No gift needed.': !valid?'Enter RM 1.04 or more, up to two decimals.':
    net>account.gap?'Above the remaining need. Choose Fill gap.':'Simulation only. No charge or card details.';
  if(study&&!study.ready)$('hint').textContent='Select Start simulation above to take part.';
  if(readOnly)$('hint').textContent='Daily free-tier write limit reached. Read-only mode active; RM 0 overage.';
  $('give').disabled=readOnly||!!(study&&!study.ready)||!valid||net<=0||net>account.gap;
  $('fill').disabled=!account.gap;
  document.querySelectorAll('[data-amount]').forEach(el=>el.classList.toggle('on',sen(el.dataset.amount)===n));
}
$('gross').oninput=previewGift;
document.querySelectorAll('[data-amount]').forEach(el=>el.onclick=()=>{$('gross').value=el.dataset.amount;previewGift();});

$('fill').onclick=()=>{if(!account)return;$('gross').value=(fillGap(account.gap)/100).toFixed(2);previewGift();};
$('gift').onsubmit=e=>{
  e.preventDefault();
  if($('give').disabled)return;
  task(async()=>{
    const gross=sen($('gross').value);
    if(account.preview){
      const {id,target,opening,purpose,roster}=account;
      account=await api('batches',{id,target,opening,purpose,roster});
      list=[{id,target},...list.filter(b=>b.id!==id)];
      localStorage.setItem(archive,JSON.stringify(list));
    }
    if(!pending)pending={id:account.id,gross,order:uuid(),event:uuid(),payer,...(ref?{relay:ref}:{})};
    if(pending.gross!==gross)throw Error('Retry the pending amount or check the ledger first.');
    try{account=await api('donate',pending);}
    catch(err){
      if(err.status<500)pending=null;
      if(err.status===409)await refresh();
      throw err;
    }
    receipt=pending.order;pending=null;render();
    if(study){
      void study.gift(gross);
      if(!$('quiz-done').hidden)return;
      $('quiz').hidden=false;
      $('thanks').scrollIntoView({block:'nearest'});
    }
  });
};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('relay').value);void study?.copied();notify('Relay link copied.');}
  catch{$('relay').select();notify('Select Copy to save this link.');}
};
$('again').onclick=()=>{receipt=null;render();};
$('entries').onclick=e=>{
  const {play,refund}=e.target.dataset;
  if(play===undefined && refund===undefined)return;
  task(async()=>{
    const {order,event,gross}=account.entries[Number(play??refund)];
    account=refund!==undefined ? await api('refund',{id:account.id,order,event:uuid()}):
      await api('donate',{id:account.id,order,event,gross,replay:true});
    render();
    notify(account.duplicate?'Duplicate ignored. Balance unchanged.':'Simulated refund recorded.');
  });
};

async function refresh(){
  if(account?.preview)return;
  const current=account;
  const result=await api('batches/'+current.id);
  if(current===account){account=result;render();}
}
$('refresh').onclick=()=>task(refresh);
$('batches').onchange=e=>task(async()=>{
  const result=await api('batches/'+e.target.value);
  ref=null;history.replaceState(null,'','/#ledger');select(result);
});
$('reset').onclick=()=>task(()=>publish(defaultTerms()));
setInterval(()=>{
  if(!busy && !document.hidden && !$('fund').hidden && (receipt||ref) && account)
    refresh().catch(()=>notify('Unable to refresh supporter count.'));
},5000);

const owner=photoInput($('owner'),photo=>match(photo).catch(e=>notify(e.message)));
$('try').onclick=()=>owner.select('clean');
$('skip').onclick=()=>owner.select('none');
async function match(photo){
  const seq=++matchSeq;
  $('share').hidden=true;
  const {id,roster}=account;
  const candidates=tier(rank(roster).value);
  if(!candidates.length)return;
  let chosen=candidates[0],message='No photo comparison. Meet the first animal in the priority group.';
  if(photo){
    const {fromCanvas}=await visual(),query=fromCanvas(photo.view);
    let best=-Infinity,illustrations=0;
    for(const item of candidates){
      const local=extras.get(id)?.[item.i]?.photo;
      if(!local)illustrations++;
      const source=local?.view||await art(icon(item.row,item.i));
      const value=cosine(query,fromCanvas(source));
      if(value>best){chosen=item;best=value;}
    }
    message=(candidates.length===1?'One animal in the priority tier':'Closest of '+candidates.length+' priority animals')+
      ' · '+illustrations+' illustrated stand-in'+(illustrations===1?'':'s')+' · cosine '+best.toFixed(3)+'.';
  }
  const view=photo?.view||(await fixture('clean')).view;
  if(seq!==matchSeq)return;
  $('match').textContent='Meet '+chosen.row.Name+'. '+message+' The pool stays the same.';
  const card=shareCard(view,chosen.row.Name);
  $('card-preview').replaceChildren(card);
  $('download').href=card.toDataURL('image/png');
  $('share').hidden=false;
  void study?.story(!!photo);
}

if(study){
  $('study-bar').hidden=false;
  // Keep intake, alternate batches and the judge tools outside the experiment.
  for(const link of document.querySelectorAll('nav a, #thanks a[href="#ledger"]'))
    if(link.hash!=='#fund')link.hidden=true;
  if(direct){
    document.querySelector('.roster h2').textContent='Waiting for a home';
    document.querySelector('#explain summary').textContent='How the shelter sets this cap';
    $('pooled').hidden=true;
    document.querySelector('label[for="gross"]').textContent='Your direct gift';
  }
  if(study.arm==='photo')$('gift').before($('story'));
  const updateConsent=()=>{
    $('start-study').hidden=study.ready;
    if(account)renderPets();
    if(study.ready)$('study-note').textContent='Choose a gift, then answer two quick questions on your receipt.';
    previewGift();
  };
  updateConsent();
  $('start-study').onclick=async()=>{
    $('start-study').disabled=true;
    try{await study.consent();updateConsent();}
    catch(e){notify(e.message);}
    finally{$('start-study').disabled=false;}
  };
  $('quiz').onsubmit=async e=>{
    e.preventDefault();
    const data=new FormData($('quiz'));
    $('quiz').inert=true;
    if(await study.quiz(data.get('q1'),data.get('q2'))){
      $('quiz').hidden=true;$('quiz-done').hidden=false;
    }
    $('quiz').inert=false;
  };
}
const shelter=workbench(task,publish,notify);
const lab=sandbox(api);
const switches=[...document.querySelectorAll('.dual')];
for(const box of switches)box.onchange=async()=>{
  switches.forEach(b=>b.disabled=true);
  try{
    await toggle(box.checked);
    if(account)renderPets();
    shelter.update();lab.update();
  }catch(e){notify(e.message);}
  finally{switches.forEach(b=>{b.disabled=false;b.checked=engine.chronic;});}
};
function route(){
  const [key,query]=location.hash.slice(1).split('?');
  const panel=!study&&['costs','callbacks','evidence','replay'].includes(key);
  const tab=study?'fund':panel?'sandbox':['ledger','shelter','sandbox'].includes(key)?key:'fund';
  if(tab==='fund'){
    const token=new URLSearchParams(query).get('ref');
    if(query!==undefined)ref=validRelay(token)?token:null;
    if(account)render();
  }
  for(const el of document.querySelectorAll('main > section'))el.hidden=el.id!==tab;
  for(const link of document.querySelectorAll('nav a'))link.classList.toggle('chosen',link.hash==='#'+tab);
  if(tab==='shelter')shelter.open().catch(e=>notify(e.message));
  if(tab==='sandbox')lab.open().then(()=>{
    if(panel && location.hash==='#'+key)
      $(key+'-panel').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }).catch(e=>notify(e.message));
  if(tab==='ledger'&&account&&!busy)task(refresh);
  if(!panel)window.scrollTo(0,0);
}
window.onhashchange=route;
route();
task(async()=>{
  const linked=new URLSearchParams(location.search).get('batch');
  const id=linked||(saved&&list[0]?.id);
  async function fresh(){
    if(study)return select(previewBatch());
    try{select(await api('batches',defaultTerms()));}
    catch(e){if(readOnly)select(previewBatch());throw e;}
  }
  if(!id)return fresh();
  if(!/^[a-f\d-]{36}$/i.test(id))throw Error('Invalid local batch link.');
  try{
    const batch=await api('batches/'+id);
    if(study){
      const terms=defaultTerms();
      if(batch.target!==terms.target||batch.opening!==terms.opening||batch.purpose!==terms.purpose||
        JSON.stringify(batch.roster)!==JSON.stringify(terms.roster))return fresh();
    }
    select(batch);
  }
  catch(e){
    if((!linked||study)&&e.status===409)return fresh();
    $('purpose').textContent='This local batch is unavailable. Open Ledger to start a fresh demo.';
    throw e;
  }
});
