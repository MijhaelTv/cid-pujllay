const form=document.getElementById('datos'),error=document.getElementById('error');
form.addEventListener('submit',e=>{e.preventDefault();document.querySelector('[data-iniciar]').click();});
async function cargarReferencias(){
  const {referencias}=await api('/api/rostros');
  const cuerpo=document.getElementById('referencias');cuerpo.replaceChildren();
  document.getElementById('vacio').hidden=referencias.length>0;
  for(const r of referencias){
    const tr=document.createElement('tr'),accion=document.createElement('td'),b=document.createElement('button');
    b.type='button';b.className='btn';b.textContent='Retirar';
    b.onclick=async()=>{
      if(!confirm('¿Retirar esta referencia facial? No se podrá usar en nuevos permisos.'))return;
      try{await api('/api/rostros/'+r.id,{method:'DELETE'});await cargarReferencias();}
      catch(e){error.textContent=e.message;}
    };
    accion.append(b);tr.append(celda(r.id),celda(r.nombre),celda(new Date(r.registrado_en).toLocaleString('es-PE')),accion);cuerpo.append(tr);
  }
}
crearCamara({contenedor:document.getElementById('camara-rostro'),iniciarUrl:'/api/rostros/iniciar',capturaUrl:'/api/rostros/captura',
  datos:()=>{if(!form.reportValidity())throw Error('Escribe el nombre completo.');return {nombre:document.getElementById('nombre').value};},
  alCompletar:async()=>{form.reset();await cargarReferencias();document.getElementById('camara-rostro').querySelector('[role=status]').textContent='Referencia registrada correctamente.';}});
(async()=>{try{await cargarReferencias();document.getElementById('contenido').hidden=false;barraNav('rostros');}catch(e){error.textContent=e.message;}})();
