const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const { requerirLogin } = require('../middlewares/auth');

const router = Router();

// Maximo 10 intentos de login cada 15 minutos por IP (frena ataques de fuerza bruta)
const limitarLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }
});

router.post('/login', limitarLogin, authController.login);
router.post('/logout', authController.logout);
router.get('/yo', requerirLogin, authController.yo);

module.exports = router;
