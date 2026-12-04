/* Extracción conservadora: no adivina dígitos ni decisiones de autorización. */
(function(root){
  function extraerCamposPermiso(texto, padre) {
    const t = String(texto || '').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,' ').trim();
    const out = {};
    // N.9 / N.* son errores de OCR del símbolo ordinal del encabezado DNI N.º.
    // Se toleran únicamente en la etiqueta; no se cambia ningún dígito del valor.
    const dniEtiqueta = 'D\\s*\\.?\\s*N\\s*\\.?\\s*I\\s*\\.?\\s*(?:N\\s*(?:\\.\\s*[9*](?=\\s|_)|[.°ºoO]+(?:\\s*[°ºoO])?|ro\\.?|um(?:ero)?\\.?)?\\s*)?[:.]?\\s*';
    const ident = 'identificad[oa]\\s+con\\s+' + dniEtiqueta;
    const nombre = s => {
      s = s.trim().replace(/^[\s_,.:;]+|[\s_,.:;]+$/g,'');
      return s.length <= 100 && /^[\p{L}\p{M} .’'-]+$/u.test(s) && s.split(/\s+/).length >= 2 && !/nombre completo|nombres y apellidos|seleccionar/i.test(s) ? s : '';
    };
    const dni = s => {
      // Solo se eliminan separadores de formato; jamás se sustituyen letras por números.
      const limpio = s.trim().replace(/^[,;:_ .\-–—−]+|[,;:_ .\-–—−]+$/g,'');
      if(!/^\d[\d\s_.\-–—−]*\d$/.test(limpio)) return '';
      const v = limpio.replace(/[\s_.\-–—−]/g,'');
      return /^\d{8}$/.test(v) ? v : '';
    };
    const put = (key,value) => { if(value) out[key]=value; };
    const adulto = t.match(new RegExp('\\bYo\\s*[,.:]?\\s*(.{0,130}?)\\s*[,;]?\\s*'+ident+'(.{0,40}?)\\s*[,;]?\\s*'+(padre?'(?:y\\s+)?domiciliad[oa]\\s+en':'Director(?:a|\\s*\\(\\s*a\\s*\\))?\\s+de'),'iu'));
    if(adulto){ put(padre?'apoderado':'director',nombre(adulto[1])); put(padre?'apoderado_dni':'director_dni',dni(adulto[2])); }
    if(padre){
      const domicilio = t.match(/domiciliad[oa]\s+en\s*(.{0,270}?)\s*[,;]?\s*en\s+calidad\s+de\s*(.{0,40}?)\s+del\s+niñ[oa]\s*\(?a?\)?\s*[:.]?/iu);
      if(domicilio){const d=domicilio[1].trim().replace(/[,;_]+$/g,'').trim(); if(d.length<=250 && /[\p{L}\d]/u.test(d)) put('apoderado_domicilio',d); const r=domicilio[2].trim().toLowerCase(); if(/^(padre|madre|apoderado)$/.test(r)) put('parentesco',r);}
      const alumno = t.match(new RegExp('del\\s+niñ[oa]\\s*\\(?a?\\)?\\s*[:.]?\\s*(.{0,130}?)\\s+con\\s+'+dniEtiqueta+'(.{0,40}?)\\s*[.,;]?\\s*De\\s+la\\s+Instituci[oó]n','iu'));
      if(alumno){put('estudiante',nombre(alumno[1]));put('estudiante_dni',dni(alumno[2]));}
    }
    return out;
  }
  // Completar únicamente campos sin conflicto entre lecturas de la misma página.
  // Un DNI contradictorio no se sugiere; el usuario lo revisa en el original.
  function combinarLecturasPermiso(lecturas, padre) {
    const fuentes=lecturas.map(t=>extraerCamposPermiso(t,padre));
    const out={};
    const conflictos=[];
    const normal=v=>v.normalize('NFKC').toLocaleLowerCase('es').replace(/\s+/g,' ').trim();
    const pares=padre?[['apoderado','apoderado_dni'],['estudiante','estudiante_dni']]:[['director','director_dni']];
    const claves=[...new Set(fuentes.flatMap(f=>Object.keys(f)))];
    for(const k of claves){
      const valores=fuentes.map(f=>f[k]).filter(Boolean);
      if(new Set(valores.map(normal)).size===1) out[k]=valores[0];
      else conflictos.push(k);
    }
    for(const [nombre,dni] of pares){
      if(conflictos.includes(nombre)&&out[dni]){delete out[dni];conflictos.push(dni);}
    }
    return {campos:out,conflictos};
  }
  // El recorte se elige explícitamente por campo. No convierte letras en dígitos.
  function resolverLecturaZona(lecturas,numerico){
    const opciones=[...new Set(lecturas.map(t=>String(t||'').normalize('NFKC').replace(/\s+/g,numerico?'':' ').trim()).filter(t=>numerico?/^\d{8}$/.test(t):t.length>0&&t.length<=250))];
    return {valor:opciones.length===1?opciones[0]:'',conflicto:opciones.length>1,opciones};
  }
  if(typeof module !== 'undefined' && module.exports) module.exports = {extraerCamposPermiso,combinarLecturasPermiso,resolverLecturaZona};
  else {root.extraerCamposPermiso = extraerCamposPermiso;root.combinarLecturasPermiso=combinarLecturasPermiso;root.resolverLecturaZona=resolverLecturaZona;}
})(typeof window !== 'undefined' ? window : globalThis);
