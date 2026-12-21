# CID PUJLLAY — Firmas de referencia cargadas por base de datos

## Resultado

Se eliminó el apartado «Firmas de referencia» del panel de la encargada y su API administrativa. El cotejo de firma e identidad de padres sigue funcionando. La encargada todavía puede consultar el resultado histórico en el permiso firmado, pero ya no puede crear, listar, probar o eliminar muestras por la interfaz web.

La tabla `firmas_referencia` conserva ID automático, nombre completo, nombre normalizado, firma PNG y fecha de registro. No recibe DNI. El API de Decolecta coteja el DNI y los nombres de la autorización, como antes; después el servidor busca la firma de referencia por las variantes normalizadas del nombre confirmado, y compara las imágenes. El permiso se registra únicamente cuando ambos cotejos son satisfactorios.

## Pasos para instalar

1. Haz una copia de tu proyecto y de tu BD. Detén el servidor local (Ctrl+C).
2. Extrae el ZIP de código en la raíz de tu proyecto de permisos, junto a `package.json`, combinando carpetas y reemplazando solo los archivos indicados. Si hay otros cambios posteriores, revisa el diff y consérvalos. Este parche incluye los cambios de cotejo de la actualización anterior, por lo que sirve tanto para la versión de consulta como para la versión con pantalla de firmas.
3. Descarga por separado el archivo privado `firmas_referencia_privadas.json` y ponlo temporalmente junto a `package.json` (nunca dentro de public). Contiene solamente los tres nombres indicados y las tres imágenes procesadas. No contiene DNI ni credenciales. Este archivo está excluido por .gitignore; verifica que no aparezca en los archivos preparados para Git.
4. Conserva tu .env. Verifica que DATABASE_URL corresponde a la BD de prueba deseada (puede ser la misma de Render). Con autorización de los tres titulares de las firmas, ejecuta:

```bash
npm ci
npm run firmas:quitar-panel
npm run db:firmas
npm run db:firmas:importar -- --autorizadas
npm start
```

El comando de retiro borra exclusivamente los cinco archivos de la pantalla antigua. La migración es no destructiva. La importación valida las imágenes antes de escribir y registra las tres referencias en una única transacción. PostgreSQL genera los ID reales (no necesariamente 1, 2 y 3). Al repetir la importación del mismo archivo no se crean duplicados. Si ya existe una muestra diferente o más de una referencia para el mismo nombre, la operación se revierte, sin sobrescribir registros ni borrar permisos previos. Resuelve ese conflicto antes de volver a intentar; no borres referencias antiguas sin revisar sus permisos asociados.

También puedes mantener el JSON fuera del repositorio y pasar su ruta:
```bash
npm run db:firmas:importar -- --autorizadas "C:\ruta\firmas_referencia_privadas.json"
```

La importación no se ejecuta en Render automáticamente; usa el DATABASE_URL que efectivamente corresponda a tu entorno. Si localhost y Render comparten la misma base, basta una sola importación. No compartas el JSON ni subas las firmas a GitHub. Tras confirmar la importación, guarda el archivo privado en un sitio seguro o retíralo del proyecto.

## Comprobar en la página de padres

- Abre una visita aprobada con permisos y entra al enlace de autorización de padres.
- Completa los campos con datos de un titular autorizado. Usa nombre completo y DNI que Decolecta pueda verificar.
- Dibuja una firma nueva o sube una fotografía de la propia firma, confirma sus datos y autoriza el cotejo.
- La firma de referencia se obtiene únicamente en el servidor. Si el nombre no existe o no se alcanza el índice de similitud requerido, el permiso no se guarda. Los registros anteriores no se marcan retroactivamente como cotejados.
- Usa fotos nítidas, recortadas y sin sombras. En particular, la segunda fotografía original tiene sombras y al procesarla completa automáticamente puede fallar: recorta la zona de la firma como permite la interfaz de importación. La referencia correspondiente ya está limpia. No uses copias de firmas ajenas ni reutilices una muestra como si fuese una firma nueva en un permiso real.
- El umbral de demostración es 80/100 (variable FIRMA_UMBRAL), no una probabilidad de identidad. Se mantiene la comparación de forma de la versión anterior.

## GitHub / Render

Después de probar, revisa git status. Los archivos de código modificados y las eliminaciones de la pantalla antigua deben quedar en el commit. El archivo privado no debe estar en el commit (ni .env). Verifica:

```bash
git check-ignore firmas_referencia_privadas.json
git add -A
git status
git diff --cached --name-only
git commit -m "Retira panel de firmas y agrega importación privada de referencias"
git push origin main
```

Si el JSON aparece en la lista de cambios preparados, NO hagas commit; retíralo del área de preparación y verifica el .gitignore. No despliegues en un servicio con usuarios reales hasta registrar muestras con autorización de todos los padres que necesiten enviar permisos y contar con un procedimiento alternativo cuando no haya coincidencia.

## Verificación y límites

Se ejecutaron 92 pruebas unitarias, todas correctas, incluyendo el nuevo proceso de importación con una base simulada (inserción, reejecución sin duplicados, rechazo de DNI, rollback por conflicto), el bloqueo del permiso sin coincidencia y la ausencia de la API de gestión. Las tres fotografías se limpiaron por extracción de contraste y recorte sin dibujar trazos nuevos. Los PNG correspondientes se validaron con el mismo decodificador que usa el servidor. Las pruebas de comparación entre y sobre muestras proporcionadas no equivalen a pruebas independientes de identidad. No se ejecutó la migración ni la importación en tu base Neon; no tengo DATABASE_URL ni una conexión autorizada a esa base desde este entorno. Tampoco se verificó el despliegue o un navegador real.

El cotejo visual de imágenes es heurístico. No certifica una firma ni identifica una persona de manera concluyente; una copia idéntica puede aceptarse. Se debe calibrar con muestras nuevas genuinas y ajenas, medir falsos rechazos/aceptaciones y proteger la BD con acceso limitado. Las firmas son datos personales y se guardan como PNG codificado en base64; este parche no añade cifrado específico al campo. Úsalas solo con autorización y para la finalidad acordada.
