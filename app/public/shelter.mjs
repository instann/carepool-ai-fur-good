import {$,rank,animal,tier,loaded,inspect,profileForm,readForm,rm,loadReview,warning,engine} from './engine.mjs';
import {photoInput} from './photos.mjs';
import {parseCSV,sampleCSV,profile,remaining,sen} from './intake.mjs';

export function workbench(task,publish,notify){
  let rows=[],selected=-1,ready=false;
  const form=$('profile'),blank=()=>({...profile({Name:'New pet',Age:6,Type:2,MaturitySize:1,Quantity:1}),Name:''});
  let current;
  const input=photoInput($('intake-photo'),photo=>{
    current.photo=photo;current.keep=true;$('keep').checked=true;
    update();
  });
  function choose(i){
    input.cancel();
    selected=i;
    current=rows[i]||{row:blank(),keep:true};
    profileForm(form,current.row);
    $('current').textContent=i===-1?'Quick entry':'Intake record';
    $('keep').checked=current.keep;
    $('commit').hidden=i!==-1;
    $('remove').hidden=i===-1;
    $('cancel').hidden=i!==-1||!rows.length;
    update();
  }
  function update(){
    if(!ready)return;
    const ranked=rank(rows.map(r=>r.row)),priority=tier(ranked.value);
    const title=document.querySelector('#shelter .engine b');
    if(title)title.textContent=engine.chronic?'core + dual_pix (incl. KD_pix) · 532.6 KB':'core + KD_pix · 134.9 KB';
    $('runtime').textContent='core · '+ranked.time+' for '+rows.length+' pets · '+loaded();
    $('priority').textContent='30% shortlist · '+priority.length+' of '+rows.length+' by day 31 risk, including boundary ties. Select a record to edit or review its photo.';
    $('queue').innerHTML=ranked.value.map((item,index)=>{
      const {i}=item;
      return '<button class="pet" data-index="'+i+'" aria-pressed="'+(i===selected)+'"><span class="number">'+
        (index<priority.length?'★':index+1)+'</span>'+animal(item,warning(rows[i].row,rows[i].photo))+'<span class="chev">›</span></button>';
    }).join('');
    const photo=current.photo;
    $('intake-preview').replaceChildren(...(photo?[photo.view]:[]));
    $('analysis').innerHTML=inspect(current.row,photo);
    preview();
  }
  function preset(){
    rows=parseCSV(sampleCSV).pets.map(row=>({row,keep:true}));
    $('import-status').textContent='Eight fictional records loaded.';
    choose(rank(rows.map(r=>r.row)).value[0].i);
  }
  $('preset').onclick=preset;
  $('blank').onclick=()=>{rows=[];choose(-1);};
  $('queue').onclick=e=>{
    const b=e.target.closest('[data-index]');
    if(!b)return;
    choose(+b.dataset.index);
    if(innerWidth<=730)$('intake').scrollIntoView();
  };
  $('add').onclick=()=>{choose(-1);form.elements.Name.focus();};
  $('cancel').onclick=()=>choose(0);
  $('remove').onclick=()=>{rows.splice(selected,1);choose(rows.length?0:-1);};
  form.oninput=()=>{
    const row=readForm(form,current.row);
    if(!row){
      $('analysis').textContent='Complete this record to update inference.';
      return preview();
    }
    current.row=row;update();
  };
  form.onsubmit=e=>{
    e.preventDefault();
    if(selected!==-1)return;
    const row=readForm(form,current.row);
    if(!row)return notify('Enter a name.');
    if(rows.length>=100)return notify('Limit of 100 animals per batch.');
    current.row=row;rows.push(current);choose(rows.length-1);
  };
  $('keep').onchange=e=>{current.keep=e.target.checked;update();};
  $('clear-photo').onclick=()=>input.select('none');
  $('sample').href=URL.createObjectURL(new Blob(['\uFEFF',sampleCSV],{type:'text/csv'}));
  $('csv').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    try{
      if(file.size>1024*1024)throw Error('CSV exceeds 1 MB.');
      const {pets,manual}=parseCSV(await file.text());
      if(rows.length+pets.length>100)throw Error('Adding these records would exceed 100 animals.');
      const start=rows.length;
      rows.push(...pets.map(row=>({row,keep:true})));
      if(pets.length)choose(start);
      $('import-status').textContent=pets.length+' added.'+(manual.length?' Held for manual review · '+manual.join(' / '):'');
    }catch(err){$('import-status').textContent=err.message+' Draft unchanged.';}
    finally{e.target.value='';}
  };
  function terms(){
    return {purpose:$('care').value.trim(),target:sen($('cap').value),opening:sen($('opening').value)};
  }
  function preview(){
    const {target,opening,purpose}=terms();
    const valid=$('publish').checkValidity()&&purpose&&Number.isSafeInteger(target)&&Number.isSafeInteger(opening);
    $('preview').textContent=valid?rm(remaining(target,opening)):'Enter verified amounts';
    $('publish').querySelector('button').disabled=!valid||selected<0||!readForm(form,current.row);
  }
  $('publish').oninput=preview;
  $('publish').onsubmit=e=>{
    e.preventDefault();
    if($('publish').querySelector('button').disabled)return;
    const data={id:crypto.randomUUID(),...terms(),roster:rows.map(r=>profile(r.row))};
    const local=rows.map(r=>({note:r.row.Description,photo:r.keep?r.photo:null}));
    task(async()=>{await publish(data,local);notify('Cap locked. A new simulation is open.');});
  };
  return {async open(){
    if(!ready){await loadReview();ready=true;preset();}
    else update();
  },update};
}
