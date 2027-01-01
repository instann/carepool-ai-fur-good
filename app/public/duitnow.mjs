import {translate} from './i18n.mjs';

// Decorative 24 × 24 grid with broken corners and a blank band. No QR encoder,
// finder patterns, error correction, payment payload or merchant identifiers.
export function duitNowSVG(batch,sen,language='en'){
  let seed=2166136261;
  for(const c of batch+':'+sen)seed=Math.imul(seed^c.charCodeAt(0),16777619);
  let path='';
  for(let y=0;y<24;y++)for(let x=0;x<24;x++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    if(y>=9&&y<=14)continue;
    if((x<5||x>=19)&&(y<5||y>=19)){
      if([0,23,3,20].includes(x)||[0,23,3,20].includes(y))path+='M'+x+' '+y+'h1v1h-1z';
    }else if(seed>>>31)path+='M'+x+' '+y+'h1v1h-1z';
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 104 104" role="img">
  <title>${translate(language,'qrCaption')}</title>
  <rect width="104" height="104" fill="#ffffff"/>
  <path fill="#192520" shape-rendering="crispEdges" transform="translate(4 4) scale(4)" d="${path}"/>
  <text x="52" y="55" fill="#14654c" text-anchor="middle" font-family="sans-serif" font-size="9" font-weight="bold">SIMULATION ONLY</text></svg>`;
}
