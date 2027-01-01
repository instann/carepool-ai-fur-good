import {t,lang,languages,message,purposeText} from './i18n.mjs';
import {duitNowSVG} from './duitnow.mjs';
import {reporting,saveMeta} from './reconcile.mjs';
import {showShare} from './share.mjs';
import {sen,fee,fillGap,receiptRef,profile,parseCSV,sampleCSV,relayCode,validRelay} from './intake.mjs';
import {$,rm,rank,tier,animal,warning,engine,toggle,visual} from './engine.mjs';
import {photoInput,art,icon,cosine} from './photos.mjs';
import {workbench} from './shelter.mjs';
import {sandbox} from './sandbox.mjs';
import {openStudy} from './study.mjs';

history.scrollRestoration='manual';
const uuid=()=>crypto.randomUUID();
const payer=localStorage.getItem('carepool.payer')||uuid();
localStorage.setItem('carepool.payer',payer);
let readOnly=false,rail='duitnow',story,storyOrder,notice;
let account,busy=false,toast,pending,receipt,ref,matchSeq=0;
const study=await openStudy(new URL(location.href),localStorage,api,notify);
const direct=study?.arm==='direct';
const archive=study?'carepool.simulation.'+study.arm:'carepool.m4',saved=localStorage.getItem(archive);
let list=JSON.parse(saved||'null')||
  (study?[]:JSON.parse(localStorage.getItem('carepool.v1')||'[]').map(({id})=>({id})));
const extras=new Map(); // Never transmit shelter photos or notes.
function notify(text){
  notice=text;clearTimeout(toast); $('notice').textContent=message(text);$('notice').hidden=false;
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
  if(/^(batches|donate|refund)(\/|$)/.test(route))route+='?dates=1';
  try{
    resp=await fetch('/api/'+route,obj?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)}:{});
  } catch {throw Error('network');}
  const payload=await resp.json();
  if(!resp.ok) {
    if(payload.readOnly){
      readOnly=true;
      $('give').disabled=true;
      $('hint').textContent=t('readonly');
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
const updateReport=reporting(notify);
let cardMode='cat';
function pickMode(mode){cardMode=mode;renderShares();}
function select(result){
  account=result;
  delete $('purpose').dataset.i18n;
  if(!result.preview){
    list=[{id:result.id,target:result.target},...list.filter(v=>v.id!==result.id)];
    localStorage.setItem(archive,JSON.stringify(list));
  }
  pending=receipt=null;
  matchSeq++;
  story=storyOrder=null;rail='duitnow';
  owner.cancel();
  cardMode='cat';
  $('story-message').replaceChildren();
  $('receipt-message').replaceChildren();
  $('story').open=false;$('share').hidden=true;$('match').textContent='';
  $('gross').value='20';
  render();
}
async function publish(terms,local=[],taxRef=''){
  const result=await api('batches',terms);
  extras.set(result.id,local);
  if(taxRef)saveMeta(result.id,{taxRef});
  $('taxref').value='';
  ref=null;
  history.replaceState(null,'','/?lang='+lang+'#fund');
  select(result);
  route();
}
function renderPets(){
  const {roster,id}=account;
  const ranked=rank(roster).value;
  $('batch-label').textContent=direct?t('approved'):t('approvedN',roster.length)+' · '+(study?'Willow House':id.slice(0,8));
  $('story').hidden=!roster.length||!!(study&&(study.arm!=='photo'||!study.ready));
  if(direct&&ranked.length){
    const name=ranked[0].row.Name;
    document.querySelector('#fund h1').textContent=t('direct',name);
    $('purpose').textContent=t('directPurpose',name);
  }
  $('pets').innerHTML=(direct?ranked.slice(0,1):ranked).map(item=>{
    const extra=extras.get(id)?.[item.i];
    return '<div class="pet">'+animal(item,warning({...item.row,Description:extra?.note},extra?.photo))+'</div>';
  }).join('')||'<p class="muted">'+t('archived')+'</p>';
}
function count(token){return Object.hasOwn(account.relays,token)?account.relays[token]:0;}
function render(){
  const {target,gap,settled,entries,opening,id,purpose}=account;
  $('purpose').textContent=purposeText(purpose);
  $('math').textContent=t('math',rm(target),rm(settled),rm(opening));
  renderPets();
  $('ref').hidden=!ref;
  $('ref').textContent=ref?t('relay')+' · '+ref+' · '+count(ref)+' '+t('verified'):'';
  $('remaining').textContent=rm(account.gap);
  $('covered').textContent=t('covered',rm(settled));
  $('goal').textContent=t('target',rm(target));
  $('bar').value=target?Math.min(1,settled/target):1;
  $('batches').replaceChildren(...list.map(b=>new Option(t('batch')+' '+b.id.slice(0,8)+(b.target==null?'':' · '+rm(b.target)),b.id)));
  const tokens=new Set([...entries.map(e=>relayCode(e.order)),...Object.keys(account.relays)]);
  $('attribution').innerHTML=tokens.size?'<table><thead><tr><th>'+t('token')+'</th><th>'+t('verified')+'</th></tr></thead><tbody>'+
    [...tokens].map(token=>'<tr><td>'+token+'</td><td>'+count(token)+'</td></tr>').join('')+'</tbody></table>':'<p class="muted">'+t('noRelay')+'</p>';
  const index=entries.findIndex(e=>e.order===receipt),order=entries[index];
  $('thanks').hidden=!order;$('gift').hidden=!!order;
  if(order){
    const code=relayCode(order.order);
    $('receipt-ref').textContent=t('referenceNo')+' '+receiptRef(id,index+1);
    $('receipt').textContent=summary(order);
    $('supporters').textContent=count(code)+' '+t('verified');
  }
  renderShares();
  updateReport(account);
  const lost=entries.reduce((v,e)=>v+(e.refunded?e.fee:0),0);
  $('balances').innerHTML=[['balance',opening],['settled',settled],['remaining',gap],['lost',lost]]
    .map(([label,n])=>'<div><small>'+t(label)+'</small><b>'+rm(n)+'</b></div>').join('');
  $('entries').innerHTML=entries.length ? entries.map((e,i)=>
    '<div class="row receipt"><div><strong>'+t('referenceNo')+' '+receiptRef(id,i+1)+'</strong><div>'+summary(e)+'</div>'+
    (e.relay?'<small>'+t('referred',e.relay)+'</small>':'')+'</div>'+
    '<div><button class="link" data-play="'+i+'">'+t('repeat')+'</button>'+
    '<button class="link" data-refund="'+i+'" '+(e.refunded?'disabled':'')+'>'+t('refund')+'</button></div></div>').join('')
    : '<p>'+t('empty')+' <a href="#fund" class="link">'+t('tryGift')+'</a></p>';
  previewGift();
}
function summary(e){
  return (e.rail==='duitnow'?'DuitNow QR':t('cardName'))+' · '+
    t('receipt',e.order.slice(0,8),rm(e.gross),rm(e.fee),t(e.refunded?'reversed':'credited',rm(e.net)));
}
const rails=document.querySelectorAll('[data-rail]');
for(const button of rails)button.onclick=()=>{rail=button.dataset.rail;previewGift();};
function previewGift(){
  if(!account)return;
  const qr=rail==='duitnow',min=qr?100:104,gap=account.gap;
  for(const button of rails)button.setAttribute('aria-pressed',String(button.dataset.rail===rail));
  $('gross').min=(min/100).toFixed(2);
  const n=sen($('gross').value),valid=Number.isSafeInteger(n)&&$('gross').checkValidity();
  const cost=valid&&!qr?fee(n):0,net=valid?n-cost:0;
  $('fees').textContent=valid?t('fee',rm(cost)):'';
  const comparable=Number.isSafeInteger(n)&&n>=100&&n<=1100000000;
  $('qr-net').textContent=comparable?t('netAmount',rm(n)):'—';
  $('card-net').textContent=comparable&&n>fee(n)?t('netAmount',rm(n-fee(n))):'—';
  $('net').textContent=valid?t('net',rm(net)):'';
  $('qr').hidden=!qr||!valid;
  if(qr&&valid){
    $('matrix').innerHTML=duitNowSVG(account.id,n,lang);
    $('batch-code').textContent=t('batch')+' · '+account.id.slice(0,8);
    $('equal').textContent=t('equal',rm(n));
  }
  $('give').textContent=qr?t('qrGive'):t('giveCard')+' →';
  const short=qr&&gap<100;
  $('hint').textContent=readOnly?t('readonly'):study&&!study.ready?t('first'):
    !gap?t('funded'):short?t('small'):!valid?t('invalid',rm(min)):net>gap?t('above'):t('hint');
  $('give').disabled=readOnly||!!(study&&!study.ready)||!valid||net<=0||net>gap;
  $('fill').disabled=!gap||short;
  document.querySelectorAll('[data-amount]').forEach(el=>el.classList.toggle('on',sen(el.dataset.amount)===n));
}
$('gross').oninput=previewGift;
document.querySelectorAll('[data-amount]').forEach(el=>el.onclick=()=>{$('gross').value=el.dataset.amount;previewGift();});

$('fill').onclick=()=>{if(!account)return;$('gross').value=((rail==='duitnow'?account.gap:fillGap(account.gap))/100).toFixed(2);previewGift();};
$('gift').onsubmit=e=>{
  e.preventDefault();
  if($('give').disabled)return;
  task(async()=>{
    const gross=sen($('gross').value),method=rail;
    await ensureBatch();
    if(!pending)pending={id:account.id,gross,rail:method,order:storyOrder||uuid(),event:uuid(),payer,...(ref?{relay:ref}:{})};
    if(pending.gross!==gross||pending.rail!==method)throw Error('pending');
    try{account=await api('donate',pending);}
    catch(err){
      if(err.status<500){pending=null;storyOrder=null;}
      if(err.status===409)await refresh();
      throw err;
    }
    receipt=pending.order;pending=storyOrder=null;render();
    $('thanks').scrollIntoView({block:'nearest'});
    if(study){
      void study.gift(gross);
      if(!$('quiz-done').hidden)return;
      $('quiz').hidden=false;
      $('thanks').scrollIntoView({block:'nearest'});
    }
  });
};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('relay').value);void study?.copied();notify('linkCopied');}
  catch{$('relay').select();notify('copyHint');}
};
$('again').onclick=()=>{receipt=null;render();};
$('entries').onclick=e=>{
  const {play,refund}=e.target.dataset;
  if(play===undefined && refund===undefined)return;
  task(async()=>{
    const {order,event,gross,rail}=account.entries[Number(play??refund)];
    account=refund!==undefined ? await api('refund',{id:account.id,order,event:uuid()}):
      await api('donate',{id:account.id,order,event,gross,rail,replay:true});
    render();
    notify(account.duplicate?'duplicate':'refundDone');
  });
};

async function refresh(){
  if(!account||account.preview)return;
  const current=account;
  const result=await api('batches/'+current.id);
  if(current===account){account=result;render();}
}
$('refresh').onclick=()=>task(refresh);
$('batches').onchange=e=>task(async()=>{
  const result=await api('batches/'+e.target.value);
  ref=null;history.replaceState(null,'','/?lang='+lang+'#ledger');select(result);
});
$('reset').onclick=()=>task(()=>publish(defaultTerms()));
setInterval(()=>{
  if(!busy && !document.hidden && !$('fund').hidden && (receipt||ref||story) && account)
    refresh().catch(()=>notify('refreshFailed'));
},5000);

async function ensureBatch(){
  if(!account.preview)return;
  const {id,target,opening,purpose,roster}=account;
  const result=await api('batches',{id,target,opening,purpose,roster});
  if(account.preview&&account.id===id){
    account=result;
    list=[{id,target},...list.filter(b=>b.id!==id)];
    localStorage.setItem(archive,JSON.stringify(list));
  }
}
function renderShares(){
  const options={mode:cardMode,upload:story?.upload,pickMode};
  if(receipt)$('relay').value=showShare($('receipt-message'),account,relayCode(receipt),study,notify,options);

  if(!story)return;
  const {name,stats,code}=story;
  const result=!stats?t('noMatch'):stats[0]===1?t('single',stats[1],stats[2]):t('closest',...stats);
  $('match').textContent=t('meet',name)+' · '+result+' '+t('same');
  showShare($('story-message'),account,code,study,notify,options);
  $('share').hidden=false;
}
const owner=photoInput($('owner'),(photo,uploaded)=>match(photo,uploaded).catch(e=>notify(e.message)));
$('try').onclick=()=>owner.select('clean');
$('skip').onclick=()=>owner.select('none');
async function match(photo,uploaded){
  const seq=++matchSeq;
  $('share').hidden=true;
  $('match').textContent='';
  const {id,roster}=account;
  const candidates=tier(rank(roster).value);
  if(!candidates.length)return;
  let chosen=candidates[0],stats;story=null;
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
    stats=[candidates.length,illustrations,best.toFixed(3)];
  }
  if(seq!==matchSeq)return;
  await ensureBatch();
  if(seq!==matchSeq)return;
  const code=relayCode(receipt||(storyOrder??=pending?.order||uuid()));
  localStorage.setItem('carepool.own.'+code,id);
  story={upload:uploaded?photo.view:null,name:chosen.row.Name,stats,code};
  pickMode(uploaded?'uploaded':'cat');
  void study?.story(!!photo);
}

if(study){
  $('study-bar').hidden=false;
  // Keep intake, alternate batches and the judge tools outside the experiment.
  for(const link of document.querySelectorAll('nav a, #thanks a[href="#ledger"]'))
    if(link.hash!=='#fund')link.hidden=true;
  if(direct){
    document.querySelector('.roster h2').dataset.i18n='waiting';
    document.querySelector('#explain summary').dataset.i18n='how';
    $('fund-value').hidden=true;
    document.querySelector('label[for="gross"]').dataset.i18n='directGift';
  }
  if(study.arm==='photo')$('gift').before($('story'));
  const updateConsent=()=>{
    $('start-study').hidden=study.ready;
    if(account)renderPets();
    if(study.ready){$('study-note').dataset.i18n='studyReady';$('study-note').textContent=t('studyReady');}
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
    if(query!==undefined)ref=validRelay(token)&&!localStorage.getItem("carepool.own."+token)?token:null;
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
languages(()=>{
  $('native-review').hidden=lang!=='bm';
  if(notice)$('notice').textContent=message(notice);
  for(const el of document.querySelectorAll('[data-error]'))if(el.dataset.error)el.textContent=message(el.dataset.error);
  if(account)render();
  shelter.update();lab.update();
});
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
  if(!/^[a-f\d-]{36}$/i.test(id))throw Error('badLink');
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
    $('purpose').dataset.i18n='unavailable';$('purpose').textContent=t('unavailable');
    throw e;
  }
});
