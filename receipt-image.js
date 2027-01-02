(function(root){
'use strict';

/* Photo clean-up before OCR. Everything runs on this device. */

/* img = {data:Uint8ClampedArray (one byte per pixel), width, height} */
function toGray(rgba,width,height){
 const data=new Uint8ClampedArray(width*height);
 for(let i=0,j=0;i<data.length;i++,j+=4)data[i]=(rgba[j]*299+rgba[j+1]*587+rgba[j+2]*114)/1000;
 return {data,width,height};
}
function histogram(d){const h=new Uint32Array(256);for(let i=0;i<d.length;i++)h[d[i]]++;return h}
function otsu(d){
 const h=histogram(d);let sum=0;for(let i=0;i<256;i++)sum+=i*h[i];
 let wb=0,sb=0,best=0,threshold=127;
 for(let t=0;t<256;t++){
  wb+=h[t];if(!wb)continue;const wf=d.length-wb;if(!wf)break;
  sb+=t*h[t];const diff=sb/wb-(sum-sb)/wf,v=wb*wf*diff*diff;
  if(v>best){best=v;threshold=t}
 }
 return threshold;
}
/* Trim a darker table or background around the paper. Conservative: does nothing when unsure. */
function crop(img){
 const {data,width,height}=img,t=otsu(data),rows=new Uint32Array(height),cols=new Uint32Array(width);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(data[y*width+x]>t){rows[y]++;cols[x]++}
 const span=a=>{const max=Math.max(...a),min=max*.5;let lo=0,hi=a.length-1;while(lo<hi&&a[lo]<min)lo++;while(hi>lo&&a[hi]<min)hi--;return [lo,hi+1]};
 const [x0,x1]=span(cols),[y0,y1]=span(rows),w=x1-x0,h=y1-y0,area=w*h/(width*height);
 if(area<.2||area>.92)return img;
 let inside=0,outside=0,ni=0,no=0;
 for(let y=0;y<height;y+=4)for(let x=0;x<width;x+=4){
  if(x>=x0&&x<x1&&y>=y0&&y<y1){inside+=data[y*width+x];ni++}else{outside+=data[y*width+x];no++}
 }
 if(!ni||!no||inside/ni-outside/no<50)return img;
 const out=new Uint8ClampedArray(w*h);
 for(let y=0;y<h;y++)out.set(data.subarray((y+y0)*width+x0,(y+y0)*width+x0+w),y*w);
 return {data:out,width:w,height:h};
}
/* Even out shadows: divide each pixel by the local paper brightness. */
function flatten(img){
 const {data,width,height}=img,size=Math.max(16,Math.round(width/24)),gw=Math.ceil(width/size),gh=Math.ceil(height/size),bg=new Float32Array(gw*gh);
 for(let gy=0;gy<gh;gy++)for(let gx=0;gx<gw;gx++){
  const h=new Uint32Array(256);let n=0;
  for(let y=gy*size;y<Math.min(height,(gy+1)*size);y+=2)for(let x=gx*size;x<Math.min(width,(gx+1)*size);x+=2){h[data[y*width+x]]++;n++}
  let seen=0,v=255;while(v>0&&(seen+=h[v])<n*.1)v--;
  bg[gy*gw+gx]=Math.max(40,v);
 }
 const out=new Uint8ClampedArray(data.length);
 for(let y=0;y<height;y++){
  const fy=Math.max(0,Math.min(gh-1,y/size-.5)),y0=Math.floor(fy),y1=Math.min(gh-1,y0+1),wy=fy-y0;
  for(let x=0;x<width;x++){
   const fx=Math.max(0,Math.min(gw-1,x/size-.5)),x0=Math.floor(fx),x1=Math.min(gw-1,x0+1),wx=fx-x0;
   const b=(bg[y0*gw+x0]*(1-wx)+bg[y0*gw+x1]*wx)*(1-wy)+(bg[y1*gw+x0]*(1-wx)+bg[y1*gw+x1]*wx)*wy;
   out[y*width+x]=data[y*width+x]*255/b;
  }
 }
 return {data:out,width,height};
}
/* Stretch faded print to full black and white range. */
function stretch(img){
 const h=histogram(img.data),n=img.data.length;
 let lo=0,seen=0;while(lo<255&&(seen+=h[lo])<n*.01)lo++;
 let hi=255;seen=0;while(hi>0&&(seen+=h[hi])<n*.25)hi--;
 if(hi-lo<20)return img;
 const out=new Uint8ClampedArray(n);
 for(let i=0;i<n;i++)out[i]=(img.data[i]-lo)*255/(hi-lo);
 return {data:out,width:img.width,height:img.height};
}
/* Text lines are level when the row-by-row ink profile is sharpest. */
function skewAngle(img){
 const {data,width,height}=img,step=Math.max(1,Math.round(width/500)),t=Math.min(otsu(data),180),points=[];
 for(let y=0;y<height;y+=step)for(let x=0;x<width;x+=step)if(data[y*width+x]<t)points.push([x/step,y/step]);
 if(points.length<50)return 0;
 const score=deg=>{
  const slope=Math.tan(deg*Math.PI/180),bins=new Map();
  for(const [x,y] of points){const k=Math.round(y-x*slope);bins.set(k,(bins.get(k)||0)+1)}
  let s=0;bins.forEach(v=>s+=v*v);return s;
 };
 let best=0,bestScore=score(0);
 for(let a=-12;a<=12;a+=.5){const s=score(a);if(s>bestScore*1.02){best=a;bestScore=s}}
 return best;
}
function rotate(img,deg){
 const {data,width,height}=img,r=deg*Math.PI/180,cos=Math.cos(r),sin=Math.sin(r),cx=width/2,cy=height/2,out=new Uint8ClampedArray(data.length).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const dx=x-cx,dy=y-cy,sx=Math.round(cos*dx-sin*dy+cx),sy=Math.round(sin*dx+cos*dy+cy);
  if(sx>=0&&sy>=0&&sx<width&&sy<height)out[y*width+x]=data[sy*width+sx];
 }
 return {data:out,width,height};
}
function binarize(img){
 const t=otsu(img.data),out=new Uint8ClampedArray(img.data.length);
 for(let i=0;i<out.length;i++)out[i]=img.data[i]>t?255:0;
 return {data:out,width:img.width,height:img.height};
}
/* The photo as taken, only levelled: a second opinion in case clean-up hurt. */
function level(img){const angle=skewAngle(stretch(flatten(img)));return angle?rotate(img,angle):img}
function clean(img){
 let out=stretch(flatten(crop(img)));
 const angle=skewAngle(out);
 if(angle)out=rotate(out,angle);
 return out;
}

/* Browser only: File -> cleaned canvas (respects the camera's EXIF rotation). */
async function prepare(file){
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
 const scale=Math.min(Math.max(1,1400/bitmap.width),2600/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement('canvas');
 canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const gray=toGray(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height),image=clean(gray);
 return {canvas:toCanvas(image),image,original:toCanvas(level(gray))};
}
function toCanvas(img){
 const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
 const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(img.width,img.height);
 for(let i=0,j=0;i<img.data.length;i++,j+=4){pixels.data[j]=pixels.data[j+1]=pixels.data[j+2]=img.data[i];pixels.data[j+3]=255}
 ctx.putImageData(pixels,0,0);
 return canvas;
}

const api={toGray,clean,level,binarize,skewAngle,rotate,crop,prepare,toCanvas};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.ReceiptImage=api;
})(typeof window!=='undefined'?window:globalThis);
