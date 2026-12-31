// MIT. Direct from original aspect-preserving RGB. No network.
import {describe} from './base.mjs'
export function features(rgb,w,h,ow,oh){
 const n=w*h,y=new Float64Array(n),sat=new Float64Array(n),v=new Float64Array(n)
 for(let i=0;i<n;i++){
  const r=rgb[3*i],g=rgb[3*i+1],b=rgb[3*i+2],m=Math.max(r,g,b)
  y[i]=(.299*r+.587*g+.114*b)/255;sat[i]=(m-Math.min(r,g,b))/(m||1);v[i]=m/255
 }
 const small=new Uint8Array(12288)
 for(let a=0;a<64;a++)for(let b=0;b<64;b++){
  const x=Math.max(0,(b+.5)*w/64-.5),z=Math.max(0,(a+.5)*h/64-.5),i=x|0,j=z|0
  for(let c=0;c<3;c++){
   let f=0
   for(let l=0;l<2;l++)for(let k=0;k<2;k++)f+=rgb[3*(Math.min(j+l,h-1)*w+Math.min(i+k,w-1))+c]*(l?z-j:1+j-z)*(k?x-i:1+i-x)
   small[3*(a*64+b)+c]=Math.round(f)
  }
 }
 const out=[...describe(small),Math.log(ow),Math.log(oh),Math.log(ow*oh),w/h]
 const d=26,blocks=Array.from({length:16},()=>new Float64Array(d)),regs=Array.from({length:3},()=>new Float64Array(d))
 const lines=[new Float64Array(w*4),new Float64Array(h*4)]
 const f=new Float64Array(d)
 for(let a=4;a<h-4;a++)for(let b=4;b<w-4;b++){
  const i=a*w+b,t=y[i],x=b/w,z=a/h,dx=t-y[i-1],dy=t-y[i-w]
  f[0]=1;f[1]=t;f[2]=t*t;f[3]=sat[i];f[4]=v[i]<.12;f[5]=t>.95
  for(let k=1,j=6;k<=4;k*=2,j+=5){
   const u=k*w,l=y[i-k],r=y[i+k],p=y[i-u],q=y[i+u]
   const lap=4*t-l-r-p-q
   const gx=2*(r-l)+y[i-u+k]-y[i-u-k]+y[i+u+k]-y[i+u-k]
   const gy=2*(q-p)+y[i+u+k]-y[i-u+k]+y[i+u-k]-y[i-u-k]
   f[j]=lap;f[j+1]=lap*lap;f[j+2]=gx*gx+gy*gy;f[j+3]=Math.abs(lap);f[j+4]=Math.abs(lap)>.18
  }
  f[21]=Math.abs(dx)>.15&&Math.abs(dy)<.03;f[22]=Math.abs(dy)>.15&&Math.abs(dx)<.03
  f[23]=(t-y[i+1])*dx>.012;f[24]=(t-y[i+w])*dy>.012;f[25]=Math.abs(dx)+Math.abs(dy)
  const cell=blocks[Math.floor(x*4)+4*Math.floor(z*4)],r=Math.max(Math.abs(x-.5),Math.abs(z-.5)),reg=r<.25?regs[1]:r>.40?regs[2]:null
  for(let j=0;j<d;j++){cell[j]+=f[j];regs[0][j]+=f[j];if(reg)reg[j]+=f[j]}
  for(let k=0;k<2;k++){
   let j=4*(k?a:b),l=lines[k];l[j]+=Math.abs(k?dy:dx);l[j+1]+=t>.96;l[j+2]+=t<.04;l[j+3]+=k?f[22]:f[21]
  }
 }
 const pool=[]
 for(const s of [...regs,...blocks]){
  const a=Array.from(s,r=>r/(s[0]||1))
  a[2]-=a[1]**2
  for(const j of [6,11,16]){a[j+1]-=a[j]**2;a[j]=a[j+1]/(a[j+2]+.0001)}
  a[0]=a[7]/(a[17]+.0001);pool.push(a);out.push(...a)
 }
 for(let j=0;j<d;j++){
  const cells=pool.slice(3).map(a=>a[j])
  out.push(pool[1][j]-pool[2][j],Math.max(...cells),Math.min(...cells))
 }
 for(let k=0;k<2;k++)for(let j=0;j<4;j++){
  const vals=[]
  for(let i=j;i<lines[k].length;i+=4)vals.push(lines[k][i]/Math.max(1,(k?w:h)-8))
  vals.sort((a,b)=>b-a);out.push(vals[0],vals[4]||0,vals[Math.floor(vals.length*.1)])
 }
 return Float32Array.from(out)
}
export function canvasFeatures(image){
 const ow=image.naturalWidth||image.width,oh=image.naturalHeight||image.height,s=Math.min(1,256/Math.max(ow,oh))
 const c=document.createElement('canvas'),w=c.width=Math.max(1,Math.round(ow*s)),h=c.height=Math.max(1,Math.round(oh*s))
 const ctx=c.getContext('2d',{colorSpace:'srgb'});ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,w,h)
 const p=ctx.getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3)
 for(let i=0;i<w*h;i++)for(let k=0;k<3;k++)rgb[3*i+k]=p[i*4+k]
 return features(rgb,w,h,ow,oh)
}
