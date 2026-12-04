const jwt = require('jsonwebtoken');

// Exige que el usuario haya iniciado sesion (cookie con el token)
function requerirLogin(req, res, next) {
  const token = req.cookies.token;
  if (!token) return res.status(401).json({ error: 'Debes iniciar sesión' });
  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (error) {
    res.status(401).json({ error: 'Sesión inválida o vencida' });
  }
}

// Exige que el usuario tenga uno de los roles indicados
function requerirRol(...roles) {
  return (req, res, next) => {
    if (!req.usuario || !roles.includes(req.usuario.rol)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción' });
    }
    next();
  };
}

module.exports = { requerirLogin, requerirRol };
