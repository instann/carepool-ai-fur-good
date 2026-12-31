import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

function load(mode,path){
  if(mode==='--db'&&path){
    const db=new DatabaseSync(path,{readOnly:true});
    try{return db.prepare('SELECT * FROM study_events ORDER BY seq').all();}
    finally{db.close();}
  }
  if(mode==='--json'&&path){
    const data=JSON.parse(readFileSync(path,'utf8'));
    const queries=Array.isArray(data)?data:[data];
    if(!queries.length||queries.some(q=>q.success===false||!Array.isArray(q.results)))
      throw Error('Expected D1 JSON with a results array.');
    return queries.flatMap(q=>q.results);
  }
  throw Error('Use --db <local database> or --json <D1 dump>.');
}

const arms=['direct','pool','photo'];
const sessions=new Map();
const rows=load(...process.argv.slice(2)).sort((a,b)=>a.seq-b.seq);
for(const row of rows){
  const {session,arm,event}=row;
  if(!session||!arms.includes(arm))continue;
  if(event==='consent'&&!sessions.has(session))sessions.set(session,{arm});
  const s=sessions.get(session);
  if(!s||s.arm!==arm)continue;
  if(event==='donate_sim'&&!s.gift)s.gift=row;
  if(event==='quiz'&&row.q1&&row.q2&&!s.quiz)s.quiz=row;
  if(arm==='photo'&&(event==='photo_used'||event==='photo_skipped'))s.photo??=event;
  if(event==='return_visit'&&row.days_since_first>=1&&row.days_since_first<=7){
    s.returned=true;
    if(row.from_relay===1)s.relay=true;
  }
}
const pct=x=>(100*x).toFixed(1)+'%';
const rate=(n,d)=>d?pct(n/d):'—';
function completion(k,n){
  if(!n)return '—';
  const p=k/n,z=1.959963984540054,z2=z*z;
  const mid=(k+z2/2)/(n+z2);
  const half=z*Math.sqrt(k*(1-p)+z2/4)/(n+z2);
  return pct(p)+' ['+pct(Math.max(0,mid-half))+', '+pct(Math.min(1,mid+half))+']';
}
function median(gifts){
  const ms=gifts.map(s=>s.gift.elapsed_ms).filter(Number.isInteger).sort((a,b)=>a-b);
  if(!ms.length)return '—';
  return ((ms[Math.floor((ms.length-1)/2)]+ms[Math.floor(ms.length/2)])/2000).toFixed(1);
}
console.log('| Arm | N | Gifts (Wilson 95% CI) | Quizzes | Q1 | Q2 | Both | Photo used / skipped | Median gift (s) | Days 1–7 | Via relay (n) |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for(const arm of [...arms,'Total']){
  const group=[...sessions.values()].filter(s=>arm==='Total'||s.arm===arm);
  const n=group.length,gifts=group.filter(s=>s.gift),quizzes=group.filter(s=>s.quiz);
  const q1=s=>s.quiz.q1==='shelter',q2=s=>s.quiz.q2==='same_pool';
  const scores=[q1,q2,s=>q1(s)&&q2(s)].map(fn=>rate(quizzes.filter(fn).length,quizzes.length));
  const photos=group.filter(s=>s.photo),used=photos.filter(s=>s.photo==='photo_used').length;
  const story=photos.length?rate(used,photos.length)+' / '+rate(photos.length-used,photos.length):'—';
  const line=[arm,n,completion(gifts.length,n),quizzes.length,...scores,story,median(gifts),
    rate(group.filter(s=>s.returned).length,n),group.filter(s=>s.relay).length];
  console.log('| '+line.join(' | ')+' |');
}
console.log('\nSimulated sandbox study only; no real money or personal data collected.');
console.log('N counts unique consenting browsers. Gifts and revisits use N. Quiz scores use first complete answers. Photo rates use the first recorded photo choice in the photo arm. Median uses timed first gifts. Relay counts unique returning sessions on days 1–7. Allow seven days of follow-up before interpreting revisits.');
