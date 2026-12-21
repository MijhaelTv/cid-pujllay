// Comparación exclusivamente en servidor. No se persiste la respuesta del proveedor.
const normalizar = v => String(v || '').toUpperCase().normalize('NFC').replace(/[ÁÉÍÓÚÜ]/g, c => ({Á:'A',É:'E',Í:'I',Ó:'O',Ú:'U',Ü:'U'})[c]).trim().replace(/\s+/g,' ');
function errorCotejo(codigo) {
  const error = new Error(codigo);
  error.codigoCotejo = codigo;
  return error;
}
async function cotejarDatos(dni, nombre, consultar = fetch) {
  const token = (process.env.DECOLECTA_API_TOKEN || '').trim();
  if (!token) throw errorCotejo('TOKEN_FALTANTE');
  if (!/^\d{8}$/.test(dni)) throw errorCotejo('FORMATO_ENTRADA');
  const url = new URL('https://api.decolecta.com/v1/reniec/dni');
  url.searchParams.set('numero', dni);
  let r;
  try {
    r = await consultar(url, {headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
  } catch (error) {
    throw errorCotejo(error.name === 'TimeoutError' || error.name === 'AbortError' ? 'TIEMPO_AGOTADO' : 'ERROR_CONEXION');
  }
  if (!r.ok) throw errorCotejo(Number.isInteger(r.status) ? `HTTP_${r.status}` : 'HTTP_DESCONOCIDO');
  let d;
  try { d = await r.json(); } catch (_) { throw errorCotejo('RESPUESTA_NO_JSON'); }
  if (!d || d.document_number !== dni || typeof d.first_name !== 'string' || !d.first_name.trim() || typeof d.first_last_name !== 'string' || typeof d.second_last_name !== 'string') throw errorCotejo('FORMATO_RESPUESTA');
  const nombres = d.first_name, apellidos = `${d.first_last_name} ${d.second_last_name}`;
  const alternativas = [...new Set([normalizar(`${nombres} ${apellidos}`),normalizar(`${apellidos} ${nombres}`)])];
  return {coincide: alternativas.includes(normalizar(nombre)), nombres: alternativas};
}
async function cotejar(dni, nombre, consultar = fetch) {
  return (await cotejarDatos(dni,nombre,consultar)).coincide;
}
module.exports = {cotejar,cotejarDatos,normalizar};
