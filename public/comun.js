// Funciones compartidas por las paginas del sistema

// Control de solicitudes para que las consultas automáticas no interfieran con envíos.
let cidEscrituras = 0;
let cidVersionEscrituras = 0;
async function api(url, opciones = {}) {
  const escritura = !['GET', 'HEAD'].includes(String(opciones.method || 'GET').toUpperCase());
  if (escritura) { cidEscrituras++; cidVersionEscrituras++; }
  try { return await apiInterna(url, opciones); }
  finally { if (escritura) { cidEscrituras--; cidVersionEscrituras++; } }
}

// Llama a la API; si no hay sesion, manda al login; si hay error, lanza el mensaje del servidor
async function apiInterna(url, opciones = {}) {
  const respuesta = await fetch(url, {
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    ...opciones
  });
  if (respuesta.status === 401) {
    window.location.replace('/login.html');
    throw new Error('Sin sesión');
  }
  const datos = await respuesta.json();
  if (!respuesta.ok) { const e = new Error(datos.error || 'Ocurrió un error'); e.codigo = datos.codigo; throw e; }
  return datos;
}

// Crea una celda de tabla con texto (textContent evita que un nombre pueda inyectar HTML)
function celda(texto) {
  const td = document.createElement('td');
  td.textContent = texto;
  return td;
}

// Crea un elemento con texto y clase (todo el texto va por textContent)
function el(etiqueta, texto, clase) {
  const e = document.createElement(etiqueta);
  if (texto !== undefined && texto !== null) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
}

// Si el navegador restaura la pagina con la flecha "atras", se vuelve a cargar con la sesion actual
function recargarAlVolver(funcion) {
  window.addEventListener('pageshow', (evento) => { if (evento.persisted) funcion(); });
}

// ---------- Fechas (siempre con hora de Lima) ----------
function hoyLima() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}

function aFecha(texto) {
  const [a, m, d] = texto.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

function sumarDias(texto, n) {
  const f = aFecha(texto);
  f.setUTCDate(f.getUTCDate() + n);
  return f.toISOString().slice(0, 10);
}

function lunesDe(texto) {
  const dia = aFecha(texto).getUTCDay(); // 0 domingo ... 6 sabado
  return sumarDias(texto, dia === 0 ? -6 : 1 - dia);
}

const NOMBRES_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const nombreDia = (texto) => NOMBRES_DIA[aFecha(texto).getUTCDay()];

// "2026-10-25" -> "25/10/2026"
function fechaBonita(texto) {
  const [anio, mes, dia] = String(texto).split('-');
  return dia + '/' + mes + '/' + anio;
}

// Devuelve "08:15 a 10:30" o "" si no hay horario
function textoHorario(inicio, fin) {
  if (inicio && fin) return inicio + ' a ' + fin;
  return inicio || '';
}

// ---------- Estado de una cita ----------
function etiquetaEstado(estado, fecha) {
  if (estado === 'solicitada') return { texto: 'Por aceptar', clase: 'estado-pendiente' };
  if (estado === 'aprobada') {
    return fecha && fecha < hoyLima()
      ? { texto: 'Realizada', clase: 'estado-realizada' }
      : { texto: 'Aceptada', clase: 'estado-aprobada' };
  }
  if (estado === 'rechazada') return { texto: 'Rechazada', clase: 'estado-rechazada' };
  return { texto: 'Cancelada', clase: 'estado-rechazada' };
}

function insigniaEstado(estado, fecha) {
  const e = etiquetaEstado(estado, fecha);
  return el('span', e.texto, 'insignia ' + e.clase);
}

// ---------- WhatsApp (enlaces de chat directo, sin costo) ----------
// "51987654321" -> "+51 987 654 321"
function formatoCelular(numero) {
  const n = String(numero || '');
  return n.length === 11 ? '+' + n.slice(0, 2) + ' ' + n.slice(2, 5) + ' ' + n.slice(5, 8) + ' ' + n.slice(8) : n;
}

function enlaceWhatsApp(numero, texto) {
  return 'https://wa.me/' + String(numero).replace(/\D/g, '') + '?text=' + encodeURIComponent(texto);
}

// Mensaje que la encargada le envia al docente
function mensajeParaDocente(cita, enlaces) {
  const horario = textoHorario(cita.hora_inicio, cita.hora_fin);
  return 'Hola' + (cita.docente_nombre ? ' ' + cita.docente_nombre : '') +
    ', le escribimos del CID Pujllay sobre su visita del ' + fechaBonita(cita.fecha) +
    (horario ? ' (' + horario + ')' : '') + '.\n\n' +
    'Por favor complete el formulario de su grupo y comparta los enlaces de permiso:\n\n' +
    '1) Formulario del docente (complételo usted): ' + enlaces.docente + '\n\n' +
    '2) Permiso de uso de imagen para los padres de familia (compártalo en el grupo de su aula): ' + enlaces.permiso + '\n\n' +
    '3) Permiso del director(a) (por favor envíeselo): ' + enlaces.director + '\n\n' +
    'Los enlaces funcionan hasta el día siguiente de la visita. Gracias.';
}

function copiarTexto(texto, aviso) {
  return (navigator.clipboard ? navigator.clipboard.writeText(texto) : Promise.reject(new Error('sin portapapeles')))
    .then(() => { if (aviso) aviso('Copiado'); })
    .catch(() => { if (aviso) aviso('No se pudo copiar automáticamente. Selecciona el texto y cópialo.'); });
}

// ---------- Barra de navegacion de la encargada ----------
function barraNav(activa) {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const enlaces = [
    ['panel', 'Inicio', '/panel.html'], ['solicitudes', 'Solicitudes', '/solicitudes.html'], ['semana', 'Citas de la semana', '/semana.html'], ['colegios', 'Lista de colegios', '/colegios.html'], ['rostros','Referencias faciales','/rostros.html'],
    ['dia', 'Día', '/dia.html'], ['citas', 'Citas', '/citas.html'],

  ];
  for (const [clave, texto, url] of enlaces) {
    const a = el('a', texto, clave === activa ? 'activo' : '');
    a.href = url;
    nav.appendChild(a);
  }
}


// Refresca datos, nunca el documento HTML. Las consultas se serializan y se omiten
// los ciclos automáticos con una pestaña oculta, edición o escritura en curso.
function cargaPeriodica(accion, { puedeActualizar = () => true, intervalo = 5000 } = {}) {
  let activa = null, manualPendiente = null;
  const segura = () => document.visibilityState === 'visible' && !cidEscrituras && puedeActualizar();
  function ejecutar(auto = false) {
    if (auto && (!segura() || activa || manualPendiente)) return Promise.resolve();
    if (activa) {
      if (!manualPendiente) manualPendiente = activa.catch(() => {}).then(() => {
        manualPendiente = null; return ejecutar(false);
      });
      return manualPendiente;
    }
    const version = cidVersionEscrituras;
    const vigente = () => !auto || (segura() && version === cidVersionEscrituras && !manualPendiente);
    activa = Promise.resolve().then(() => accion(vigente, auto)).finally(() => { activa = null; });
    return activa;
  }
  setInterval(() => ejecutar(true).catch(() => {}), intervalo);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ejecutar(true).catch(() => {});
  });
  return () => ejecutar(false);
}
function editandoEn(selector) {
  return !!document.activeElement?.closest(selector);
}
function seleccionandoTexto() {
  return !!window.getSelection?.()?.toString();
}
function formularioConBorrador(selector) {
  return [...document.querySelectorAll(selector)].some(campo => {
    if (campo.type === 'checkbox' || campo.type === 'radio') return campo.checked !== campo.defaultChecked;
    return campo.value !== campo.defaultValue;
  });
}
