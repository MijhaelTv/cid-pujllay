const test=require('node:test'),assert=require('node:assert/strict');
const {referencias,variantes,imagen}=require('./fixtures/firmasSinteticas');
const {cotejarReferencia}=require('../src/utils/cotejoFirma');
const {huella,validarMuestras,importarMuestras}=require('../src/utils/importarMuestrasFirma');
const [a,b,c]=referencias;
const datos={coincide:true,nombres:['NOMBRE PRUEBA']};
const solo=async()=>[{id:9,firma:a}];
// Para probar control de selección, usamos patrones ficticios diferentes. No son biometría humana.
const multiples=async()=>[{id:9,firma:a,muestras:[{id:51,origen:'canvas',firma:b}]}];

for(const [modo,umbral] of [['tradicional',80],['ia',90]]){
  test(modo+': una muestra dibujada independiente puede ser la mejor coincidencia',async()=>{
    process.env.FIRMA_MODO=modo;process.env.FIRMA_UMBRAL='80';process.env.FIRMA_IA_UMBRAL='90';
    assert.equal((await cotejarReferencia(datos,variantes[1],solo)).codigo,'FIRMA_NO_COINCIDE');
    const r=await cotejarReferencia(datos,variantes[1],multiples);
    assert.ok(r.ok);assert.equal(r.verificacion.id,9);assert.equal(r.verificacion.muestraId,51);
    assert.equal(r.verificacion.muestraOrigen,'canvas');assert.equal(r.verificacion.muestrasEvaluadas,2);
    assert.equal(r.verificacion.umbral,umbral);assert.match(r.verificacion.version,/-multimuestra-v1$/);
    const otra=await cotejarReferencia(datos,variantes[2],multiples);
    assert.equal(otra.codigo,'FIRMA_NO_COINCIDE');assert.equal(otra.verificacion,undefined);
  });
}
test('la referencia original aún puede ganar; no confundir muestras con homónimos',async()=>{
  process.env.FIRMA_MODO='tradicional';process.env.FIRMA_UMBRAL='80';
  const r=await cotejarReferencia(datos,variantes[0],multiples);
  assert.ok(r.ok);assert.equal(r.verificacion.muestraId,null);
  assert.equal(r.verificacion.muestraOrigen,'original');
  assert.equal((await cotejarReferencia(datos,variantes[0],async()=>[{id:1,firma:a},{id:2,firma:b}])).codigo,'FIRMA_REFERENCIA_AMBIGUA');
  assert.equal((await cotejarReferencia({coincide:false,nombres:[]},a,()=>assert.fail('lectura no autorizada'))).codigo,'COTEJO_NO_COINCIDE');
});
test('rechaza grupo anómalo, firma vacía y configuración IA no válida',async()=>{
  process.env.FIRMA_MODO='tradicional';
  await assert.rejects(cotejarReferencia(datos,b,async()=>[{id:9,firma:a,muestras:Array.from({length:4},(_,i)=>({id:i+1,firma:b,origen:'canvas'}))}]),{code:'FIRMA_GRUPO_INVALIDO'});
  assert.equal((await cotejarReferencia(datos,imagen([]),multiples)).codigo,'FIRMA_INVALIDA');
  process.env.FIRMA_MODO='ia';delete process.env.FIRMA_IA_UMBRAL;
  await assert.rejects(cotejarReferencia(datos,b,multiples),{code:'FIRMA_IA_UMBRAL_NO_CONFIGURADO'});
  process.env.FIRMA_MODO='tradicional';
});

const lote={version:1,autorizadas:true,referenciaId:9,nombre:'Nombre Prueba',muestras:[b,c,variantes[1]]};
function fakeDB({ambigua=false,nom='NOMBRE PRUEBA'}={}){
  let filas=[],backup=[],next=1,queries=[];
  return {
    get filas(){return filas;},queries,
    async query(sql,args=[]){
      queries.push(sql);
      if(sql==='BEGIN'){backup=filas.map(x=>({...x}));return {rows:[]};}
      if(sql==='COMMIT')return {rows:[]};
      if(sql==='ROLLBACK'){filas=backup;return {rows:[]};}
      if(sql.startsWith('SELECT id,nombre_normalizado,firma'))return {rows:args[0]===9?[{id:9,nombre_normalizado:nom,firma:a}]:[]};
      if(sql.startsWith('SELECT id FROM firmas_referencia'))return {rows:ambigua?[{id:9},{id:10}]:[{id:9}]};
      if(sql.startsWith('SELECT id,numero,huella'))return {rows:filas.map(x=>({...x}))};
      if(sql.startsWith('INSERT INTO firmas_referencia_muestras')){const [referencia_id,numero,firma,huella]=args;const id=next++;filas.push({id,referencia_id,numero,firma,huella});return {rows:[{id}]};}
      throw Error('SQL inesperado');
    }
  };
}
test('importación privada: tres muestras vinculadas, reejecución idempotente, sin cambios de identidad',async()=>{
  const db=fakeDB();
  const primera=await importarMuestras(db,lote);
  assert.deepEqual(primera.map(r=>r.numero),[1,2,3]);
  assert.equal(db.filas.length,3);assert.ok(db.filas.every(x=>x.referencia_id===9));
  const segunda=await importarMuestras(db,lote);
  assert.ok(segunda.every(r=>r.estado==='ya registrada'));assert.equal(db.filas.length,3);
  await assert.rejects(importarMuestras(db,{...lote,muestras:[variantes[2]]}),{codigo:'LIMITE_TRES_MUESTRAS'});
  assert.equal(db.filas.length,3);assert.ok(db.queries.includes('ROLLBACK'));
});
test('bloquea nombre erróneo, referencia ambigua, falta de autorización, DNI, imagen igual o inválida',async()=>{
  assert.throws(()=>validarMuestras({...lote,autorizadas:false}),{codigo:'FORMATO_MUESTRAS_INVALIDO'});
  assert.throws(()=>validarMuestras({...lote,dni:'00000000'}),{codigo:'FORMATO_MUESTRAS_INVALIDO'});
  assert.throws(()=>validarMuestras({...lote,muestras:[b,b]}),{codigo:'MUESTRA_REPETIDA_2'});
  assert.throws(()=>validarMuestras({...lote,muestras:[imagen([])]}),{codigo:'MUESTRA_INVALIDA_1'});
  await assert.rejects(importarMuestras(fakeDB({nom:'OTRA PERSONA'}),lote),{codigo:'ID_Y_NOMBRE_NO_COINCIDEN'});
  await assert.rejects(importarMuestras(fakeDB({ambigua:true}),lote),{codigo:'NOMBRE_AMBIGUO'});
  await assert.rejects(importarMuestras(fakeDB(),{...lote,muestras:[a]}),{codigo:'MUESTRA_IGUAL_A_ORIGINAL'});
});
