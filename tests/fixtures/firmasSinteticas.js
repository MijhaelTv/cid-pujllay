// Patrones inventados para pruebas técnicas; no representan personas reales.
const {deflateSync}=require('node:zlib');
const rutas=[
  [[6,22],[18,6],[26,35],[35,9],[47,26],[59,13],[67,32],[80,20],[110,24],[82,39],[33,40]],
  [[8,8],[45,8],[45,35],[8,35],[8,8],[20,20],[36,20],[36,28],[20,28],[20,20]],
  [[12,8],[30,33],[55,7],[84,35],[110,5],[110,39],[70,39],[50,28],[17,39]]
];
function crc(buf){
  let c=0xffffffff;for(const n of buf){c^=n;for(let i=0;i<8;i++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;
}
function chunk(type,data){
 const len=Buffer.alloc(4),sum=Buffer.alloc(4),b=Buffer.concat([Buffer.from(type),data]);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(b));return Buffer.concat([len,b,sum]);
}
function imagen(ruta,{fondo=false,dx=20,dy=10,k=2,grosor=2}={}){
 const w=420,h=160;const raw=Buffer.alloc((w*4+1)*h);
 if(fondo)for(let y=0;y<h;y++)raw.fill(255,y*(w*4+1)+1,(y+1)*(w*4+1));
 const punto=(x,y)=>{if(x<0||x>=w||y<0||y>=h)return;const i=y*(w*4+1)+1+x*4;raw[i]=fondo?15:17;raw[i+1]=fondo?25:17;raw[i+2]=fondo?120:17;raw[i+3]=255;};
 for(let j=1;j<ruta.length;j++){
  const [a,b]=ruta[j-1],[c,d]=ruta[j],n=Math.ceil(Math.hypot(c-a,d-b)*k*2);
  for(let i=0;i<=n;i++){const x=Math.round(dx+(a+(c-a)*i/n)*k),y=Math.round(dy+(b+(d-b)*i/n)*k);
   for(let u=-grosor;u<=grosor;u++)for(let v=-grosor;v<=grosor;v++)if(u*u+v*v<=grosor*grosor)punto(x+u,y+v);
  }
 }
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const [a,b,c]=rutas.map(r=>imagen(r));
const variantes=rutas.map((r,i)=>imagen(r.map(([x,y],j)=>[x+(j%2?1:-1),y+(j%3===0?1:0)]),{fondo:i%2===0,dx:82,dy:30,k:1.6}));
module.exports={imagen,referencias:[a,b,c],variantes};
