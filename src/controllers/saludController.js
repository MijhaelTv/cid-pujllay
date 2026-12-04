const saludModel = require('../models/saludModel');

// Controlador: recibe la petición, usa el modelo y responde
async function verificar(req, res) {
  try {
    const hora = await saludModel.horaDeLaBase();
    res.json({ servidor: 'ok', baseDeDatos: 'ok', hora });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ servidor: 'ok', baseDeDatos: 'error', detalle: error.message });
  }
}

module.exports = { verificar };
