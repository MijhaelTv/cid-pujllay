const limpiar = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim();

// "2026-02-31" no es una fecha real: se comprueba que al reconstruirla salga igual
function fechaValida(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [a, m, d] = texto.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

const horaValida = (texto) => /^([01]\d|2[0-3]):[0-5]\d$/.test(texto);

// Lunes a viernes
function esDiaHabil(texto) {
  const [a, m, d] = texto.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return dia >= 1 && dia <= 5;
}

// Acepta "987 654 321", "+51 987654321", "51987654321". Devuelve "51987654321" o null.
function normalizarCelular(texto) {
  const digitos = String(texto ?? '').replace(/\D/g, '');
  if (/^9\d{8}$/.test(digitos)) return '51' + digitos;
  if (/^519\d{8}$/.test(digitos)) return digitos;
  return null;
}

const idValido = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;

module.exports = { limpiar, fechaValida, horaValida, esDiaHabil, normalizarCelular, idValido };
