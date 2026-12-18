/* Todo se lee en el dispositivo. Las dependencias se sirven desde la propia aplicación. */
function prepararOCRPermiso({selector, referencia, estado, formulario, firma, padre}) {
  const boton = document.getElementById('procesar-ocr');
  const resultados = document.getElementById('ocr-resultados');
  const lista = document.getElementById('ocr-campos');
  const aplicar = document.getElementById('aplicar-ocr');
  const texto = document.getElementById('ocr-texto');
  const aviso = document.getElementById('ocr-aviso');
  const campos = padre ? {apoderado:'Nombre del apoderado',apoderado_dni:'DNI del apoderado',apoderado_domicilio:'Domicilio',parentesco:'Parentesco',estudiante:'Nombre del estudiante',estudiante_dni:'DNI del estudiante'} : {director:'Nombre del director',director_dni:'DNI del director'};
  let revision=0, propuestas={}, biblioteca;
  const local = ruta => new URL(ruta, location.origin).href;
  function reset(){revision++; resultados.hidden=true; lista.replaceChildren(); texto.textContent=''; aviso.textContent=''; propuestas={}; boton.disabled=false;}
  selector.addEventListener('change',reset);
  document.getElementById('quitar-original').addEventListener('click',reset);
  window.addEventListener('pagehide',reset);
  function cargarMotor(){if(window.Tesseract)return Promise.resolve(window.Tesseract); if(!biblioteca) biblioteca=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/ocr-assets/tesseract/tesseract.min.js';script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(Error('Motor no disponible'));script.onerror=()=>reject(Error('Motor no instalado'));document.head.append(script);}).catch(e=>{biblioteca=null;throw e;});return biblioteca;}
  const completos=lecturas=>Object.keys(combinarLecturasPermiso(lecturas,padre).campos).length===Object.keys(campos).length;
  // Compensa sombras con una estimación local de la iluminación. No altera el original.
  function mejorarContraste(canvas){
    const c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0);
    const imagen=ctx.getImageData(0,0,c.width,c.height);
    const mini=document.createElement('canvas');mini.width=Math.max(1,Math.round(c.width/90));mini.height=Math.max(1,Math.round(c.height/90));
    mini.getContext('2d').drawImage(canvas,0,0,mini.width,mini.height);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(mini,0,0,c.width,c.height);
    const fondo=ctx.getImageData(0,0,c.width,c.height).data;
    for(let i=0;i<imagen.data.length;i+=4){
      const gris=.299*imagen.data[i]+.587*imagen.data[i+1]+.114*imagen.data[i+2];
      const luz=.299*fondo[i]+.587*fondo[i+1]+.114*fondo[i+2];
      const v=Math.max(0,Math.min(255,255-(Math.max(luz,90)-gris)*1.65));
      imagen.data[i]=imagen.data[i+1]=imagen.data[i+2]=v;imagen.data[i+3]=255;
    }
    ctx.putImageData(imagen,0,0);return c;
  }
  async function reconocer(canvas, actual, lecturas=[]){
    let worker, paso='Lectura inicial';
    try {
      const motor=await cargarMotor();
      worker=await motor.createWorker('spa',1,{workerPath:local('/ocr-assets/tesseract/worker.min.js'),corePath:local('/ocr-assets/core'),langPath:local('/ocr-assets/spa'),workerBlobURL:false,cacheMethod:'none',logger:m=>{if(actual===revision && m.status==='recognizing text') aviso.textContent=paso+'… '+Math.round(m.progress*100)+'%';}});
      if(actual!==revision) return lecturas;
      await worker.setParameters({tessedit_pageseg_mode:'3'});
      const r=await worker.recognize(canvas);lecturas.push(r.data.text || '');
      if(actual===revision&&!completos(lecturas)){
        paso='Segunda lectura con contraste mejorado';aviso.textContent=paso+'…';
        const mejorada=mejorarContraste(canvas);
        try{const r2=await worker.recognize(mejorada);lecturas.push(r2.data.text||'');}
        finally{mejorada.width=mejorada.height=1;}
      }
      // La plantilla tiene un encabezado largo; una lectura adicional de la zona
      // de datos evita que el motor dé prioridad al texto impreso del encabezado.
      // La zona es aproximada: las lecturas de página completa se conservan.
      if(actual===revision&&!completos(lecturas)){
        paso='Lectura de la zona de datos';aviso.textContent=paso+'…';
        const zona=document.createElement('canvas');
        const y=Math.floor(canvas.height*(padre?0.28:0.12));
        const h=canvas.height-y;
        zona.width=canvas.width;zona.height=h;
        zona.getContext('2d').drawImage(canvas,0,y,canvas.width,h,0,0,zona.width,zona.height);
        const mejorada=mejorarContraste(zona);
        try{
          // PSM 6: texto como bloque único, alternativo a la segmentación automática.
          await worker.setParameters({tessedit_pageseg_mode:'6'});
          const r3=await worker.recognize(mejorada);lecturas.push(r3.data.text||'');
        }finally{zona.width=zona.height=mejorada.width=mejorada.height=1;}
      }
      return lecturas;
    } catch(e){if(lecturas.some(t=>Object.keys(extraerCamposPermiso(t,padre)).length))return lecturas;throw e;}
    finally {if(worker) await worker.terminate();}
  }
  function canvasImagen(img,limite=3000){const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h)throw Error('Imagen inválida');const escala=Math.min(1.5,limite/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*escala));c.height=Math.max(1,Math.round(h*escala));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c;}
  async function leerImagen(file,actual){const u=URL.createObjectURL(file);try{const img=new Image();img.src=u;await img.decode();return await reconocer(canvasImagen(img),actual);}finally{URL.revokeObjectURL(u);}}
  async function leerPDF(file,actual){
    const pdfjs=await import('/ocr-assets/pdf/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=local('/ocr-assets/pdf/pdf.worker.mjs');
    const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,cMapUrl:local('/ocr-assets/cmaps/'),cMapPacked:true,standardFontDataUrl:local('/ocr-assets/fonts/'),wasmUrl:local('/ocr-assets/wasm/')});
    try{
      const doc=await task.promise;if(doc.numPages!==1)throw Error('Solo se admite un permiso de una página.');
      const page=await doc.getPage(1);const content=await page.getTextContent();const digital=content.items.map(x=>x.str||'').join(' ');
      const lecturas=[digital];if(completos(lecturas)||actual!==revision)return lecturas;
      // Los campos añadidos a un PDF pueden estar al final del flujo de texto.
      // Intentar también el orden visual de las líneas, sin asumir que sea infalible.
      const items=content.items.filter(x=>x.str&&Array.isArray(x.transform)).sort((a,b)=>b.transform[5]-a.transform[5]);
      const lineas=[];for(const x of items){const y=x.transform[5];let linea=lineas.find(l=>Math.abs(l.y-y)<=4);if(!linea){linea={y,items:[]};lineas.push(linea);}linea.items.push(x);}
      const visual=lineas.map(l=>l.items.sort((a,b)=>a.transform[4]-b.transform[4]).map(x=>x.str).join(' ')).join(' ');
      if(visual!==digital)lecturas.push(visual);
      if(completos(lecturas)||actual!==revision)return lecturas;
      const base=page.getViewport({scale:1});const viewport=page.getViewport({scale:Math.min(4,3200/Math.max(base.width,base.height))});
      const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;
      return await reconocer(canvas,actual,lecturas);
    }finally{await task.destroy();}
  }
  boton.onclick=async()=>{
    if(formulario.hidden || referencia.hidden || !selector.files[0] || ocupado)return;
    reset();const actual=revision;const file=selector.files[0];boton.disabled=true;aviso.textContent='Preparando reconocimiento local…';
    try{
      const b=new Uint8Array(await file.slice(0,8).arrayBuffer());const pdf=[37,80,68,70,45].every((v,i)=>b[i]===v);
      const lecturas=await (pdf?leerPDF(file,actual):leerImagen(file,actual));if(actual!==revision)return;
      const combinado=combinarLecturasPermiso(lecturas,padre);propuestas=combinado.campos;
      texto.textContent=lecturas.filter(t=>t.trim()).map((t,i)=>'Lectura '+(i+1)+':\n'+t).join('\n\n')||'No se reconoció texto.';
      for(const [id,nombre] of Object.entries(campos)){
        const row=document.createElement('label');row.className='ocr-fila';const check=document.createElement('input');check.type='checkbox';check.dataset.campo=id;check.disabled=!propuestas[id];check.checked=!!propuestas[id]&&!document.getElementById(id).value;
        const desc=document.createElement('span');desc.textContent=nombre+': '+(propuestas[id]||(combinado.conflictos.includes(id)?'Lecturas diferentes; comprobar en el original':'No reconocido; completar manualmente'));row.append(check,desc);lista.append(row);
      }
      resultados.hidden=false;aplicar.disabled=!Object.keys(propuestas).length;aviso.textContent='Revisa las sugerencias y compáralas con el original. '+(combinado.conflictos.length?'Hay lecturas distintas; completa los campos en conflicto manualmente. ':'')+'No se valida la identidad mediante OCR.';
    }catch(e){if(actual===revision)aviso.textContent=e.message==='Solo se admite un permiso de una página.'?e.message:'No se pudo procesar el archivo. Comprueba que el PDF o foto sea legible y que hayas ejecutado npm install. Puedes completar los datos manualmente.';}
    finally{if(actual===revision)boton.disabled=false;}
  };
  // Alternativa exclusiva para fotografías: el usuario indica el campo y la zona.
  // El OCR nunca busca un DNI en toda la página ni asigna números entre personas.
  const panel=document.createElement('section');panel.id='ocr-zona-foto';panel.hidden=true;
  panel.innerHTML=`<h3>Reconocer un campo de la foto</h3><p>Elige el campo y arrastra sobre su texto escrito (sin la etiqueta impresa). Para DNI, selecciona solo los ocho dígitos.</p>
    <label for="ocr-zona-campo">Campo a reconocer</label><select id="ocr-zona-campo"></select>
    <button class="btn" type="button" id="ocr-zona-abrir">Seleccionar zona de la fotografía</button>
    <div id="ocr-zona-editor" hidden><button class="btn" type="button" id="ocr-zona-girar">Girar foto 90°</button>
    <canvas id="ocr-zona-canvas" aria-label="Arrastra para seleccionar el texto de un campo"></canvas>
    <p class="nota">Vista del recorte:</p><canvas id="ocr-zona-recorte"></canvas>
    <button class="btn" type="button" id="ocr-zona-leer" disabled>Reconocer solamente esta zona</button>
    <p id="ocr-zona-estado" role="status" aria-live="polite"></p>
    <label for="ocr-zona-valor">Resultado editable</label><input id="ocr-zona-valor" autocomplete="off" disabled>
    <button class="btn" type="button" id="ocr-zona-aplicar" disabled>Aplicar este campo al formulario</button></div>`;
  boton.after(panel);
  const get=id=>document.getElementById('ocr-zona-'+id);
  const campo=get('campo'), editor=get('editor'), lienzo=get('canvas'), mini=get('recorte'), leer=get('leer'), valor=get('valor'), guardar=get('aplicar'), msg=get('estado'), girar=get('girar');
  for(const [id,nombre] of Object.entries(campos)){if(id==='parentesco')continue;const o=document.createElement('option');o.value=id;o.textContent=nombre;campo.append(o);}
  let origen=null, rect=null, inicio=null, job=0, ocupado=false;
  const visor=document.getElementById('visor-original');
  function invalidarZona(){job++;rect=null;inicio=null;leer.disabled=true;valor.value='';valor.disabled=true;guardar.disabled=true;msg.textContent='';mini.width=mini.height=1;}
  function limpiarZona(){invalidarZona();origen=null;editor.hidden=true;lienzo.width=lienzo.height=1;panel.hidden=!visor.querySelector('img');}
  new MutationObserver(limpiarZona).observe(visor,{childList:true});
  selector.addEventListener('change',limpiarZona);
  document.getElementById('quitar-original').addEventListener('click',limpiarZona);
  window.addEventListener('pagehide',limpiarZona);
  function pintarZona(){if(!origen)return;lienzo.width=origen.width;lienzo.height=origen.height;const c=lienzo.getContext('2d');c.drawImage(origen,0,0);if(rect){c.strokeStyle='#005fcc';c.lineWidth=Math.max(3,lienzo.width/350);c.fillStyle='rgba(0,95,204,.08)';c.fillRect(rect.x,rect.y,rect.w,rect.h);c.strokeRect(rect.x,rect.y,rect.w,rect.h);}}
  get('abrir').onclick=async()=>{if(ocupado)return;const img=visor.querySelector('img');if(!img)return;const actual=++job;try{await img.decode();if(actual!==job||visor.querySelector('img')!==img)return;origen=canvasImagen(img,4200);invalidarZona();editor.hidden=false;pintarZona();msg.textContent='Marca una zona ajustada al texto del campo.';}catch{editor.hidden=false;msg.textContent='No se pudo abrir la fotografía.';}};
  girar.onclick=()=>{if(!origen||ocupado)return;const c=document.createElement('canvas');c.width=origen.height;c.height=origen.width;const ctx=c.getContext('2d');ctx.translate(c.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(origen,0,0);origen=c;invalidarZona();pintarZona();};
  campo.onchange=()=>{invalidarZona();pintarZona();};
  function punto(e){const b=lienzo.getBoundingClientRect();return {x:Math.max(0,Math.min(lienzo.width,(e.clientX-b.left)*lienzo.width/b.width)),y:Math.max(0,Math.min(lienzo.height,(e.clientY-b.top)*lienzo.height/b.height))};}
  lienzo.addEventListener('pointerdown',e=>{if(!origen||ocupado||!e.isPrimary||e.button!==0)return;e.preventDefault();invalidarZona();inicio=punto(e);lienzo.setPointerCapture(e.pointerId);pintarZona();});
  function marcar(e){if(!inicio||!e.isPrimary)return;const p=punto(e);rect={x:Math.floor(Math.min(inicio.x,p.x)),y:Math.floor(Math.min(inicio.y,p.y)),w:Math.floor(Math.abs(p.x-inicio.x)),h:Math.floor(Math.abs(p.y-inicio.y))};pintarZona();}
  lienzo.addEventListener('pointermove',marcar);
  lienzo.addEventListener('pointerup',e=>{if(!inicio)return;marcar(e);inicio=null;if(!rect||rect.w<12||rect.h<8){invalidarZona();pintarZona();return;}mini.width=rect.w;mini.height=rect.h;mini.getContext('2d').drawImage(origen,rect.x,rect.y,rect.w,rect.h,0,0,rect.w,rect.h);leer.disabled=false;});
  lienzo.addEventListener('pointercancel',()=>{invalidarZona();pintarZona();});
  leer.onclick=async()=>{if(!rect||ocupado||boton.disabled)return;const id=campo.value, numerico=id.endsWith('_dni'), actual=++job;ocupado=true;leer.disabled=true;boton.disabled=true;campo.disabled=true;girar.disabled=true;valor.disabled=true;guardar.disabled=true;valor.value='';msg.textContent='Preparando lectura de la zona…';let worker;
    try{const motor=await cargarMotor();worker=await motor.createWorker('spa',1,{workerPath:local('/ocr-assets/tesseract/worker.min.js'),corePath:local('/ocr-assets/core'),langPath:local('/ocr-assets/spa'),workerBlobURL:false,cacheMethod:'none',logger:m=>{if(actual===job&&m.status==='recognizing text')msg.textContent='Leyendo zona… '+Math.round(m.progress*100)+'%';}});
      if(actual!==job)return;
      // Ampliación con margen blanco: PSM 7 para una sola línea. La lista blanca
      // se usa únicamente en un recorte identificado por el usuario como DNI.
      const escala=Math.min(4,Math.max(1,150/mini.height),1800/mini.width,1000/mini.height);
      const c=document.createElement('canvas');c.width=Math.ceil(mini.width*escala)+40;c.height=Math.ceil(mini.height*escala)+40;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.imageSmoothingQuality='high';ctx.drawImage(mini,20,20,c.width-40,c.height-40);
      await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:numerico?'0123456789':''});
      const a=await worker.recognize(c);if(actual!==job)return;
      const contraste=mejorarContraste(c);await worker.setParameters({tessedit_pageseg_mode:numerico?'8':'7'});const b=await worker.recognize(contraste);if(actual!==job)return;
      const resultado=resolverLecturaZona([a.data.text,b.data.text],numerico);valor.value=resultado.valor;valor.disabled=false;guardar.disabled=false;
      msg.textContent=resultado.conflicto?'Las lecturas no coinciden: '+resultado.opciones.join(' / ')+'. Escribe el valor correcto al comparar con la foto.':resultado.valor?'Comprueba el resultado con la foto antes de aplicarlo.':'No se pudo reconocer el campo. Puedes escribirlo aquí sin volver a imprimir.';
    }catch{if(actual===job){msg.textContent='No se pudo leer la zona. Puedes escribir el dato manualmente.';valor.disabled=false;guardar.disabled=false;}}
    finally{try{if(worker)await worker.terminate();}finally{ocupado=false;boton.disabled=false;campo.disabled=false;girar.disabled=false;leer.disabled=!rect;}}
  };
  guardar.onclick=()=>{if(ocupado||formulario.hidden||referencia.hidden||valor.disabled)return;const id=campo.value,el=document.getElementById(id),v=valor.value.trim();if(!v||(id.endsWith('_dni')&&!/^\d{8}$/.test(v))||(el.maxLength>0&&v.length>el.maxLength)){msg.textContent='Comprueba el valor: el DNI debe tener exactamente ocho dígitos y el texto no puede estar vacío ni superar el límite del campo.';return;}if(el.value!==v){if(firma.hayFirma()&&!window.confirm('Se borrará la firma actual para firmar los datos corregidos. ¿Continuar?'))return;if(firma.hayFirma())firma.limpiar();el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));if(padre)document.getElementById('consentimiento_cotejo').checked=false;}msg.textContent='Campo aplicado. Revisa el formulario antes de firmarlo.';};
  aplicar.onclick=()=>{
    if(formulario.hidden)return;
    const seleccion=[...lista.querySelectorAll('input:checked')].map(x=>x.dataset.campo).filter(id=>propuestas[id]&&document.getElementById(id).value!==propuestas[id]);
    if(!seleccion.length){aviso.textContent='No hay cambios seleccionados.';return;}
    if(firma.hayFirma()&&!window.confirm('Se borrará la firma actual para que puedas firmar los datos revisados. ¿Continuar?'))return;
    if(firma.hayFirma())firma.limpiar();
    for(const id of seleccion){const el=document.getElementById(id);el.value=propuestas[id];el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}
    if(padre)document.getElementById('consentimiento_cotejo').checked=false;
    aviso.textContent='Campos completados. Corrige lo necesario y confirma la autorización y la firma manualmente.';formulario.scrollIntoView({behavior:'smooth',block:'start'});
  };
}
