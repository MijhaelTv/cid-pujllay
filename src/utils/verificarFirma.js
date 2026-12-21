// Comparación estática de imágenes de firmas: no certifica identidad ni detecta copias.
// El navegador exporta las firmas como PNG. Se decodifican y comparan en el servidor.
const { inflateSync } = require('node:zlib');
const W = 128, H = 64, VERSION = 'forma-estatica-v1';
const PNG = Buffer.from([137,80,78,71,13,10,26,10]);
const FORMATO = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/;
class FirmaInvalida extends Error { constructor(mensaje) { super(mensaje); this.name = 'FirmaInvalida'; } }
const invalida = () => new FirmaInvalida('La imagen de firma no es válida. Dibújala o vuelve a importar una imagen clara.');
const tablaCRC = Array.from({length:256}, (_, n) => {
  for(let k=0;k<8;k++) n = (n&1) ? 0xedb88320 ^ (n>>>1) : n>>>1;
  return n>>>0;
});
function crc32(b) { let c=0xffffffff; for(const n of b)c=tablaCRC[(c^n)&255]^(c>>>8);return (c^0xffffffff)>>>0; }
function paeth(a,b,c) {
  const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
  return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}
// Decodificador acotado: PNG de 8 bits, no entrelazado, generado por Canvas.
// No admite PNG arbitrarios como entrada: solo la representación final de Canvas.
function decodificarPNG(firma) {
  if(typeof firma!=='string'||firma.length>250000)throw invalida();
  const m=FORMATO.exec(firma);
  if(!m||m[1].length%4!==0)throw invalida();
  const b=Buffer.from(m[1],'base64');
  if(b.length<45||!b.subarray(0,8).equals(PNG)||b.toString('base64')!==m[1])throw invalida();
  let offset=8,w,h,tipo,canales,fin=false,header=false,paleta=null,trans=null;
  const idat=[];
  while(offset+12<=b.length) {
    const n=b.readUInt32BE(offset);
    if(n>b.length-offset-12)throw invalida();
    const end=offset+8+n,nombre=b.toString('ascii',offset+4,offset+8),d=b.subarray(offset+8,end);
    if(crc32(b.subarray(offset+4,end))!==b.readUInt32BE(end))throw invalida();
    if(!header&&nombre!=='IHDR')throw invalida();
    if(nombre==='IHDR'){
      if(header||n!==13)throw invalida();header=true;
      w=d.readUInt32BE(0);h=d.readUInt32BE(4);tipo=d[9];
      canales=({0:1,2:3,3:1,4:2,6:4})[tipo];
      if(!canales||d[8]!==8||d[10]!==0||d[11]!==0||d[12]!==0||w<1||h<1||w>1600||h>1000||w*h>800000)throw invalida();
    }else if(nombre==='IDAT'){idat.push(d);}
    else if(nombre==='PLTE'){if(!n||n%3||n>768)throw invalida();paleta=d;}
    else if(nombre==='tRNS'){trans=d;}
    else if(nombre==='IEND'){if(n!==0)throw invalida();fin=true;offset=end+4;break;}
    else if(!(b[offset+4]&32))throw invalida(); // rechazar bloques críticos desconocidos
    offset=end+4;
  }
  if(!header||!fin||offset!==b.length||!idat.length||(tipo===3&&!paleta))throw invalida();
  const fila=w*canales,esperado=(fila+1)*h;
  let raw;
  try{raw=inflateSync(Buffer.concat(idat),{maxOutputLength:esperado});}catch{throw invalida();}
  if(raw.length!==esperado)throw invalida();
  const bytes=new Uint8Array(fila*h);
  for(let y=0;y<h;y++){
    const filtro=raw[y*(fila+1)];if(filtro>4)throw invalida();
    for(let x=0;x<fila;x++){
      const i=y*fila+x,a=x>=canales?bytes[i-canales]:0,c=y?bytes[i-fila]:0,d=y&&x>=canales?bytes[i-fila-canales]:0;
      const p=filtro===0?0:filtro===1?a:filtro===2?c:filtro===3?Math.floor((a+c)/2):paeth(a,c,d);
      bytes[i]=(raw[y*(fila+1)+x+1]+p)&255;
    }
  }
  const rgba=new Uint8Array(w*h*4);
  for(let i=0,j=0;j<w*h;i+=canales,j++){
    let r,g,bl,a=255;
    if(tipo===6){r=bytes[i];g=bytes[i+1];bl=bytes[i+2];a=bytes[i+3];}
    else if(tipo===2){
      r=bytes[i];g=bytes[i+1];bl=bytes[i+2];
      if(trans?.length===6&&r===trans.readUInt16BE(0)&&g===trans.readUInt16BE(2)&&bl===trans.readUInt16BE(4))a=0;
    }else if(tipo===3){
      const k=bytes[i];if(k*3+2>=paleta.length)throw invalida();
      r=paleta[k*3];g=paleta[k*3+1];bl=paleta[k*3+2];a=trans?.[k]??255;
    }else{
      r=g=bl=bytes[i];if(tipo===4)a=bytes[i+1];
      else if(trans?.length===2&&r===trans.readUInt16BE(0))a=0;
    }
    rgba.set([r,g,bl,a],j*4);
  }
  return {rgba,w,h};
}
// Segmenta tinta oscura sobre fondo claro/transparente, recorta y normaliza sin generar trazos.
function normalizarImagen({rgba,w,h}) {
  const mask=new Uint8Array(w*h);let xmin=w,ymin=h,xmax=-1,ymax=-1,total=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,gris=.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2];
    if((255-gris)*rgba[i+3]/255>=38){
      mask[y*w+x]=1;total++;xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);
    }
  }
  const ancho=xmax-xmin+1,alto=ymax-ymin+1;
  if(total<35||ancho<12||alto<8||total>ancho*alto*.65)throw new FirmaInvalida('No se detectó una firma adecuada. Usa solo tus trazos sobre fondo claro o transparente.');
  const escala=Math.min((W-12)/ancho,(H-12)/alto);
  const sw=Math.max(1,Math.round(ancho*escala)),sh=Math.max(1,Math.round(alto*escala));
  const ox=Math.floor((W-sw)/2),oy=Math.floor((H-sh)/2),salida=new Uint8Array(W*H);
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)
    if(mask[(ymin+Math.min(alto-1,Math.floor((y+.5)*alto/sh)))*w+xmin+Math.min(ancho-1,Math.floor((x+.5)*ancho/sw))])salida[(y+oy)*W+x+ox]=1;
  // El mapeo directo conserva trazos finos que pueden desaparecer al reducir el tamaño.
  for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++)if(mask[y*w+x])
    salida[(oy+Math.min(sh-1,Math.floor((y-ymin)*sh/alto)))*W+ox+Math.min(sw-1,Math.floor((x-xmin)*sw/ancho))]=1;
  const cantidad=salida.reduce((a,b)=>a+b,0);
  if(cantidad<24)throw new FirmaInvalida('Firma demasiado pequeña o ilegible.');
  return {mask:salida,aspecto:ancho/alto,cantidad};
}
const plantilla = firma => normalizarImagen(decodificarPNG(firma));
function distancia(mask){
  const d=Float32Array.from(mask,v=>v?0:1000),diag=Math.SQRT2;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=y*W+x;let v=d[i];
    if(x)v=Math.min(v,d[i-1]+1);
    if(y){v=Math.min(v,d[i-W]+1);if(x)v=Math.min(v,d[i-W-1]+diag);if(x<W-1)v=Math.min(v,d[i-W+1]+diag);}
    d[i]=v;
  }
  for(let y=H-1;y>=0;y--)for(let x=W-1;x>=0;x--){
    const i=y*W+x;let v=d[i];
    if(x<W-1)v=Math.min(v,d[i+1]+1);
    if(y<H-1){v=Math.min(v,d[i+W]+1);if(x)v=Math.min(v,d[i+W-1]+diag);if(x<W-1)v=Math.min(v,d[i+W+1]+diag);}
    d[i]=v;
  }
  return d;
}
function proyecciones(t){
  const px=new Float64Array(16),py=new Float64Array(8);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(t.mask[y*W+x]){
    px[Math.floor(x/8)]+=1/t.cantidad;py[Math.floor(y/8)]+=1/t.cantidad;
  }
  return [...px,...py];
}
function compararPlantillas(a,b){
  const da=distancia(a.mask),db=distancia(b.mask);
  let ab=0,ba=0;
  for(let i=0;i<W*H;i++){
    if(a.mask[i])ab+=Math.exp(-(db[i]**2)/(2*3.2**2));
    if(b.mask[i])ba+=Math.exp(-(da[i]**2)/(2*3.2**2));
  }
  const forma=(ab/a.cantidad+ba/b.cantidad)/2;
  const pa=proyecciones(a),pb=proyecciones(b);
  const distribucion=Math.max(0,1-pa.reduce((s,v,i)=>s+Math.abs(v-pb[i]),0)/4);
  const aspecto=Math.exp(-Math.abs(Math.log(a.aspecto/b.aspecto)));
  return Math.round(Math.max(0,Math.min(1,.72*forma+.18*distribucion+.10*aspecto))*100);
}
function umbral(){
  const n=Number(process.env.FIRMA_UMBRAL||80);
  // Umbral inicial de demostración. Debe calibrarse con pruebas auténticas y ajenas.
  if(!Number.isInteger(n)||n<70||n>95)throw new Error('FIRMA_UMBRAL fuera de rango (70–95).');
  return n;
}
function compararFirmas(referencia,candidata){
  const puntaje=compararPlantillas(plantilla(referencia),plantilla(candidata)),limite=umbral();
  return {puntaje,umbral:limite,coincide:puntaje>=limite,version:VERSION};
}
module.exports={decodificarPNG,normalizarImagen,plantilla,compararPlantillas,compararFirmas,FirmaInvalida,umbral,VERSION};
