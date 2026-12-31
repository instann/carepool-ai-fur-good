import {validRelay} from './intake.mjs';

const key='carepool.study',arms=['direct','pool','photo'];
const utc=()=>new Date().toISOString().slice(0,10);

export function revisit(cohort,today,simulated,relay){
  const days=(Date.parse(today)-Date.parse(cohort))/86400000;
  if(!Number.isInteger(days)||days<0||days>30||(!days&&!simulated&&!relay))return null;
  return {days_since_first:days,from_relay:Number(relay)};
}

export async function openStudy(url,storage,api,notify){
  const params=url.searchParams,explicit=params.get('arm');
  const relay=validRelay(new URLSearchParams(url.hash.split('?')[1]).get('ref'));
  const simulated=params.get('return')==='1';
  let state;
  try{state=JSON.parse(storage.getItem(key));}catch{}
  const active=arms.includes(explicit)||params.get('study')==='1'||(state?.consented&&simulated);
  if(!active&&!state?.consented)return null;
  const today=utc();
  if(!arms.includes(state?.arm)||(arms.includes(explicit)&&explicit!==state.arm)){
    let arm=explicit;
    if(!arms.includes(arm)){
      try{arm=(await api('study/assignment')).arm;}
      catch{arm=arms[Math.floor(Math.random()*arms.length)];}
    }
    state={session_id:crypto.randomUUID(),cohort_day:today,arm,consented:false};
    storage.setItem(key,JSON.stringify(state));
  }
  const save=()=>storage.setItem(key,JSON.stringify(state));
  const post=(event,extra={})=>api('study',{session:state.session_id,arm:state.arm,event,...extra});
  const log=async(event,extra)=>{
    if(!state.consented)return false;
    try{await post(event,extra);return true;}
    catch(e){notify('Study response not saved. '+e.message);return false;}
  };
  async function visit(){
    if(active)await log('view');
    const data=revisit(state.cohort_day,today,simulated,relay);
    if(data&&(simulated||relay||state.last_return!==today)&&await log('return_visit',data)){
      state.last_return=today;save();
    }
  }
  if(state.consented)void visit();
  if(!active)return null;

  let start=performance.now(),photo=false,recorded=false;
  async function story(used){
    if(state.arm!=='photo'||!state.consented)return;
    photo=used;
    recorded=await log(used?'photo_used':'photo_skipped');
  }
  return {
    arm:state.arm,
    get ready(){return state.consented;},
    async consent(){
      if(state.consented)return;
      start=performance.now();
      await post('consent');
      state.consented=true;save();
      void visit();
    },
    story,
    async gift(amount_sen){
      const elapsed_ms=Math.min(3600000,Math.round(performance.now()-start));
      const saved=await log('donate_sim',{elapsed_ms,amount_sen});
      if(saved&&!recorded)await story(photo);
    },
    quiz:(q1,q2)=>log('quiz',{q1,q2}),
    copied:()=>log('relay_copy')
  };
}
