// Self-contained, no learned transforms. 23 regions × 32 plus 36 pooled histograms & contrasts.
export const descriptorSize=772;
export function describe(rgb) {
 if(rgb.length!==64*64*3)throw Error('Expected RGB 64x64');
 const out=new Float32Array(descriptorSize);
 const y=new Float64Array(4096),hsv=new Float64Array(24);
 const bins=new Float64Array(23*32),count=new Int32Array(23);
 for(let i=0;i<4096;i++)y[i]=(.299*rgb[i*3]+.587*rgb[i*3+1]+.114*rgb[i*3+2])/255;
 for(let i=0;i<4096;i++){
  const x=i%64,v=i>>6;
  const r=rgb[3*i]/255,g=rgb[3*i+1]/255,b=rgb[3*i+2]/255;
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,s=d/(hi||1);
  const hue=d===0?0:((hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)+6)%6;
  hsv[Math.min(11,Math.floor(2*hue))]+=s;
  hsv[12+Math.min(5,Math.floor(6*s))]++;
  hsv[18+Math.min(5,Math.floor(6*hi))]++;
  const a=y[i],l=x?y[i-1]:a,rr=x<63?y[i+1]:a,u=v?y[i-64]:a,dd=v<63?y[i+64]:a;
  const dx=rr-l,dy=dd-u,m=Math.sqrt(dx*dx+dy*dy);
  const t=(8+8*Math.atan2(dy,dx)/Math.PI)%8,idx=t|0;
  const lap=Math.abs(l+rr+u+dd-4*a);
  const coarse=(x>1&&x<62&&v>1&&v<62)?Math.abs(y[i-2]+y[i+2]+y[i-128]+y[i+128]-4*a):0;
  const diag=(x>0&&x<63&&v>0&&v<63)?Math.abs(y[i-65]+y[i+65]-y[i+63]-y[i-63]):0;
  const center=x>=16&&x<48&&v>=16&&v<48,border=x<5||x>58||v<5||v>58;
  const quad=1+(v>>5)*2+(x>>5),cell=5+(v>>4)*4+(x>>4);
  for(let k=0;k<(center||border?4:3);k++){
   const j=k===0?0:k===1?quad:k===2?cell:center?21:22,o=j*32;
   count[j]++;
   bins[o]+=a;bins[o+1]+=a*a;bins[o+2]+=r-g;bins[o+3]+=b-(r+g)*.5;
   bins[o+4]+=s;bins[o+5]+=s*s;bins[o+6]+=hi<.14;bins[o+7]+=lo>.9;
   bins[o+8]+=m;bins[o+9]+=m*m;bins[o+10]+=m>.35;bins[o+11]+=m<.025;
   bins[o+12]+=lap;bins[o+13]+=lap*lap;bins[o+14]+=lap>.4;bins[o+15]+=coarse;
   bins[o+16]+=diag;bins[o+17]+=s<.12;bins[o+18]+=s>.5;
   bins[o+19]+=Math.abs(dx);bins[o+20]+=Math.abs(dy);
   bins[o+21]+=(Math.abs(dx)<.04&&Math.abs(dy)>.4)||(Math.abs(dy)<.04&&Math.abs(dx)>.4);
   bins[o+22]+=Math.abs(a-l)>.2&&Math.abs(a-rr)>.2&&((a-l)*(a-rr)>0);
   bins[o+23]+=Math.abs(a-u)>.2&&Math.abs(a-dd)>.2&&((a-u)*(a-dd)>0);
   bins[o+24+idx]+=m*(1-(t-idx));bins[o+24+((idx+1)%8)]+=m*(t-idx);
  }
 }
 for(let j=0;j<23;j++){
   const o=32*j;
   for(let f=0;f<32;f++)out[o+f]=bins[o+f]/(f<24?count[j]:bins[o+8]+.001);
   for(const f of [1,5,9,13])out[o+f]=Math.sqrt(Math.max(0,out[o+f]-out[o+f-1]**2));
 }
 for(let j=0;j<24;j++)out[736+j]=Math.sqrt(hsv[j]/4096);
 for(const [k,f] of [0,1,2,3,4,8,9,10,12,13,14,16].entries())out[760+k]=out[21*32+f]-out[22*32+f];
 return out;
}
export function fromCanvas(image){
 if(!image)return new Float32Array(descriptorSize);
 const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
 const ctx=canvas.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(image,0,0,64,64);
 const rgba=ctx.getImageData(0,0,64,64).data,rgb=new Uint8Array(12288);
 for(let i=0;i<4096;i++)for(let j=0;j<3;j++)rgb[3*i+j]=rgba[4*i+j];
 return describe(rgb);
}
