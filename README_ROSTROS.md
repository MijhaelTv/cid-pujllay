# CID PUJLLAY — verificación facial por nombre (prueba local)

Esta versión para pruebas locales vincula cada referencia facial a un ID interno y nombre completo, no al DNI. Esta actualización sustituye la captura y comparación de firmas manuscritas por verificación facial 1:1 y comprobación de parpadeo, tanto en permisos de apoderados como de directores. Se conserva el sistema de citas, reservas, OCR, adjuntos originales y consulta de registros anteriores.

## 1. Actualizar el proyecto de forma segura

1. Haz una copia del proyecto y de la base de datos antes de actualizar. Si tu aplicación de Render sigue usando Neon, configura otra base o rama de datos de prueba en el .env local para no modificar datos del servicio publicado.
2. Descomprime el ZIP. Copia el contenido de la carpeta `permisos` a tu proyecto local de prueba. Conserva el archivo `.env` (con una base de prueba) y, si corresponde, la carpeta `.git`. No se requiere desplegar ni subir los cambios.
3. Retira de la copia local los archivos antiguos de SigNet-F y los scripts de firmas que ya no aparecen en este ZIP. No borres la base histórica ni los documentos anteriores. No subas fotos, JSON de muestras, credenciales, ni `node_modules`.
4. En PowerShell, desde la raíz del proyecto:

   ```powershell
   $env:ONNXRUNTIME_NODE_INSTALL="skip"
   npm ci
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Si ya configuraste ROSTRO_CLAVE en la versión anterior, conserva exactamente esa clave. Solo si todavía no existe, guarda la clave generada en tu `.env` (64 caracteres hexadecimales). Configura:

   ```dotenv
   ROSTRO_CLAVE=TU_CLAVE_HEXADECIMAL_DE_64_CARACTERES
   ROSTRO_UMBRAL=0.55
   ONNXRUNTIME_NODE_INSTALL=skip
   ```

   Conserva DATABASE_URL, DECOLECTA_API_TOKEN, JWT_SECRET y las demás variables actuales. En la copia local usa NODE_ENV=development. No copies la clave de ejemplo literalmente. La clave debe ser estable y estar respaldada en un lugar seguro: perderla impediría leer las referencias existentes. No compartas la clave.

5. **Antes de arrancar la nueva versión**, ejecuta:

   ```powershell
   npm run db:rostros
   npm test
   npm start
   ```

   La migración es idempotente y crea `rostros_referencia` con id, nombre completo, nombre normalizado, descriptor cifrado y metadatos. Si ya se aplicó la versión por DNI, conserva los ID, convierte los descriptores cifrados a nombre y elimina la columna dni_clave. Ante nombres repetidos o fallo de descifrado, revierte la transacción sin borrar referencias. Permite que las columnas de firma históricas sean nulas y agrega la evidencia facial a los permisos. Opera sobre la base indicada en DATABASE_URL: verifica el destino antes de ejecutarla. No borra las firmas históricas. Para una instalación completamente nueva, usa `npm run db:init` primero.

## 2. Registrar referencias y probar el sistema

1. Entra con la cuenta de encargada a http://localhost:3000/panel.html.
2. En la barra, selecciona **Referencias faciales** (http://localhost:3000/rostros.html).
3. Con el adulto físicamente presente y que haya aceptado participar en la prueba, escribe su nombre completo. No se pide DNI, ni casillas de consentimiento facial. La ausencia de casillas no sustituye el permiso real de la persona; no registres menores ni terceros sin autorización.
4. Pulsa **Registrar con cámara** y permite el uso de la cámara. El servidor indica cuándo abrir y cerrar los ojos; mantén los ojos cerrados hasta que cambie la instrucción. Se solicita uno o dos parpadeos, aleatoriamente.
5. Al terminar, aparecerá la referencia en el listado. Solo se guarda el descriptor matemático cifrado, el nombre y su ID, no fotografías ni vídeo de cámara. La búsqueda ignora mayúsculas, espacios repetidos y tildes comunes; conserva ñ. No se admiten dos referencias con el mismo nombre normalizado, para evitar ambigüedad.
6. Abre un enlace vigente de permiso de apoderado o director. Completa los datos del permiso y previsualiza; escribe el nombre completo registrado. En apoderados se conserva la consulta DNI/nombres mediante Decolecta y su casilla original; no interviene en la búsqueda facial. En directores solo valida el formato del DNI del documento, como antes de este módulo. Inicia la cámara y sigue el reto. Si el descriptor coincide con la referencia por nombre y el parpadeo es aceptado, se habilita **Confirmar y enviar**.
7. En el panel, abre el detalle del permiso para comprobar el modelo, la similitud coseno, el umbral y los parpadeos aceptados. El resultado no es un porcentaje de certeza de identidad.
8. Prueba con el mismo adulto, con otro adulto que haya consentido la prueba, con una imagen fija (no debe superar una secuencia real de parpadeo), sin referencia, dos personas frente a la cámara y sin acceso a la cámara. Si alguien no puede parpadear o no consiente, debe contactar a la encargada para un procedimiento alternativo supervisado; esta versión no implementa ese procedimiento ni desactiva automáticamente el cotejo.

Para retirar una referencia, usa **Retirar** en el panel. Se elimina la plantilla y los permisos previos conservan su evidencia (la FK queda nula). Para registrar un rostro nuevo, retira la referencia anterior y registra presencialmente de nuevo.

## 3. Pruebas locales

No actualices Render para esta versión. Utiliza localhost y una base de pruebas aislada.
Si quieres mantener el mismo proyecto publicado sin afectar sus datos, verifica la variable DATABASE_URL de la copia local antes de ejecutar cualquier migración.
El acceso a la cámara requiere localhost o HTTPS.

## 4. Tecnologías y archivos

- **YuNet 2023mar**: localiza un único rostro y sus cinco puntos principales.
- **SFace INT8**, arquitectura MobileFaceNet: modelo preentrenado, cuantizado para CPU, convierte una cara alineada de 112 × 112 en un vector de 128 componentes. No se entrena desde cero. Se usa similitud coseno entre el vector actual y el vector registrado, con umbral definido en la variable de entorno.
- **MediaPipe Face Mesh ONNX**: 468 puntos faciales a partir de una región de 192 × 192; se mide la relación de aspecto ocular (EAR) en ambos ojos. El servidor requiere abierto → cerrado → abierto.
- **ONNX Runtime Node 1.22.0**, Node.js, Express, Canvas, MediaDevices/getUserMedia, PostgreSQL/Neon, Decolecta, AES-256-GCM, HMAC-SHA256 y JWT de la aplicación existente.
- `src/utils/rostroIA.js`: inferencia, detección, alineación, vectores y EAR.
- `src/utils/retoFacial.js`: secuencia aleatoria, vencimiento, coincidencia y reto de un solo uso vinculado al permiso y datos.
- `src/models/rostroModel.js`: plantilla cifrada, búsqueda por nombre normalizado, alta/lista/retiro.
- `src/routes/rostros.js`: alta y retiro solo para encargada autenticada.
- `src/controllers/publicoController.js`: cotejo DNI/nombres del apoderado (independiente), desafío facial por nombre y guardado.
- `public/rostro-camara.js`: acceso a cámara y captura cuadrada de 320 × 320; no concede por sí mismo ningún resultado.
- `db/migracion_rostros.sql`: estructura adicional.

### Origen de los pesos

Los pesos se distribuyen con sus licencias originales en `modelos/rostro/`.
- OpenCV Zoo, https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface (face_recognition_sface_2021dec_int8.onnx).
- OpenCV Zoo, https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet (face_detection_yunet_2023mar.onnx).
- Conversión MediaPipe por yakhyo, https://github.com/yakhyo/mediapipe-face-mesh-onnx (face_mesh_Nx3x192x192.onnx).

## 5. Alcances y pruebas pendientes

El parpadeo es una prueba de vida activa básica, no una defensa certificada contra vídeos reproducidos, deepfakes o cámaras virtuales. La referencia se verifica 1:1 contra un nombre previamente registrado, jamás buscando a una persona en una galería pública. El nombre por sí solo no identifica de forma inequívoca a una persona: los homónimos necesitan otro identificador si se implanta fuera de la demostración local. No verifica edad, parentesco ni la titularidad legal de una autorización. Decolecta coteja DNI/nombres, no la foto de un documento. La verificación facial no constituye una firma digital criptográfica.

El valor 0.55 es una configuración inicial, **no ha sido calibrado** con la población real de PuJllay. Antes de usarlo con familias, comprobar falsos rechazos y falsas aceptaciones con muestras consentidas, iluminación, móviles y gafas; ajustar con datos de validación, no bajar el umbral simplemente para que todo pase. Mantener un procedimiento de atención ante errores y comprobar las exigencias de protección de datos aplicables.

Los retos quedan en memoria por hasta 3 minutos y después de completarse vencen en 2 minutos; se pierden al reiniciar y están diseñados para una instancia de servidor. Para múltiples instancias se requerirá almacenamiento compartido y consumo atómico. Los permisos conservan datos históricos por compatibilidad, sin usar los algoritmos antiguos en nuevos envíos; revisar y definir una política de eliminación de biometría antigua de firmas.

Pruebas realizadas: 52 tests automatizados (incluye inferencia CPU real con los tres modelos y flujo HTTP con adaptadores simulados), comprobación de detector y malla con una foto de demostración pública. No se accedió a tu Neon, Decolecta o Render. La prueba física con cámara real, calibración de similitud, migración en tu propia base de prueba quedan pendientes; esta versión no está desplegada. No se ha afirmado una tasa de precisión. No se incluye ningún dato privado de referencia facial ni de firmas.
