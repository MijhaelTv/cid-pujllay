const { Router } = require('express');
const controller = require('../controllers/citaController');
const { requerirLogin, requerirRol } = require('../middlewares/auth');

const router = Router();
router.use(requerirLogin, requerirRol('encargada'));

router.get('/', controller.listar);
router.post('/', controller.crear);
router.get('/:id', controller.detalle);
router.patch('/:id', controller.reprogramar);
router.delete('/:id', controller.eliminar);

router.post('/:id/aprobar', controller.aprobar);
router.post('/:id/rechazar', controller.rechazar);
router.post('/:id/cancelar', controller.cancelar);

router.post('/:id/asistentes', controller.agregarAsistente);
router.patch('/:id/asistentes/:asistenteId', controller.renombrarAsistente);
router.delete('/:id/asistentes/:asistenteId', controller.eliminarAsistente);

router.get('/:id/permisos/:permisoId', controller.verPermiso);
router.get('/:id/director', controller.verDirector);
router.get('/:id/director/original', controller.descargarOriginal);
router.get('/:id/permisos/:permisoId/original', controller.descargarOriginal);

module.exports = router;
