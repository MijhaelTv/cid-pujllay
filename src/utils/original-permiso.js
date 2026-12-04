const { ErrorNegocio } = require('../config/errores');
const MAX = 15 * 1024 * 1024;
function validarOriginal(original) {
  if (original === undefined || original === null) return { bytes:null, tipo:null };
  const base64 = original?.base64;
  const error = () => new ErrorNegocio('El archivo original no es válido. Selecciona un JPG, PNG o PDF de hasta 15 MB.');
  if (typeof base64 !== 'string' || !base64.length || base64.length > Math.ceil(MAX/3)*4 || base64.length%4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw error();
  const bytes = Buffer.from(base64,'base64');
  if (!bytes.length || bytes.length > MAX || bytes.toString('base64') !== base64) throw error();
  const prefijo = (hex) => bytes.subarray(0,hex.length/2).equals(Buffer.from(hex,'hex'));
  const tipo = prefijo('255044462d') ? 'application/pdf' : prefijo('89504e470d0a1a0a') ? 'image/png' : prefijo('ffd8ff') ? 'image/jpeg' : null;
  if (!tipo || original.confirmado !== true) throw error();
  return {bytes,tipo};
}
function encabezadosOriginal(tipo) {
  const ext = {'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[tipo];
  if (!ext) throw new ErrorNegocio('Archivo no disponible',404);
  return {'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="permiso-original.${ext}"`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox"};
}
module.exports={validarOriginal,encabezadosOriginal,MAX};
