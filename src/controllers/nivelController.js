const nivelModel = require('../models/nivelModel');

async function listar(req, res) {
  try {
    res.json(await nivelModel.listar());
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: 'No se pudieron obtener los niveles' });
  }
}

module.exports = { listar };
