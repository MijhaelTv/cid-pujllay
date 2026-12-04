const test=require('node:test'); const assert=require('node:assert/strict'); const {cotejar}=require('../src/utils/decolecta');
process.env.DECOLECTA_API_TOKEN='token-simulado';
const mock=async()=>({ok:true,json:async()=>({document_number:'00000000',first_name:'ÁNA',first_last_name:'EJEMPLO',second_last_name:'PRUEBA'})});
test('coincidencia y orden',async()=>{assert.equal(await cotejar('00000000','ana ejemplo prueba',mock),true);assert.equal(await cotejar('00000000','EJEMPLO PRUEBA ANA',mock),true)});
test('no coincide',async()=>assert.equal(await cotejar('00000000','Otro Nombre',mock),false));
test('servicio caído',async()=>assert.rejects(cotejar('00000000','Ana',async()=>({ok:false}))));
test('DNI distinto en respuesta',async()=>assert.rejects(cotejar('11111111','Ana',mock)));

test('diagnostico HTTP sin datos personales',async()=>assert.rejects(cotejar('00000000','Ana',async()=>({ok:false,status:403})),{codigoCotejo:'HTTP_403'}));
test('diagnostico de red sin detalles sensibles',async()=>assert.rejects(cotejar('00000000','Ana',async()=>{throw new Error('dato reservado')}),{codigoCotejo:'ERROR_CONEXION'}));
