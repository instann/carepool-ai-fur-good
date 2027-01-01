// Public intake schema. Never carry arbitrary CSV columns into a published batch.
export const sizes=['Small','Medium','Large','XL'];
export const states=['Yes','No','Unknown'];
export const fields={
  Type:[1,2],Age:[0,1200],MaturitySize:[1,4],Quantity:[1,9999],
  Sterilized:[1,3,3],Vaccinated:[1,3,3],Dewormed:[1,3,3],
  Gender:[1,3,3],Breed1:[0,10000,0],Breed2:[0,10000,0],
  Color1:[0,7,0],Color2:[0,7,0],Color3:[0,7,0],FurLength:[0,3,0],
  Health:[0,3,0],Fee:[0,10000000,0],State:[0,100000,0],
  PhotoAmt:[0,10000,0],VideoAmt:[0,10000,0]
};
export function profile(row){
  const Name=typeof row?.Name==='string'?row.Name.trim():'';
  if(!Name || Name.length>60) throw Error('Name must have 1–60 characters.');
  const result={Name};
  for(const [key,[min,max,fallback]] of Object.entries(fields)){
    let v=String(row[key]??'').trim();
    if(key==='Type' && /^(cat|dog)$/i.test(v)) v=/cat/i.test(v)?'2':'1';
    if(!v && fallback!==undefined) v=String(fallback);
    if(!/^\d+$/.test(v)||+v<min||+v>max) throw Error('Check '+key+' ('+min+'–'+max+').');
    result[key]=+v;
  }
  if(result.Quantity!==1) throw Error('Quantity above one needs manual review.');
  return result;
}
export function parseCSV(text){
  text=text.replace(/^\uFEFF/,'');
  let row=[],field='',quoted=false,closed=false;
  const rows=[];
  function finish(){row.push(field); field=''; closed=false;}
  function end(){
    finish();
    if(row.length!==1 || row[0]!=='') rows.push(row);
    row=[];
  }
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c!=='"') field+=c;
      else if(text[i+1]==='"'){ field+='"'; i++; }
      else {quoted=false; closed=true;}
    }else if(c===',') finish();
    else if(c==='\n'||c==='\r'){
      if(c==='\r'&&text[i+1]==='\n') i++;
      end();
    }else if(closed) throw Error('Unexpected character after closing quote.');
    else if(c==='"'){
      if(field) throw Error('Unexpected quote in unquoted field.');
      quoted=true;
    }else field+=c;
  }
  if(quoted) throw Error('Unclosed quoted field.');
  if(row.length||field||closed) end();
  const headers=(rows.shift()||[]).map(h=>h.trim());
  if(new Set(headers).size!==headers.length||headers.includes('')) throw Error('Missing or duplicate column name.');
  for(const [key,spec] of Object.entries({Name:[],...fields}))
    if(spec.length<3&&!headers.includes(key)) throw Error('Missing column '+key+'.');
  if(!rows.length||rows.length>100) throw Error('Import 1–100 records.');
  const pets=[],manual=[];
  rows.forEach((cells,i)=>{
    if(cells.length!==headers.length) throw Error('Record '+(i+1)+' has the wrong column count.');
    const r=Object.fromEntries(headers.map((k,j)=>[k,cells[j]]));
    if(/^\d+$/.test(r.Quantity.trim()) && +r.Quantity>1){
      manual.push('Record '+(i+1)+' · Quantity '+r.Quantity.trim());
      return;
    }
    try{
      if(r.Description?.length>4000) throw Error('Description exceeds 4,000 characters.');
      pets.push({...profile(r),Description:r.Description||''});
    }catch(e){throw Error('Record '+(i+1)+' · '+e.message);}
  });
  return {pets,manual};
}
export const sampleCSV=[
  'Name,Type,Age,MaturitySize,Quantity,Sterilized,Vaccinated,Dewormed,Gender,Breed1,State,PhotoAmt,FurLength,Health,Fee,Description',
  'Milo,Cat,5,1,1,2,1,1,1,266,41326,2,1,1,0,"Ginger kitten, very playful."',
  'Luna,Dog,22,2,1,1,1,1,2,307,41326,3,2,1,50,Enjoys quiet walks.',
  'Pip,Cat,2,1,1,3,3,1,1,266,41326,1,1,1,0,Curious little explorer.',
  'Kopi,Dog,64,3,1,1,1,3,1,307,41326,1,1,1,0,Happy with a shady spot.',
  'Bunga,Cat,30,2,1,1,3,3,2,265,41326,3,2,1,0,Kucing manja.',
  'Susu,Cat,7,1,1,3,1,1,2,266,41326,4,1,1,30,Loves company.',
  'Awan,Dog,3,2,1,2,2,1,1,307,41326,2,1,1,0,Playful pup.',
  'Manis,Dog,42,2,1,1,1,1,2,307,41326,2,2,1,0,Gentle with visitors.'
].join('\r\n');

export const relayCode=order=>order.replaceAll('-','').slice(0,24);
export const validRelay=x=>typeof x==='string' && /^[a-z0-9]{6,24}$/.test(x);
export const remaining=(B,S)=>Math.max(0,B-S);
export const fee=gross=>Number((BigInt(gross)*3n+50n)/100n)+100;
export function sen(raw){
  if(!/^\d+(\.\d{1,2})?$/.test(raw))return NaN;
  const [whole,part='']=raw.split('.');
  const n=Number(whole+part.padEnd(2,'0'));
  return Number.isSafeInteger(n)?n:NaN;
}
export function fillGap(gap){
  let n=Math.round((gap+100)/.97);
  while(n-fee(n)<gap)n++;
  while(n-fee(n)>gap)n--;
  return n;
}

// Sequence is one-based in the immutable receipt order, including refunds.
export function receiptRef(batchId,seqIndex){
  return 'CP-'+batchId.slice(0,8).toUpperCase()+'-'+String(seqIndex).padStart(3,'0');
}
