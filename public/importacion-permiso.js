/* Referencia local; el original solo se adjunta al confirmar el permiso. */
function prepararImportacionPermiso() {
  const original = document.getElementById('documento');
  const blanco = document.getElementById('formato-blanco');
  const selector = document.getElementById('archivo-permiso');
  const visor = document.getElementById('visor-original');
  const referencia = document.getElementById('referencia-permiso');
  const estado = document.getElementById('estado-importacion');
  const enlace = document.getElementById('abrir-original');
  const grupo = document.getElementById("adjuntar-original-grupo");
  const confirmar = document.getElementById("adjuntar-original");
  let archivoValidado = null;
  let objetoUrl = null;
  let generacion = 0;
  const LIMITE = 15 * 1024 * 1024;

  function linea(clase) {
    const span = document.createElement('span');
    span.className = 'linea-formato-blanco ' + (clase || '');
    span.textContent = '\u00a0';
    return span;
  }
  function limpiarImpresion() {
    document.body.classList.remove('imprimir-formato-blanco');
    blanco.replaceChildren();
  }
  window.addEventListener('afterprint', limpiarImpresion);
  document.getElementById('descargar-blanco').onclick = () => {
    const copia = original.cloneNode(true);
    copia.removeAttribute('id');
    copia.querySelectorAll('.solo-edicion').forEach(n => n.remove());
    copia.querySelectorAll('input, select').forEach(control => {
      if (control.type === 'radio' || control.type === 'checkbox') {
        const casilla = document.createElement('span');
        casilla.className = 'casilla-formato-blanco';
        casilla.textContent = '\u2610';
        control.replaceWith(casilla);
      } else {
        const label = control.closest('.campo-linea');
        const clase = label?.classList.contains('corto') ? 'linea-corta' : 'linea-larga';
        (label || control).replaceWith(linea(clase));
      }
    });
    const fecha = copia.querySelector('#fecha-documento');
    if (fecha) fecha.replaceWith(linea('linea-fecha'));
    const firma = copia.querySelector('#firma');
    if (firma) {
      const espacio = document.createElement('div');
      espacio.className = 'firma-formato-blanco';
      firma.replaceWith(espacio);
    }
    copia.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    blanco.replaceChildren(copia);
    document.body.classList.add('imprimir-formato-blanco');
    try { window.print(); } finally { limpiarImpresion(); }
  };

  function quitarReferencia() {
    archivoValidado = null; confirmar.checked = false; grupo.hidden=true;
    visor.replaceChildren();
    enlace.removeAttribute('href');
    referencia.hidden = true;
    if (objetoUrl) URL.revokeObjectURL(objetoUrl);
    objetoUrl = null;
  }
  document.getElementById('quitar-original').onclick = () => {
    generacion++;
    quitarReferencia();
    selector.value = '';
    estado.textContent = 'Archivo retirado. Los campos del formulario se conservan.';
  };
  selector.addEventListener('change', async () => {
    const actual = ++generacion;
    quitarReferencia();
    const archivo = selector.files[0];
    if (!archivo) { estado.textContent = ''; return; }
    const fallo = mensaje => { if (actual !== generacion) return; quitarReferencia(); selector.value = ''; estado.textContent = mensaje; };
    if (!archivo.size || archivo.size > LIMITE) return fallo('Elige un archivo no vacío de hasta 15 MB.');
    estado.textContent = 'Comprobando archivo…';
    try {
      const b = new Uint8Array(await archivo.slice(0, 8).arrayBuffer());
      if (actual !== generacion) return;
      const jpg = b[0] === 255 && b[1] === 216 && b[2] === 255;
      const png = [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
      const pdf = [37,80,68,70,45].every((v,i)=>b[i]===v);
      if (!jpg && !png && !pdf) return fallo('Formato no compatible. Selecciona un archivo JPG, PNG o PDF válido.');
      const tipo = pdf ? 'application/pdf' : png ? 'image/png' : 'image/jpeg';
      objetoUrl = URL.createObjectURL(archivo.slice(0,archivo.size,tipo));
      enlace.href = objetoUrl;
      if (pdf) {
        const aviso = document.createElement('p');
        aviso.textContent = 'PDF seleccionado. Usa «Abrir original en otra pestaña» para consultarlo en el visor de tu dispositivo.';
        visor.append(aviso);
      } else {
        const img = document.createElement('img');
        img.alt = 'Fotografía del permiso seleccionado';
        img.onerror = () => fallo('No se pudo abrir la fotografía. Comprueba que la imagen no esté dañada.');
        img.src = objetoUrl;
        visor.append(img);
      }
      archivoValidado = archivo; grupo.hidden=false;
      referencia.hidden = false;
      estado.textContent = 'Archivo seleccionado: ' + archivo.name + '. Revisión manual disponible.';
    } catch { fallo('No se pudo leer el archivo seleccionado.'); }
  });
  const obtenerOriginal = async () => {
    if (!confirmar.checked || !archivoValidado) return null;
    const archivo = archivoValidado;
    const datos = await new Promise((resolve,reject)=>{
      const lector=new FileReader(); lector.onload=()=>resolve(String(lector.result).split(',')[1]);
      lector.onerror=()=>reject(new Error('No se pudo leer el original. Selecciónalo nuevamente.')); lector.readAsDataURL(archivo);
    });
    if (archivo !== archivoValidado || !confirmar.checked) throw new Error('La selección del original cambió. Revisa el permiso.');
    return {base64:datos,confirmado:true};
  };
  window.addEventListener('pagehide' , () => { generacion++; quitarReferencia(); selector.value = ''; estado.textContent = ''; });
  return {obtenerOriginal, adjuntara:()=>!!(confirmar.checked && archivoValidado)};
}
