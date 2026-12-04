const modelo=require('../models/colegioModel');
const ejecutar=(fn)=>(req,res)=>Promise.resolve().then(()=>fn(req.params.id)).then(rows=>res.json(rows)).catch(e=>{console.error('Colegios:',e);res.status(500).json({error:'No se pudo consultar la información de colegios'});});
const idValido=(req,res,next)=>/^\d+$/.test(req.params.id)?next():res.status(400).json({error:'ID inválido'});
module.exports={idValido,listar:ejecutar(modelo.listar),grados:ejecutar(modelo.grados),estudiantes:ejecutar(modelo.estudiantes),citas:ejecutar(modelo.citas)};
