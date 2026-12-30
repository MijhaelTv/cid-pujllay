const { validarOriginal } = require('../utils/original-permiso');
const { cotejarDatos } = require('../utils/decolecta');
const reto = require('../utils/retoFacial');
const rostroModel = require('../models/rostroModel');
const citaModel = require('../models/citaModel');
const registroModel = require('../models/registroModel');
const nivelModel = require('../models/nivelModel');
const configModel = require('../models/configModel');
const { ErrorNegocio } = require('../config/errores');
const { responderError } = require('../utils/respuestas');
const { limpiar, fechaValida, esDiaHabil, normalizarCelular, idValido } = require('../utils/validar');

// Controlador de las paginas PUBLICAS (sin login): se entra solo con el enlace secreto o para reservar

const MAX_DIAS_ANTICIPACION = 120;

// ---------- Reservar ----------
async function disponibilidad(req, res) {
  try {
    const fecha = limpiar(req.query.fecha);
    if (!fechaValida(fecha)) throw new ErrorNegocio('Elige una fecha válida');
    if (!esDiaHabil(fecha)) return res.json({ disponible: false, motivo: 'Solo se reciben visitas de lunes a viernes', turnos: [] });
    const dias = await citaModel.diasDesdeHoy(fecha);
    if (dias < 1) return res.json({ disponible: false, motivo: 'Elige una fecha a partir de mañana', turnos: [] });
    if (dias > MAX_DIAS_ANTICIPACION) return res.json({ disponible: false, motivo: 'Todavía no se reciben reservas para esa fecha', turnos: [] });
    res.json(await citaModel.disponibilidad(fecha));
  } catch (error) { responderError(res, error, 'No se pudo consultar la disponibilidad'); }
}

async function reservar(req, res) {
  try {
    const docenteNombre = limpiar(req.body.docente_nombre);
    const docenteCelular = normalizarCelular(req.body.docente_celular);
    const nivelId = Number(req.body.nivel_id);
    const turnoIds = Array.isArray(req.body.turno_ids) ? req.body.turno_ids.map(Number) : [Number(req.body.turno_id)];
    const fecha = limpiar(req.body.fecha);

    if (docenteNombre.length < 3 || docenteNombre.length > 100) throw new ErrorNegocio('Escribe tu nombre completo');
    if (!docenteCelular) throw new ErrorNegocio('Escribe un celular válido (9 dígitos que empiezan con 9)');
    const nivel = Number.isInteger(nivelId) ? await nivelModel.obtener(nivelId) : null;
    if (!nivel || !nivel.requiere_autorizacion) throw new ErrorNegocio('Elige el nivel de tus estudiantes (inicial, primaria o secundaria)');
    if (!fechaValida(fecha) || !esDiaHabil(fecha)) throw new ErrorNegocio('Elige una fecha de lunes a viernes');
    const dias = await citaModel.diasDesdeHoy(fecha);
    if (dias < 1 || dias > MAX_DIAS_ANTICIPACION) throw new ErrorNegocio('Esa fecha no está disponible para reservar');
    if (!turnoIds.length || turnoIds.length > 2 || new Set(turnoIds).size !== turnoIds.length || !turnoIds.every(idValido)) throw new ErrorNegocio('Selecciona uno o dos turnos válidos');

    const creada = await citaModel.crear({
      fecha, turnoIds, nivelId, docenteNombre, docenteCelular, origen: 'docente'
    });
    res.status(201).json({ token: creada.token_docente, codigo_consulta: creada.codigo_consulta });
  } catch (error) { responderError(res, error, 'No se pudo registrar la reserva', { 23503: [400, 'Un dato indicado no existe'] }); }
}

// Recuperación de una solicitud sin iniciar sesión. El código no da acceso a los permisos
// por sí solo: también debe coincidir el celular que se registró al reservar.
async function consultarSolicitud(req, res) {
  try {
    const codigo = String(req.body.codigo || '').trim().toUpperCase();
    const celular = normalizarCelular(req.body.celular);
    if (!/^[A-F0-9]{18}$/.test(codigo) || !celular) {
      throw new ErrorNegocio('Código o celular incorrecto', 400);
    }
    const cita = await citaModel.recuperarPorCodigo(codigo, celular);
    if (!cita) throw new ErrorNegocio('No se encontró una solicitud con esos datos', 404);
    res.json({ url: '/docente/' + cita.token_docente });
  } catch (error) { responderError(res, error, 'No se pudo consultar la solicitud'); }
}

// ---------- Resolver el enlace ----------
// Busca la cita del enlace. Si no existe (o no usa permisos) responde 404.
// En los envios (POST) tambien exige que la cita siga viva y el enlace vigente.
async function cargar(req, tipo, { envio = false } = {}) {
  const token = String(req.params.token || '');
  if (!/^[a-f0-9]{48}$/.test(token)) throw new ErrorNegocio('Enlace no válido', 404);
  const cita = await citaModel.porToken(tipo, token);
  if (!cita || !cita.requiere_autorizacion) throw new ErrorNegocio('Enlace no válido', 404);
  if (envio) {
    if (cita.estado === 'rechazada' || cita.estado === 'cancelada') {
      throw new ErrorNegocio('Esta visita fue cancelada o no fue aceptada', 410);
    }
    if (cita.estado !== 'aprobada') {
      throw new ErrorNegocio('La encargada todavía no acepta la visita. Los formularios y permisos estarán disponibles después de la aprobación.', 403);
    }
    if (!cita.vigente) throw new ErrorNegocio('Este enlace ya venció', 410);
  }
  return cita;
}

const datosPublicos = (c) => ({
  fecha: c.fecha, hora_inicio: c.hora_inicio, hora_fin: c.hora_fin, estado: c.estado,
  institucion: c.institucion, vigente: c.vigente
});

async function colegios(req,res) {
  try { res.json({ colegios: await registroModel.listarColegios(limpiar(req.query.q).slice(0,100)) }); }
  catch(e) { responderError(res,e,'No se pudo consultar los colegios'); }
}

// ---------- Docente ("Mi visita") ----------
async function docenteVer(req, res) {
  try {
    const cita = await cargar(req, 'docente');
    const base = `${req.protocol}://${req.get('host')}`;
    const aprobada = cita.estado === 'aprobada';
    res.json({
      cita: { ...datosPublicos(cita), docente_nombre: cita.docente_nombre, nivel: cita.nivel },
      // Antes de la aprobación no se expone el formulario ni los enlaces de terceros.
      formulario: aprobada ? await registroModel.obtenerFormulario(cita.id) : null,
      enlaces: aprobada ? {
        docente: `${base}/docente/${cita.token_docente}`,
        permiso: `${base}/permiso/${cita.token_permiso}`,
        director: `${base}/director/${cita.token_director}`
      } : null,
      whatsapp_encargada: (await configModel.obtener('whatsapp_encargada')) || null
    });
  } catch (error) { responderError(res, error, 'Ocurrió un error. Inténtalo de nuevo.'); }
}

async function docenteEnviar(req, res) {
  try {
    const cita = await cargar(req, 'docente', { envio: true });
    const d = {
      institucion: limpiar(req.body.institucion),
      colegio_id: req.body.colegio_id ? Number(req.body.colegio_id) : null,
      grado: limpiar(req.body.grado),
      seccion: limpiar(req.body.seccion),
      cantidad: Number(req.body.cantidad_estudiantes),
      docentes: limpiar(req.body.docentes)
    };
    if (d.colegio_id && (!Number.isSafeInteger(d.colegio_id) || d.colegio_id < 1)) throw new ErrorNegocio('Colegio inválido');
    if (!d.colegio_id) throw new ErrorNegocio('Selecciona un colegio del listado UGEL');
    if (!d.grado || d.grado.length > 40) throw new ErrorNegocio('Escribe el grado');
    if (!d.seccion || d.seccion.length > 20) throw new ErrorNegocio('Escribe la sección');
    if (!Number.isInteger(d.cantidad) || d.cantidad < 1 || d.cantidad > 500) {
      throw new ErrorNegocio('Indica cuántos estudiantes vendrán (entre 1 y 500)');
    }
    if (!d.docentes || d.docentes.length > 200) throw new ErrorNegocio('Escribe el nombre de los docentes que acompañan');
    await registroModel.guardarFormulario(cita.id, d);
    res.json({ ok: true });
  } catch (error) { responderError(res, error, 'Ocurrió un error. Inténtalo de nuevo.'); }
}

// ---------- Apoderados ----------
async function permisoVer(req, res) {
  try { res.json({ cita: datosPublicos(await cargar(req, 'permiso', { envio: true })) }); }
  catch (error) { responderError(res, error, 'Ocurrió un error. Inténtalo de nuevo.'); }
}

function datosFaciales(body,tipo) {
  const nombre=limpiar(body[tipo==='permiso'?'apoderado_nombre':'director_nombre']);
  const dni=String(body[tipo==='permiso'?'apoderado_dni':'director_dni']||'').trim();
  if(nombre.length<3||nombre.length>100||!/^\d{8}$/.test(dni))throw new ErrorNegocio('Escribe nombre completo y DNI válido del responsable.');
  if(tipo==='permiso'&&body.consentimiento_cotejo!==true)throw new ErrorNegocio('Confirma la consulta de DNI y nombres con Decolecta.');
  const d={nombre,dni};
  if(tipo==='permiso'){
    Object.assign(d,{estudiante:limpiar(body.estudiante_nombre),dniEstudiante:String(body.estudiante_dni||'').trim(),domicilio:limpiar(body.apoderado_domicilio),parentesco:limpiar(body.parentesco),autoriza:body.autoriza});
    if(!d.estudiante||d.estudiante.length>100||!/^\d{8}$/.test(d.dniEstudiante))throw new ErrorNegocio('Completa los datos del estudiante.');
    if(!d.domicilio||d.domicilio.length>250||!['padre','madre','apoderado'].includes(d.parentesco)||typeof d.autoriza!=='boolean')throw new ErrorNegocio('Completa el domicilio, parentesco y decisión.');
  }
  return d;
}
async function cotejarIdentidad(dni,nombre){
  let c;
  try{c=await cotejarDatos(dni,nombre);}
  catch{throw new ErrorNegocio('No se pudo consultar Decolecta. Inténtalo más tarde.',503);}
  if(!c.coincide)throw new ErrorNegocio('El DNI y los nombres del responsable no coinciden.',422);
}
const scopePublico=(req,tipo)=>tipo+':'+req.params.token;
const iniciarRostro=tipo=>async(req,res)=>{
  try{
    await cargar(req,tipo,{envio:true});
    const d=datosFaciales(req.body,tipo);
    if(tipo==='permiso')await cotejarIdentidad(d.dni,d.nombre);
    const referencia=await rostroModel.obtener(d.nombre);
    if(!referencia)throw new ErrorNegocio('No hay una referencia facial registrada con ese nombre completo. Contacta a la encargada.',422);
    res.json(reto.nuevo({scope:scopePublico(req,tipo),datos:d,referencia}));
  }catch(e){responderError(res,e,'No se pudo iniciar la verificación facial');}
};
const capturarRostro=tipo=>async(req,res)=>{
  try{
    // El reto ya fue emitido para una visita vigente; se vuelve a comprobar en el envío final.
    res.json(await reto.fotograma(req.body.reto,scopePublico(req,tipo),req.body.captura));
  }catch(e){responderError(res,e,'No se pudo procesar la cámara');}
};
async function permisoEnviar(req,res){
  try{
    const cita=await cargar(req,'permiso',{envio:true});
    const d=datosFaciales(req.body,'permiso');
    const original=validarOriginal(req.body.original);
    const rostro=await reto.consumir(req.body.reto,scopePublico(req,'permiso'),d,d.nombre);
    await registroModel.crearPermisoApoderado({citaId:cita.id,estudiante:d.estudiante,apoderado:d.nombre,dniApoderado:d.dni,dniEstudiante:d.dniEstudiante,domicilio:d.domicilio,parentesco:d.parentesco,autoriza:d.autoriza,original,rostro});
    res.status(201).json({ok:true});
  }catch(e){responderError(res,e,'No se pudo registrar el permiso',{23505:[409,'Ya existe un permiso para este estudiante en esta visita']});}
}

// ---------- Director ----------
async function directorVer(req, res) {
  try {
    const cita = await cargar(req, 'director', { envio: true });
    const formulario = await registroModel.obtenerFormulario(cita.id);
    res.json({ cita: datosPublicos(cita), ya_firmo: Boolean(await registroModel.obtenerDirector(cita.id)),
      formulario: formulario ? { grado: formulario.grado, seccion: formulario.seccion,
        docentes: formulario.docentes, cantidad_estudiantes: formulario.cantidad_estudiantes } : null });
  } catch (error) { responderError(res, error, 'Ocurrió un error. Inténtalo de nuevo.'); }
}

async function directorEnviar(req,res){
  try{
    const cita=await cargar(req,'director',{envio:true});
    const d=datosFaciales(req.body,'director');
    const original=validarOriginal(req.body.original);
    const rostro=await reto.consumir(req.body.reto,scopePublico(req,'director'),d,d.nombre);
    await registroModel.guardarDirector(cita.id,d.nombre,d.dni,original,rostro);
    res.json({ok:true});
  }catch(e){responderError(res,e,'No se pudo registrar el permiso');}
}
module.exports={disponibilidad,reservar,consultarSolicitud,colegios,docenteVer,docenteEnviar,
 permisoVer,permisoEnviar,directorVer,directorEnviar,iniciarRostro,capturarRostro,cotejarIdentidad};
