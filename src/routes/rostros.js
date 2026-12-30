const {Router,json}=require('express');
const rateLimit=require('express-rate-limit');
const {requerirLogin,requerirRol}=require('../middlewares/auth');
const model=require('../models/rostroModel');
const reto=require('../utils/retoFacial');
const {ErrorNegocio}=require('../config/errores');
const {responderError}=require('../utils/respuestas');
const router=Router();
router.use(requerirLogin,requerirRol('encargada'));
const scope=req=>'admin:'+req.usuario.id+':'+require('node:crypto').createHash('sha256').update(req.cookies.token).digest('hex');
const limite=n=>rateLimit({windowMs:900000,max:n,standardHeaders:true,legacyHeaders:false,message:{error:'Demasiados intentos. Espera unos minutos.'}});
router.get('/',async(req,res)=>{try{res.json({referencias:await model.listar()});}catch(e){responderError(res,e,'No se pudo consultar referencias');}});
router.post('/iniciar',limite(30),async(req,res)=>{
  try{
    const nombre=String(req.body.nombre||'').trim().replace(/\s+/g,' ');
    if(nombre.length<3||nombre.length>100||model.normalizarNombre(nombre).length<3)throw new ErrorNegocio('Escribe el nombre completo.');
    if(await model.obtener(nombre))throw new ErrorNegocio('Ya existe una referencia con ese nombre completo; retírala antes de registrar otra.',409);
    res.json(reto.nuevo({scope:scope(req),datos:{nombre},registro:{nombre,usuario:req.usuario.id}}));
  }catch(e){responderError(res,e,'No se pudo iniciar el registro');}
});
router.post('/captura',limite(500),json({limit:'700kb'}),async(req,res)=>{
  try{res.json(await reto.fotograma(req.body.reto,scope(req),req.body.captura));}
  catch(e){responderError(res,e,'No se pudo registrar el rostro',{23505:[409,'Ya existe una referencia con ese nombre completo']});}
});
router.delete('/:id',limite(30),async(req,res)=>{
  try{
    if(!/^\d{1,18}$/.test(req.params.id))throw new ErrorNegocio('Referencia inválida.');
    await model.eliminar(req.params.id);res.json({ok:true});
  }catch(e){responderError(res,e,'No se pudo retirar la referencia');}
});
module.exports=router;
