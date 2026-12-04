// Cuadro para firmar con el dedo o el mouse
function iniciarFirma(canvas) {
  const ctx = canvas.getContext('2d');
  function limpiarFondo() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111';
  }
  limpiarFondo();

  let dibujando = false;
  let hayFirma = false;
  let importada = false;

  function punto(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * canvas.width / r.width,
      y: (e.clientY - r.top) * canvas.height / r.height
    };
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (importada) { limpiarFondo(); hayFirma = false; importada = false; }
    dibujando = true;
    const p = punto(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dibujando) return;
    const p = punto(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    hayFirma = true;
    e.preventDefault();
  });
  const terminar = () => { dibujando = false; };
  canvas.addEventListener('pointerup', terminar);
  canvas.addEventListener('pointercancel', terminar);

  return {
    limpiar() { limpiarFondo(); hayFirma = false; importada = false; canvas.dispatchEvent(new Event('firma-limpiada')); },
    importar(origen) {
      const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;
      const escala=Math.min((tmp.width-20)/origen.width,(tmp.height-12)/origen.height,2);
      const w=origen.width*escala,h=origen.height*escala;
      const destino=tmp.getContext('2d');destino.imageSmoothingEnabled=true;destino.imageSmoothingQuality='high';
      destino.drawImage(origen,(tmp.width-w)/2,(tmp.height-h)/2,w,h);
      const png=tmp.toDataURL('image/png');
      if(png.length<=500||png.length>=250000)throw Error('La imagen no cumple el tamaño requerido. Usa una foto más sencilla o dibuja tu firma.');
      limpiarFondo();ctx.drawImage(tmp,0,0);hayFirma=true;importada=true;
    },
    hayFirma() { return hayFirma; },
    imagen() { return canvas.toDataURL('image/png'); }
  };
}
