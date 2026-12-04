const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const usuarioModel = require('../models/usuarioModel');

// Se compara contra este hash cuando el correo no existe, para que
// la respuesta tarde lo mismo y no se pueda adivinar quien tiene cuenta.
const HASH_FALSO = bcrypt.hashSync('contraseña-falsa', 10);

const OPCIONES_COOKIE = {
  httpOnly: true,                                   // el JavaScript del navegador no puede leerla
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production'     // solo por HTTPS en produccion
};

async function login(req, res) {
  try {
    const correo = String(req.body.correo || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!correo || !password) {
      return res.status(400).json({ error: 'Escribe tu correo y tu contraseña' });
    }

    const usuario = await usuarioModel.buscarPorCorreo(correo);
    const coincide = await bcrypt.compare(password, usuario ? usuario.password_hash : HASH_FALSO);
    if (!usuario || !coincide) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
    }

    const datos = { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol };
    const token = jwt.sign(datos, process.env.JWT_SECRET, { expiresIn: '8h' });
    res.cookie('token', token, { ...OPCIONES_COOKIE, maxAge: 8 * 60 * 60 * 1000 });
    res.json(datos);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: 'No se pudo iniciar sesión' });
  }
}

function logout(req, res) {
  res.clearCookie('token', OPCIONES_COOKIE);
  res.json({ ok: true });
}

function yo(req, res) {
  res.json({ id: req.usuario.id, nombre: req.usuario.nombre, rol: req.usuario.rol });
}

module.exports = { login, logout, yo };
