// Dibuja la lista de participantes de una cita, con punto verde, agregar, modificar y eliminar.
// "datos" es la respuesta de GET /api/citas/:id y "recargar" vuelve a pedirla.
function dibujarLista(contenedor, citaId, datos, recargar, mostrarError) {
  contenedor.replaceChildren();
  const requierePermiso = datos.cita.requiere_autorizacion;
  const r = datos.resumen;

  const resumen = el('div', null, 'resumen');
  const caja = (texto, valor) => resumen.appendChild(el('div', texto + ': ' + valor));
  if (requierePermiso) caja('Declarados', r.declarados === null ? 'aún no' : r.declarados);
  caja('En la lista', r.en_lista);
  if (requierePermiso) {
    caja('Recibidos', r.con_permiso);
    caja('AUTORIZO', r.autorizados);
    caja('NO AUTORIZO', r.no_autorizados);
    caja('Pendientes', r.pendientes);
  }
  contenedor.appendChild(resumen);

  const form = document.createElement('form');
  const etiqueta = el('label', 'Agregar estudiante');
  const entrada = document.createElement('input');
  entrada.type = 'text'; entrada.maxLength = 100; entrada.required = true; entrada.placeholder = 'Nombre completo';
  entrada.className = 'entrada-nombre';
  etiqueta.appendChild(entrada);
  form.appendChild(etiqueta);
  form.appendChild(el('button', 'Agregar', 'btn'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/citas/' + citaId + '/asistentes', { method: 'POST', body: JSON.stringify({ nombre: entrada.value }) });
      recargar();
    } catch (err) { mostrarError(err.message); }
  });
  contenedor.appendChild(form);

  const tabla = document.createElement('table');
  const cabecera = document.createElement('tr');
  for (const t of ['N°', 'Estudiante', requierePermiso ? 'Permiso' : '', '']) cabecera.appendChild(el('th', t));
  const thead = document.createElement('thead'); thead.appendChild(cabecera); tabla.appendChild(thead);
  const cuerpo = document.createElement('tbody');
  tabla.appendChild(cuerpo);

  if (datos.asistentes.length === 0 && !datos.faltantes) {
    const fila = document.createElement('tr');
    const td = celda('Todavía no hay estudiantes en la lista');
    td.colSpan = 4; td.className = 'vacio';
    fila.appendChild(td); cuerpo.appendChild(fila);
  }
  datos.asistentes.forEach((a, i) => {
    const fila = document.createElement('tr');
    fila.appendChild(celda(i + 1));
    fila.appendChild(celda(a.nombre));

    const tdPermiso = document.createElement('td');
    if (requierePermiso) {
      if (a.permiso_id) {
        const punto = el('a', 'Ver permiso', a.autoriza===true?'punto-verde':'');
        punto.title = 'Ver permiso de uso de imagen registrado';
        punto.setAttribute('aria-label', 'Ver permiso de uso de imagen de ' + a.nombre);
        punto.href = '/permiso-ver.html?cita=' + citaId + '&id=' + a.permiso_id;
        tdPermiso.appendChild(punto);
        tdPermiso.appendChild(document.createTextNode(a.autoriza===true?' · AUTORIZO':a.autoriza===false?' · NO AUTORIZO':' · Decisión sin registro'));
      } else {
        tdPermiso.textContent = 'Pendiente de permiso';
        tdPermiso.className = 'vacio';
      }
    }
    fila.appendChild(tdPermiso);

    const tdAccion = document.createElement('td');
    const modificar = el('button', 'Modificar', 'btn');
    modificar.addEventListener('click', async () => {
      const nuevo = prompt('Nuevo nombre del estudiante:', a.nombre);
      if (nuevo === null || nuevo.trim() === '' || nuevo.trim() === a.nombre) return;
      try {
        await api('/api/citas/' + citaId + '/asistentes/' + a.id, { method: 'PATCH', body: JSON.stringify({ nombre: nuevo }) });
        recargar();
      } catch (err) { mostrarError(err.message); }
    });
    const eliminar = el('button', 'Eliminar', 'btn btn-danger');
    eliminar.addEventListener('click', async () => {
      if (!confirm('¿Quitar a ' + a.nombre + ' de la lista?')) return;
      try { await api('/api/citas/' + citaId + '/asistentes/' + a.id, { method: 'DELETE' }); recargar(); }
      catch (err) { mostrarError(err.message); }
    });
    tdAccion.appendChild(modificar); tdAccion.appendChild(document.createTextNode(' ')); tdAccion.appendChild(eliminar);
    fila.appendChild(tdAccion);
    cuerpo.appendChild(fila);
  });
  for (let i = 0; i < (datos.faltantes || 0); i++) {
    const fila = document.createElement('tr');
    fila.appendChild(celda(datos.asistentes.length + i + 1));
    fila.appendChild(celda('Pendiente de permiso'));
    fila.appendChild(celda('Pendiente de permiso'));
    fila.appendChild(celda(''));
    cuerpo.appendChild(fila);
  }
  contenedor.appendChild(tabla);
}
