# Auditoría técnica y de seguridad — diciembre de 2026

## Alcance y método

Revisión estática del código de la web y de las rutas de publicación de notas,
imágenes, PDF y radiografías. Se inspeccionaron controles de acceso, validación
de entradas y archivos, límites de tamaño, métodos HTTP, renderizado dinámico
del frontend y comportamiento del importador HTML. Se hicieron consultas sin
credenciales a las funciones administrativas públicas: respondieron `401`.
No se enviaron cargas maliciosas ni se modificaron datos de producción.

Este trabajo es una auditoría defensiva del código disponible y pruebas acotadas;
no constituye una certificación ni un pentest exhaustivo de infraestructura,
cuentas, base de datos, almacenamiento o servicios de terceros.

## Hallazgos corregidos

1. **La portada podía quedar vacía al importar una nota.** El importador solo
   buscaba una imagen en el cuerpo. Esta nota guardaba su portada en `og:image`
   como URI de datos y el registro no tenía `imagen_url`. Ahora también se leen
   `og:image` y `twitter:image`, se convierte una portada embebida a archivo y
   se advierte cuando no puede recuperarse. La portada pública de la nota
   electoral tiene un recurso local de respaldo.
2. **La caja de notas ofrecía menos información y validación que la de
   radiografías.** Ahora comparte la interacción de arrastrar/soltar, teclado,
   nombre de archivo, indicación de tamaño y mensajes de rechazo. El HTML vacío,
   inválido, múltiple o mayor a 25 MB se informa antes del guardado.
3. **Las funciones administrativas de notas aceptaban ráfagas sin límite.** Se
   incorporó limitación por IP y clave administrativa después de autenticar,
   con respuesta `429` y `Retry-After`.
4. **Las rutas de archivos aceptaban identificadores usados en rutas Storage.**
   Carga de medios y PDF ahora exigen UUID; se mantienen límites de tamaño y
   validación de firma real para imágenes/PDF. Se limita también el tamaño de
   solicitud y los cambios editoriales aceptan JSON válido de hasta 2 MiB.
5. **Se restringieron los métodos de administración de notas** a `GET` y `POST`.

## Verificaciones

- `node tests/original-news.cjs`: pasa; cubre preservación del HTML original,
  SVG/scripts, formatos, firma de archivo, UUID, acceso público/borrador y
  limitación de carga.
- `node tests/contact-plans.cjs`: pasa.
- `node --test tests/private-registration.test.cjs tests/report-access-security.test.cjs tests/report-fragment-navigation.cjs`: pasan 7 pruebas.
- `node --check assets/js/news-file-import.js`: pasa.
- `node --check assets/js/news-publications.js`: pasa.
- `git diff --check`: pasa.
- Consultas públicas sin clave a `admin-manage-news`,
  `admin-upload-news-media` y `admin-upload-news-pdf`: `401`.

## Riesgos residuales

- Los límites de frecuencia usan memoria local de cada instancia de Edge
  Function; no agregan tráfico entre instancias y pueden reiniciarse al rotar
  instancias. Para una defensa distribuida se requiere almacenamiento de
  límites compartido o protección equivalente en el proveedor.
- Los límites anticipados por `Content-Length` dependen de que el proxy conserve
  ese encabezado. Las funciones validan además tamaño del archivo después de
  leer el formulario.
- No se verificaron credenciales/secretos del proveedor, políticas RLS en el
  panel, buckets completos, DNS/CDN, configuración de cuenta ni dependencias
  alojadas externamente. Esos controles requieren acceso de infraestructura.
