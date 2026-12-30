// La cámara solo se activa por acción explícita. El servidor evalúa cada fotograma.
function crearCamara({contenedor,iniciarUrl,capturaUrl,datos,alCompletar}){
  const video=contenedor.querySelector('video'), estado=contenedor.querySelector('[role=status]');
  const iniciar=contenedor.querySelector('[data-iniciar]'),cancelar=contenedor.querySelector('[data-cancelar]');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=320;
  const ctx=canvas.getContext('2d',{alpha:false});
  let stream=null,generacion=0;
  const esperar=ms=>new Promise(r=>setTimeout(r,ms));
  function detener(){
    generacion++;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;
    iniciar.disabled=false;cancelar.hidden=true;
    ctx.clearRect(0,0,320,320);
  }
  cancelar.onclick=()=>{detener();estado.textContent='Verificación cancelada.';};
  window.addEventListener('pagehide',detener);
  iniciar.onclick=async()=>{
    detener();const propia=generacion;
    iniciar.disabled=true;cancelar.hidden=false;estado.textContent='Comprobando datos de identidad…';
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error('La cámara requiere HTTPS o localhost y un navegador compatible.');
      const payload=datos();
      const r=await api(iniciarUrl,{method:'POST',body:JSON.stringify(payload)});
      if(propia!==generacion)return;
      const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480}}});
      if(propia!==generacion){s.getTracks().forEach(t=>t.stop());return;}
      stream=s;video.srcObject=s;video.hidden=false;await video.play();
      estado.textContent=r.mensaje;
      while(propia===generacion){
        if(video.readyState<2||!video.videoWidth){await esperar(250);continue;}
        const lado=Math.min(video.videoWidth,video.videoHeight);
        ctx.drawImage(video,(video.videoWidth-lado)/2,(video.videoHeight-lado)/2,lado,lado,0,0,320,320);
        const resultado=await api(capturaUrl,{method:'POST',body:JSON.stringify({reto:r.reto,captura:canvas.toDataURL('image/png')})});
        if(propia!==generacion)return;
        estado.textContent=resultado.mensaje+(resultado.objetivo&&resultado.paso!=='listo'?' ('+resultado.hechos+'/'+resultado.objetivo+')':'');
        if(resultado.paso==='listo'){
          detener();estado.textContent='Verificación completada.';
          await alCompletar(r.reto);return;
        }
        await esperar(350);
      }
    }catch(e){if(propia===generacion){detener();estado.textContent=e.name==='NotAllowedError'?'No se concedió acceso a la cámara. Permítelo y vuelve a intentar.':e.message;}}
  };
  return {detener};
}
