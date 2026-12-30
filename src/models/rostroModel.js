const crypto=require('node:crypto');
const pool=require('../config/db');
const {VERSION}=require('../utils/rostroIA');
function clave(proposito){
  const k=process.env.ROSTRO_CLAVE||'';
  if(!/^[a-fA-F0-9]{64}$/.test(k))throw new Error('ROSTRO_CLAVE no configurada');
  return crypto.createHmac('sha256',Buffer.from(k,'hex')).update('cid-rostro:'+proposito).digest();
}
// Las referencias se buscan por nombre completo, no por número de documento.
function normalizarNombre(nombre){
  return String(nombre||'').trim().toLocaleLowerCase('es')
    .normalize('NFD').replace(/n\u0303/g,'ñ').replace(/\p{M}/gu,'')
    .replace(/\s+/g,' ').normalize('NFC');
}
function contextoNombre(nombre){return 'nombre:v1:'+normalizarNombre(nombre);}
function cifrar(v,contexto){
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',clave('cifrado'),iv);
  c.setAAD(Buffer.from(contexto+':'+VERSION));
  const datos=Buffer.concat([c.update(JSON.stringify(v),'utf8'),c.final()]);
  return [iv,c.getAuthTag(),datos].map(b=>b.toString('base64')).join('.');
}
function descifrar(s,contexto){
  const [iv,tag,datos]=s.split('.').map(x=>Buffer.from(x,'base64'));
  const d=crypto.createDecipheriv('aes-256-gcm',clave('cifrado'),iv);
  d.setAAD(Buffer.from(contexto+':'+VERSION));d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(datos),d.final()]).toString('utf8'));
}
async function obtener(nombre){
  const nombreNormalizado=normalizarNombre(nombre);
  const {rows}=await pool.query('SELECT id,modelo,plantilla_cifrada FROM rostros_referencia WHERE nombre_normalizado=$1',[nombreNormalizado]);
  if(!rows[0]||rows[0].modelo!==VERSION)return null;
  return {id:rows[0].id,vector:descifrar(rows[0].plantilla_cifrada,contextoNombre(nombre))};
}
async function registrar({nombre,vector,usuario}){
  const nombreNormalizado=normalizarNombre(nombre);
  const {rows}=await pool.query('INSERT INTO rostros_referencia(nombre_normalizado,nombre,plantilla_cifrada,modelo,registrado_por) VALUES($1,$2,$3,$4,$5) RETURNING id',[nombreNormalizado,nombre,cifrar(vector,contextoNombre(nombre)),VERSION,usuario]);
  return rows[0].id;
}
async function listar(){
  return (await pool.query('SELECT id,nombre,modelo,registrado_en FROM rostros_referencia ORDER BY registrado_en DESC')).rows;
}
async function eliminar(id){return (await pool.query('DELETE FROM rostros_referencia WHERE id=$1',[id])).rowCount;}
module.exports={obtener,registrar,listar,eliminar,cifrar,descifrar,normalizarNombre,contextoNombre};
