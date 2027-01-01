import {t,lang,translate,purposeText} from './i18n.mjs';
import {remaining,validRelay} from './intake.mjs';
import {rm} from './engine.mjs';
import {shareCard,art} from './photos.mjs';

export function whatsapp({origin,id,code,language,study=false,target,settled,purpose}){
  if(!validRelay(code)||!/^([a-f\d-]{36})$/i.test(id))throw Error('badLink');
  const tr=key=>translate(language,key);
  const link=new URL('/',origin);
  if(study)link.searchParams.set('study','1');
  link.searchParams.set('batch',id);
  link.searchParams.set('lang',language);
  link.hash='fund?ref='+code;
  // Only public batch terms. Omit contact-like free text, never serialize
  // the roster, referral source, order, payer, uploaded image or study session.
  const safe=/@|https?:|www\.|(?:\d[\s().+-]*){7}/i.test(purpose)?tr('storyTitle'):purposeText(purpose,language);
  const banner=language==='en'?tr('banner'):tr('banner')+' · SIMULATION';
  const text=['['+banner+']','Willow House Rescue · Selangor · '+tr('batch')+' '+id.slice(0,8),
    safe,tr('locked')+' · max(0, B - S) = '+rm(remaining(target,settled)),link.href,tr('anti')].join('\n');
  return {text,link:link.href,href:'https://wa.me/?text='+encodeURIComponent(text)};
}

// The only permitted sources are bundled artwork and the donor's own canvas.
export function cardSource(mode='cat',upload=null){
  if(mode==='summary')return null;
  if(mode==='uploaded'&&upload)return upload;
  return mode==='dog'?'luna.svg':'milo.svg';
}
const rendered=new WeakMap();
export function showShare(root,account,code,study,notify,{mode,upload,pickMode}){
  const data=whatsapp({...account,language:lang,origin:location.origin,code,study:!!study});
  const prev=rendered.get(root);
  if(root.childElementCount&&prev?.text===data.text&&prev.mode===mode&&prev.upload===upload)return data.link;
  rendered.set(root,{text:data.text,mode,upload});
  const modes=['cat','summary','dog'];
  if(upload)modes.push('uploaded');
  root.innerHTML=`<div class="message"><b>${t('preview')}</b><p></p></div>
    <label class="card-mode">${t('cardMode')}<select>${modes.map(key=>
      '<option value="'+key+'">'+t(key+'Mode')+'</option>').join('')}</select></label>
    <div class="card-preview"></div>
    <div class="share-actions"><a class="link" target="_blank" rel="noopener noreferrer">${t('send')}</a>
    <button class="link" type="button">${t('copyMessage')}</button>
    <a class="link" download="carepool.png" hidden>${t('download')}</a></div>`;
  const select=root.querySelector('select');
  select.value=mode;
  select.onchange=()=>{pickMode(select.value);root.querySelector('select').focus({preventScroll:true});};
  root.querySelector('p').textContent=data.text;
  root.querySelector('a').href=data.href;
  root.querySelector('button').onclick=async()=>{
    try{await navigator.clipboard.writeText(data.text);notify('copied');}
    catch{window.getSelection().selectAllChildren(root.querySelector('p'));notify('manualCopy');}
  };
  const download=root.querySelector('[download]');
  async function draw(){
    const source=cardSource(mode,upload);
    const view=typeof source==='string'?await art(source):source;
    if(!root.contains(download))return;
    const {gap,id,settled,target}=account;
    const card=shareCard(view,mode,rm(gap),id.slice(0,8),rm(settled),rm(target),target?Math.min(1,settled/target):1);
    root.querySelector('.card-preview').replaceChildren(card);
    download.href=card.toDataURL('image/png');
    download.hidden=false;
  }
  draw().catch(()=>notify('error'));
  return data.link;
}
