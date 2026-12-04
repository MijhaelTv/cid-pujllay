const test=require('node:test');const assert=require('node:assert/strict');const {extraerCamposPermiso:extraer}=require('../public/ocr-campos');
const padre='Yo, Ana Ejemplo García, identificado con DNI N.º 00000000, y domiciliado en Avenida Ficticia 123, en calidad de madre del niño(a): Luis Ejemplo García con DNI N.º 11111111. De la Institución Educativa: Ejemplo';
test('extrae seis campos padre sin inferir autorización',()=>assert.deepEqual(extraer(padre,true),{apoderado:'Ana Ejemplo García',apoderado_dni:'00000000',apoderado_domicilio:'Avenida Ficticia 123',parentesco:'madre',estudiante:'Luis Ejemplo García',estudiante_dni:'11111111'}));
test('director con saltos de línea',()=>assert.deepEqual(extraer('Yo, Carmen Ejemplo Ruiz, identificado con DNI N.º\n22222222, Director(a) de la Institución Educativa Ejemplo.',false),{director:'Carmen Ejemplo Ruiz',director_dni:'22222222'}));
test('no reconstruye DNI incompleto o con letras',()=>{const r=extraer(padre.replace('00000000','00000O00').replace('11111111','1111111'),true);assert.equal(r.apoderado_dni,undefined);assert.equal(r.estudiante_dni,undefined);});
test('no rellena documento vacío',()=>assert.deepEqual(extraer('Yo, ______, identificado con DNI N.º ______, y domiciliado en ______, en calidad de ______ del niño(a): ______ con DNI N.º ______. De la Institución Educativa:',true),{}));
test('documento ajeno no da datos',()=>assert.deepEqual(extraer('Nombre: Ana Ejemplo DNI 00000000',true),{}));
test('no confunde ambos roles',()=>assert.deepEqual(extraer(padre,false),{}));
test('DNI con espacios entre dígitos, separadores y etiquetas PDF',()=>{
  const t=padre.replace('DNI N.º 00000000','D. N. I. N° __0 0 0 0 0 0 0 0__').replace('DNI N.º 11111111','DNI Nro. １１１１-１１１１');
  assert.equal(extraer(t,true).apoderado_dni,'00000000');assert.equal(extraer(t,true).estudiante_dni,'11111111');
});
test('director con números separados y variante directora',()=>assert.equal(extraer('Yo, Carmen Ejemplo Ruiz, identificada con DNI N. o 2222 2222, Directora de la Institución Educativa Ejemplo.',false).director_dni,'22222222'));
test('no acepta nueve números o letras confundidas',()=>{const r=extraer(padre.replace('00000000','000000000').replace('11111111','111I1111'),true);assert.equal(r.apoderado_dni,undefined);assert.equal(r.estudiante_dni,undefined);});
const {combinarLecturasPermiso:combinar}=require('../public/ocr-campos');
test('complementa DNI ausente sin descartar otros datos de PDF',()=>{
  const digital=padre.replace('00000000','______').replace('11111111','______');
  const ocr=padre.replace('Avenida Ficticia 123','______').replace('11111111','______');
  const r=combinar([digital,ocr],true);assert.equal(r.campos.apoderado_dni,'00000000');assert.equal(r.campos.apoderado_domicilio,'Avenida Ficticia 123');assert.equal(r.campos.estudiante_dni,undefined);
});
test('no sugiere DNI cuando las lecturas discrepan',()=>{const r=combinar([padre,padre.replace('00000000','22222222')],true);assert.equal(r.campos.apoderado_dni,undefined);assert.ok(r.conflictos.includes('apoderado_dni'));assert.equal(r.campos.estudiante_dni,'11111111');});
test('no mezcla DNI con nombres discordantes',()=>{const r=combinar([padre,padre.replace('Ana Ejemplo García','Sara Ejemplo García')],true);assert.equal(r.campos.apoderado_dni,undefined);assert.ok(r.conflictos.includes('apoderado_dni'));});
test('reconoce DNIN.9 y DNIN.* sin añadir el ordinal a los números',()=>{
  const t=padre.replace('DNI N.º 00000000','DNIN.9 00000000 —').replace('DNI N.º 11111111','DNIN.* 11111111').replace(', y domiciliado',',y domiciliado');
  assert.equal(extraer(t,true).apoderado_dni,'00000000');assert.equal(extraer(t,true).estudiante_dni,'11111111');
});
test('PDF nativo vacío más dos lecturas con ordinal mal reconocido y DNI de alumno contradictorio',()=>{
  const base=padre.replace('DNI N.º 00000000','DNIN.9 00000000 —').replace('DNI N.º 11111111','DNIN.9 11111111');
  const digital=padre.replace('Ana Ejemplo García','').replace('Luis Ejemplo García','').replace('00000000','').replace('11111111','').replace('Avenida Ficticia 123','').replace('madre','');
  const r=combinar([digital,base,base.replace('DNIN.9 00000000 —','DNIN.* 00000000').replace('11111111','11121111')],true);
  assert.equal(r.campos.apoderado_dni,'00000000');assert.equal(r.campos.estudiante_dni,undefined);assert.ok(r.conflictos.includes('estudiante_dni'));
});
test('director: ordinal OCR incorrecto y raya final',()=>assert.equal(extraer('Yo, Carmen Ejemplo Ruiz, identificado con DNIN.9 22222222 —, Director(a) de la Institución Educativa Ejemplo.',false).director_dni,'22222222'));
test('ordinal no consume el primer dígito de un DNI que empieza por 9',()=>assert.equal(extraer(padre.replace('DNI N.º 00000000','DNIN. 90000000'),true).apoderado_dni,'90000000'));
test('ordinal mal reconocido no permite DNI inválido',()=>assert.equal(extraer(padre.replace('DNI N.º 00000000','DNIN.9 000O0000'),true).apoderado_dni,undefined));
const {resolverLecturaZona:zona}=require('../public/ocr-campos');
test('recorte numérico acepta exactamente ocho dígitos separados',()=>assert.equal(zona(['0 0 0 0 0 0 0 0','00000000'],true).valor,'00000000'));
test('recorte numérico no inventa letras o dígitos',()=>assert.equal(zona(['000O0000','0000000'],true).valor,''));
test('recorte numérico contradictorio exige revisión',()=>assert.deepEqual(zona(['00000000','00000001'],true),{valor:'',conflicto:true,opciones:['00000000','00000001']}));
test('recorte de texto conserva nombres escritos y no mezcla lecturas',()=>{assert.equal(zona(['Ana Ejemplo','Ana Ejemplo'],false).valor,'Ana Ejemplo');assert.equal(zona(['Ana Ejemplo','Sara Ejemplo'],false).valor,'');});
