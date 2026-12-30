// Decodificador PNG acotado para capturas del navegador.
// El navegador exporta cada captura como PNG; se decodifica en el servidor.
const { inflateSync } = require('node:zlib');
const PNG = Buffer.from([137,80,78,71,13,10,26,10]);
const FORMATO = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/;
class CapturaInvalida extends Error { constructor(mensaje) { super(mensaje); this.name = 'CapturaInvalida'; } }
const invalida = () => new CapturaInvalida('La captura de cámara no es válida.');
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
function decodificarPNG(captura) {
  if(typeof captura!=='string'||captura.length>650000)throw invalida();
  const m=FORMATO.exec(captura);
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
      if(!canales||d[8]!==8||d[10]!==0||d[11]!==0||d[12]!==0||w!==320||h!==320)throw invalida();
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

module.exports={decodificarPNG,CapturaInvalida};
