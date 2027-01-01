import {t,message} from './i18n.mjs';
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
    return '<div><small>'+(days?t('days'):t('coverage',k.slice(1)))+
      '</small><b>'+format(delta)+(days?'':' '+t('pp'))+'</b><small>['+CI.map(format).join(', ')+']</small></div>';
  }).join('');
  $('scope').textContent=t('scope',groups,rows.toLocaleString('en-US'),slots);
  const cell=([val,lo,hi],rate=true)=>{
    const format=x=>(x>0?'+':'')+(rate?x*100:x).toFixed(rate?2:1);
    return '<td>'+(rate?percent(val):val.toFixed(1))+
      '<small>['+format(lo)+', '+format(hi)+']</small></td>';
  };
  $('allocation').innerHTML='<table><thead><tr><th>'+t('strategy')+'</th><th>'+t('coverage',31)+'</th><th>'+t('coverage',100)+'</th><th>'+t('days')+'</th></tr></thead><tbody>'+
    ['Popular','Uniform','M2','core','T2','TV2_pix','base100','TV3_pix'].map(key=>{
      const {R31,R100,per1000}=policies[key];
      return '<tr class="'+(key==='core'?'focus':'')+'"><td>'+(['Popular','Uniform'].includes(key)?t(key):key)+'<progress value="'+R100[0]+'" aria-label="'+t('coverage',100)+'"></progress></td>'+
        cell(R31)+cell(R100)+cell(per1000,false)+'</tr>';
    }).join('')+'</tbody></table>';
}
function evidence(data){
  const {falseOpen,rho,twin:{queries,policies,pairedRiskVsMatch95:ci},auc}=data;
  const paired=ci.map(v=>'+'+(v*100).toFixed(2)).join(', ');
  const match=policy=>percent(policy.day31)+' / '+percent(policy.day100);
  const cards=[
    t('f1',percent(Math.min(...falseOpen)),percent(Math.max(...falseOpen))),
    t('f2',rho.toFixed(3),Object.entries(auc).map(([k,v])=>t(k)+' '+v.toFixed(4)).join(' · ')),
    t('f3',queries.toLocaleString('en-US'),match(policies.visualOnly),match(policies.withinFivePoints),paired),
    t('f4')
  ];
  $('findings').innerHTML=cards.map((text,i)=>'<div><h3>'+t('e'+(i+1))+'</h3><p>'+text+'</p></div>').join('');
  $('auc').textContent=t('auc',data.full.TV3auc.toFixed(4),data.filtered.TV3auc.toFixed(4));
}
function costs(){
  $('floor').textContent='';
  if(!$('scenario').checkValidity()||!Number.isSafeInteger(sen($('value').value))){$('costtable').textContent=t('invalidScenario');return;}
  const n=Number($('count').value),v=sen($('value').value),total=n*v;
  const reserve=Math.round(total*Number($('reserve').value)/100);
  const breakEven=cost=>{
    const available=v-cost-Math.round(v*Number($('reserve').value)/100);
    return available>0?t('breakEven',Math.ceil(2250/available)):t('never');
  };
  $('floor').textContent=t('floor',breakEven(0),breakEven(fee(v)));
  $('costtable').innerHTML=compareTable('month',['qrColumn','fpxColumn','cardColumn'].map(key=>t(key)),[
    ['total',total,total,total],['processing',0,null,n*fee(v)],['reserved',reserve,reserve,reserve],
    ['hosting',0,0,0],['available',total-reserve,null,total-n*fee(v)-reserve]
  ]);
}
function compareTable(label,columns,rows){
  const format=value=>value===null?t('quote'):typeof value==='number'?rm(value):value;
  return '<table><thead><tr><th>'+t(label)+'</th>'+columns.map(c=>'<th scope="col">'+c+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(([name,...values])=>'<tr><th scope="row">'+t(name)+'</th>'+values.map(v=>'<td>'+format(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
export function sensitivityTable(){
  const rates=[0.5,1,2],counts=rates.map(rate=>1000*rate/100),gift=2000;
  return compareTable('conversion',rates.map(rate=>rate.toFixed(1)+'%'),[
    ['monthlyGifts',...counts.map(String)],['total',...counts.map(n=>n*gift)],
    ['qrNet',...counts.map(n=>n*gift)],['cardNet',...counts.map(n=>n*(gift-fee(gift)))],
    ['freeCosts',0,0,0],['paidCosts',2250,2250,2250]
  ]);
}
function callbacks(api){
  const uuid=()=>crypto.randomUUID();
  let gift;
  const log=$('log');
  const lines=[];
  function redraw(){
    log.textContent=lines.length?lines.map(f=>f()).join('\n'):t('ready');
    log.scrollTop=log.scrollHeight;
  }
  function print(action,format){lines.push(()=>t(action)+' · '+format());redraw();}
  async function step(action){
    if(action==='pay'){
      const id=uuid();
      await api('batches',{id,target:2000,opening:0,purpose:'Judge simulation'});
      gift={id,order:uuid(),event:uuid(),gross:2000,relay:'judgedemo',payer:uuid()};
      lines.length=0;lines.push(()=>t('batch')+' · '+id.slice(0,8));redraw();
    }
    if(!gift)return print(action,()=>t('payFirst'));
    const {id,order}=gift;
    const refund=action==='refund';
    const body=refund?{id,order,event:uuid()}:action==='tamper'?{...gift,gross:1900}:
      action==='over'?{...gift,event:uuid(),order:uuid(),gross:3000}:gift;
    try{
      const r=await api(refund?'refund':'donate',body);
      const lost=r.entries.reduce((n,e)=>n+(e.refunded?e.fee:0),0);
      print(action,()=>'200 · '+t('result',t(r.duplicate?'Yes':'No'),rm(r.settled),rm(lost),r.relays.judgedemo||0));
    }catch(e){
      print(action,()=>(e.status||'!')+' · '+message(e.message));
      if(e.status!==409)throw e;
    }
  }
  $('steps').onclick=async e=>{
    const action=e.target.dataset.step;
    if(!action)return;
    $('steps').inert=true;
    try{for(const key of action==='all'?['pay','repeat','refund','tamper','over']:[action])await step(key);}
    catch(e){print('stopped',()=>message(e.message));}
    finally{$('steps').inert=false;}
  };
  return redraw;
}
export function sandbox(api){
  $('scenario').oninput=costs;$('scenario').onsubmit=e=>e.preventDefault();
  $('zero').onclick=()=>{$('count').value='0';costs();};
  let photo,ready=false,init,redraw;
  const row=parseCSV(sampleCSV).pets[0],form=$('test-form');
  function update(){
    if(!ready)return;
    const r=readForm(form,row);
    $('comparison').innerHTML=r?inspect(r,photo,true):t('profileError');
    $('test-preview').replaceChildren(...(photo?[photo.view]:[]));
  }
  async function start(){
    const [data]=await Promise.all([fetch('/evidence.json').then(r=>r.json()),loadReview(),loadBaseline()]);
    profileForm(form,row);form.oninput=update;form.onsubmit=e=>e.preventDefault();
    const input=photoInput($('test-photo'),value=>{photo=value;update();});
    $('fixtures').onclick=e=>{if(e.target.dataset.kind)input.select(e.target.dataset.kind);};
    $('population').onchange=$('budget').onchange=()=>replay(data);
    const logs=callbacks(api);
    redraw=()=>{
      replay(data);evidence(data);costs();$('sensitivity').innerHTML=sensitivityTable();logs();
      $('bandwidth').innerHTML='<table><thead><tr><th>'+t('cold')+'</th><th>'+t('per')+'</th><th>'+t('thousand')+'</th></tr></thead><tbody>'+
        [['core',32590],['core + KD_pix',134870],['dual_pix '+t('includes'),499985]].map(([name,b])=>
          '<tr><td>'+name+'</td><td>'+(b/1000).toFixed(1)+' KB</td><td>'+(b/1000).toFixed(1)+' MB</td></tr>').join('')+'</tbody></table>';
    };
    redraw();ready=true;
    await input.select('clean');
  }
  return {async open(){await (init??=start());update();},update(){redraw?.();update();}};
}
