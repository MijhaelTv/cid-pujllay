// Uso: npm run usuario:crear -- "Nombre" correo@ejemplo.com contraseña encargada
// Roles validos: encargada, profesor
const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');
const usuarioModel = require('../src/models/usuarioModel');

(async () => {
  const [nombre, correo, password, rol] = process.argv.slice(2);
  try {
    if (!nombre || !correo || !password || !rol) {
      throw new Error('Uso: npm run usuario:crear -- "Nombre" correo contraseña rol');
    }
    if (!['encargada', 'profesor'].includes(rol)) {
      throw new Error('El rol debe ser "encargada" o "profesor"');
    }
    if (password.length < 8) {
      throw new Error('La contraseña debe tener al menos 8 caracteres');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const usuario = await usuarioModel.crear({
      nombre, correo: correo.trim().toLowerCase(), passwordHash, rol
    });
    console.log('Usuario creado:', usuario);
  } catch (error) {
    if (error.code === '23505') console.error('Ya existe un usuario con ese correo.');
    else console.error('Error:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
