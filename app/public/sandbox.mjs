import {$,rm,inspect,loadReview,loadBaseline,profileForm,readForm} from './engine.mjs';
import {parseCSV,sampleCSV,fee,sen} from './intake.mjs';
import {photoInput} from './photos.mjs';

const percent=n=>(n*100).toFixed(2)+'%';
function replay(data){
  const group=$('population').value,budget=$('budget').value;
  const {groups,rows,slots,policies,vsM2}=data[group][budget];
  $('gain').innerHTML=Object.entries(vsM2).map(([k,{delta,CI}])=>{
    const days=k==='per1000';
    const format=x=>(x>0?'+':'')+(days?x:100*x).toFixed(days?1:2);
    return '<div><small>'+(days?'Proxy days / RM 1,000':k.slice(1)+'d coverage')+
      '</small><b>'+format(delta)+(days?'':' pp')+'</b><small>['+CI.map(format).join(', ')+']</small></div>';
  }).join('');
  $('scope').textContent='20% historical holdout · '+groups+' rescuer groups with ≥5 records · '+rows.toLocaleString('en-US')+' profiles · '+slots+' slots. M1 already evaluated this split. Rescuer groups are shelter proxies.';
  const cell=([val,lo,hi],rate=true)=>{
    const format=x=>(x>0?'+':'')+(rate?x*100:x).toFixed(rate?2:1);
    return '<td>'+(rate?percent(val):val.toFixed(1))+
      '<small>['+format(lo)+', '+format(hi)+']</small></td>';
  };
  $('allocation').innerHTML='<table><thead><tr><th>Priority</th><th>31d coverage</th><th>100d coverage</th><th>Days / RM 1k</th></tr></thead><tbody>'+
    ['Popular','Uniform','M2','core','T2','TV2_pix','base100','TV3_pix'].map(key=>{
      const {R31,R100,per1000}=policies[key];
      return '<tr class="'+(key==='core'?'focus':'')+'"><td>'+key+'<progress value="'+R100[0]+'" aria-label="100-day coverage"></progress></td>'+
        cell(R31)+cell(R100)+cell(per1000,false)+'</tr>';
    }).join('')+'</tbody></table>';
}
function evidence(data){
  const {falseOpen,rho,twin:{queries,policies,pairedRiskVsMatch95:ci},auc}=data;
  const paired=ci.map(v=>'+'+(v*100).toFixed(2)).join(', ');
  const match=policy=>percent(policy.day31)+' / '+percent(policy.day100);
  const cards=[
    ['Verified costs set the cap','The former model formula would open a pool for '+percent(Math.min(...falseOpen))+'–'+percent(Math.max(...falseOpen))+' of groups with zero historical gap. Staff lock B and S.'],
    ['Free intake review','Pawpularity rank correlation was only ρ = '+rho.toFixed(3)+'. No paid score. Five-fold AUC · '+Object.entries(auc).map(([k,v])=>k+' '+v.toFixed(4)).join(' · ')+'. Staff can always keep the original.'],
    ['A story, one shared pool',queries.toLocaleString('en-US')+' queries · visual-only 31d / 100d hits '+match(policies.visualOnly)+'. Matching within five risk points reached '+match(policies.withinFivePoints)+'. Paired 31d interval ['+paired+'] pp. This demo uses the current batch’s priority tier. Similarity never directs money.'],
    ['Records only','After adjusting for species and age, sterilization was associated with a slower outcome (+0.243 [ +0.150, +0.340 ]). Longer waits may allow time for care. This reverse confounding rules out a causal reading. Vaccination +0.004 and deworming −0.047 both had intervals crossing zero. No medical advice.']
  ];
  $('findings').innerHTML=cards.map(([title,text])=>'<div><h3>'+title+'</h3><p>'+text+'</p></div>').join('');
  $('findings').insertAdjacentHTML('afterend','<p class="muted">TV3_pix 100-day AUC · '+data.full.TV3auc.toFixed(4)+' full and '+data.filtered.TV3auc.toFixed(4)+' after excluding 221 possible cross-dataset matches. This secondary endpoint cannot satisfy the original 31-day gate.</p>');
}
function costs(){
  $('floor').textContent='';
  if(!$('scenario').checkValidity()||!Number.isSafeInteger(sen($('value').value))){$('costtable').textContent='Check the scenario inputs.';return;}
  const n=Number($('count').value),v=sen($('value').value),total=n*v;
  const reserve=Math.round(total*Number($('reserve').value)/100);
  const once=n*fee(v);
  const splitUnit=[0,1,2,3].reduce((s,i)=>s+fee(Math.floor(v/4)+(i<v%4?1:0)),0);
  const split=n*splitUnit;
  const breakEven=cost=>{
    const available=v-cost-Math.round(v*Number($('reserve').value)/100);
    return available>0?Math.ceil(2250/available)+' gifts':'no break-even';
  };
  $('floor').textContent='If shelter net after fees and reserve could cover hosting, break-even would be '+breakEven(fee(v))+' for single charges or '+breakEven(splitUnit)+' for split charges. Platform revenue alone never covers it.';
  $('costtable').innerHTML='<table><thead><tr><th>Per month</th><th>One payment</th><th>Four charges</th></tr></thead><tbody>'+
    [['Gross gifts',total,total],['Processing fees',once,split],['Refund reserve',reserve,reserve],
     ['Hosting + inference',0,0],['Net available',total-once-reserve,total-split-reserve]]
     .map(([name,a,b])=>'<tr><td>'+name+'</td><td>'+rm(a)+'</td><td>'+rm(b)+'</td></tr>').join('')+'</tbody></table>';
}
$('scenario').oninput=costs;$('scenario').onsubmit=e=>e.preventDefault();
$('zero').onclick=()=>{$('count').value='0';costs();};

function callbacks(api){
  const uuid=()=>crypto.randomUUID();
  let gift;
  const log=$('log');
  function print(step,text){log.textContent+=step+' · '+text+'\n';log.scrollTop=log.scrollHeight;}
  async function step(action){
    if(action==='pay'){
      const id=uuid();
      await api('batches',{id,target:2000,opening:0,purpose:'Judge simulation'});
      gift={id,order:uuid(),event:uuid(),gross:2000,relay:'judgedemo',payer:uuid()};
      log.textContent='Simulation · '+id.slice(0,8)+'\n';
    }
    if(!gift)return print(action,'Simulate a gift first.');
    const {id,order}=gift;
    const refund=action==='refund';
    const body=refund?{id,order,event:uuid()}:action==='tamper'?{...gift,gross:1900}:
      action==='over'?{...gift,event:uuid(),order:uuid(),gross:3000}:gift;
    try{
      const r=await api(refund?'refund':'donate',body);
      const lost=r.entries.reduce((n,e)=>n+(e.refunded?e.fee:0),0);
      print(action,'200 · duplicate: '+r.duplicate+' · net '+rm(r.settled)+' · fees on refunds '+rm(lost)+' · verified '+(r.relays.judgedemo||0));
    }catch(e){
      print(action,(e.status||'Error')+' · '+e.message);
      if(e.status!==409)throw e;
    }
  }
  $('steps').onclick=async e=>{
    const action=e.target.dataset.step;
    if(!action)return;
    $('steps').inert=true;
    try{for(const key of action==='all'?['pay','repeat','refund','tamper','over']:[action])await step(key);}
    catch(e){print('Stopped',e.message);}
    finally{$('steps').inert=false;}
  };
}
export function sandbox(api){
  let photo,ready=false,init;
  const row=parseCSV(sampleCSV).pets[0],form=$('test-form');
  function update(){
    if(!ready)return;
    const r=readForm(form,row);
    $('comparison').innerHTML=r?inspect(r,photo,true):'Check the profile fields.';
    $('test-preview').replaceChildren(...(photo?[photo.view]:[]));
  }
  async function start(){
    const [data]=await Promise.all([fetch('/evidence.json').then(r=>r.json()),loadReview(),loadBaseline()]);
    profileForm(form,row);form.oninput=update;form.onsubmit=e=>e.preventDefault();
    const input=photoInput($('test-photo'),value=>{photo=value;update();});
    $('fixtures').onclick=e=>{if(e.target.dataset.kind)input.select(e.target.dataset.kind);};
    $('population').onchange=$('budget').onchange=()=>replay(data);
    replay(data);evidence(data);callbacks(api);costs();
    $('bandwidth').innerHTML='<table><thead><tr><th>Cold model load</th><th>Per user</th><th>1,000 users</th></tr></thead><tbody>'+
      [['core',32590],['core + KD_pix',134870],['dual_pix incl. KD_pix',499985]].map(([name,b])=>
        '<tr><td>'+name+'</td><td>'+(b/1000).toFixed(1)+' KB</td><td>'+(b/1000).toFixed(1)+' MB</td></tr>').join('')+'</tbody></table>';
    ready=true;
    await input.select('clean');
  }
  return {async open(){await (init??=start());update();},update};
}
