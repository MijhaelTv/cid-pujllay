const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const routes = require('./routes');

const app = express();
const carpetaPublica = path.join(__dirname, '..', 'public');

app.set('trust proxy', 1); // Render usa un proxy: necesario para HTTPS y para limitar por IP
const jsonPequeno = express.json({limit:'300kb'});
app.use((req,res,next)=>{
  if(req.method==='POST' && /^\/api\/publico\/(permiso|director)\/[a-f0-9]{48}\/?$/.test(req.path)) return next();
  if(req.method==='POST' && (/^\/api\/publico\/(permiso|director)\/[a-f0-9]{48}\/rostro\/captura$/.test(req.path)||req.path==='/api/rostros/captura'))return next();
  jsonPequeno(req,res,next);
});
app.use(cookieParser());

// Paginas de los enlaces secretos: no se guardan en cache ni se indexan
const paginaPrivada = (archivo) => (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Referrer-Policy','no-referrer');
  res.sendFile(path.join(carpetaPublica, archivo));
};
app.get('/docente/:token', paginaPrivada('docente.html'));
app.get('/permiso/:token', paginaPrivada('permiso.html'));
app.get('/director/:token', paginaPrivada('director.html'));

// El módulo de referencias se administra exclusivamente por importación local.
app.get(['/firmas-referencia.html','/firmas-referencia.js','/css/firmas-referencia.css','/firmas_referencia_privadas.json'], (req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.sendStatus(404);
});

app.use('/firmas_privadas', (req,res) => res.sendStatus(404));

// Solo se publican los recursos necesarios del OCR, no toda la carpeta node_modules.
const modulos = path.join(__dirname, '..', 'node_modules');
for (const [ruta, carpeta] of Object.entries({
  tesseract: 'tesseract.js/dist', core: 'tesseract.js-core',
  spa: '@tesseract.js-data/spa/4.0.0_best_int', pdf: 'pdfjs-dist/legacy/build',
  cmaps: 'pdfjs-dist/cmaps', fonts: 'pdfjs-dist/standard_fonts', wasm: 'pdfjs-dist/wasm'
})) app.use('/ocr-assets/' + ruta, express.static(path.join(modulos, carpeta), {index:false, dotfiles:'deny'}));

app.use(express.static(carpetaPublica, {
  // Las paginas con sesion no se guardan en la cache del navegador
  setHeaders: (res, archivo) => {
    if (/(panel|solicitudes|colegios|semana|dia|cita|citas|configuracion|rostros|permiso-ver)\.html$/.test(archivo)) res.setHeader('Cache-Control', 'no-store');
  }
}));

app.use('/api', (req, res, next) => {
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cache-Control', 'no-store'); // las respuestas de la API nunca se guardan
  next();
});
app.use('/api', routes);
app.use((err,req,res,next)=>{
  if(err.type==='entity.too.large') return res.status(413).json({error:'El archivo supera el tamaño permitido.'});
  if(err.type==='entity.parse.failed') return res.status(400).json({error:'El envío no se pudo leer.'});
  next(err);
});

module.exports = app;
