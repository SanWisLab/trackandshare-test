(function(root){
'use strict';

/* PaddleOCR (PP-OCRv6 small) running on this device with ONNX Runtime Web. Files come from vendor/ocr. */
const BASE='vendor/ocr/';

/* Text regions from the detector's probability map: connected areas, grown back to full text size. */
function boxesFromMap(prob,width,height,threshold=.25,minScore=.45,unclip=1.5){
 const seen=new Uint8Array(width*height),stack=[],boxes=[];
 for(let start=0;start<prob.length;start++){
  if(seen[start]||prob[start]<=threshold)continue;
  let x0=width,y0=height,x1=0,y1=0,sum=0,n=0;stack.push(start);seen[start]=1;
  while(stack.length){
   const i=stack.pop(),x=i%width,y=(i-x)/width;sum+=prob[i];n++;
   if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
   for(const j of [x>0?i-1:-1,x<width-1?i+1:-1,i-width,i+width]){
    if(j>=0&&j<prob.length&&!seen[j]&&prob[j]>threshold){seen[j]=1;stack.push(j)}
   }
  }
  const w=x1-x0+1,h=y1-y0+1;
  if(w<3||h<3||sum/n<minScore)continue;
  const grow=w*h*unclip/(2*(w+h));
  boxes.push({x0:Math.max(0,x0-grow),y0:Math.max(0,y0-grow),x1:Math.min(width,x1+1+grow),y1:Math.min(height,y1+1+grow)});
 }
 return boxes;
}
/* CTC decoding: class 0 is blank, then the dictionary, then a space. */
function decode(data,steps,classes,dictionary){
 let text='',last=0,total=0,n=0;
 for(let t=0;t<steps;t++){
  let best=0,score=data[t*classes];
  for(let c=1;c<classes;c++){const v=data[t*classes+c];if(v>score){score=v;best=c}}
  if(best&&best!==last){text+=best<=dictionary.length?dictionary[best-1]:' ';total+=score;n++}
  last=best;
 }
 return {text:text.trim(),confidence:n?total/n*100:0};
}

function tensor(ort,canvas,mean,std){
 const {width,height}=canvas,rgba=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,width,height).data,data=new Float32Array(3*width*height),area=width*height;
 for(let i=0;i<area;i++)for(let c=0;c<3;c++)data[c*area+i]=(rgba[i*4+2-c]/255-mean[c])/std[c];
 return new ort.Tensor('float32',data,[1,3,height,width]);
}
function resized(source,box,width,height){
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
 ctx.drawImage(source,box.x0,box.y0,box.x1-box.x0,box.y1-box.y0,0,0,width,height);
 return canvas;
}

let loading=null;
function script(src){
 return new Promise((resolve,reject)=>{
  const el=document.createElement('script');el.src=src;el.onload=resolve;el.onerror=()=>{el.remove();reject(new Error('Could not load '+src))};document.head.appendChild(el);
 });
}
async function get(name){
 const response=await fetch(BASE+name);
 if(!response.ok)throw new Error('OCR file missing: '+name);
 return response;
}
function load(status){
 if(loading)return loading;
 loading=(async()=>{
  status('Downloading the receipt reader (about 40 MB, first time only)…');
  if(!root.ort)await script(BASE+'ort.wasm.min.js');
  const ort=root.ort;
  ort.env.wasm.wasmPaths=new URL(BASE,document.baseURI).href;
  ort.env.wasm.numThreads=1;
  const [det,rec,dictionary]=await Promise.all([get('det.onnx').then(r=>r.arrayBuffer()),get('rec.onnx').then(r=>r.arrayBuffer()),get('dictionary.json').then(r=>r.json())]);
  status('Preparing the receipt reader…');
  const options={executionProviders:['wasm']};
  return {ort,dictionary,det:await ort.InferenceSession.create(det,options),rec:await ort.InferenceSession.create(rec,options)};
 })().catch(error=>{loading=null;throw error});
 return loading;
}

/* canvas -> {words:[{text,bbox,confidence}],text} in the shape ReceiptScanner.extract expects. */
async function recognize(canvas,status=()=>{}){
 const {ort,det,rec,dictionary}=await load(status);
 const scale=Math.min(1,1600/Math.max(canvas.width,canvas.height)),step=v=>Math.max(32,Math.round(v*scale/32)*32);
 const width=step(canvas.width),height=step(canvas.height);
 const input=resized(canvas,{x0:0,y0:0,x1:canvas.width,y1:canvas.height},width,height);
 const map=(await det.run({[det.inputNames[0]]:tensor(ort,input,[.485,.456,.406],[.229,.224,.225])}))[det.outputNames[0]];
 const fx=canvas.width/width,fy=canvas.height/height;
 const boxes=boxesFromMap(map.data,width,height).map(b=>({x0:b.x0*fx,y0:b.y0*fy,x1:b.x1*fx,y1:b.y1*fy})).sort((a,b)=>a.y0-b.y0||a.x0-b.x0);
 const words=[];
 for(let i=0;i<boxes.length;i++){
  status('Reading line '+(i+1)+' of '+boxes.length+'…');
  const box=boxes[i],w=Math.max(16,Math.min(1600,Math.round(48*(box.x1-box.x0)/(box.y1-box.y0))));
  const out=(await rec.run({[rec.inputNames[0]]:tensor(ort,resized(canvas,box,w,48),[.5,.5,.5],[.5,.5,.5])}))[rec.outputNames[0]];
  const result=decode(out.data,out.dims[1],out.dims[2],dictionary);
  if(result.text&&result.confidence>=30)words.push({text:result.text,confidence:result.confidence,bbox:box});
 }
 return {words,text:words.map(w=>w.text).join('\n')};
}

const api={recognize,load,boxesFromMap,decode};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.PaddleReader=api;
})(typeof window!=='undefined'?window:globalThis);
