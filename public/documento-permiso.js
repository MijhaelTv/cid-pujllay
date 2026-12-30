function prepararDocumentoPermiso(config) {
  const archivos=prepararImportacionPermiso(),form=document.getElementById('formulario'),preview=document.getElementById('previsualizacion'),vista=document.getElementById('documento-vista'),error=document.getElementById('error'),importacion=document.getElementById('importacion-permiso'),boton=document.getElementById('enviar'),editar=document.getElementById('editar');
  prepararOCRPermiso({selector:document.getElementById('archivo-permiso'),referencia:document.getElementById('referencia-permiso'),estado:document.getElementById('estado-importacion'),formulario:form,padre:!!config.cotejo});
  let datos=null,prueba=null;
  const camara=crearCamara({contenedor:document.getElementById('camara-rostro'),iniciarUrl:config.url+'/rostro/iniciar',capturaUrl:config.url+'/rostro/captura',datos:()=>{prueba=null;boton.disabled=true;return datos;},alCompletar:id=>{prueba=id;boton.disabled=false;document.getElementById('camara-rostro').querySelector('[role=status]').textContent='Identidad y prueba de vida comprobadas. Confirma el envío.';}});
  function render(){
    const copia=document.getElementById('documento').cloneNode(true);copia.removeAttribute('id');
    const originales=[...document.getElementById('documento').querySelectorAll('input,select')];
    copia.querySelectorAll('input,select').forEach((control,i)=>{
      const origen=originales[i],texto=document.createElement('span');texto.className='valor-documento';
      texto.textContent=['radio','checkbox'].includes(origen.type)?(origen.checked?'☒':'☐'):origen.tagName==='SELECT'?(origen.selectedOptions[0]?.textContent||''):origen.value.trim();control.replaceWith(texto);
    });
    copia.querySelectorAll('.solo-edicion').forEach(n=>n.remove());vista.replaceChildren(copia);
    const nota=document.createElement('p');nota.className='nota solo-edicion';nota.textContent=archivos.adjuntara()?'Se adjuntará el archivo original sin modificar.':'Se enviará el permiso web sin archivo original.';vista.append(nota);
  }
  form.addEventListener('submit',e=>{
    e.preventDefault();error.textContent='';if(!form.reportValidity())return;
    datos=config.datos();prueba=null;boton.disabled=true;render();importacion.hidden=true;form.hidden=true;preview.hidden=false;
    document.getElementById('camara-rostro').querySelector('[role=status]').textContent='Pulsa iniciar cuando estés listo.';
    preview.scrollIntoView({behavior:'smooth',block:'start'});
  });
  editar.onclick=()=>{camara.detener();datos=null;prueba=null;preview.hidden=true;form.hidden=false;importacion.hidden=false;error.textContent='';};
  document.getElementById('descargar').onclick=()=>window.print();
  boton.onclick=async()=>{
    if(!prueba)return;boton.disabled=editar.disabled=true;error.textContent='';
    try{
      const original=await archivos.obtenerOriginal();
      await api(config.url,{method:'POST',body:JSON.stringify({...datos,reto:prueba,original})});
      prueba=null;camara.detener();vista.querySelector('.rostro-evidencia').textContent='Verificación facial y prueba de vida comprobadas; permiso registrado.';
      document.getElementById('camara-rostro').hidden=true;editar.hidden=true;boton.hidden=true;
      document.getElementById('exito').textContent=config.cotejo?'DNI, identidad facial y prueba de vida comprobados. Permiso registrado correctamente.':'Identidad facial y prueba de vida comprobadas. Permiso registrado correctamente.';
    }catch(e){prueba=null;editar.disabled=false;error.textContent=e.message+' Repite la verificación antes de enviar.';error.scrollIntoView({behavior:'smooth',block:'center'});}
  };
}
