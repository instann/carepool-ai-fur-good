import {score} from '../models/core.mjs';
import {sizes,states} from './intake.mjs';
import {icon} from './photos.mjs';

export const $=id=>document.getElementById(id);
export const rm=n=>'RM '+(n/100).toFixed(2);
export const pct=n=>(100*n).toFixed(1)+'%';
export const escapeText=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function timed(fn){
  const start=performance.now(),value=fn();
  let count=1,elapsed=performance.now()-start;
  // Amortize the browser timer's resolution for very small tabular models.
  while(elapsed<1 && count<2048){
    fn();count++;
    elapsed=performance.now()-start;
  }
  const time=elapsed?(elapsed/count).toFixed(4)+' ms'+(count>1?' avg':''):'below clock resolution';
  return {value,time};
}
let kd,dual,m2,base;
export const engine={chronic:false};
export async function visual(){base=await import('../models/base.mjs');return base;}
export async function loadReview(){kd=await import('../models/KD_pix.mjs');}
export async function loadBaseline(){m2=await import('../models/M2.mjs');}
export async function toggle(enabled){
  if(enabled&&!dual)dual=await import('../models/dual_pix.mjs');
  engine.chronic=enabled;
}
export function loaded(){
  const bytes=32590+(m2?7421:0)+(dual?499985:kd?102280:base?3049:0);
  return bytes.toLocaleString('en-US')+' B loaded this tab · shared files counted once';
}
export const slots=n=>n?Math.max(1,Math.round(n*.3)):0;
export function rank(rows){
  return timed(()=>rows.map((row,i)=>({row,i,risk:score(row)})).sort((a,b)=>b.risk-a.risk));
}
export function tier(ranked){
  const cutoff=ranked[slots(ranked.length)-1]?.risk;
  return ranked.filter(x=>x.risk>=cutoff);
}
export function animal({row:r,i,risk},chronic=null){
  return '<img alt="" src="'+icon(r,i)+'"><span class="bio"><strong>'+escapeText(r.Name)+'</strong><small>'+
    (r.Type===1?'Dog':'Cat')+' · '+r.Age+' mo · '+sizes[r.MaturitySize-1]+'</small><small>Sterilized · '+states[r.Sterilized-1]+
    '　Vaccinated · '+states[r.Vaccinated-1]+'</small></span><span class="stat"><b>'+pct(risk)+'</b><small>Day 31 risk</small>'+
    (chronic===null?'':'<small>Day 100 · '+pct(chronic)+'</small>')+'</span>';
}
export function warning(row,photo){
  return engine.chronic?dual.predict(row,photo?.input).day100.probability:null;
}
// Rank 454 of 9,078 nonempty R3 pixdev vectors, computed separately for each label.
export const signals={
  Collage:[8,0.22345682402744438],Info:[11,0.23924690206330135],
  Blur:[12,0.22172293489063166],Occlusion:[10,0.4601979375102478]
};
function review(photo){
  if(!photo)return '<p class="muted">No reviewable photo. Tabular ranking stays available.</p>';
  const {value,time}=timed(()=>kd.predictRGB(...photo.input));
  return '<div class="row small"><b>KD_pix · 102.3 KB</b><span>'+time+'</span></div><div class="signals">'+
    Object.entries(signals).map(([key,[index,cut]])=>'<div><small>'+key+'</small><b>'+value[index].toFixed(3)+'</b><small>'+
      (value[index]>=cut?'Review':'Below cut')+' · '+cut.toFixed(3)+'</small></div>').join('')+
    '</div><small>Ranking signals, never probabilities. Each cutoff marks the top 5% of 9,078 R3 development photos for that label. Free review only. No automatic rejection or cuteness score.</small>';
}
export function inspect(row,photo,compare=false){
  const core=timed(()=>score(row));
  let html='<div class="results"><div>core · 32.6 KB <b>'+pct(core.value)+'</b><small>Day 31 · '+core.time+'</small></div>';
  if(compare){
    const baseline=timed(()=>m2.predict(row));
    html+='<div>M2 · 7.4 KB <b>'+pct(baseline.value)+'</b><small>Day 31 · '+baseline.time+'</small></div>';
  }
  html+='</div>'+review(photo);
  if(engine.chronic){
    const {value,time}=timed(()=>dual.predict(row,photo?.input));
    html+='<div class="subhead">dual_pix · 500.0 KB including KD_pix · '+time+'</div>'+
      '<div class="scroll"><table><thead><tr><th>Logit</th><th>TV2_pix · 31d</th><th>TV3_pix · 100d</th></tr></thead><tbody>'+
      ['intercept','table','text','photo','logit','probability'].map(k=>'<tr><td>'+k+'</td>'+
        [value.day31,value.day100].map(h=>'<td>'+(k==='probability'?pct(h[k]):h[k].toFixed(4))+'</td>').join('')+'</tr>').join('')+
      '</tbody></table></div><small>Weighted terms add to the logit. Missing photos use a zero input which can still yield a nonzero term. These hints never change priority or funding.</small>';
  }
  return html+'<small class="foot">'+loaded()+'. Timings exclude decoding and loading. Fast calls are averaged over repeated runs.</small>';
}
export function profileForm(el,r){
  const select=(key,label,opts)=>'<label>'+label+'<select name="'+key+'">'+opts.map((o,i)=>
    '<option value="'+(i+1)+'" '+(r[key]===i+1?'selected':'')+'>'+o+'</option>').join('')+'</select></label>';
  el.innerHTML='<label>Name<input name="Name" value="'+escapeText(r.Name)+'" required maxlength="60"></label>'+
    select('Type','Species',['Dog','Cat'])+'<label>Age (months)<input name="Age" type="number" min="0" max="1200" required value="'+r.Age+'"></label>'+
    select('MaturitySize','Adult size',sizes)+select('Sterilized','Sterilized',states)+select('Vaccinated','Vaccinated',states)+
    select('Dewormed','Dewormed',states)+select('Gender','Sex',['Male','Female','Unknown'])+
    '<label class="wide">Intake note · local only<textarea maxlength="4000" name="Description">'+escapeText(r.Description||'')+'</textarea></label>';
}
export function readForm(el,row){
  if(!el.checkValidity())return null;
  const next={...row};
  for(const [k,v] of new FormData(el))next[k]=['Description','Name'].includes(k)?v:+v;
  if(!next.Name.trim())return null;
  return next;
}
