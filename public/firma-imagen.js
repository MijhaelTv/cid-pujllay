/* Procesamiento local de una imagen independiente de la firma del propio firmante. */
(function(root){
  function limpiarPixeles(datos,w,h,opciones={}){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||datos.length!==w*h*4) throw Error('Imagen inválida.');
    const clara=opciones.tintaClara===true;
    const umbral=Math.max(opciones.papelBlanco===true?4:8,Math.min(45,Number(opciones.umbral)||18));
    const intensidad=opciones.papelBlanco===true?Math.max(1,Math.min(3,Number(opciones.intensidad)||1)):1;
    const salida=new Uint8ClampedArray(datos.length), valores=new Uint8Array(w*h);
    let transparentes=0;
    for(let i=0,j=0;i<datos.length;i+=4,j++){
      const a=datos[i+3]/255;
      if(a<.05)transparentes++;
      const l=.299*datos[i]+.587*datos[i+1]+.114*datos[i+2];
      // Componer sobre blanco para estimar contraste; invertir la luminosidad si la tinta es clara.
      valores[j]=Math.round((clara?255-l:l)*a+255*(1-a));
    }
    const transparente=transparentes>w*h*.15;
    // Estimación local del fondo con percentiles: no presupone papel blanco ni iluminación uniforme.
    const paso=Math.max(64,Math.min(180,Math.round(Math.min(w,h)/5)));
    const nx=Math.max(1,Math.ceil(w/paso)),ny=Math.max(1,Math.ceil(h/paso));
    const fondo=new Float32Array(nx*ny), hist=new Uint32Array(256);
    for(let gy=0;gy<ny;gy++)for(let gx=0;gx<nx;gx++){
      hist.fill(0);let n=0;
      const cx=(gx+.5)*w/nx,cy=(gy+.5)*h/ny;
      const x0=Math.max(0,Math.floor(cx-w/nx*.65)),x1=Math.min(w,Math.ceil(cx+w/nx*.65));
      const y0=Math.max(0,Math.floor(cy-h/ny*.65)),y1=Math.min(h,Math.ceil(cy+h/ny*.65));
      for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){hist[valores[y*w+x]]++;n++;}
      let cuenta=0,v=255;for(;v>0;v--){cuenta+=hist[v];if(cuenta>=n*.22)break;}
      fondo[gy*nx+gx]=v;
    }
    function eje(v,total,n){const p=Math.max(0,Math.min(n-1,(v+.5)*n/total-.5));const a=Math.floor(p);return [a,Math.min(n-1,a+1),p-a];}
    const ejesX=Array.from({length:w},(_,x)=>eje(x,w,nx));
    const ejesY=Array.from({length:h},(_,y)=>eje(y,h,ny));
    let x0=w,y0=h,x1=-1,y1=-1,cantidad=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4, [a,b,t]=ejesX[x],[c,d,u]=ejesY[y];
      const superior=fondo[c*nx+a]*(1-t)+fondo[c*nx+b]*t;
      const inferior=fondo[d*nx+a]*(1-t)+fondo[d*nx+b]*t;
      const base=superior*(1-u)+inferior*u;
      const contraste=base-valores[y*w+x];
      let alfa=contraste<=umbral?0:Math.min(1,(contraste-umbral)/Math.max(12,Math.min(opciones.papelBlanco===true?42:85,base*.55)-umbral));
      // No introducir marcas en píxeles originalmente transparentes.
      if(transparente&&datos[i+3]<13)alfa=0;
      if(alfa<.075)continue;
      // Intensidad independiente: no cambia qué píxeles superan la limpieza.
      alfa=Math.min(1,alfa*intensidad);
      // Tinta oscura neutra: mantiene la geometría del trazo, no genera trazos nuevos.
      salida[i]=salida[i+1]=salida[i+2]=24;salida[i+3]=Math.round(alfa*255);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);cantidad++;
    }
    if(cantidad<Math.max(15,w*h*.000025)||x1-x0<10||y1-y0<4)throw Error('No se encontró una firma legible. Ajusta la limpieza del fondo, el tipo de tinta o dibuja tu firma.');
    if(cantidad>w*h*.40)throw Error('Se detectó demasiado fondo o contenido. Aumenta la limpieza del fondo o usa una imagen que contenga solo tu firma.');
    return {datos:salida,x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
  }
  // Seleccionar papel claro y casi neutro sólo cuando predomina en la imagen
  // y en sus bordes. Las fotos con objetos o sombras fuertes conservan su modo anterior.
  function esFondoBlanco(datos,w,h){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||datos.length!==w*h*4)return false;
    const paso=Math.max(1,Math.floor(Math.max(w,h)/160));
    const margen=Math.max(1,Math.ceil(Math.min(w,h)*.06));
    let total=0,claros=0,bordes=0,bordesClaros=0,transparentes=0;
    for(let y=0;y<h;y+=paso)for(let x=0;x<w;x+=paso){
      const i=(y*w+x)*4,r=datos[i],g=datos[i+1],b=datos[i+2];
      const claro=datos[i+3]>=245&&Math.min(r,g,b)>=195&&Math.max(r,g,b)-Math.min(r,g,b)<=26;
      total++;if(claro)claros++;if(datos[i+3]<245)transparentes++;
      if(x<margen||y<margen||x>=w-margen||y>=h-margen){bordes++;if(claro)bordesClaros++;}
    }
    return transparentes/total<.01&&claros/total>=.88&&bordes>0&&bordesClaros/bordes>=.9;
  }
  function limpiarPapelBlanco(datos,w,h,opciones={}){
    return limpiarPixeles(datos,w,h,{...opciones,umbral:opciones.umbral??12,tintaClara:false,papelBlanco:true});
  }
  // Detecta colores de zonas amplias y homogéneas; no interpola la luminosidad
  // entre regiones de distinto color. Sólo conserva píxeles observados.
  function limpiarMulticolor(datos,w,h,opciones={}){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||datos.length!==w*h*4)throw Error('Imagen inválida.');
    const umbral=Math.max(8,Math.min(45,Number(opciones.umbral)||18));
    const tinta=opciones.colorTinta;
    if(tinta&&(!Array.isArray(tinta)||tinta.length!==3||tinta.some(v=>!Number.isFinite(v)||v<0||v>255)))throw Error('Color de tinta inválido.');
    const distancia=(i,r,g,b)=>(datos[i]-r)**2+(datos[i+1]-g)**2+(datos[i+2]-b)**2;
    let nTransparentes=0;
    for(let i=3;i<datos.length;i+=4)if(datos[i]<13)nTransparentes++;
    const transparente=nTransparentes>w*h*.15;
    const grupos=new Map();let muestras=0;
    if(!tinta&&!transparente){
      const radio=Math.max(3,Math.min(12,Math.round(Math.min(w,h)/30)));
      const paso=Math.max(2,Math.floor(Math.min(w,h)/160));
      for(let y=radio;y<h-radio;y+=paso)for(let x=radio;x<w-radio;x+=paso){
        const i=(y*w+x)*4;if(datos[i+3]<240)continue;
        muestras++;
        const r=datos[i],g=datos[i+1],b=datos[i+2];
        let plano=true;
        for(const [dx,dy] of [[-radio,0],[radio,0],[0,-radio],[0,radio],[-radio,-radio],[radio,radio],[-radio,radio],[radio,-radio]]){
          const j=((y+dy)*w+x+dx)*4;
          if(datos[j+3]<240||distancia(j,r,g,b)>24**2){plano=false;break;}
        }
        if(!plano)continue;
        const clave=(r>>5)*64+(g>>5)*8+(b>>5);
        const a=grupos.get(clave)||[0,0,0,0];a[0]+=r;a[1]+=g;a[2]+=b;a[3]++;grupos.set(clave,a);
      }
    }
    const paleta=[...grupos.values()].filter(a=>a[3]>=Math.max(4,muestras*.004)).sort((a,b)=>b[3]-a[3]).map(a=>a.slice(0,3).map(v=>v/a[3]));
    if(!tinta&&!transparente&&(!paleta.length||paleta.length>48))throw Error('No se pudo separar el fondo automáticamente. Elige el color de tu tinta o utiliza el modo de iluminación.');
    const salida=new Uint8ClampedArray(datos.length);let x0=w,y0=h,x1=-1,y1=-1,cantidad=0;
    const limite=umbral*2, tolerancia=Math.max(24,120-umbral*2);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4,a=datos[i+3];if(a<13)continue;
      let alfa=0;
      if(tinta){
        const d=Math.sqrt(distancia(i,...tinta));
        // A menor limpieza, se aceptan más variantes del color elegido.
        if(d<tolerancia)alfa=Math.min(1,(tolerancia-d)/Math.max(8,tolerancia*.35))*a/255;
      }else if(transparente){alfa=a/255;}
      else{
        let d2=Infinity;
        for(const c of paleta){const v=distancia(i,c[0],c[1],c[2]);if(v<d2)d2=v;if(d2<=limite*limite)break;}
        const d=Math.sqrt(d2);
        if(d>limite)alfa=Math.min(1,(d-limite)/28)*a/255;
      }
      if(alfa<.075)continue;
      salida[i]=salida[i+1]=salida[i+2]=24;salida[i+3]=Math.round(alfa*255);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);cantidad++;
    }
    if(cantidad<Math.max(15,w*h*.000025)||x1-x0<10||y1-y0<4)throw Error('No se encontró una firma legible. Elige el color de tu tinta, cambia la limpieza o dibuja tu firma.');
    if(cantidad>w*h*.40)throw Error('Quedó demasiado fondo. Elige el color de tu tinta o aumenta la limpieza.');
    return {datos:salida,x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
  }
  // Tinta azul/violeta sobre papel: medir el contraste cromático local,
  // independiente del brillo. Nunca reconstruye trazos ni rellena huecos.
  function limpiarTintaAzul(datos,w,h,opciones={}){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||datos.length!==w*h*4)throw Error('Imagen inválida.');
    const umbral=Math.max(8,Math.min(45,Number(opciones.umbral)||18));
    const c=new Float32Array(w*h), sum=new Float64Array((w+1)*(h+1));
    const stride=w+1,radio=Math.max(7,Math.min(30,Math.round(Math.min(w,h)/22)));
    for(let y=0;y<h;y++){
      let fila=0;
      for(let x=0;x<w;x++){
        const j=y*w+x,i=j*4;
        c[j]=datos[i+3]<13?0:datos[i+2]-(datos[i]+datos[i+1])/2;
        fila+=c[j];sum[(y+1)*stride+x+1]=sum[y*stride+x+1]+fila;
      }
    }
    const salida=new Uint8ClampedArray(datos.length);
    let x0=w,y0=h,x1=-1,y1=-1,cantidad=0;
    const minimo=umbral*.42, absoluto=umbral*.55;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const j=y*w+x,i=j*4;
      if(datos[i+3]<13||c[j]<absoluto)continue;
      const iz=Math.max(0,x-radio),de=Math.min(w,x+radio+1),ar=Math.max(0,y-radio),ab=Math.min(h,y+radio+1);
      const media=(sum[ab*stride+de]-sum[ar*stride+de]-sum[ab*stride+iz]+sum[ar*stride+iz])/((de-iz)*(ab-ar));
      const contraste=c[j]-media;
      if(contraste<=minimo)continue;
      const alfa=Math.min(1,(contraste-minimo)/Math.max(5,umbral*.65))*datos[i+3]/255;
      if(alfa<.075)continue;
      salida[i]=salida[i+1]=salida[i+2]=24;salida[i+3]=Math.round(alfa*255);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);cantidad++;
    }
    if(cantidad<Math.max(15,w*h*.000025)||x1-x0<10||y1-y0<4)throw Error('No se detectó tinta azul suficiente. Baja la limpieza, cambia de modo o dibuja tu firma.');
    if(cantidad>w*h*.25)throw Error('Demasiado contenido. Selecciona una zona que contenga solo tu firma.');
    return {datos:salida,x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
  }
  // Selección automática para imágenes independientes de la firma propia.
  // No reconstruye trazos. La revisión y el consentimiento siguen siendo obligatorios.
  function limpiarAutomatico(datos,w,h){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||datos.length!==w*h*4)throw Error('Imagen inválida.');
    const claro=esFondoBlanco(datos,w,h);
    let visibles=0,azules=0,neutros=0,transparentes=0;
    const paso=Math.max(1,Math.floor(Math.max(w,h)/700));
    for(let y=0;y<h;y+=paso)for(let x=0;x<w;x+=paso){
      const i=(y*w+x)*4,r=datos[i],g=datos[i+1],b=datos[i+2];
      if(datos[i+3]<13){transparentes++;continue;}
      visibles++;
      if(b-(r+g)/2>=10&&b-g>=5)azules++;
      if(Math.max(r,g,b)-Math.min(r,g,b)<=26)neutros++;
    }
    const azul=azules>=10&&azules/Math.max(1,visibles)>.00035&&azules/Math.max(1,visibles)<.18;
    const métodos=transparentes>visibles*.18?[
      ['multi',limpiarMulticolor,{umbral:18}]
    ]:claro?[
      ...(azul?[['azul',limpiarTintaAzul,{umbral:8}]]:[]),
      ['blanco',limpiarPapelBlanco,{umbral:8,intensidad:2.5}],
      ['blanco',limpiarPapelBlanco,{umbral:15,intensidad:2}]
    ]:[
      ...(azul&&neutros/Math.max(1,visibles)>.70?[['azul',limpiarTintaAzul,{umbral:10}]]:[]),
      ['multi',limpiarMulticolor,{umbral:18}],
      ['luz',limpiarPixeles,{umbral:20}]
    ];
    for(const [metodo,motor,opciones] of métodos){
      try{
        const r=motor(datos,w,h,opciones);
        let n=0,borde=0;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const i=(y*w+x)*4+3;if(!r.datos[i])continue;
          n++;if(x<2||y<2||x>=w-2||y>=h-2)borde++;
          // Aumentar visibilidad de píxeles ya detectados, sin dilatar ni crear trazos.
          if(metodo==='azul')r.datos[i]=Math.min(255,Math.round(r.datos[i]*1.8));
        }
        if(n>w*h*.18||borde>Math.max(6,n*.025))continue;
        return {...r,metodo};
      }catch(e){/* Si no es fiable, intentar el siguiente método. */}
    }
    throw Error('No se pudo obtener un resultado automático claro. Puedes abrir los ajustes avanzados o firmar directamente en pantalla.');
  }
  if(typeof module==='object'&&module.exports)module.exports={limpiarAutomatico,limpiarPixeles,limpiarMulticolor,limpiarTintaAzul,esFondoBlanco,limpiarPapelBlanco};else {root.limpiarAutomaticoFirma=limpiarAutomatico;root.limpiarPixelesFirma=limpiarPixeles;root.limpiarMulticolorFirma=limpiarMulticolor;root.limpiarTintaAzulFirma=limpiarTintaAzul;root.esFondoBlancoFirma=esFondoBlanco;root.limpiarPapelBlancoFirma=limpiarPapelBlanco;}
})(typeof globalThis!=='undefined'?globalThis:this);

// Ruta de rasterizado común: tanto un dibujo en Canvas como un archivo
// decodificado son superficies RGBA. El mismo motor automático detecta tinta,
// conserva los píxeles observados y recorta los márgenes antes de encuadrar.
function recortarFirmaCanvas(src,motor=limpiarAutomaticoFirma,opciones={}){
  const ctx=src.getContext('2d'),pix=ctx.getImageData(0,0,src.width,src.height);
  const r=motor(pix.data,src.width,src.height,opciones);
  // Revisar antes de ampliar para no convertir un punto o una marca diminuta
  // en una firma aparente. Mismo criterio para dibujo e imagen limpiada.
  let tinta=0;
  for(let i=3;i<r.datos.length;i+=4)if(r.datos[i]>=42)tinta++;
  if(r.w<12||r.h<8||tinta<35)throw Error('La firma es demasiado pequeña. Usa una firma legible y deja margen alrededor de los trazos.');
  pix.data.set(r.datos);
  const tmp=document.createElement('canvas');tmp.width=src.width;tmp.height=src.height;
  tmp.getContext('2d').putImageData(pix,0,0);
  const rec=document.createElement('canvas');rec.width=r.w;rec.height=r.h;
  rec.getContext('2d').drawImage(tmp,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
  return rec;
}

function prepararFirmaImagen(firma,form){
  const $=id=>document.getElementById(id);
  const archivo=$('firma-archivo'), original=$('firma-original'),resultado=$('firma-resultado'),panel=$('firma-revision'), confirma=$('firma-confirmar-propia'), aplicar=$('firma-aplicar'),aviso=$('firma-aviso');
  let revision=0,candidato=null,fuente=null,zona=null,seleccionando=false,primero=null;
  const seleccionar=$('firma-seleccionar-zona'), quitarZona=$('firma-quitar-zona');
  const intensidad=$('firma-intensidad');
  const sensibilidad=$('firma-sensibilidad'), tinta=$('firma-tinta'), modo=$('firma-modo'), color=$('firma-color');
  function controles(){
    $('firma-tinta-grupo').hidden=modo.value!=='luz';
    $('firma-color-grupo').hidden=modo.value!=='color';
    sensibilidad.disabled=modo.value==='original'||modo.value==='auto';
    sensibilidad.min=modo.value==='blanco'?'4':'8';
    if(modo.value!=='blanco'&&Number(sensibilidad.value)<8)sensibilidad.value='8';
    $('firma-intensidad-grupo').hidden=modo.value!=='blanco';
    original.classList.toggle('firma-elegir-color',modo.value==='color'||seleccionando);
    original.title=modo.value==='color'?'Pulsa sobre un trazo de tu firma para elegir el color':'';
  }
  function valoresIniciales(){intensidad.value='1.5';sensibilidad.value='18';tinta.value='oscura';modo.value='auto';$('firma-avanzado').open=false;color.value='#111111';controles();}
  function reset(mensaje=''){
    revision++; candidato=null; fuente=null; zona=null; seleccionando=false; primero=null; valoresIniciales(); archivo.value=''; confirma.checked=false; aplicar.disabled=true; panel.hidden=true;
    original.width=resultado.width=1;original.height=resultado.height=1;aviso.textContent=mensaje;
  }
  function pintar(canvas,src){canvas.width=src.width;canvas.height=src.height;canvas.getContext('2d').drawImage(src,0,0);}
  function dibujarOriginal(){
    if(!fuente)return;
    pintar(original,fuente);
    const ctx=original.getContext('2d');
    if(zona){ctx.strokeStyle='#16a34a';ctx.lineWidth=Math.max(3,fuente.width/300);ctx.strokeRect(zona.x,zona.y,zona.w,zona.h);}
    if(primero){ctx.fillStyle='#16a34a';ctx.beginPath();ctx.arc(primero.x,primero.y,Math.max(5,fuente.width/150),0,Math.PI*2);ctx.fill();}
    quitarZona.disabled=!zona;controles();
  }
  function punto(e){
    const b=original.getBoundingClientRect();
    return {x:Math.max(0,Math.min(fuente.width-1,Math.round((e.clientX-b.left)*fuente.width/b.width))),y:Math.max(0,Math.min(fuente.height-1,Math.round((e.clientY-b.top)*fuente.height/b.height)))};
  }
  seleccionar.onclick=()=>{
    if(!fuente)return;
    seleccionando=true;primero=null;zona=null;candidato=null;confirma.checked=false;aplicar.disabled=true;resultado.width=resultado.height=1;dibujarOriginal();
    aviso.textContent='Pulsa la esquina superior izquierda de la zona de tu firma; luego la esquina inferior derecha. Incluye todos tus trazos y un pequeño margen.';
  };
  quitarZona.onclick=()=>{zona=null;primero=null;seleccionando=false;dibujarOriginal();reprocesar();};
  function canvasImagen(img){
    const w=img.naturalWidth,h=img.naturalHeight;
    if(!w||!h||w*h>40000000)throw Error('Imagen demasiado grande o inválida.');
    const escala=Math.min(1,2400/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*escala));c.height=Math.max(1,Math.round(h*escala));c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c;
  }
  async function leer(file){
    if(!file.size||file.size>10*1024*1024)throw Error('Selecciona un archivo de hasta 10 MB.');
    const b=new Uint8Array(await file.slice(0,8).arrayBuffer());
    const pdf=[37,80,68,70,45].every((n,i)=>b[i]===n),png=[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n),jpg=b[0]===255&&b[1]===216&&b[2]===255;
    if(!pdf&&!png&&!jpg)throw Error('Solo se permiten PDF, JPG y PNG válidos.');
    if(!pdf){const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();return canvasImagen(img);}finally{URL.revokeObjectURL(url);}}
    const pdfjs=await import('/ocr-assets/pdf/pdf.mjs'); const local=p=>new URL(p,location.origin).href;
    pdfjs.GlobalWorkerOptions.workerSrc=local('/ocr-assets/pdf/pdf.worker.mjs');
    const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,cMapUrl:local('/ocr-assets/cmaps/'),cMapPacked:true,standardFontDataUrl:local('/ocr-assets/fonts/'),wasmUrl:local('/ocr-assets/wasm/')});
    try{
      const doc=await task.promise;if(doc.numPages!==1)throw Error('Usa un PDF de una página que contenga únicamente tu firma.');
      const page=await doc.getPage(1);const texto=await page.getTextContent();
      if(texto.items.some(x=>x.str&&x.str.trim()))throw Error('El PDF contiene texto. Usa un archivo independiente con solo tu firma o dibújala en pantalla.');
      const base=page.getViewport({scale:1});const viewport=page.getViewport({scale:Math.min(4,1600/Math.max(base.width,base.height))});
      const c=document.createElement('canvas');c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);
      await page.render({canvas:c,canvasContext:c.getContext('2d'),viewport}).promise;return c;
    }finally{await task.destroy();}
  }
  function reprocesar(){
    if(!fuente)return;
    if(seleccionando){aviso.textContent='Termina de seleccionar la zona de tu firma.';return;}
    candidato=null;confirma.checked=false;aplicar.disabled=true;
    resultado.width=resultado.height=1;
    try{
      if((modo.value==='azul'||modo.value==='original')&&!zona)throw Error('Delimita primero la zona de tu firma con el botón Seleccionar zona. Así se excluyen mesa, objetos y bordes del papel.');
      let src=fuente;
      if(zona){src=document.createElement('canvas');src.width=zona.w;src.height=zona.h;src.getContext('2d').drawImage(fuente,zona.x,zona.y,zona.w,zona.h,0,0,zona.w,zona.h);}
      if(modo.value==='original'){
        // Para papel blanco: conservar el recorte que el propio firmante ha elegido,
        // sin umbral ni eliminación de píxeles. No es un detector automático.
        pintar(resultado,src);candidato=src;
        aviso.textContent='Recorte original sin limpieza. Comprueba que contiene solo tu propia firma, sobre papel blanco, antes de confirmar.';
        return;
      }
      // Mantener la resolución anterior en los modos de sombras y multicolor.
      if(modo.value!=='blanco'&&modo.value!=='auto'&&Math.max(src.width,src.height)>1600){
        const reducido=document.createElement('canvas'),k=1600/Math.max(src.width,src.height);
        reducido.width=Math.max(1,Math.round(src.width*k));reducido.height=Math.max(1,Math.round(src.height*k));
        reducido.getContext('2d').drawImage(src,0,0,reducido.width,reducido.height);src=reducido;
      }
      const opciones={umbral:Number(sensibilidad.value),intensidad:Number(intensidad.value),tintaClara:tinta.value==='clara'};
      if(modo.value==='color')opciones.colorTinta=color.value.slice(1).match(/.{2}/g).map(v=>parseInt(v,16));
      const motor=modo.value==='auto'?limpiarAutomaticoFirma:modo.value==='blanco'?limpiarPapelBlancoFirma:modo.value==='azul'?limpiarTintaAzulFirma:modo.value==='luz'?limpiarPixelesFirma:limpiarMulticolorFirma;
      const rec=recortarFirmaCanvas(src,motor,opciones);
      pintar(resultado,rec);candidato=rec;
      aviso.textContent=(modo.value==='auto'?'Procesamiento automático terminado. ':'')+'Compara el resultado con el original. Confirma únicamente si conserva tus trazos y no incluye manchas ni otro contenido.';
    }catch(e){aviso.textContent=e.message||'No se pudo procesar la firma. Ajusta los controles o dibújala.';}
  }
  archivo.addEventListener('change',async()=>{
    const file=archivo.files[0],actual=++revision;candidato=null;fuente=null;zona=null;primero=null;seleccionando=false;panel.hidden=true;confirma.checked=false;aplicar.disabled=true;
    if(!file){reset();return;}
    valoresIniciales();
    aviso.textContent='Preparando imagen de firma en tu dispositivo…';
    try{
      const src=await leer(file);if(actual!==revision)return;
      fuente=src;
      modo.value='auto';
      panel.hidden=false;dibujarOriginal();reprocesar();
    }catch(e){if(actual===revision){reset(e.message||'No se pudo abrir el archivo de firma.');}}
  });
  controles();
  modo.addEventListener('change',()=>{if(modo.value==='blanco')sensibilidad.value='8';controles();reprocesar();});
  color.addEventListener('change',reprocesar);
  original.addEventListener('click',e=>{
    if(!fuente)return;
    const {x,y}=punto(e);
    if(seleccionando){
      if(!primero){primero={x,y};dibujarOriginal();aviso.textContent='Ahora pulsa la esquina opuesta, dejando un pequeño margen.';return;}
      const w=Math.abs(x-primero.x),h=Math.abs(y-primero.y);
      if(w<20||h<15){primero=null;dibujarOriginal();aviso.textContent='La zona es demasiado pequeña. Marca de nuevo ambas esquinas.';return;}
      zona={x:Math.min(x,primero.x),y:Math.min(y,primero.y),w,h};primero=null;seleccionando=false;dibujarOriginal();reprocesar();return;
    }
    if(modo.value!=='color')return;
    const p=fuente.getContext('2d').getImageData(x,y,1,1).data;
    if(p[3]<13){aviso.textContent='Elige un píxel visible de tu firma.';return;}
    color.value='#'+Array.from(p.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('');reprocesar();
  });
  sensibilidad.addEventListener('change',reprocesar);
  intensidad.addEventListener('change',reprocesar);
  tinta.addEventListener('change',reprocesar);
  $('firma-reprocesar').onclick=reprocesar;
  confirma.addEventListener('change',()=>{aplicar.disabled=!confirma.checked||!candidato;});
  aplicar.onclick=()=>{
    if(!candidato||!confirma.checked||form.hidden)return;
    if(!form.reportValidity()){aviso.textContent='Completa y revisa los datos antes de incorporar tu firma.';return;}
    if(firma.hayFirma()&&!window.confirm('¿Reemplazar la firma actual por la imagen revisada?'))return;
    try{firma.importar(candidato);reset('Firma incorporada a este permiso. Puedes previsualizarlo antes de enviar.');}
    catch(e){aviso.textContent=e.message;}
  };
  $('firma-cancelar').onclick=()=>reset('Imagen retirada; la firma que ya estaba en el formulario se conserva.');
  $('firma').addEventListener('firma-limpiada',()=>reset('Si cambias los datos, debes firmar nuevamente.'));
  for(const evento of ['input','change']) form.addEventListener(evento,e=>{if(!e.target.closest('#documento'))return;if(e.target.matches('input,select')&&(fuente||archivo.files.length))reset('Datos modificados. Revisa el permiso antes de adjuntar tu firma.');});
  window.addEventListener('pagehide',()=>reset());
}
