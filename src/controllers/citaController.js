const citaModel = require('../models/citaModel');
const registroModel = require('../models/registroModel');
const nivelModel = require('../models/nivelModel');
const { ErrorNegocio } = require('../config/errores');
const { responderError } = require('../utils/respuestas');
const { limpiar, fechaValida, horaValida, normalizarCelular, idValido } = require('../utils/validar');

const ESTADOS = ['solicitada', 'aprobada', 'rechazada', 'cancelada'];
const ERRORES_BD = { 23503: [400, 'Un dato indicado no existe'] };

async function listar(req, res) {
  try {
    const { fecha, desde, hasta, estado } = req.query;
    for (const f of [fecha, desde, hasta]) {
      if (f !== undefined && !fechaValida(String(f))) throw new ErrorNegocio('Fecha inválida');
    }
    if (estado !== undefined && !ESTADOS.includes(estado)) throw new ErrorNegocio('Estado inválido');
    res.json(await citaModel.listar({ fecha, desde, hasta, estado }));
  } catch (error) { responderError(res, error, 'No se pudieron obtener las citas'); }
}

// Cita creada por la encargada (queda aceptada). Sirve para visitas por telefono y para superior/nocturno.
async function crear(req, res) {
  try {
    const fecha = limpiar(req.body.fecha);
    const nivelId = Number(req.body.nivel_id);
    const turnoId = req.body.turno_id ? Number(req.body.turno_id) : null;
    const horaInicio = limpiar(req.body.hora_inicio) || null;
    const horaFin = limpiar(req.body.hora_fin) || null;
    const institucion = limpiar(req.body.institucion) || null;
    const docenteNombre = limpiar(req.body.docente_nombre) || null;
    const celularTexto = limpiar(req.body.docente_celular);
    const docenteCelular = celularTexto ? normalizarCelular(celularTexto) : null;

    if (!fechaValida(fecha)) throw new ErrorNegocio('Escribe una fecha válida');
    if ((await citaModel.diasDesdeHoy(fecha)) < 0) throw new ErrorNegocio('La fecha ya pasó');
    if (!Number.isInteger(nivelId) || !(await nivelModel.obtener(nivelId))) throw new ErrorNegocio('Elige un nivel');
    if (!turnoId) {
      if (horaInicio && !horaValida(horaInicio)) throw new ErrorNegocio('La hora de inicio no es válida');
      if (horaFin && !horaValida(horaFin)) throw new ErrorNegocio('La hora de fin no es válida');
      if (horaInicio && horaFin && horaFin <= horaInicio) throw new ErrorNegocio('La hora de fin debe ser mayor que la de inicio');
    }
    if (institucion && institucion.length > 150) throw new ErrorNegocio('El nombre del colegio es muy largo');
    if (docenteNombre && docenteNombre.length > 100) throw new ErrorNegocio('El nombre del docente es muy largo');
    if (celularTexto && !docenteCelular) throw new ErrorNegocio('El celular no es válido (9 dígitos que empiezan con 9)');

    const creada = await citaModel.crear({
      fecha, turnoId, horaInicio, horaFin, nivelId, docenteNombre, docenteCelular, institucion, origen: 'encargada'
    });
    res.status(201).json({ id: creada.id });
  } catch (error) { responderError(res, error, 'No se pudo crear la cita', ERRORES_BD); }
}

async function detalle(req, res) {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    const datos = await citaModel.obtener(Number(req.params.id));
    if (!datos) throw new ErrorNegocio('La cita no existe', 404);

    const { cita, docente, director, asistentes, permisos } = datos;
    const base = `${req.protocol}://${req.get('host')}`;
    const enlaces = cita.requiere_autorizacion && cita.estado === 'aprobada' ? {
      docente: `${base}/docente/${cita.token_docente}`,
      permiso: `${base}/permiso/${cita.token_permiso}`,
      director: `${base}/director/${cita.token_director}`
    } : null;
    delete cita.token_docente; delete cita.token_permiso; delete cita.token_director;

    const faltantes = docente && cita.requiere_autorizacion ? Math.max(0, docente.cantidad_estudiantes - asistentes.length) : 0;
    res.json({
      cita, enlaces, docente, director, asistentes, permisos, faltantes,
      resumen: {
        declarados: docente ? docente.cantidad_estudiantes : null,
        en_lista: asistentes.length,
        con_permiso: permisos.length,
        autorizados: permisos.filter(p=>p.autoriza===true).length,
        no_autorizados: permisos.filter(p=>p.autoriza===false).length,
        pendientes: docente ? Math.max(0,docente.cantidad_estudiantes-permisos.length) : asistentes.filter(a=>!a.permiso_id).length
      }
    });
  } catch (error) { responderError(res, error, 'No se pudo obtener la cita'); }
}

const cambiarEstado = (nuevo) => async (req, res) => {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    const motivo = limpiar(req.body && req.body.motivo) || null;
    if (motivo && motivo.length > 200) throw new ErrorNegocio('El motivo es muy largo (máximo 200)');
    const resultado = await citaModel.cambiarEstado(Number(req.params.id), nuevo, motivo);
    if (!resultado) throw new ErrorNegocio('La cita no existe', 404);
    res.json(resultado);
  } catch (error) { responderError(res, error, 'No se pudo cambiar el estado de la cita'); }
};

async function reprogramar(req, res) {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    const fecha = limpiar(req.body.fecha);
    const turnoIds = Array.isArray(req.body.turno_ids) ? req.body.turno_ids.map(Number) : (req.body.turno_id ? [Number(req.body.turno_id)] : null);
    if (!fechaValida(fecha)) throw new ErrorNegocio('Escribe una fecha válida');
    if ((await citaModel.diasDesdeHoy(fecha)) < 0) throw new ErrorNegocio('La fecha ya pasó');
    if (turnoIds && (!turnoIds.length || turnoIds.length > 2 || new Set(turnoIds).size !== turnoIds.length || !turnoIds.every(idValido))) throw new ErrorNegocio('Selecciona uno o dos turnos válidos');
    const resultado = await citaModel.reprogramar(Number(req.params.id), fecha, turnoIds);
    if (!resultado) throw new ErrorNegocio('La cita no existe', 404);
    res.json(resultado);
  } catch (error) { responderError(res, error, 'No se pudo reprogramar la cita', ERRORES_BD); }
}

async function eliminar(req, res) {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    if (!(await citaModel.eliminar(Number(req.params.id)))) throw new ErrorNegocio('La cita no existe', 404);
    res.json({ ok: true });
  } catch (error) { responderError(res, error, 'No se pudo eliminar la cita'); }
}

// ---------- Lista de participantes ----------
const DUPLICADO = { 23505: [409, 'Ese estudiante ya está en la lista'], 23503: [404, 'La cita no existe'] };

function nombreParticipante(req) {
  const nombre = limpiar(req.body.nombre);
  if (!nombre || nombre.length > 100) throw new ErrorNegocio('Escribe el nombre del estudiante (máximo 100 caracteres)');
  return nombre;
}

async function agregarAsistente(req, res) {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    const nombre = nombreParticipante(req);
    res.status(201).json(await registroModel.agregarAsistente(Number(req.params.id), nombre));
  } catch (error) { responderError(res, error, 'No se pudo agregar al estudiante', DUPLICADO); }
}

async function renombrarAsistente(req, res) {
  try {
    if (!idValido(req.params.id) || !idValido(req.params.asistenteId)) throw new ErrorNegocio('Identificador inválido');
    const nombre = nombreParticipante(req);
    const actualizado = await registroModel.renombrarAsistente(Number(req.params.id), Number(req.params.asistenteId), nombre);
    if (!actualizado) throw new ErrorNegocio('El estudiante no está en la lista', 404);
    res.json(actualizado);
  } catch (error) { responderError(res, error, 'No se pudo cambiar el nombre', DUPLICADO); }
}

async function eliminarAsistente(req, res) {
  try {
    if (!idValido(req.params.id) || !idValido(req.params.asistenteId)) throw new ErrorNegocio('Identificador inválido');
    const existia = await registroModel.eliminarAsistente(Number(req.params.id), Number(req.params.asistenteId));
    if (!existia) throw new ErrorNegocio('El estudiante no está en la lista', 404);
    res.json({ ok: true });
  } catch (error) { responderError(res, error, 'No se pudo quitar al estudiante'); }
}

// ---------- Ver permisos firmados ----------
async function verPermiso(req, res) {
  try {
    if (!idValido(req.params.id) || !idValido(req.params.permisoId)) throw new ErrorNegocio('Identificador inválido');
    const permiso = await registroModel.obtenerPermisoApoderado(Number(req.params.id), Number(req.params.permisoId));
    if (!permiso) throw new ErrorNegocio('El permiso no existe', 404);
    res.json(permiso);
  } catch (error) { responderError(res, error, 'No se pudo obtener el permiso'); }
}

async function verDirector(req, res) {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    const datos = await citaModel.obtener(Number(req.params.id));
    if (!datos) throw new ErrorNegocio('La cita no existe', 404);
    const permiso = await registroModel.obtenerDirector(Number(req.params.id));
    if (!permiso) throw new ErrorNegocio('El director todavía no registró su permiso', 404);
    // La relación se construye a partir de permisos realmente recibidos, no de nombres inventados.
    const registros = await registroModel.listarPermisosParaDirector(Number(req.params.id));
    res.json({ ...permiso, fecha: datos.cita.fecha, institucion: datos.docente?.institucion || datos.cita.institucion,
      grado: datos.docente?.grado || '', seccion: datos.docente?.seccion || '',
      profesor: datos.docente?.docentes || '', cantidad_estudiantes: datos.docente?.cantidad_estudiantes || 0,
      estudiantes: registros });
  } catch (error) { responderError(res, error, 'No se pudo obtener el permiso'); }
}

async function descargarOriginal(req,res) {
  try {
    if (!idValido(req.params.id) || (req.params.permisoId !== undefined && !idValido(req.params.permisoId))) throw new ErrorNegocio('Identificador inválido');
    const original = await registroModel.obtenerOriginal(Number(req.params.id),req.params.permisoId === undefined ? null : Number(req.params.permisoId));
    if (!original?.original_archivo) throw new ErrorNegocio('No se adjuntó un archivo original',404);
    res.set(require('../utils/original-permiso').encabezadosOriginal(original.original_tipo));
    res.send(original.original_archivo);
  } catch (error) { responderError(res,error,'No se pudo descargar el archivo'); }
}
module.exports = { descargarOriginal,
  listar, crear, detalle,
  aprobar: cambiarEstado('aprobada'), rechazar: cambiarEstado('rechazada'), cancelar: cambiarEstado('cancelada'),
  reprogramar, eliminar, agregarAsistente, renombrarAsistente, eliminarAsistente, verPermiso, verDirector
};
