// La fecha de "hoy" siempre se calcula con la hora de Lima (el servidor usa UTC)
const HOY_LIMA = "(now() AT TIME ZONE 'America/Lima')::date";
module.exports = { HOY_LIMA };
