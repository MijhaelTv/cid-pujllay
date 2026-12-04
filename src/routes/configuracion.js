const { Router } = require('express');
const controller = require('../controllers/configController');
const { requerirLogin, requerirRol } = require('../middlewares/auth');

const router = Router();
router.use(requerirLogin, requerirRol('encargada'));

router.get('/turnos', controller.listarTurnos);
router.post('/turnos', controller.crearTurno);
router.put('/turnos/:id', controller.actualizarTurno);
router.delete('/turnos/:id', controller.eliminarTurno);

router.get('/bloqueos', controller.listarBloqueos);
router.post('/bloqueos', controller.crearBloqueo);
router.delete('/bloqueos/:fecha', controller.eliminarBloqueo);

router.get('/whatsapp', controller.verWhatsapp);
router.put('/whatsapp', controller.guardarWhatsapp);

module.exports = router;
