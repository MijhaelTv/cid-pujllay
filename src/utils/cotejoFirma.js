// La identidad debe coincidir antes de leer cualquier firma de referencia.
// El repositorio recibe exclusivamente las alternativas de nombre verificadas.
const { compararFirmas, FirmaInvalida } = require('./verificarFirma');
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
    const resultado=compararFirmas(referencias[0].firma,firma);
    if(!resultado.coincide)
      return fallo('FIRMA_NO_COINCIDE','La firma no alcanza la similitud requerida. Repite tu firma o contacta a la encargada.');
    return {ok:true,verificacion:{id:referencias[0].id,...resultado}};
  }catch(e){
    if(e instanceof FirmaInvalida) return fallo('FIRMA_INVALIDA',e.message);
    throw e;
  }
}
module.exports={cotejarReferencia};
