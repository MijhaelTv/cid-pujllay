/* Carga las fotos existentes de la portada; no usa imágenes externas. */
(() => {
  const extensiones = ['jpg', 'jpeg', 'png', 'webp'];
  const cargar = (imagen) => {
    const n = imagen.dataset.foto;
    const nombres = [`imagen${n}`, `imagen ${n}`, `Imagen${n}`, `Imagen ${n}`, `imagen_${n}`, `imagen-${n}`];
    const rutas = nombres.flatMap(nombre => extensiones.map(ext => `/img/${encodeURIComponent(nombre)}.${ext}`));
    let siguiente = 0;
    const respaldo = imagen.nextElementSibling;
    const intentar = () => {
      if (siguiente === rutas.length) {
        imagen.removeAttribute('src');
        return;
      }
      imagen.src = rutas[siguiente++];
    };
    imagen.addEventListener('load', () => {
      imagen.hidden = false;
      respaldo.hidden = true;
    });
    imagen.addEventListener('error', intentar);
    intentar();
  };
  document.querySelectorAll('.foto-inicio[data-foto]').forEach(cargar);
})();
