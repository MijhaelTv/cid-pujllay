// Piezas de pantalla compartidas por las paginas de la encargada

const cacheEnlaces = {};

// Pide los enlaces de una cita (solo los necesita el boton de WhatsApp)
async function obtenerEnlaces(citaId) {
  if (!cacheEnlaces[citaId]) {
    const d = await api('/api/citas/' + citaId);
    cacheEnlaces[citaId] = d.enlaces;
  }
  return cacheEnlaces[citaId];
}

// Resumen de una cita en lineas cortas
function lineasCita(c) {
  const partes = [];
  const horario = textoHorario(c.hora_inicio, c.hora_fin);
  partes.push(el('h3', (c.institucion || 'Colegio sin datos aún') + (horario ? ' · ' + horario : '')));
  const detalle = [];
  if (c.grado) detalle.push(c.grado + ' ' + (c.seccion || ''));
  detalle.push('Nivel: ' + c.nivel);
  partes.push(el('p', detalle.join(' · '), 'mini'));
  if (c.profesor_responsable) partes.push(el('p', 'Profesor responsable: ' + c.profesor_responsable, 'mini'));
  if (c.docente_nombre) partes.push(el('p', 'Docente: ' + c.docente_nombre + (c.docente_celular ? ' · ' + formatoCelular(c.docente_celular) : ''), 'mini'));
  if (c.requiere_autorizacion) {
    const dec = c.declarados === null || c.declarados === undefined ? '—' : c.declarados;
    partes.push(el('p', 'Recibidos: ' + c.con_permiso + ' de ' + dec + ' declarados · AUTORIZO: '+c.autorizados+' · NO AUTORIZO: '+c.no_autorizados +
      (c.director_nombre ? ' · Director: ' + c.director_nombre + ' (permiso recibido)' : ' · Director: pendiente'), 'mini'));
  } else {
    partes.push(el('p', 'En la lista: ' + c.en_lista, 'mini'));
  }
  return partes;
}

// Botones: aceptar, rechazar, cancelar, escribir por WhatsApp al docente y abrir
function botonesCita(c, recargar, mostrarError, { conAbrir = true } = {}) {
  const caja = el('div', null, 'acciones');
  const ejecutar = async (accion, motivo) => {
    try { await api('/api/citas/' + c.id + '/' + accion, { method: 'POST', body: JSON.stringify({ motivo }) }); recargar(); }
    catch (e) { mostrarError(e.message); }
  };
  if (c.estado === 'solicitada') {
    const aceptar = el('button', 'Aceptar', 'btn');
    aceptar.addEventListener('click', () => ejecutar('aprobar'));
    const rechazar = el('button', 'Rechazar', 'btn btn-danger');
    rechazar.addEventListener('click', () => {
      const motivo = prompt('Motivo del rechazo (opcional). Se borrarán los permisos ya recibidos:', '');
      if (motivo !== null) ejecutar('rechazar', motivo);
    });
    caja.appendChild(aceptar); caja.appendChild(rechazar);
  }
  if (c.estado === 'aprobada' && c.fecha >= hoyLima()) {
    const cancelar = el('button', 'Cancelar cita', 'btn btn-danger');
    cancelar.addEventListener('click', () => {
      const motivo = prompt('Motivo de la cancelación (opcional). Se borrarán los permisos recibidos:', '');
      if (motivo !== null) ejecutar('cancelar', motivo);
    });
    caja.appendChild(cancelar);
  }
  if (c.docente_celular && c.requiere_autorizacion && ['solicitada','aprobada'].includes(c.estado)) {
    const wa = el('button', 'Escribir al docente por WhatsApp', 'btn whatsapp');
    wa.addEventListener('click', async () => {
      const ventana = window.open('', '_blank');
      try {
        const mensaje = c.estado === 'solicitada'
          ? 'Hola '+(c.docente_nombre || 'docente')+', le escribimos de CID PUJLLAY sobre su solicitud de visita del '+c.fecha+'. Estamos revisando su solicitud y nos comunicaremos para confirmar el estado.'
          : mensajeParaDocente(c, await obtenerEnlaces(c.id));
        const url = enlaceWhatsApp(c.docente_celular, mensaje);
        if (ventana) ventana.location = url; else window.location.href = url;
      } catch (e) { if (ventana) ventana.close(); mostrarError(e.message); }
    });
    caja.appendChild(wa);
  }
  if (conAbrir) {
    const abrir = el('a', 'Abrir', 'boton cid-abrir');
    abrir.href = '/cita.html?id=' + c.id;
    caja.appendChild(abrir);
  }
  return caja;
}

// Tarjeta completa de una cita
function tarjetaCita(c, recargar, mostrarError, opciones) {
  const t = el('div', null, 'tarjeta' + (c.estado === 'solicitada' ? ' pendiente' : ''));
  const [titulo, ...resto] = lineasCita(c);
  const encabezado = el('div');
  encabezado.appendChild(titulo);
  encabezado.appendChild(insigniaEstado(c.estado, c.fecha));
  t.appendChild(encabezado);
  for (const p of resto) t.appendChild(p);
  t.appendChild(botonesCita(c, recargar, mostrarError, opciones));
  // La tarjeta completa abre el detalle, excepto cuando se pulsa un control interno.
  t.classList.add('tarjeta-abrible');
  t.tabIndex = 0;
  t.setAttribute('role', 'link');
  t.setAttribute('aria-label', 'Ver detalle de la cita ' + (c.institucion || 'sin colegio') + ' del ' + c.fecha);
  const abrirDetalle = () => { window.location.href = '/cita.html?id=' + encodeURIComponent(c.id); };
  t.addEventListener('click', (ev) => { if (!ev.target.closest('a, button, input, select, textarea')) abrirDetalle(); });
  t.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === t) { ev.preventDefault(); abrirDetalle(); } });
  return t;
}
