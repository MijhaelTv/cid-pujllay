const { Router, json } = require('express');
const jsonPermiso = json({limit:'21mb'});
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/publicoController');

const router = Router();

const limitador = (max, minutos, mensaje) => rateLimit({
  windowMs: minutos * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { error: mensaje }
});
// Frena el abuso de los formularios publicos (por IP)
const limitarEnvios = limitador(120, 15, 'Demasiados envíos. Espera unos minutos e inténtalo de nuevo.');
const limitarReservas = limitador(10, 60, 'Hiciste muchas reservas seguidas. Espera un rato e inténtalo de nuevo.');

router.get('/disponibilidad', controller.disponibilidad);
router.get('/colegios', rateLimit({windowMs:60*1000,limit:30,standardHeaders:'draft-7',legacyHeaders:false}), controller.colegios);
router.post('/reservas', limitarReservas, controller.reservar);
router.post('/consultar-solicitud', limitador(8, 15, 'Demasiados intentos. Espera 15 minutos.'), controller.consultarSolicitud);

router.get('/docente/:token', controller.docenteVer);
router.post('/docente/:token', limitarEnvios, controller.docenteEnviar);

router.get('/permiso/:token', controller.permisoVer);
router.post('/permiso/:token', limitador(12, 15, 'Demasiados intentos. Espera 15 minutos.'), limitarEnvios, jsonPermiso, controller.permisoEnviar);

router.get('/director/:token', controller.directorVer);
router.post('/director/:token', limitarEnvios, jsonPermiso, controller.directorEnviar);

const limiteInicio=limitador(25,15,'Demasiados intentos de identidad. Espera 15 minutos.');
const limiteCamara=limitador(500,15,'Demasiadas capturas. Espera 15 minutos.');
for(const tipo of ['permiso','director']){
  router.post('/'+tipo+'/:token/rostro/iniciar',limiteInicio,controller.iniciarRostro(tipo));
  router.post('/'+tipo+'/:token/rostro/captura',limiteCamara,json({limit:'700kb'}),controller.capturarRostro(tipo));
}
module.exports = router;
