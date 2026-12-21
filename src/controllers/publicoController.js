const { validarOriginal } = require('../utils/original-permiso');
const { cotejarDatos } = require('../utils/decolecta');
const { cotejarReferencia } = require('../utils/cotejoFirma');
const firmaModel = require('../models/firmaModel');
const citaModel = require('../models/citaModel');
const registroModel = require('../models/registroModel');
const nivelModel = require('../models/nivelModel');
const configModel = require('../models/configModel');
const { ErrorNegocio } = require('../config/errores');
const { responderError } = require('../utils/respuestas');
const { limpiar, fechaValida, esDiaHabil, normalizarCelular, idValido } = require('../utils/validar');

// Controlador de las paginas PUBLICAS (sin login): se entra solo con el enlace secreto o para reservar

const FIRMA_PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const firmaValida = (f) => typeof f === 'string' && f.length > 500 && f.length < 250000 && FIRMA_PNG.test(f);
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

async function permisoEnviar(req, res) {
  try {
    const cita = await cargar(req, 'permiso', { envio: true });
    const estudiante = limpiar(req.body.estudiante_nombre);
    const apoderado = limpiar(req.body.apoderado_nombre);
    if (!estudiante || estudiante.length > 100) throw new ErrorNegocio('Escribe el nombre del estudiante');
    if (!apoderado || apoderado.length > 100) throw new ErrorNegocio('Escribe tu nombre');
    if (!firmaValida(req.body.firma)) throw new ErrorNegocio('Falta la firma');
    const dniValido = v => typeof v === 'string' && /^\d{8}$/.test(v);
    const dniApoderado = String(req.body.apoderado_dni || '').trim();
    const dniEstudiante = String(req.body.estudiante_dni || '').trim();
    const domicilio = limpiar(req.body.apoderado_domicilio);
    const parentesco = limpiar(req.body.parentesco);
    if (!dniValido(dniApoderado) || !dniValido(dniEstudiante)) throw new ErrorNegocio('Los DNI deben tener 8 dígitos');
    if (!domicilio || domicilio.length > 250) throw new ErrorNegocio('Escribe un domicilio válido');
    if (!['padre','madre','apoderado'].includes(parentesco)) throw new ErrorNegocio('Selecciona el parentesco');
    if (typeof req.body.autoriza !== 'boolean') throw new ErrorNegocio('Marca AUTORIZO o NO AUTORIZO');
    if (req.body.consentimiento_cotejo !== true) throw new ErrorNegocio('Confirma el consentimiento para cotejar tus datos');
    if (req.body.consentimiento_firma !== true) throw new ErrorNegocio('Confirma el consentimiento para comparar tu firma con la referencia registrada');
    const original = validarOriginal(req.body.original);
    let cotejo;
    try { cotejo = await cotejarDatos(dniApoderado, apoderado); }
    catch (error) {
      // No registrar DNI, nombres, credenciales, URL ni respuesta del proveedor.
      console.warn('[COTEJO]', error.codigoCotejo || 'ERROR_INTERNO');
      return res.status(503).json({error:'No se pudo verificar la identidad. Inténtalo más tarde.', codigo:'COTEJO_NO_DISPONIBLE'});
    }
    if (!cotejo.coincide) return res.status(422).json({error:'El DNI y los nombres del responsable no coinciden. Revisa ambos campos.',codigo:'COTEJO_NO_COINCIDE'});
    // Buscar por las alternativas de nombre verificadas por Decolecta, nunca por DNI.
    let verificacionFirma;
    try {
      const resultado = await cotejarReferencia(cotejo, req.body.firma, firmaModel.buscarPorNombres);
      if (!resultado.ok) return res.status(422).json({error:resultado.error,codigo:resultado.codigo});
      verificacionFirma = resultado.verificacion;
    } catch (error) {
      console.warn('[COTEJO_FIRMA]',error.code || 'ERROR_INTERNO');
      return res.status(503).json({error:'No se pudo realizar la comparación de firma. Inténtalo más tarde.',codigo:'FIRMA_COTEJO_NO_DISPONIBLE'});
    }
    await registroModel.crearPermisoApoderado({ citaId: cita.id, estudiante, apoderado, firma: req.body.firma,
      dniApoderado, dniEstudiante, domicilio, parentesco, autoriza: req.body.autoriza, original, verificacionFirma });
    res.status(201).json({ ok: true });
  } catch (error) {
    responderError(res, error, 'Ocurrió un error. Inténtalo de nuevo.',
      { 23505: [409, 'Ya existe un permiso firmado para este estudiante en esta visita'] });
  }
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

async function directorEnviar(req, res) {
  try {
    const cita = await cargar(req, 'director', { envio: true });
    const nombre = limpiar(req.body.director_nombre);
    if (!nombre || nombre.length > 100) throw new ErrorNegocio('Escribe el nombre del director o directora');
    if (!firmaValida(req.body.firma)) throw new ErrorNegocio('Falta la firma');
    const dni = String(req.body.director_dni || '').trim();
    if (!/^\d{8}$/.test(dni)) throw new ErrorNegocio('El DNI del director debe tener 8 dígitos');
    const original = validarOriginal(req.body.original);
    await registroModel.guardarDirector(cita.id, nombre, req.body.firma, dni, original);
    res.json({ ok: true });
  } catch (error) { responderError(res, error, 'Ocurrió un error. Inténtalo de nuevo.'); }
}

module.exports = {
  disponibilidad, reservar, consultarSolicitud, colegios, docenteVer, docenteEnviar,
  permisoVer, permisoEnviar, directorVer, directorEnviar
};
