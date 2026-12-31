// Inspect raster headers before allocating a decoded bitmap. SVG is first-party only.
export function scaled(w,h){
  if(!w||!h||w*h>24000000||Math.max(w,h)>8192) throw Error('Choose a smaller image (24 MP, up to 8,192 px per side).');
  const scale=Math.min(1,256/Math.max(w,h));
  if(Math.min(w,h)*scale<32) throw Error('Short side must reach 32 px after scaling to 256 px.');
  return [Math.round(w*scale),Math.round(h*scale)];
}
export function dimensions(buffer){
  const d=new DataView(buffer),n=d.byteLength;
  const u=i=>d.getUint8(i),word=i=>d.getUint16(i);
  if(n>=24 && d.getUint32(0)===0x89504e47 && d.getUint32(12)===0x49484452)
    return [d.getUint32(16),d.getUint32(20)];
  if(n>=30 && d.getUint32(0)===0x52494646 && d.getUint32(8)===0x57454250){
    const tag=d.getUint32(12);
    if(tag===0x56503858) return [24,27].map(i=>1+u(i)+256*u(i+1)+65536*u(i+2));
    if(tag===0x56503820) return [26,28].map(i=>d.getUint16(i,true)&16383);
    if(tag===0x5650384c) return [0,14].map(s=>1+((d.getUint32(21,true)>>>s)&16383));
  }
  if(n>10 && word(0)===0xffd8){
    for(let p=2;p+9<n;){
      if(u(p++)!==255) break;
      while(p<n && u(p)===255)p++;
      if(p+8>=n)break;
      const code=u(p++),len=word(p);
      if(code>=192&&code<=207&&![196,200,204].includes(code))return [word(p+5),word(p+3)];
      if(len<2||code===218)break;
      p+=len;
    }
  }
  throw Error('Cannot decode this image. Try a JPEG, PNG or WebP.');
}
export function canvas(w=256,h=w){
  const c=document.createElement('canvas'); c.width=w;c.height=h;
  return c;
}
export function frame(image){
  const ow=image.naturalWidth||image.width,oh=image.naturalHeight||image.height;
  const [w,h]=scaled(ow,oh),view=canvas(w,h),ctx=view.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3);
  for(let i=0;i<w*h;i++)for(let k=0;k<3;k++)rgb[3*i+k]=rgba[4*i+k];
  return {view,input:[rgb,w,h,ow,oh]};
}
async function decode(file){
  if(!file||(file.type&&!/^image\/(jpe?g|png|webp)$/i.test(file.type)))throw Error('Choose a JPEG, PNG or WebP image.');
  if(file.size>12*1024**2)throw Error('File exceeds 12 MB.');
  scaled(...dimensions(await file.arrayBuffer()));
  let bitmap;
  try{bitmap=await createImageBitmap(file);return frame(bitmap);}
  catch{throw Error('This image could not be decoded. Try another photo.');}
  finally{bitmap?.close();}
}
export async function art(src){
  const img=new Image(); img.src=src; await img.decode(); return img;
}
export function icon(row,index){
  if(row.Type===1)return index%3===1?'luna.svg':'manis.svg';
  return index%3===0?'milo.svg':'pip.svg';
}
export async function fixture(kind){
  if(kind==='corrupt')return decode(new Blob(['broken'],{type:'image/png'}));
  if(kind==='none')return null;
  const c=canvas(),ctx=c.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256);
  const img=await art('milo.svg');
  if(kind==='blur')ctx.filter='blur(12px)';
  if(kind==='split'){
    const other=await art('luna.svg');
    for(let i=0;i<4;i++)ctx.drawImage(i===0||i===3?img:other,128*(i%2),i<2?0:128,125,125);
  }else ctx.drawImage(img,0,0,256,256);
  if(kind==='info'){
    ctx.fillStyle='#192520';ctx.fillRect(0,180,256,76);
    ctx.fillStyle='#fff';ctx.font='bold 28px sans-serif';ctx.fillText('MEET MILO',40,215);
    ctx.font='16px sans-serif';ctx.fillText('Willow House Rescue',48,242);
  }
  return frame(c);
}

// A new selection supersedes a slow decode, including when switching animals.
export function photoInput(root,onchange){
  root.innerHTML='<label class="drop" tabindex="0"><span>Choose a photo</span> · drop or paste here<input type="file" accept="image/jpeg,image/png,image/webp" hidden></label><small role="status"></small>';
  const zone=root.firstChild,input=zone.querySelector('input'),msg=root.lastChild;
  let serial=0;
  async function select(source){
    const seq=++serial;
    msg.textContent='Reading locally…';
    let photo=null,error='';
    try{photo=await (typeof source==='string'?fixture(source):decode(source));}
    catch(e){error=e.message;}
    if(seq!==serial)return;
    msg.textContent=error;
    onchange(photo);
  }
  zone.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();input.click();}};
  input.onchange=()=>{if(input.files.length)select(input.files[0]);input.value='';};
  zone.ondragover=e=>{e.preventDefault();zone.classList.add('over');};
  zone.ondragleave=()=>zone.classList.remove('over');
  zone.ondrop=e=>{e.preventDefault();zone.ondragleave();select(e.dataTransfer.files[0]);};
  document.addEventListener('paste',e=>{
    if(!zone.getClientRects().length)return;
    const item=[...(e.clipboardData?.files||[]),...[...(e.clipboardData?.items||[])].map(i=>i.kind==='file'?i.getAsFile():null)].find(Boolean);
    if(!item)return;
    e.preventDefault();select(item);
  });
  return {select,cancel(){serial++;msg.textContent='';}};
}
export function cosine(a,b){
  let dot=0,aa=0,bb=0;
  for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]**2;bb+=b[i]**2;}
  return dot/(Math.sqrt(aa*bb)||1);
}
// Only the owner's preview (or our synthetic fixture) is accepted here.
export function shareCard(owner,name){
  const c=canvas(1080,600),ctx=c.getContext('2d');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);
  ctx.strokeStyle='#e3e8e5';ctx.lineWidth=3;ctx.strokeRect(24,24,1032,552);
  ctx.fillStyle='#14654c';ctx.font='bold 32px sans-serif';ctx.fillText('Carepool   /   Willow House Rescue',76,109);
  ctx.fillStyle='#192520';ctx.font='72px Georgia';ctx.fillText('Meet '+name,76,271,542);
  ctx.font='32px Georgia';ctx.fillText('One shared fund for pets still',76,351);
  ctx.fillText('waiting for a home in Selangor.',76,397);
  ctx.fillStyle='#626e69';ctx.font='24px sans-serif';ctx.fillText('Local simulation   ·   No real payment',76,521);
  const side=Math.min(owner.width,owner.height);
  ctx.beginPath();ctx.arc(825,300,176,0,2*Math.PI);ctx.clip();
  ctx.drawImage(owner,(owner.width-side)/2,(owner.height-side)/2,side,side,649,124,352,352);
  return c;
}
