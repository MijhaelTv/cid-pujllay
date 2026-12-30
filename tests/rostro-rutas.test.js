const {test}=require('node:test');
const assert=require('node:assert/strict');
const ia=require('../src/utils/rostroIA');
const referencia=require('../src/models/rostroModel');
const citas=require('../src/models/citaModel');
const registro=require('../src/models/registroModel');
const decolecta=require('../src/utils/decolecta');
const vector=Array(128).fill(0);vector[0]=1;
const token='a'.repeat(48),token2='b'.repeat(48);
const espera=ms=>new Promise(r=>setTimeout(r,ms));
test('HTTP: requiere reto vinculado, comprueba parpadeo, impide cambios y reutilización (adaptadores simulados)',async()=>{
 let guardados=0,contador=0,cotejos=0;
 process.env.JWT_SECRET="secreto-de-prueba-no-produccion";
 citas.porToken=async()=>({id:1,requiere_autorizacion:true,estado:'aprobada',vigente:true});
 decolecta.cotejarDatos=async()=>{cotejos++;return {coincide:true};};
 referencia.obtener=async(nombre)=>{assert.equal(typeof nombre,"string");assert.ok(!/^\d{8}$/.test(nombre));return nombre==="Adulto Prueba"?{id:"1",vector}:null;};
 registro.crearPermisoApoderado=async(d)=>{guardados++;assert.equal(d.rostro.id,'1');assert.ok(d.rostro.parpadeos>0);assert.equal(d.firma,undefined);};
 ia.analizar=async()=>({ojos:contador++%2===0?[.26,.26]:[.10,.10],vector});
 const app=require('../src/app');
 const srv=app.listen(0,'127.0.0.1');
 await new Promise(r=>srv.once('listening',r));
 const base='http://127.0.0.1:'+srv.address().port;
 const path='/api/publico/permiso/'+token;
 const d={apoderado_nombre:'Adulto Prueba',apoderado_dni:'12345678',estudiante_nombre:'Estudiante Prueba',estudiante_dni:'87654321',apoderado_domicilio:'Domicilio de prueba',parentesco:'padre',autoriza:true,consentimiento_cotejo:true};
 async function post(url,data,cookie){const r=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(data)});return {status:r.status,body:await r.json()};}
 try{
  assert.equal((await fetch(base+'/api/rostros')).status,401);
  assert.equal((await post(path,d)).status,422);
  const inicio=await post(path+'/rostro/iniciar',d);assert.equal(inicio.status,200);
  const reto=inicio.body.reto;
  assert.equal((await post('/api/publico/permiso/'+token2+'/rostro/captura',{reto,captura:'otra'})).status,422);
  let r;
  for(let i=0;i<8;i++){if(i)await espera(320);r=await post(path+'/rostro/captura',{reto,captura:'fotograma-mock-'+i});assert.equal(r.status,200);if(r.body.paso==='listo')break;}
  assert.equal(r.body.paso,'listo');
  assert.equal((await post(path,{...d,autoriza:false,reto})).status,422);
  assert.equal((await post(path,{...d,reto})).status,201);
  assert.equal((await post(path,{...d,reto})).status,422);
  assert.equal(guardados,1);
  assert.equal(cotejos,1);
  // Director: DNI sigue siendo dato del formulario, no la clave de referencia.
  const dir='/api/publico/director/'+token;
  const director={director_nombre:'Adulto Prueba',director_dni:'12345678'};
  assert.equal((await post(dir+'/rostro/iniciar',director)).status,200);
  assert.equal(cotejos,1);
  assert.equal((await post(dir+'/rostro/iniciar',{...director,director_nombre:'Sin Referencia'})).status,422);
  // La encargada da de alta con solo un nombre, sin DNI ni casillas faciales.
  const jwt=require('jsonwebtoken');
  const cookie='token='+jwt.sign({id:1,rol:'encargada'},process.env.JWT_SECRET);
  assert.equal((await post('/api/rostros/iniciar',{nombre:'Adulto Prueba'},cookie)).status,409);
  assert.equal((await post('/api/rostros/iniciar',{nombre:'Nueva Referencia'})).status,401);
  const alta=await post('/api/rostros/iniciar',{nombre:'Nueva Referencia'},cookie);
  assert.equal(alta.status,200);
  referencia.registrar=async datos=>{assert.equal(datos.nombre,'Nueva Referencia');assert.equal(datos.dni,undefined);assert.equal(datos.usuario,1);guardados++;};
  contador=0;
  for(let i=0;i<8;i++){if(i)await espera(320);r=await post('/api/rostros/captura',{reto:alta.body.reto,captura:'alta-mock-'+i},cookie);assert.equal(r.status,200);if(r.body.paso==='listo')break;}
  assert.equal(r.body.paso,'listo');
  assert.equal(guardados,2);
  assert.equal(cotejos,1);
 }finally{srv.close();}
});
