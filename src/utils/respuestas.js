const { ErrorNegocio } = require('../config/errores');

// Responde un error: los del negocio con su mensaje, los de la base con el mensaje indicado
// en "mapa" (por codigo de PostgreSQL) y el resto como falla general (sin mostrar detalles).
function responderError(res, error, mensaje, mapa = {}) {
  if (error instanceof ErrorNegocio) return res.status(error.estado).json({ error: error.message });
  if (mapa[error.code]) return res.status(mapa[error.code][0]).json({ error: mapa[error.code][1] });
  if (String(error.code).startsWith('22')) return res.status(400).json({ error: 'Dato inválido' });
  console.error(error.message);
  res.status(500).json({ error: mensaje });
}

module.exports = { responderError };
