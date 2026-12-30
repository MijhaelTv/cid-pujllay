const ort = require('onnxruntime-node');
const path = require('node:path');
const { ErrorNegocio } = require('../config/errores');
const { decodificarPNG } = require('./capturaPNG');
const VERSION = 'SFace-MobileFaceNet-int8-v1';
const carpeta = path.join(__dirname,'../../modelos/rostro');
let sesiones;
async function modelos() {
  if (!sesiones) sesiones = Promise.all(['yunet','sface-int8','face-mesh'].map(m =>
    ort.InferenceSession.create(path.join(carpeta,m+'.onnx'),{
      executionProviders:['cpu'],intraOpNumThreads:1,interOpNumThreads:1,logSeverityLevel:3
    }))).catch(e=>{sesiones=null;throw e;});
  return sesiones;
}
function pixel(im,x,y,c){
  if(x<0||y<0||x>im.w-1||y>im.h-1)return 0;
  const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;
  const at=(a,b)=>im.rgba[(b*im.w+a)*4+c]*im.rgba[(b*im.w+a)*4+3]/255;
  const xx=Math.min(ix+1,im.w-1),yy=Math.min(iy+1,im.h-1);
  return (1-v)*((1-u)*at(ix,iy)+u*at(xx,iy))+v*((1-u)*at(ix,yy)+u*at(xx,yy));
}
function tensor(im,n,coord,bgr=false,scale=1){
  const data=new Float32Array(3*n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const [sx,sy]=coord(x,y);
    for(let c=0;c<3;c++)data[c*n*n+y*n+x]=pixel(im,sx,sy,bgr?2-c:c)*scale;
  }
  return new ort.Tensor('float32',data,[1,3,n,n]);
}
const run=(s,t)=>s.run({[s.inputNames[0]]:t});
function iou(a,b){
  const i=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  return i/(a.w*a.h+b.w*b.h-i);
}
async function detectar(im,s){
  const r=await run(s,tensor(im,640,(x,y)=>[x*im.w/640,y*im.h/640],true));
  const candidatos=[];
  const ax=im.w/640,ay=im.h/640;
  for(const stride of [8,16,32]){
    const cls=r['cls_'+stride].data,obj=r['obj_'+stride].data,b=r['bbox_'+stride].data,k=r['kps_'+stride].data;
    for(let i=0;i<cls.length;i++){
      const score=Math.sqrt(Math.max(0,Math.min(1,cls[i]))*Math.max(0,Math.min(1,obj[i])));
      if(score<.75)continue;
      const col=i%(640/stride),row=Math.floor(i/(640/stride));
      const w=Math.exp(b[i*4+2])*stride*ax,h=Math.exp(b[i*4+3])*stride*ay;
      const x=(col+b[i*4])*stride*ax-w/2,y=(row+b[i*4+1])*stride*ay-h/2;
      const kps=Array.from({length:5},(_,j)=>[(col+k[i*10+j*2])*stride*ax,(row+k[i*10+j*2+1])*stride*ay]);
      if([x,y,w,h,...kps.flat()].every(Number.isFinite))candidatos.push({x,y,w,h,kps,score});
    }
  }
  const caras=[];
  for(const c of candidatos.sort((a,b)=>b.score-a.score))if(!caras.some(a=>iou(a,c)>.3))caras.push(c);
  if(caras.length!==1)throw new ErrorNegocio(caras.length?'Debe aparecer una sola persona.':'Centra tu rostro en la cámara.',422);
  const f=caras[0];
  if(f.w<92||f.h<95||f.x<0||f.y<0||f.x+f.w>im.w||f.y+f.h>im.h)throw new ErrorNegocio('Acércate un poco y centra todo el rostro en la cámara.',422);
  // Orden de los cinco puntos: ojo izquierdo en la imagen, derecho, nariz, comisuras.
  if(f.kps[0][0]>f.kps[1][0]){[f.kps[0],f.kps[1]]=[f.kps[1],f.kps[0]];[f.kps[3],f.kps[4]]=[f.kps[4],f.kps[3]];}
  const angle=Math.atan2(f.kps[1][1]-f.kps[0][1],f.kps[1][0]-f.kps[0][0]);
  if(Math.abs(angle)>.35)throw new ErrorNegocio('Mantén la cabeza recta y mira al frente.',422);
  return {...f,angle};
}
const DEST=[[38.2946,51.6963],[73.5318,51.5014],[56.0252,71.7366],[41.5493,92.3655],[70.7299,92.2041]];
function alinear(kps){
  // Transformación de similitud del espacio normalizado al espacio de captura.
  const media=pts=>pts.reduce((a,p)=>[a[0]+p[0]/pts.length,a[1]+p[1]/pts.length],[0,0]);
  const src=media(DEST),dst=media(kps);
  let den=0,a=0,b=0;
  for(let i=0;i<5;i++){
    const x=DEST[i][0]-src[0],y=DEST[i][1]-src[1],u=kps[i][0]-dst[0],v=kps[i][1]-dst[1];
    den+=x*x+y*y;a+=x*u+y*v;b+=x*v-y*u;
  }
  a/=den;b/=den;
  return (x,y)=>[dst[0]+a*(x-src[0])-b*(y-src[1]),dst[1]+b*(x-src[0])+a*(y-src[1])];
}
function normalizar(v){
  const n=Math.hypot(...v);
  if(!Number.isFinite(n)||n<1e-8)throw new Error('Vector facial inválido');
  return Array.from(v,x=>x/n);
}
function similitud(a,b){if(a.length!==128||b.length!==128)return -1;return Math.max(-1,Math.min(1,a.reduce((s,v,i)=>s+v*b[i],0)));}
function ear(p,ids){
  const d=(a,b)=>Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1]);
  const [a,b,c,e,f,g]=ids,ancho=d(a,e);
  return ancho>1?(d(b,g)+d(c,f))/(2*ancho):0;
}
async function analizar(captura){
  const im=decodificarPNG(captura);
  const [det,rec,mesh]=await modelos();
  const f=await detectar(im,det);
  const size=Math.max(f.w,f.h)*1.5,cx=f.x+f.w/2,cy=f.y+f.h/2;
  const cos=Math.cos(f.angle),sin=Math.sin(f.angle);
  const m=await run(mesh,tensor(im,192,(x,y)=>{
    const a=(x-96)*size/192,b=(y-96)*size/192;
    return [cx+cos*a-sin*b,cy+sin*a+cos*b];
  },false,1/255));
  const outputs=Object.values(m),land=outputs.find(t=>t.data.length>=1404),presence=outputs.find(t=>t.data.length===1);
  if(!land||!presence||presence.data[0]<0)throw new ErrorNegocio('No se distinguen bien tus ojos. Mejora la luz y mira al frente.',422);
  const ojos=[ear(land.data,[33,160,158,133,153,144]),ear(land.data,[362,385,387,263,373,380])];
  if(ojos.some(v=>!Number.isFinite(v)||v<=0||v>1))throw new ErrorNegocio('No se distinguen bien tus ojos.',422);
  const r=await run(rec,tensor(im,112,alinear(f.kps)));
  const vector=Object.values(r).find(t=>t.data.length===128);
  if(!vector)throw new Error('Salida SFace inválida');
  return {ojos,vector:normalizar(vector.data)};
}
module.exports={analizar,modelos,similitud,normalizar,ear,alinear,VERSION,detectar};
