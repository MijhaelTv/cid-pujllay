// La identidad debe coincidir antes de leer cualquier firma de referencia.
// El repositorio recibe exclusivamente las alternativas de nombre verificadas.
const { FirmaInvalida } = require('./verificarFirma');
const { compararGrupoConfigurado } = require('./comparadorFirma');
async function cotejarReferencia(cotejo, firma, buscar) {
  const fallo=(codigo,error)=>({ok:false,codigo,error});
  if(!cotejo?.coincide || !cotejo.nombres?.length)
    return fallo('COTEJO_NO_COINCIDE','El DNI y los nombres no coinciden.');
  const referencias=await buscar(cotejo.nombres);
  if(!referencias.length)
    return fallo('FIRMA_SIN_REFERENCIA','No tienes una firma de referencia registrada. Contacta a la encargada.');
  if(referencias.length!==1)
    return fallo('FIRMA_REFERENCIA_AMBIGUA','No se puede identificar una única referencia con ese nombre. Contacta a la encargada.');
  try{
    const identidad=referencias[0];
    const adicionales=identidad.muestras||[];
    if(!Array.isArray(adicionales)||adicionales.length>3||adicionales.some(m=>!Number.isInteger(m.id)||m.id<1||m.origen!=='canvas')){
      const e=Error('Muestras almacenadas inválidas');e.code='FIRMA_GRUPO_INVALIDO';throw e;
    }
    const muestras=[{id:null,origen:'original',firma:identidad.firma},...adicionales];
    const resultados=await compararGrupoConfigurado(muestras.map(m=>m.firma),firma);
    // Empates: preferimos la referencia original o la muestra más antigua.
    let indice=0;
    for(let i=1;i<resultados.length;i++)if(resultados[i].puntaje>resultados[indice].puntaje)indice=i;
    const resultado=resultados[indice];
    if(!resultado.coincide)
      return fallo('FIRMA_NO_COINCIDE','La firma no alcanza la similitud requerida. Repite tu firma o contacta a la encargada.');
    return {ok:true,verificacion:{id:identidad.id,...resultado,
      version:muestras.length>1?resultado.version+'-multimuestra-v1':resultado.version,
      muestraId:muestras[indice].id,muestraOrigen:muestras[indice].origen,
      muestrasEvaluadas:muestras.length}};
  }catch(e){
    if(e instanceof FirmaInvalida) return fallo('FIRMA_INVALIDA',e.message);
    throw e;
  }
}
module.exports={cotejarReferencia};
