/* Previsualización local: no envía datos al servidor hasta confirmar. */
function prepararDocumentoPermiso(config) {
  const archivos = prepararImportacionPermiso();
  const form = document.getElementById('formulario');
  const preview = document.getElementById('previsualizacion');
  const vista = document.getElementById('documento-vista');
  const error = document.getElementById('error');
  const firmaCanvas = document.getElementById('firma');
  const firma = iniciarFirma(firmaCanvas);
  prepararFirmaImagen(firma,form);
  const importacion = document.getElementById('importacion-permiso');
  prepararOCRPermiso({selector:document.getElementById('archivo-permiso'),referencia:document.getElementById('referencia-permiso'),estado:document.getElementById('estado-importacion'),formulario:form,firma,padre:!!config.cotejo});
  document.getElementById('borrar').onclick = () => firma.limpiar();
  const campos = config.cotejo ? ['apoderado','apoderado_dni'].map(id=>document.getElementById(id)) : [];
  campos.forEach(c=>c.addEventListener('input',()=>{campos.forEach(x=>{x.classList.remove('cotejo-error');x.removeAttribute('aria-invalid');});}));
  for (const evento of ['input','change']) document.getElementById('documento').addEventListener(evento, e=>{if(e.target.matches('input,select') && firma.hayFirma()) firma.limpiar();});
  let firmaPrevia=null;
  function render(pngFirma) {
    const copia = document.getElementById('documento').cloneNode(true);
    copia.removeAttribute('id');
    const originales = [...document.getElementById('documento').querySelectorAll('input,select')];
    const controles = [...copia.querySelectorAll('input,select')];
    controles.forEach((control,i) => {
      const origen = originales[i];
      const texto = document.createElement('span');
      texto.className = 'valor-documento';
      if (origen.type === 'radio' || origen.type === 'checkbox') texto.textContent = origen.checked ? '☒' : '☐';
      else texto.textContent = origen.tagName === 'SELECT' ? origen.selectedOptions[0]?.textContent || '' : origen.value.trim();
      if (campos.includes(origen)) texto.classList.add('cotejo-identidad');
      control.replaceWith(texto);
    });
    const firmaCopiada = copia.querySelector('#firma');
    if (firmaCopiada) {
      const imagen = document.createElement('img');
      imagen.src = pngFirma; imagen.alt = 'Firma manuscrita'; imagen.className = 'firma-documento';
      firmaCopiada.replaceWith(imagen);
    }
    copia.querySelectorAll('.solo-edicion').forEach(n=>n.remove());
    vista.replaceChildren(copia);
  }
  form.addEventListener('submit', e => {
    e.preventDefault(); error.textContent = '';
    if (!form.reportValidity()) return;
    if (!firma.hayFirma()) { error.textContent = 'Dibuja tu firma o adjunta tu propia firma y confirma su incorporación.'; return; }
    try { firmaPrevia=firma.imagen(); render(firmaPrevia); }
    catch(e) { firmaPrevia=null; error.textContent=e.message; return; }
    const nota = document.createElement("p"); nota.className="nota solo-edicion"; nota.textContent=archivos.adjuntara()?"Se adjuntará el original sin modificar como evidencia. El permiso web firmado es el registro confirmado.":"Se enviará el permiso web firmado sin archivo original."; vista.append(nota);
    importacion.hidden = true; form.hidden = true; preview.hidden = false;
    preview.scrollIntoView({behavior:'smooth',block:'start'});
  });
  document.getElementById('editar').onclick = () => { firmaPrevia=null; preview.hidden = true; form.hidden = false; importacion.hidden = false; };
  document.getElementById('descargar').onclick = () => window.print();
  document.getElementById('enviar').onclick = async () => {
    error.textContent = '';
    if(!firmaPrevia){error.textContent='Previsualiza el permiso con tu firma antes de enviar.';return;}
    const boton = document.getElementById('enviar'); boton.disabled = true;
    const editar=document.getElementById('editar'); editar.disabled=true;
    try {
      const original = await archivos.obtenerOriginal();
      await api(config.url, {method:'POST',body:JSON.stringify({...config.datos(), firma:firmaPrevia, original})});
      if (config.cotejo) { vista.querySelectorAll('.cotejo-identidad').forEach(x=>x.classList.add('cotejo-ok')); document.getElementById('exito').textContent = 'DNI y nombres coinciden. Similitud de firma aceptada. Permiso registrado.'; boton.textContent='Enviado'; return; }
      preview.hidden = true;
      document.getElementById('exito').textContent = 'Permiso enviado y registrado correctamente.';
    } catch(e) { error.textContent = e.message; boton.disabled = false; editar.disabled=false; if(config.cotejo && e.codigo==='COTEJO_NO_COINCIDE') { firmaPrevia=null; preview.hidden=true; form.hidden=false; importacion.hidden=false; campos.forEach(x=>{x.classList.add('cotejo-error');x.setAttribute('aria-invalid','true');}); campos[0].focus(); }
      else if(config.cotejo && ['FIRMA_NO_COINCIDE','FIRMA_INVALIDA','FIRMA_SIN_REFERENCIA','FIRMA_REFERENCIA_AMBIGUA'].includes(e.codigo)) {
        firmaPrevia=null; preview.hidden=true; form.hidden=false; importacion.hidden=false;
        error.scrollIntoView({behavior:'smooth',block:'center'});
      }
    }
  };
}
