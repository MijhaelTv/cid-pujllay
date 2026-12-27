// Una única composición final para dibujos y archivos: PNG centrado y
// escalado proporcionalmente, con las dimensiones del formulario (420 x 160).
function encuadrarFirmaCanvas(origen,ancho,alto) {
  if(!origen.width||!origen.height||ancho<=20||alto<=12)
    throw Error('La imagen de la firma es inválida.');
  const tmp=document.createElement('canvas');tmp.width=ancho;tmp.height=alto;
  const escala=Math.min((ancho-20)/origen.width,(alto-12)/origen.height);
  const w=origen.width*escala,h=origen.height*escala;
  const destino=tmp.getContext('2d');destino.imageSmoothingEnabled=true;destino.imageSmoothingQuality='high';
  destino.drawImage(origen,(ancho-w)/2,(alto-h)/2,w,h);
  const png=tmp.toDataURL('image/png');
  if(png.length<=500||png.length>=250000)
    throw Error('La imagen no cumple el tamaño requerido. Usa una firma más clara.');
  return {canvas:tmp,png};
}

// Cuadro para firmar con el dedo o el mouse. El dibujo original queda editable;
// su raster normalizado (igual que la imagen importada) se genera al previsualizar.
function iniciarFirma(canvas) {
  const ctx = canvas.getContext('2d');
  let puntero = null, ultimo = null;
  let hayFirma = false, importada = false, pngFinal = null;

  function limpiarFondo() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111';
  }
  function borrar(){
    limpiarFondo(); hayFirma=false; importada=false; pngFinal=null; puntero=null; ultimo=null;
  }
  borrar();
  function punto(e) {
    const r = canvas.getBoundingClientRect();
    // Excluir el borde CSS, si lo hay, para mantener las coordenadas del dibujo.
    const bordeX=canvas.clientLeft||0,bordeY=canvas.clientTop||0;
    return {
      x: (e.clientX - r.left-bordeX) * canvas.width / (canvas.clientWidth||r.width),
      y: (e.clientY - r.top-bordeY) * canvas.height / (canvas.clientHeight||r.height)
    };
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (puntero!==null||e.button!==0) return;
    if (importada) borrar();
    puntero=e.pointerId;ultimo=punto(e);
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (puntero!==e.pointerId) return;
    const p = punto(e);
    if(p.x!==ultimo.x||p.y!==ultimo.y){
      // Dibujar cada segmento una sola vez: no oscurecer repetidamente los anteriores.
      ctx.beginPath();ctx.moveTo(ultimo.x,ultimo.y);ctx.lineTo(p.x,p.y);ctx.stroke();
      hayFirma=true;pngFinal=null;ultimo=p;
    }
    e.preventDefault();
  });
  const terminar = (e) => { if(e.pointerId===puntero){puntero=null;ultimo=null;} };
  for(const evento of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(evento,terminar);

  return {
    limpiar() { borrar(); canvas.dispatchEvent(new Event('firma-limpiada')); },
    importar(origen) {
      // El archivo ya pasó por el recorte/limpieza elegido y su revisión.
      // Usar exactamente la misma composición que el dibujo en pantalla.
      const final=encuadrarFirmaCanvas(origen,canvas.width,canvas.height);
      borrar();ctx.drawImage(final.canvas,0,0);hayFirma=true;importada=true;pngFinal=final.png;
    },
    hayFirma() { return hayFirma; },
    imagen() {
      if(!hayFirma||puntero!==null)throw Error('Termina de dibujar tu firma antes de continuar.');
      if(!pngFinal){
        // Canvas ya es una imagen de píxeles; se usa el mismo motor automático
        // que para una imagen PNG importada, sin escribir archivos temporales.
        let recorte;
        try{recorte=recortarFirmaCanvas(canvas);}
        catch(e){throw Error('No se pudo preparar el dibujo. Realiza una firma legible dejando margen alrededor de todos los trazos.');}
        pngFinal=encuadrarFirmaCanvas(recorte,canvas.width,canvas.height).png;
      }
      return pngFinal;
    }
  };
}
