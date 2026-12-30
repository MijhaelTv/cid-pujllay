const {test}=require('node:test');
const assert=require('node:assert/strict');
const model=require('../src/models/rostroModel');
const {VERSION}=require('../src/utils/rostroIA');
const {migrar}=require('../scripts/migrar-rostros');
test('migra referencia anterior sin pedir DNI, conserva el ID y cambia el contexto de cifrado',async()=>{
 process.env.ROSTRO_CLAVE='e'.repeat(64);
 const v=Array(128).fill(0);v[0]=1;
 const antiguo='d'.repeat(64),id='42',nombre='José Peña';
 const queries=[];let actualizada;
 const cliente={query:async(sql,params)=>{
  queries.push(sql);
  if(sql.includes('information_schema.columns'))return {rows:[{column_name:'dni_clave'},{column_name:'consentimiento_en'}]};
  if(sql.startsWith('SELECT id,nombre,dni_clave'))return {rows:[{id,nombre,dni_clave:antiguo,plantilla_cifrada:model.cifrar(v,antiguo),modelo:VERSION}]};
  if(sql.startsWith('UPDATE rostros_referencia'))actualizada=params;
  return {rows:[]};
 }};
 assert.equal(await migrar(cliente),1);
 assert.equal(actualizada[0],'jose peña');
 assert.equal(actualizada[2],id);
 assert.deepEqual(model.descifrar(actualizada[1],model.contextoNombre(nombre)),v);
 assert.throws(()=>model.descifrar(actualizada[1],antiguo));
 assert.ok(queries.includes('ALTER TABLE rostros_referencia DROP COLUMN dni_clave'));
 delete process.env.ROSTRO_CLAVE;
});
test('busca y registra por nombre normalizado, no por documento',async()=>{
 process.env.ROSTRO_CLAVE='e'.repeat(64);
 const pool=require('../src/config/db'),original=pool.query;
 const v=Array(128).fill(0);v[0]=1;
 try{
   pool.query=async(sql,params)=>{
     if(sql.startsWith('SELECT')){assert.match(sql,/WHERE nombre_normalizado=\$1/);assert.deepEqual(params,['jose peña']);return {rows:[{id:'1',modelo:VERSION,plantilla_cifrada:model.cifrar(v,model.contextoNombre('José Peña'))}]};}
     assert.match(sql,/INSERT INTO rostros_referencia\(nombre_normalizado,nombre,/);
     assert.equal(params[0],'jose peña');assert.equal(params[1],'José Peña');
     assert.deepEqual(model.descifrar(params[2],model.contextoNombre('José Peña')),v);
     return {rows:[{id:'1'}]};
   };
   assert.deepEqual(await model.obtener('  JOSE  PEÑA  '),{id:'1',vector:v});
   assert.equal(await model.registrar({nombre:'José Peña',vector:v,usuario:1}),'1');
 }finally{pool.query=original;delete process.env.ROSTRO_CLAVE;}
});
