const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require('node:path').join(__dirname,'../public/firma.js'),'utf8');
function entorno(){
  const dibujos=[],eventos={},procesados=[];
  const ctx={clearRect(){},drawImage(...args){dibujos.push(args);},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
  let proximo=0;
  const sandbox={document:{createElement:()=>({getContext:()=>ctx,toDataURL:()=> 'data:image/png;base64,'+'A'.repeat(800)+String(++proximo)})},Event:class{constructor(type){this.type=type;}}};
  const canvas={width:420,height:160,getContext:()=>ctx,addEventListener:(n,f)=>eventos[n]=f,dispatchEvent(){},setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:420,height:160})};
  sandbox.recortarFirmaCanvas=origen=>{procesados.push(origen);return {width:60,height:30};};
  vm.runInNewContext(code,sandbox);
  const e=(x,y)=>({pointerId:1,button:0,clientX:x,clientY:y,preventDefault(){}});
  const dibujar=()=>{eventos.pointerdown(e(4,4));eventos.pointermove(e(100,50));eventos.pointerup(e(100,50));};
  return {firma:sandbox.iniciarFirma(canvas),dibujos,canvas,procesados,dibujar,eventos};
}
test('importación conserva proporción y escala directamente al lienzo definitivo',()=>{
  const {firma,dibujos}=entorno(),original={width:1200,height:600};
  firma.importar(original);assert.equal(dibujos.length,2);assert.equal(dibujos[0][0],original);
  assert.equal(dibujos[0][3],296);assert.equal(dibujos[0][4],148);assert.equal(firma.hayFirma(),true);
});
test('recorte pequeño y grande ocupan el mismo encuadre proporcional',()=>{
  const {firma,dibujos}=entorno();firma.importar({width:60,height:30});
  assert.equal(dibujos[0][3],296);assert.equal(dibujos[0][4],148);
});
test('dibujar aplica el recorte común, centra y escala sin tocar el lienzo editable',()=>{
  const {firma,dibujos,canvas,procesados,dibujar}=entorno();
  dibujar();const png=firma.imagen();
  assert.equal(procesados[0],canvas);assert.equal(dibujos.length,1);
  assert.deepEqual(dibujos[0].slice(1),[62,6,296,148]);
  assert.equal(firma.imagen(),png);assert.equal(procesados.length,1);
  dibujar();assert.notEqual(firma.imagen(),png);assert.equal(procesados.length,2);
});
test('imagen importada devuelve exactamente el PNG normalizado, sin una segunda limpieza',()=>{
  const {firma,procesados}=entorno();firma.importar({width:60,height:30});
  const primera=firma.imagen();assert.equal(firma.imagen(),primera);assert.equal(procesados.length,0);
});
test('borrar invalida el PNG previo y exige una firma nueva',()=>{
  const {firma,dibujar}=entorno();dibujar();const a=firma.imagen();firma.limpiar();
  assert.equal(firma.hayFirma(),false);assert.throws(()=>firma.imagen(),/Termina/);
  dibujar();assert.notEqual(firma.imagen(),a);
});
