const { Router } = require('express');
const saludController = require('../controllers/saludController');
const nivelController = require('../controllers/nivelController');
const authRoutes = require('./auth');
const citaRoutes = require('./citas');
const configuracionRoutes = require('./configuracion');
const publicoRoutes = require('./publico');

const router = Router();
const colegiosRoutes = require('./colegios');

router.get('/salud', saludController.verificar);
router.get('/niveles', nivelController.listar);
router.use('/auth', authRoutes);
router.use('/rostros', require('./rostros'));
router.use('/citas', citaRoutes);
router.use('/colegios', colegiosRoutes);                  // solo la encargada
router.use('/configuracion', configuracionRoutes); // solo la encargada
router.use('/publico', publicoRoutes);             // reservas y enlaces de docentes, padres y directores

module.exports = router;
