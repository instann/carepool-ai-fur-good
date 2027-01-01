import {remaining,receiptRef,sen} from './intake.mjs';
import {lang,t,translate,purposeText} from './i18n.mjs';
import {rm,$} from './engine.mjs';
import {canvas} from './photos.mjs';

const columns='Simulation,Date_UTC,Reference_No,Batch_ID,Order_ID,Rail,Gross_RM,Fee_RM,Net_RM,Status,LHDN_44_6_Ref';
function csvField(value){
  let s=String(value??'');
  if(/^\s*[=+@-]/u.test(s))s="'"+s;
  return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}

// Preserve original amounts even on reversals. Unknown legacy dates stay blank.
export function buildReconcileCSV({id,entries},{taxRef=''}={}){
  const money=n=>(n/100).toFixed(2);
  const rows=entries.map((e,i)=>[
    'SIMULATION_ONLY',e.dateUTC,receiptRef(id,i+1),id,e.order,e.rail==='duitnow'?'DuitNow QR':'Card',
    money(e.gross),money(e.fee),money(e.net),e.refunded?'Refunded':'Settled',taxRef
  ].map(csvField).join(','));
  return [columns,...rows].join('\r\n')+'\r\n';
}

export function taxLine(value,language=lang){
  return translate(language,'taxLine',value?.trim()||translate(language,'notEntered'));
}

// Money in the report and browser storage is integer sen. S excludes reversed
// credits. Unrecovered fees reduce spendable cash without reopening the cap.
export function buildOnePager(batch,meta={},language='en'){
  const {id,purpose,entries,opening=0,target,roster=[]}=batch;
  const {medical=0,food=0,care=0,adopted=0,waiting=roster.length,taxRef=''}=meta;
  if(![medical,food,care,adopted,waiting].every(n=>Number.isSafeInteger(n)&&n>=0))
    throw Error('invalidReport');
  let gross=0,refunds=0,fees=0,lost=0,settled=opening;
  for(const entry of entries){
    gross+=entry.gross;
    fees+=entry.fee;
    if(entry.refunded){refunds+=entry.gross;lost+=entry.fee;}
    else settled+=entry.net;
  }
  const available=settled-lost,spent=medical+food+care,unspent=available-spent;
  const gap=remaining(target,settled);
  const tr=key=>translate(language,key);
  const heading=tr('reportTitle'),batchLine=tr('batch')+' · '+id;
  const purposeLine=tr('purpose')+' · '+purposeText(purpose,language);
  const reference=taxLine(taxRef,language);
  const money=([key,n])=>[tr(key),rm(n)];
  const income=[['balance',opening],['received',gross],['refundTotal',refunds],['totalFees',fees],
    ['includedFees',lost],['available',available],['remaining',gap]].map(money);
  const spending=[['medicalSpend',medical],['foodSpend',food],['careSpend',care],
    ['totalSpend',spent],['unspent',unspent]].map(money);
  spending.push([tr('adopted'),String(adopted)],[tr('waitingCount'),String(waiting)]);
  const banner='['+tr('banner')+']'+(language==='en'?'':' · SIMULATION ONLY');
  const lines=rows=>rows.map(row=>row.join(' · ')).join('\n');
  const text=[banner,'Carepool · '+heading,batchLine,purposeLine,'',lines(income),'',lines(spending),'',reference].join('\n');
  return {text,banner,href:'https://wa.me/?text='+encodeURIComponent(text),heading,batchLine,purposeLine,
    income,spending,reference,totals:{gross,refunds,fees,lost,available,spent,unspent,gap,adopted,waiting}};
}

export function onePagerCanvas(report){
  const card=canvas(1080,680),ctx=card.getContext('2d');
  const ink='#192520',muted='#626e69',accent='#14654c';
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,1080,680);
  ctx.strokeStyle='#e3e8e5';ctx.strokeRect(20.5,20.5,1039,639);
  function write(text,x,y,width,font='20px sans-serif',color=ink,align='left'){
    ctx.font=font;ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(text,x,y,width);
  }
  write('Carepool',58,68,175,'bold 26px sans-serif',accent);
  write(report.batchLine,1022,68,770,'19px sans-serif',muted,'right');
  write(report.heading,58,126,962,'46px Georgia,serif');
  // Wrap long custom purposes, including CJK text without spaces.
  const lines=[''];
  ctx.font='20px sans-serif';
  for(const ch of report.purposeLine){
    if(lines.length<4&&ctx.measureText(lines.at(-1)+ch).width>960)lines.push('');
    lines[lines.length-1]+=ch;
  }
  lines.forEach((line,i)=>write(line,58,162+i*23,964,'20px sans-serif',muted));
  for(const y of [252,558]){
    ctx.beginPath();ctx.moveTo(58,y+.5);ctx.lineTo(1022,y+.5);ctx.stroke();
  }
  for(const [col,rows] of [report.income,report.spending].entries()){
    const x=58+col*500;
    rows.forEach(([label,value],i)=>{
      const y=290+i*40,highlight=i===(col?4:5);
      write(label,x,y,260,'20px sans-serif',highlight?ink:muted);
      write(value,x+464,y,196,highlight?'bold 22px sans-serif':'20px sans-serif',highlight?accent:ink,'right');
    });
  }
  write(report.reference,58,595,964,'19px sans-serif',muted);
  write('SIMULATION ONLY · NO REAL FUNDS',58,634,964,'bold 19px sans-serif',accent);
  return card;
}

const metaKey=id=>'carepool.meta.'+id;
export function readMeta(batch){
  const defaults={taxRef:'',medical:0,food:0,care:0,adopted:0,waiting:batch.roster.length};
  let stored;
  try{stored=JSON.parse(localStorage.getItem(metaKey(batch.id)));}catch{return defaults;}
  for(const key of Object.keys(defaults)){
    const value=stored?.[key];
    if(key==='taxRef'){
      if(typeof value==='string')defaults[key]=value.slice(0,48);
    }else if(Number.isSafeInteger(value)&&value>=0)defaults[key]=value;
  }
  return defaults;
}
export function saveMeta(id,meta){
  localStorage.setItem(metaKey(id),JSON.stringify(meta));
}

function download(name,url){
  const a=document.createElement('a');
  a.href=url;a.download=name;a.click();
}

export function reporting(notify){
  const fields=[...$('report-fields').querySelectorAll('input')];
  const amount=input=>['medical','food','care'].includes(input.name);
  const preview=$('report-preview');
  let batch,report,meta;
  function showPreview(){
    const el=(tag,text)=>{
      const node=document.createElement(tag);
      node.textContent=text;
      return node;
    };
    function group(rows){
      const list=document.createElement('dl');
      for(const [label,value] of rows)list.append(el('dt',label),el('dd',value));
      return list;
    }
    preview.replaceChildren(el('small',report.banner),el('h3','Carepool · '+report.heading),
      el('small',report.batchLine),el('p',report.purposeLine),group(report.income),
      group(report.spending),el('small',report.reference));
  }
  function draw(){
    $('receipt-tax').textContent=taxLine(meta.taxRef);
    const invalid=fields.some(input=>!input.validity.valid||(input.type==='number'&&
      !Number.isSafeInteger(amount(input)?sen(input.value):input.valueAsNumber)));
    $('report-actions').hidden=invalid;
    if(invalid){preview.textContent=t('invalidReport');return;}
    report=buildOnePager(batch,meta,lang);
    showPreview();
    $('report-share').href=report.href;
  }
  $('report-fields').oninput=({target:input})=>{
    if(input.validity.valid){
      const value=input.name==='taxRef'?input.value:amount(input)?sen(input.value):input.valueAsNumber;
      if(typeof value==='string'||Number.isSafeInteger(value)){
        saveMeta(batch.id,{...readMeta(batch),[input.name]:value});
        return update(batch,input);
      }
    }
    draw();
  };
  $('export-csv').onclick=()=>{
    const url=URL.createObjectURL(new Blob([buildReconcileCSV(batch,meta)],{type:'text/csv;charset=utf-8'}));
    download('carepool-reconcile-'+batch.id.slice(0,8)+'-simulation.csv',url);
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('report-copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(report.text);notify('reportCopied');}
    catch{
      const manual=document.createElement('textarea');
      manual.readOnly=true;manual.value=report.text;manual.rows=12;
      manual.setAttribute('aria-label',t('copyReport'));
      preview.replaceChildren(manual);manual.select();notify('manualCopy');
      manual.onblur=showPreview;
    }
  };
  $('report-png').onclick=()=>download('carepool-monthly-'+batch.id.slice(0,8)+'-simulation.png',
    onePagerCanvas(report).toDataURL('image/png'));
  function update(next,editing=null){
    const changed=next.id!==batch?.id;
    batch=next;
    const values=readMeta(batch);
    for(const input of fields){
      const n=values[input.name];
      if(input!==editing&&(changed||meta[input.name]!==n))input.value=amount(input)?(n/100).toFixed(2):n;
    }
    meta=values;
    $('one-pager').hidden=false;
    $('export-csv').disabled=false;
    draw();
  }
  window.addEventListener('storage',e=>{
    if(batch&&(e.key===metaKey(batch.id)||e.key===null))update(batch);
  });
  return update;
}
