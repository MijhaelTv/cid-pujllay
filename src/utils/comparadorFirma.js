// El modo se selecciona explícitamente por configuración del servidor, nunca por el cliente.
const { compararFirmas,plantilla,compararPlantillas,umbral,VERSION }=require('./verificarFirma');
const { compararFirmasIA,compararGrupoIA }=require('./verificarFirmaIA');
function modoFirma(){
  const modo=(process.env.FIRMA_MODO||'tradicional').trim().toLowerCase();
  if(modo!=='tradicional'&&modo!=='ia'){
    const e=new Error('Modo de comparación inválido');e.code='FIRMA_MODO_INVALIDO';throw e;
  }
  return modo;
}
async function compararFirmaConfigurada(referencia,candidata){
  return modoFirma()==='ia'
    ? compararFirmasIA(referencia,candidata)
    : compararFirmas(referencia,candidata);
}
async function compararGrupoConfigurado(referencias,candidata){
  if(!Array.isArray(referencias)||referencias.length<1||referencias.length>4){
    const e=Error('Grupo de referencias inválido');e.code='FIRMA_GRUPO_INVALIDO';throw e;
  }
  if(modoFirma()==='ia')return compararGrupoIA(referencias,candidata);
  const entrada=plantilla(candidata),limite=umbral();
  return referencias.map(firma=>{
    const puntaje=compararPlantillas(plantilla(firma),entrada);
    return {puntaje,umbral:limite,coincide:puntaje>=limite,version:VERSION};
  });
}
module.exports={modoFirma,compararFirmaConfigurada,compararGrupoConfigurado};
