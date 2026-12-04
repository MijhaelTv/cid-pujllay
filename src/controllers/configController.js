const turnoModel = require('../models/turnoModel');
const bloqueoModel = require('../models/bloqueoModel');
const configModel = require('../models/configModel');
const { ErrorNegocio } = require('../config/errores');
const { responderError } = require('../utils/respuestas');
const { limpiar, fechaValida, horaValida, normalizarCelular, idValido } = require('../utils/validar');

// ---------- Turnos ----------
function leerTurno(body) {
  const nombre = limpiar(body.nombre);
  const horaInicio = limpiar(body.hora_inicio);
  const horaFin = limpiar(body.hora_fin);
  const cupo = Number(body.cupo);
  if (!nombre || nombre.length > 60) throw new ErrorNegocio('Escribe el nombre del turno (máximo 60 caracteres)');
  if (!horaValida(horaInicio) || !horaValida(horaFin)) throw new ErrorNegocio('Las horas no son válidas');
  if (horaFin <= horaInicio) throw new ErrorNegocio('La hora de fin debe ser mayor que la de inicio');
  if (!Number.isInteger(cupo) || cupo < 1 || cupo > 20) throw new ErrorNegocio('El cupo debe estar entre 1 y 20');
  return { nombre, horaInicio, horaFin, cupo };
}

async function listarTurnos(req, res) {
  try { res.json(await turnoModel.listar()); }
  catch (error) { responderError(res, error, 'No se pudieron obtener los turnos'); }
}

async function crearTurno(req, res) {
  try { res.status(201).json(await turnoModel.crear(leerTurno(req.body))); }
  catch (error) { responderError(res, error, 'No se pudo crear el turno'); }
}

async function actualizarTurno(req, res) {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    const datos = { ...leerTurno(req.body), activo: req.body.activo !== false };
    const turno = await turnoModel.actualizar(Number(req.params.id), datos);
    if (!turno) throw new ErrorNegocio('El turno no existe', 404);
    res.json(turno);
  } catch (error) { responderError(res, error, 'No se pudo actualizar el turno'); }
}

async function eliminarTurno(req, res) {
  try {
    if (!idValido(req.params.id)) throw new ErrorNegocio('Identificador inválido');
    if (!(await turnoModel.eliminar(Number(req.params.id)))) throw new ErrorNegocio('El turno no existe', 404);
    res.json({ ok: true });
  } catch (error) { responderError(res, error, 'No se pudo eliminar el turno'); }
}

// ---------- Dias bloqueados ----------
async function listarBloqueos(req, res) {
  try { res.json(await bloqueoModel.listar()); }
  catch (error) { responderError(res, error, 'No se pudieron obtener los días bloqueados'); }
}

async function crearBloqueo(req, res) {
  try {
    const fecha = limpiar(req.body.fecha);
    const motivo = limpiar(req.body.motivo) || null;
    if (!fechaValida(fecha)) throw new ErrorNegocio('Escribe una fecha válida');
    if (motivo && motivo.length > 100) throw new ErrorNegocio('El motivo es muy largo (máximo 100)');
    await bloqueoModel.crear(fecha, motivo);
    res.status(201).json({ fecha, motivo });
  } catch (error) { responderError(res, error, 'No se pudo bloquear el día'); }
}

async function eliminarBloqueo(req, res) {
  try {
    const fecha = limpiar(req.params.fecha);
    if (!fechaValida(fecha)) throw new ErrorNegocio('Fecha inválida');
    if (!(await bloqueoModel.eliminar(fecha))) throw new ErrorNegocio('Ese día no estaba bloqueado', 404);
    res.json({ ok: true });
  } catch (error) { responderError(res, error, 'No se pudo desbloquear el día'); }
}

// ---------- WhatsApp de la encargada ----------
async function verWhatsapp(req, res) {
  try { res.json({ numero: await configModel.obtener('whatsapp_encargada') }); }
  catch (error) { responderError(res, error, 'No se pudo obtener el número'); }
}

async function guardarWhatsapp(req, res) {
  try {
    const texto = limpiar(req.body.numero);
    let numero = '';
    if (texto) {
      numero = normalizarCelular(texto);
      if (!numero) throw new ErrorNegocio('El número no es válido (9 dígitos que empiezan con 9)');
    }
    await configModel.guardar('whatsapp_encargada', numero);
    res.json({ numero });
  } catch (error) { responderError(res, error, 'No se pudo guardar el número'); }
}

module.exports = {
  listarTurnos, crearTurno, actualizarTurno, eliminarTurno,
  listarBloqueos, crearBloqueo, eliminarBloqueo, verWhatsapp, guardarWhatsapp
};
