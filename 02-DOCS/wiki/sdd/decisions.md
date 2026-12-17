# SDD decisions (append-only)

## 2026-12-01 — Base técnica: seguir con NestJS + Next.js, sin fork de Chatwoot
- Opciones: migrar a un fork de Chatwoot (lo que recomienda el PDF) o completar lo ya construido.
- Decisión de la persona responsable: seguir con lo construido y crear lo que haga falta.
- Motivo: el MVP núcleo ya funciona; rehacer la bandeja no aporta.

## 2026-12-01 — Constitución v1.0.0 ratificada
- Nivel de pruebas: pruebas en todo lo nuevo.
- Ramas: `desarrollo` integra, `main` es producción.
- Las PR van a `desarrollo`; rsc no tiene ajuste para elegir la rama destino, se aplica por regla 5.

## 2026-12-01 — Primera funcionalidad: canal WhatsApp, Entrega A
- Alcance: firma de webhook obligatoria, user_changed_number / user_changed_user_id, adjuntos entrantes y salientes, otros tipos de mensaje.
- Entrega B (alta guiada, multi-número, plantillas, salud del número) queda para después.

## 2026-12-01 — Spec whatsapp-entrega-a aclarada
- Almacenamiento de archivos: Cloudinary (decisión de la persona responsable), entrega privada obligatoria; si el plan no lo permite, se detiene y se pregunta.
- Enviar botones y listas entra en la Entrega A (asesores y agente de IA).
- Ritmo: autopiloto, con pregunta de rama antes de escribir código.
- La firma de webhook falla cerrado en producción; única excepción: desarrollo/pruebas sin secreto (A5).

## 2026-12-01 — Plan whatsapp-entrega-a
- Descarga de archivos de Meta en cola propia (no dentro del guardado del mensaje): el mensaje del cliente nunca se pierde si falla Cloudinary.
- Archivos salientes: se suben a Meta por contenido, sin URL pública, para respetar la privacidad.
- Lectura de archivos: la interfaz pide un enlace firmado de vida corta (el token vive solo en memoria y una etiqueta de imagen no puede enviarlo).
- Identificadores retirados (cambio de número o usuario): siguen reconociendo a la persona, no se usan para enviar.
- Riesgo principal: formato de avisos user_changed_* no verificado; se verifica con la documentación oficial antes de escribir el parser.

## 2026-12-01 — Constitución v1.1.0
- Pruebas de la interfaz con Playwright (decisión de la persona responsable); nueva tarea T020. Resuelve el hallazgo crítico 1 del análisis.
- Primera PR (firma del webhook) en rama nueva desde desarrollo.

## 2026-12-01 — Firma de webhook: opt-in explícito (T002, ronda 2)
- El revisor de seguridad halló que NODE_ENV vale development por defecto: un despliegue que lo omitiera aceptaría webhooks sin firma. Ahora hace falta ALLOW_UNSIGNED_WEBHOOKS=true explícito (solo fuera de producción) y un secreto en blanco cuenta como vacío.
- Cambia el texto de A5 respecto a la spec original ('desarrollo sin secreto acepta'). La persona responsable debe confirmarlo (entrada review-after Q5).

## 2026-12-01 — Formatos reales de los avisos de Meta (T003, riesgo 1 del plan)
- Fuente: https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/ (páginas text, image, audio, video, document, sticker, location, reaction, interactive, button, unsupported, system) y .../business-phone-numbers/media.md; consultadas el 2026-12-01. Los fixtures están en backend/test/fixtures/whatsapp/, cada uno con su fuente.
- user_changed_number y user_changed_user_id llegan DENTRO de messages[] con type 'system' y el objeto system (wa_id nuevo, user_id nuevo, previous_user_id). No hay un campo user_id_update ni array contacts. En user_changed_number, from es el número anterior (inferido del ejemplo oficial, no definido de forma explícita).
- Reacción quitada: el objeto reaction trae solo message_id; la clave emoji se omite (no viene vacía). Esto corrige el supuesto de la spec A21.
- Medios: el webhook trae el id (la url puede no venir). La url de descarga caduca a los 5 minutos y el id a los 7 días: conviene pedir la url de nuevo en cada reintento. Tamaño máximo entrante: 100 MB.
- No verificado: la nota del 5 de noviembre de 2026 de la página de BSUID (business-scoped-user-ids) no se leyó; puede haber cambios posteriores.

## 2026-12-01 — Cambios de identidad: orden, carrera y unicidad (T006, ronda 1)
- Un aviso se descarta si el identificador nuevo se retiró después de la hora del aviso (occurredAt del mensaje de sistema de Meta). Cubre reenvíos tardíos y el caso A->B, B->A.
- Si el aviso toca a dos personas distintas, solo se sugiere la unión (resultado Suggested, siempre el mismo). Tras añadir el identificador se vuelve a comprobar que sigue sin dueño ajeno antes de retirar el anterior.
- Las listas de bandeja, contactos y oportunidades muestran solo identificadores vigentes (el más reciente primero); el detalle de la persona conserva el historial.

## 2026-12-01 — applyChange: contrato final (T006, ronda 3)
- occurredAt es obligatorio y se recorta al presente; si no se encuentra a la persona el resultado es Unmatched (el llamador reintenta); si solo uno de los dos identificadores nuevos lo toma otro proceso, se deshace el alta del otro.
- Con la misma hora (Meta da segundos) gana el primer aviso en llegar: decisión consciente (nit del revisor).

## 2026-12-02 — API pública: primer corte (spec api-publica-llaves)
- La API pública se parte en 4 PR: llaves y lectura de personas; idempotencia, límites y registro de llamadas; más recursos; OpenAPI y OAuth.
- Las llaves se guardan como prefijo público más SHA-256 del secreto (secreto aleatorio de alta entropía, sin hash lento); el secreto se muestra una sola vez.
- Las rutas /v1 se saltan el guard JWT global con @Public() y llevan su propio guard de llave, que llena TenantContext con el rol VIEWER para reutilizar los servicios sin cambios.
- Pendiente de la persona responsable: formato de llave (Q1), vencimiento por defecto (Q2) y límite interino (Q3).

## 2026-12-02 — API pública: segundo corte (spec api-publica-limites)
- La idempotencia de escrituras se mueve al PR que añada la primera ruta de escritura: hoy /v1 es solo lectura y no hay nada que repetir. El PR 2 queda en límites por llave y registro de llamadas.
- Límite por llave en ventana fija de 60 s con contador en Redis (INCR y TTL en una ida y vuelta). Falla abierta si Redis cae, con aviso en el registro del servidor. Se acepta la ráfaga de hasta el doble en el cambio de ventana.
- Solo consume cupo lo que se habría atendido (llave válida, cuenta activa y con permiso); lo rechazado antes no cuenta.
- Registro de llamadas al terminar la respuesta, con la ruta como patrón y sin llave, cabeceras, cuerpo, consulta ni IP; se conserva 30 días.
- Pendiente de la persona responsable: tope por defecto de 120 por minuto (Q1), falla abierta (Q2) y ventana fija frente a deslizante (Q3).

## 2026-12-02 — API pública PR 2: decisiones de la persona responsable (Q1–Q3) y cambio de algoritmo
- Q1: tope inicial de 120 por minuto por llave, ajustable con API_RATE_LIMIT_PER_MINUTE. Q2: si Redis cae, se deja pasar con aviso en el registro del servidor.
- Q3: ventana DESLIZANTE, no fija. Sustituye lo anotado arriba sobre la ventana fija y su ráfaga doble. Motivo: que una llave no pase del tope en ningún intervalo de 60 s.
- Implementación: conjunto ordenado en Redis con script Lua atómico y reloj de Redis; las rechazadas no se anotan, así la memoria por llave queda acotada por el tope. Costo asumido: con topes muy altos cada llave activa guarda tantas entradas como su tope.
- Se corrigió además que dos peticiones simultáneas al arrancar intentaran conectar a Redis a la vez, y API_RATE_LIMIT_PER_MINUTE ahora llega al contenedor desde el compose de producción. La migración no requiere acción manual: el contenedor ejecuta prisma migrate deploy al arrancar.

## 2026-12-02 — API pública PR 3: primera escritura, idempotencia y etiquetas (spec api-publica-escritura)
- POST /v1/people crea la persona sin dueño: la creación manual de la plataforma asigna la persona al usuario que la crea y una llave de API no es un usuario, así que se añadió IdentityService.createUnowned (createManual ahora la usa y sigue asignando dueño). Un teléfono que no se puede normalizar se rechaza con 400 en vez de descartarse en silencio.
- Idempotencia obligatoria en toda escritura, por llave de API (no por cuenta), con vigencia de 24 h y huella SHA-256 de método, ruta y cuerpo con las claves ordenadas. Solo se guardan respuestas exitosas: un fallo libera la llave. Una petición en curso de más de 2 minutos se considera abandonada.
- Se guarda el cuerpo de la respuesta durante 24 h para poder repetirla (son los mismos datos que la API ya devuelve a esa llave, con borrado automático).
- Permisos nuevos people:write y tags:read; escribir no implica leer.
- Pendiente de la persona responsable: idempotencia obligatoria (Q1), vigencia de 24 h (Q2), guardar el cuerpo de la respuesta (Q3) y repetir con el estado original (Q4).

## 2026-12-02 — API pública PR 3: decisiones de la persona responsable (Q1–Q4)
- Q1: la Idempotency-Key es obligatoria en toda escritura (400 si falta). Q2: vigencia de 24 horas. Q3: se guarda el cuerpo de la respuesta 24 h, con borrado automático, para poder repetirla. Q4: una repetición devuelve el estado original (201), distinguible por Idempotent-Replayed.
- Las cuatro se aprobaron tal como estaban implementadas; no hubo cambios de código.

## 2026-12-02 — API pública PR 4: lectura de oportunidades y conversaciones (spec api-publica-lectura)
- Se añadieron métodos de lectura propios a PipelineService e InboxService (listPage, findOne) en vez de reutilizar los listados de las pantallas: el de oportunidades no pagina ni busca por id y el de conversaciones ordena por una prioridad interna que cambia y rompería el cursor. Los listados existentes no cambian.
- Contratos acotados armados campo por campo: no se exponen ids de usuarios, puntaje, resumen de IA, vista previa ni contenido de los mensajes, referral, nota de pérdida ni atribución.
- Sin migración ni esquema nuevos. Permisos nuevos: opportunities:read y conversations:read, separados de people:read.
- Pendiente de la persona responsable: contenido de los mensajes fuera de este corte (Q1), ids internos de usuarios omitidos (Q2) y atribución fuera de este corte (Q3).

## 2026-12-02 — API pública PR 4: decisiones de la persona responsable (Q1–Q3), contra la recomendación en las tres
- Q1: el contenido de los mensajes se incluye ya (GET /v1/conversations/:id/messages), con el permiso conversations:read, sin permiso propio ni política de retención. Riesgo asumido: datos personales sensibles del cliente final salen por una llave de lectura de conversaciones, y separar luego un messages:read quitaría acceso a las llaves ya emitidas.
- Q2: se incluyen los ids de usuario (ownerId, assigneeId y, por coherencia, senderUserId de cada mensaje).
- Q3: la atribución se incluye en la oportunidad.
- Salvaguardas añadidas sin que fueran parte de la pregunta: las notas internas y del sistema (mensajes de tipo NOTE) nunca salen, y la atribución, que es un JSON libre, sale con una lista cerrada de claves (ctwa_clid, ad_id, headline, gclid, visit_id) y solo con valores de texto o número. Quedan registradas en la spec para que la persona responsable las revise.

## 2026-12-02 — Avisos push de la PWA, MB-4 (spec avisos-push)
- Se avisa solo cuando se asigna una conversación y cuando se vence una respuesta; no por cada mensaje, para no saturar. Los demás eventos (seguimientos vencidos, aviso antes del vencimiento, escalamiento REP-6) quedan para después.
- El texto del aviso es genérico, sin nombre ni mensaje del contacto, porque aparece en la pantalla bloqueada.
- Las claves VAPID son por entorno y van las tres o ninguna; sin ellas los avisos quedan apagados y el backend arranca igual. Las de producción son distintas de las de desarrollo. `VAPID_SUBJECT` usa la dirección del sitio y no un correo personal, porque viaja a Google y Apple en cada aviso.
- Las claves de cada dispositivo se guardan cifradas; la dirección del dispositivo va en claro porque hace falta para consultar y borrar. La dirección es única en todo el sistema: si otra persona activa los avisos en el mismo navegador, el dispositivo pasa a ser suyo.
- Al cerrar sesión el servidor deja de avisar a ese dispositivo, pero la suscripción del navegador se conserva y se vuelve a vincular al entrar.
- Los avisos se activan desde el menú de usuario y no desde Ajustes, que solo ven dueño y administrador. El celular recibe un sexto botón «Perfil» porque no tenía menú de usuario (tampoco permitía cerrar sesión).
- La invitación a activar los avisos se ofrece una sola vez a cualquier navegador compatible; en iPhone, fuera de la app instalada, no se ofrece porque iOS no lo permite.
- El service worker solo recibe avisos, sin caché; la cola sin conexión es MB-5.
- `web-push` 4 es solo ESM y se importa con `import * as webpush`. Se añadió una prueba con Node real porque Vitest no detecta ese fallo.
- La migración se renombró a `20261202160000_push_subscriptions` antes de unirla, para ordenarse después de `api_keys`; su contenido no cambió.
- Pendiente de la persona responsable: ratificar estas decisiones, que tomó quien implementó durante el trabajo (la spec se escribió después de implementar).
- Hallazgo fuera de este trabajo: `api-keys.controller.ts` declara `expiresAt` con `z.coerce.date()` y Swagger no puede describirlo; el backend no arranca fuera de producción. Dueño: la API pública.

## 2026-12-02 — API pública PR 5: documentación OpenAPI de /v1 (spec api-publica-openapi)
- Decisión de la persona responsable, como se recomendó: la documentación de la API pública (solo las rutas /v1) se publica también en producción, con página interactiva (Swagger UI en /api/v1/docs) y archivo JSON (/api/v1/openapi.json). Es una excepción deliberada a la regla de no publicar documentación en producción, que sigue valiendo para la API interna (/api/docs). Se apaga con PUBLIC_API_DOCS=false.
- El documento se construye desde el código en vez de escribirse aparte: parámetros y cuerpo salen de los esquemas de zod, y los enums, el formato de Idempotency-Key y las claves de atribución de sus fuentes. Pruebas de la propia documentación comprueban que coincide con las rutas, los permisos y los contratos reales, y la e2e la contrasta con la API viva.
- Sin validador OpenAPI externo para no añadir una dependencia (regla 1): la estructura se valida con una prueba propia.
- Swagger UI incrusta el documento completo en su script de arranque; la página no depende de la URL del JSON.
- Pendiente: entorno de pruebas (sandbox) con datos de ejemplo, y OAuth.

## 2026-12-02 — Plantillas de Meta: alcance en dos partes (spec plantillas-meta)
- Decisión de la persona responsable: las plantillas también se crearán desde Redzy, con botones, y se podrán editar y borrar. Se entrega en dos partes; la 1 trae las aprobadas y las envía con vista previa; la 2 crea, edita y borra.
- Enviar plantillas aprobadas: todos los asesores. Crearlas: propietario y administrador, que pueden habilitar a asesores (parte 2).
- Primera versión solo de texto; actualización con botón; las bajas («baja»/«stop») quedan para después.

## 2026-12-02 — Avisos configurables y más eventos de aviso (spec avisos-configurables)
- Decisión de la persona responsable: la primera entrega añade tres avisos (mensaje nuevo, contacto nuevo y paso de la IA a una persona) a los dos que ya había. Quedan fuera por ahora: conversación sin asignar, seguimiento vencido, canal desconectado y tope de IA.
- Las preferencias de avisos se eligen por persona, no por dispositivo.
- Mensaje nuevo: cada usuario elige entre apagado, solo los chats asignados a él, o todos los chats (esto último solo dueño, administrador y gerente), en lugar de fijarlo una sola vez para todos.
- «Usuario nuevo» para gerencia es un contacto que escribe por primera vez, no cada conversación nueva.
- Propuestas por quien redactó la spec, pendientes de ratificar: «Solo mis chats» por defecto en el mensaje nuevo, tope de un aviso por conversación cada 2 minutos y «Contacto nuevo» encendido por defecto para quien ve todo.

## 2026-12-02 — Avisos configurables: ratificación y datos del contacto en el aviso (spec avisos-configurables)
- Ratificadas por la persona responsable las tres propuestas de la spec: «Solo mis chats» por defecto para el mensaje nuevo; un aviso de mensaje por conversación y persona cada 2 minutos como máximo; y «Contacto nuevo» **apagado** por defecto (se había propuesto encendido para quien ve todo).
- Un mismo hecho no genera dos avisos: si llega un contacto nuevo y escribe, solo se avisa «Contacto nuevo», no también «Mensaje nuevo».
- **Cambia una decisión anterior** (`avisos-push`, «texto genérico, sin nombre ni mensaje del contacto»): ahora los avisos incluyen el nombre y teléfono del contacto y, en mensaje nuevo y contacto nuevo, el texto del mensaje, recortado a 100 caracteres. Motivo dado por la persona responsable: poder identificar el contacto sin abrir Redzy. Riesgo asumido: el contenido aparece en la pantalla bloqueada; viaja cifrado hasta el dispositivo y no se escribe en los registros.

## 2026-12-02 — Avisos configurables: acumulación estilo WhatsApp, emojis y sin botón de respuesta (spec avisos-configurables)
- Decisión de la persona responsable: los mensajes sin atender de una conversación se acumulan en un solo aviso que se actualiza («María López · 3 mensajes» con las últimas líneas), como WhatsApp. Reemplaza el tope de «un aviso por conversación cada 2 minutos» ratificado antes: el primer mensaje suena y los siguientes actualizan el aviso sin sonar.
- Las fotos, videos, audios, documentos y ubicaciones se muestran con un emoji y un texto corto. Los audios van sin duración (WhatsApp no la envía con el mensaje y medirla exigiría descargar cada audio). Los stickers dependen de que el canal de WhatsApp los reconozca como tipo propio: hoy llegan como texto vacío.
- Sin botón «Responder» en el aviso: el iPhone no admite botones en avisos web y escribir la respuesta dentro del aviso no funciona de forma fiable en ninguna plataforma. Tocar el aviso ya abre la conversación. Queda como idea para más adelante.
- El aviso se cierra al abrir la conversación en ese dispositivo. No se sabe aún cómo se comporta iOS al reemplazar un aviso con la misma etiqueta: se comprueba a mano al implementar.

## 2026-12-03 — Avisos: número de «sin leer» sobre el icono de la app (spec avisos-configurables)
- Decisión de la persona responsable: la app instalada muestra sobre su icono cuántas conversaciones tiene la persona sin leer, como WhatsApp. Es el mismo número de la vista «No leídas» de la bandeja (personal y con el alcance de su rol).
- Se mantiene al día dentro de la app y, con la app cerrada, cada aviso de mensaje nuevo lleva el número actual y el service worker lo pone. Los avisos de asignación, respuesta vencida y contacto nuevo no lo actualizan: el número se corrige al abrir la app o con el siguiente mensaje.
- Funciona donde el navegador admite el número sobre el icono (Chrome y Edge de escritorio, Android y iPhone con la app instalada). Donde no, no pasa nada. No se cambia el título de la pestaña del navegador.
- Al salir de la sesión el número se quita.
- Se descartan por ahora: horario de silencio, aviso de prueba, icono pequeño para Android, sonidos por tipo y aviso por mención.

## 2026-12-04 — Sonido, silenciar y favoritos en la Bandeja (spec bandeja-sonido-silenciar-favoritos)
- Decisión de la persona responsable: suena un tono al llegar un mensaje, y se puede silenciar todo, activar todo o silenciar un chat a la vez.
- Un chat silenciado no suena ni envía push, pero sigue en la lista con su número de no leídos. Opciones consideradas: solo apagar el tono (descartada: el push seguiría llegando y confunde).
- El interruptor general apaga tono y push de todos los chats de esa persona, y al activar todo los silencios por chat se conservan. Opción considerada: solo el tono dentro de la app (descartada).
- Favoritos: estrella por chat y «Favoritos» como opción del botón Listas, con contador; son de cada persona, distintos de Fijar.
- Propuestas por quien redactó la spec, pendientes de ratificar: duraciones 8 horas / 1 semana / siempre, tope de un tono por chat cada 5 s y uno general cada 2 s, tono único sin elegir.

## 2026-12-04 — Plan de sonido, silenciar y favoritos (plan bandeja-sonido-silenciar-favoritos)
- El silencio por chat y los favoritos viven en `ConversationUserState` (tres columnas nuevas: `favoritedAt`, `mutedUntil`, `mutedForever`), no en una tabla nueva. Se descartó guardar el silencio en el navegador: no acompaña a otro equipo ni puede frenar el push.
- El interruptor general es una clave más del catálogo de avisos (`silencio`, por defecto No), no una tabla ni una columna de vista. Así el servidor la lee con el mismo servicio de preferencias y la interfaz la muestra con las demás.
- El tono se genera en el navegador (sin archivo de sonido); la decisión de si suena es una función pura con tiempo inyectable para probarla.
- Si el detalle del chat no se puede pedir al decidir el tono, no suena (mejor callar que sonar sobre un chat que podría estar silenciado).
- La migración es aditiva (nivel 2 de `rsc risk`): requiere aprobación humana del merge.

## 2026-12-04 — Plantillas de Meta, parte 2 (spec plantillas-gestion)
- Permiso para gestionar plantillas: persona por persona, lo da el propietario o administrador en Equipo.
- Alcance: texto, pie, botones y encabezado con imagen, video o documento.
- Sin aviso automático de Meta: el estado se actualiza con el botón.
- Suposición a confirmar al aprobar la spec: la copia del archivo se guarda en la base de datos hasta que exista almacenamiento de adjuntos.

## 2026-12-04 — Plantillas: el archivo del encabezado se elige en cada envío

La persona responsable pidió que la imagen, el video o el documento de una plantilla no quede atado a ella. Meta lo permite: la muestra solo sirve para la revisión. Decisión: archivo fijo opcional por plantilla (se pone y se quita en Ajustes); sin él, se pide en cada envío; con él, se puede cambiar solo para un envío. Las automatizaciones y los recordatorios exigen archivo fijo. El archivo de un envío no se guarda en Redzy: se sube a WhatsApp y queda como adjunto del mensaje. Detalle en la [spec](specs/plantillas-gestion.md), criterios B27–B33.

## 2026-12-04 — Plantillas y canales más fáciles de usar (spec plantillas-canales-ux)
- Alcance elegido por la persona responsable: rediseño ordenado (mismo estilo visual, mejor organización), en tres entregas con base `desarrollo`.
- Plantillas se queda dentro de la pestaña Canales de Ajustes; no tiene pestaña propia.
- Las plantillas se muestran con su nombre en palabras normales («Seguimiento general») y el nombre de Meta en pequeño. Los datos se llaman «Dato 1», sin llaves.
- Las pruebas de navegador del selector simulan abierta la ventana de 24 h: los datos de demostración envejecen y, sin eso, fallan solas con el paso de los días.

## 2026-12-05 — Difusiones: versión 2, envío masivo sencillo (spec difusiones)
- La persona responsable dejó la versión 1 (horario legal, cupo, tandas, pausas, bajas por palabra, costo): demasiado grande para ver un primer envío. Opciones vistas: seguir con la versión 1, recortarla a tres entregas, o reescribir el requerimiento. Eligió reescribirlo.
- Redzy no pone horarios ni restricciones a los envíos masivos: cada cliente responde por los suyos y lo confirma con una casilla obligatoria en cada envío. Cambia lo que piden DIF-2, DIF-3, DIF-4 y DIF-7 del PRD. Riesgos anotados en la spec: cupo diario de Meta, calidad del número y leyes 2300 y 1581.
- Los contactos de baja o bloqueados sí quedan fuera: es una marca que el cliente ya puso.
- El informe es un resumen general por fila (destinatarios, enviados, entregados, vistos, fallidos, respondieron). Sin lista por persona ni motivos en pantalla. Exportar la información de un masivo será una función aparte; el estado y el error de cada destinatario se guardan desde ya.
- Del código de la versión 1 se recupera el permiso y las tablas base; lo demás se quita en vez de dejarlo apagado (plan difusiones, §1).

## 2026-12-05 — Difusiones: asistente de cuatro pasos (T14)
- Plantillas por número: no hay una ruta que las liste por canal fuera de un chat, así que la pantalla usa `GET /api/templates` y deja las aprobadas, sin `unsupported`, de la cuenta de WhatsApp del número elegido (simulados: las de ejemplo; reales: las de su `wabaId`), la misma regla del servidor. El servidor vuelve a comprobarlo al enviar.
- El archivo de la cabecera sale de la biblioteca de la cuenta (`GET /api/library`, `POST /api/library` para subir uno nuevo), porque la difusión guarda un `mediaFileId`; el chat, en cambio, sube un archivo suelto.
- Fechas de los filtros: «antes de» = antes de que empiece ese día en Colombia; «después de» = desde que termina ese día. Programar manda `AAAA-MM-DDTHH:mm:00-05:00` (Colombia no tiene horario de verano), sin importar la zona del navegador.
- Sin borradores: el asistente solo guarda en memoria de la pantalla. Al salir con datos se avisa (botón Cancelar y `beforeunload`); los enlaces del menú no se interceptan.
- Llave de envío (`requestKey`): una por definición exacta (definición + hora); se repite en reintentos iguales y cambia si algo cambia o si el servidor dijo que la llave ya se usó.
- `ApiError` ahora trae el cuerpo de la respuesta (`body`) para leer cifras como el tope; nunca se muestra tal cual.

## 2026-12-06 — Difusiones: ronda de arreglos de la T14
- Una fecha de filtro escrita pero inválida (año de 5 cifras, antes de 2000, después de 2100, día que no existe) nunca se descarta en silencio: se avisa junto al campo («Revisa esta fecha») y el paso 3 no avanza. Los campos están acotados de 2000-01-01 a 2100-12-31.
- El resumen del último paso dice a quién va: «Audiencia: todos los contactos» (resaltado) o los filtros en palabras.
- Un filtro guardado que ya no existe (etiqueta borrada, responsable desactivado) se quita al ver la lista nueva y se avisa («Quitamos un filtro que ya no existe»). Al cambiar de cuenta activa el asistente empieza de cero (se remonta con la cuenta como clave).
- La casilla de responsabilidad vale solo para la difusión que se tenía a la vista al marcarla: si cambia cualquier dato de la definición, se desmarca.
- Errores: un 400 de validación nunca muestra el texto del servidor; un 404 o 422 de negocio sí, salvo que traiga claves internas (`body.2`, `header.x`, `variables`…), y entonces se usa una frase fija. Un 401 sin renovar dice «Tu sesión se cerró. Vuelve a entrar.».
- Reintento del mismo envío programado: si la firma coincide con la llave guardada, la pantalla no dice «ya pasó» por su cuenta; decide el servidor. «No se enviará dos veces» solo se promete si no se cambia nada.
- Cambiar de número reinicia siempre plantilla, datos y archivo.
- NO se hizo: avisar al salir por un enlace del menú. Next 16 solo da `onNavigate` en `<Link>`; no alcanza a `router.push` (paleta Ctrl K), al botón Atrás del navegador ni a los enlaces del celular (`mobile-nav.tsx`, `user-menu.tsx`, archivos de otra entrega). Un aviso a medias sería peor que ninguno; se dejó como está (Cancelar y cerrar o recargar sí avisan).

## 2026-12-06 — Difusiones v2, T16: carga de contactos por archivo (decisiones técnicas)
- **Teléfonos de un archivo.** País por defecto 57 (un móvil de 10 dígitos que empieza por 3 recibe el 57). Un fijo de 10 dígitos que empieza por 6 NO lo recibe: queda tal cual, sin país. Se acepta `3001234567.0` (Excel lo guardó como decimal) y la notación científica exacta (`3.001234567E9`); si perdiera dígitos, es inválido. Se quitan `+` del inicio, espacios (también duros), guiones, puntos y paréntesis; si queda algo que no es un dígito (letras, «ext 12», un `+` en medio, un decimal real como `.5`) el teléfono es inválido: nunca se inventa un número juntando dígitos sueltos. La regla vive en `classifyImportedPhone` y solo la usa la carga: la bandeja y WhatsApp siguen con `normalizePhone`.
- **Motivo de una celda inválida.** Un teléfono con letras o ilegible sale `NOT_LOADED` («no se pudo cargar»), igual que un contacto que el asesor no puede ver (M18). `NO_PHONE` es solo la celda vacía.
- **La carga NO emite `lead.tagged`.** Etiquetar a las 5 000 personas de una carga no debe lanzar 5 000 automatizaciones ni 5 000 avisos. La etiqueta se guarda por lotes (`personTag.createMany`). Sí se publica `contact.created` por cada contacto nuevo, en un solo lote (`EventsService.publishMany`).
- **Forma guardada de una fila.** `ContactImportRow.data` es un arreglo de textos por posición; los títulos viven una sola vez en `ContactImport.columns` (tope de 120 caracteres por título, sin repetidos). Evita que cada fila repita los títulos (200 títulos × 1 000 caracteres × 5 000 filas) y que un título como `__proto__` sea llave de nada. Tope del total guardado: 20 MB de texto; si pasa, 422 `IMPORT_TOO_MUCH_CONTENT`.
- **Confirmar.** Una sola confirmación a la vez por carga (candado de la base por carga); lo que escribe en la carga (personas de las filas, columnas, `confirmedAt`, auditoría) va en una transacción. Una segunda confirmación devuelve lo guardado (con las columnas que de verdad se usaron). La auditoría no lleva `created`: tras un reintento a medias no se puede saber cuántos contactos se crearon en el primer intento.
- **Vencimiento.** Las filas de una carga se borran a los 30 días (R24) salvo que una difusión programada la use (R41); las cargas nunca confirmadas de más de 30 días se borran enteras. El barrido corre una vez por hora. Confirmar una carga sin filas da 422 `IMPORT_EXPIRED`.
- **Pendiente de la persona responsable (M18).** Hoy los contactos nuevos se aceptan y los ajenos a un asesor salen `NOT_LOADED`; no se cambió.
- **Rol de quien subió.** `ContactImport` no guarda el rol de quien subió la carga; la restricción de un asesor se decide con su rol al confirmar. Si ascendió entre subir y confirmar, la restricción se pierde. Para cerrarlo haría falta una columna (migración); se deja propuesto.

## 2026-12-06 — Difusiones v2, T18: ronda final de la carga por archivo
- **Las cargas sin confirmar vencen a las 24 horas** (antes 30 días). Una carga que se leyó y nunca se confirmó se borra entera (ficha y filas) a las 24 h; el barrido corre cada hora, así que viven entre 24 y 25 h. Las filas de las cargas confirmadas siguen a 30 días (R24) y ninguna se toca si una difusión programada la usa (R41). Motivo: con 30 días, quitar el archivo antes de confirmar dejaba la carga contando en las 20 sin confirmar por persona durante un mes, sin ruta para liberarla. La constante se llama `UNCONFIRMED_IMPORT_TTL_HOURS`. El borrado repite `confirmedAt: null`: si una confirmación termina entre buscar y borrar, esa carga ya no es abandonada y se conserva. El texto de `IMPORT_TOO_MANY_PENDING` dice ahora «Se liberan solos en un día; si necesitas subir ya, avisa a soporte.»
- **Fila de espera de confirmaciones: 3 en total y 2 por cuenta.** `ImportQueue.run(accountId, tarea)`. Una cuenta con muchas cargas no deja afuera a las demás: quien espera de otra cuenta adelanta a los de una cuenta que ya tiene sus 2 lugares (por orden de llegada entre los que pueden entrar). Quien espera más de 60 s recibe 503 `IMPORT_BUSY`. La fila vive en cada proceso (no se comparte entre procesos); es un freno de conexiones de la base, no una cuota.
- **Descartar una carga pasa por el mismo ritmo que confirmar** (10 por minuto por persona, mismo cupo) antes de abrir ninguna transacción, y **no espera al candado**: usa `pg_try_advisory_xact_lock` y, si la carga se está confirmando, responde 409 `IMPORT_BUSY_CONFIRMING` al momento. Esperar retenía una conexión hasta el final de una confirmación que puede durar minutos. La pantalla ignora los errores del descarte, así que un 429 o un 409 no se le muestran a nadie; la carga se libera sola a las 24 h.
- **Las pruebas de tiempo del lector son relativas, no absolutas.** Un umbral de 1 000 ms falla en una máquina ocupada aunque el lector esté bien. Ahora cada ataque se mide a un tamaño y a otro 10 veces mayor (mejor de 3 corridas) y se exige que el tiempo suba menos de 40 veces (lineal ≈ 10×, cuadrático ≈ 100×); un techo de 10 s queda solo como red. La prueba de «cede el control al servidor» exige una respiración por cada 32 ms de trabajo, no un número fijo. Una prueba de la propia comparación comprueba que detecta un coste cuadrático y deja pasar uno lineal.
- **Las pruebas contra el servidor real de la carga usan teléfonos fijos** (rango inventado 57300000xxxx), así que los contactos se reutilizan entre corridas, y borran en `finally` la etiqueta «Carga e2e-…» con `DELETE /api/tags/:id`. No hay ruta para borrar contactos ni una carga confirmada: esas fichas quedan hasta que el barrido borre sus filas a los 30 días.

## 2026-12-06 — Difusiones v2, cierre de la entrega 5
- **M18 se queda como está** (decisión de la persona responsable). Un asesor que sube el teléfono de un contacto de otro asesor sigue viendo «no se pudo cargar», igual que un teléfono ilegible; las filas rechazadas siguen visibles para el asesor. *Por qué:* decir «ese contacto es de otro» revelaría quién es cliente de quién.
- **Solo se lee la primera hoja visible** de un `.xlsx`, y el lector no usa bibliotecas externas (menos superficie de ataque; los topes viven en un solo sitio).
- **El nombre del archivo se vuelve el nombre de la etiqueta** de la carga, visible para toda la cuenta.
- **La ficha de una carga confirmada se conserva** (cantidades y etiqueta); solo sus filas vencen a los 30 días.
- **Un gerente puede confirmar o descartar la carga de otra persona de su cuenta.** Pendiente de confirmar con la persona responsable.
- **Deuda de la entrega 3, ya aplicada y ahora escrita:** no hay borradores (se envía ahora o se programa; una programada solo se cancela); la difusión de un asesor llega solo a sus contactos; no se cambia el rol de una persona con difusiones programadas o enviándose; una difusión enviándose termina aunque se desactive a quien la creó; el tope de destinatarios es el límite de Meta, máximo 10 000, y 5 000 si no se puede leer.

## 2026-12-11 — Bandeja: siguiente mensaje programado (plan)
- **Se reutiliza `ScheduledReminder`** con un tipo nuevo `TEXT` y una columna `body`, en vez de una tabla nueva: un solo programador por minuto, mismo reclamo atómico y misma recuperación de envíos interrumpidos. Un índice único parcial garantiza un solo texto activo por conversación.
- **Tope de la hora:** cierre de la ventana de 24 h menos 2 minutos; el envío vuelve a revisar la ventana y que el cliente no haya escrito, y falla con nota si no se cumple.
- **El envío programado se comporta como una respuesta humana** (a nombre de quien lo programó, `clientId` `sm:<id>`, prefijo reservado).
- **La IA y las tareas viejas no cambian:** la tarea sugerida por la IA se muestra como borrador («Usar este texto») y las tareas abiertas siguen visibles; no se migra nada.

## 2026-12-11 — Bandeja: siguiente mensaje programado (programación)
- **La sugerencia de la IA no se copia como texto del cliente.** El resumen de la IA trae una «siguiente acción» escrita como instrucción para el asesor («Dar seguimiento con información de precios»). Copiarla al formulario sería mandarle al cliente una instrucción interna. La franja la sigue mostrando como la tarea sugerida, con el botón «Escribir el mensaje» que abre el formulario vacío. Cambia la redacción del plan («Usar este texto»); no cambia el criterio de la spec (la IA no programa nada por su cuenta). Pendiente de la persona responsable: si prefiere que la IA redacte un texto dirigido al cliente (otro cambio).
- **La cancelación por respuesta del cliente usa el evento `message.received`** (ya existente) en vez de una llamada directa desde Inbox: Reminders ya depende de Inbox y la regla 4 de la constitución prohíbe ciclos. El envío revisa `lastInboundAt` justo antes de mandar; esa revisión es la garantía y el evento solo hace que se vea al instante.
- **El envío programado reutiliza `sendFromUser`** con el alcance de quien lo programó (rol leído de su membresía activa), así hereda las mismas reglas de canal, ventana y efectos que una respuesta a mano, y el `clientId` `sm:<id>` evita el doble envío.
- **Quien programó y ya no está activo:** el mensaje no sale y queda como fallido con nota (no «cancelado»); el resultado es el mismo y así se ve.

## 2026-12-11 — Llamadas de WhatsApp, fase 1 (plan)
- **El audio va en el navegador, sin servidor de medios.** Meta manda su oferta de audio, el navegador arma la respuesta y el audio va directo entre ambos; el servidor del CRM solo pasa las órdenes (contestar, rechazar, colgar). Se descartó un servidor de audio propio: más control, pero otro servicio que operar en el VPS. Costo: la grabación de la fase 2 probablemente use la que ofrece Meta.
- **Contestar en dos pasos (`pre_accept`, luego `accept`)** con el mismo SDP, para no perder las primeras palabras, como recomienda Meta. Si en la prueba real da problemas, se contesta solo con `accept`.
- **El horario de llamadas vive en Meta**, por cuenta; el CRM lo lee y lo escribe en los ajustes del número. Evita dos copias que se desfasen.
- **La fila de la llamada en el chat es un `Message` de tipo `CALL`** y la tabla `Call` guarda el estado. Migración aditiva; es de nivel 2 y necesita aprobación humana.
- **Las llamadas que entran se asumen sin costo**, según la documentación de Meta y lo dicho por la persona responsable; se revisa en la cuenta de Meta tras la primera llamada real.

## 2026-12-11 — IA que aprende de las correcciones (plan)  (feature: ia-entrenamiento)
- **El producto es un ARM** (CRM con IA operativa bajo supervisión humana). Esta entrega es el paso 1 y 2 del orden aprobado: registro de correcciones y modo entrenamiento; la IA operativa revisora, los módulos operativos y la cadena de varios proveedores gratis (con Nemotron) son entregas aparte.
- **La sugerencia se enlaza al envío por conversación, no por un id en el cuerpo del envío.** Hay a lo sumo una pendiente por chat (índice único parcial). El módulo de IA se entera de lo enviado escuchando `message.sent` y leyendo el texto con `InboxService.messageForSystem`. Así Inbox no conoce a la IA (regla 4) y no cambia el contrato de envío. Costo: un texto sin relación se detecta por parecido bajo (umbral 0.3).
- **El parecido se mide con coeficiente de Dice sobre bigramas de caracteres** del texto normalizado: barato, sin dependencia nueva, tolera ediciones pequeñas.
- **Limitación aceptada:** al responder una persona, la IA se pausa en ese chat (ya existe), así que el entrenamiento mide la primera respuesta de cada chat y el botón «Sugerir».
- **Cambiar el modo = dueño y administración** (la ruta de configuración que ya existe); la gerencia lo ve.

## 2026-12-11 — Reintentos al guardar propuestas simultáneas  (feature: ia-entrenamiento, task: T004)
Context   — Una prueba con la base real mostró que 3 propuestas a la vez en el mismo chat chocaban con el índice de «una pendiente por chat» y fallaban con un solo reintento.
Options    — Un reintento; hasta 4 intentos; bloqueo explícito por chat.
Decision   — Hasta 4 intentos antes de dejar subir el error.
Why        — Cada choque deja pasar a otra petición; es lo más simple y la prueba real lo cubre.

## 2026-12-12 — Llamadas de WhatsApp, fase 1 (análisis)
- **No hay acceso por chat en el CRM:** solo cuenta y rol. El criterio «chat sin acceso» pasó a «persona de otra cuenta»; si algún día hay acceso por chat, el reparto del aviso lo respeta.
- **El aviso de llamada sin nadie conectado respeta «Silenciar todos los avisos»** y no tiene ajuste propio en la fase 1.
- **3 PR en vez de 6:** núcleo y horario, pantalla y registro, cierre y prueba real; cada uno se nota al probar.

## 2026-12-11 — Reparto del aviso, SDP reenviado y horario en Meta  (feature: llamadas-fase-1-entrantes, tasks: T010, T014, T018)
Context   — Al implementar la parte 1 hubo tres puntos que el plan dejaba abiertos.
Options    — (a) `destinatarios` devuelve un booleano de push o la lista de quién; (b) guardar el SDP de respuesta en el servidor o que el cliente lo reenvíe en `audio-conectado`; (c) guardar el horario en la base del CRM o leerlo y escribirlo en Meta.
Decision   — (a) lista `pushA`; (b) el cliente reenvía el SDP; (c) el horario vive en Meta para números reales (en los de prueba, en `settings.llamadas`).
Why        — (a) la parte 3 necesita saber a quién avisar; (b) no se guarda audio ni respuestas de más en el servidor; (c) Meta es quien decide si la llamada suena, una copia local podría contradecirla.

## 2026-12-11 — Qué se arregla ya y qué se deja a la parte 3 tras la revisión  (feature: llamadas-fase-1-entrantes, tasks: T021)
Context   — Los tres revisores de la parte 1 no hallaron bloqueantes pero sí defectos reales de reintentos, orden de avisos y cierres por tiempo.
Options    — (a) arreglar todo ahora, incluido el barrido de llamadas conectadas y el push sin nadie conectado; (b) arreglar lo que rompe la parte 1 y dejar a la parte 3 lo que ya estaba planeado allí.
Decision   — (b). Se arreglan los defectos propios de la parte 1. El barrido de 4 h, el corte por desconexión y el push sin nadie conectado siguen en T029–T031.
Why        — Esas piezas ya tienen tarea y prueba prevista en el plan; adelantarlas mezcla partes y agranda esta PR sin hacerla más visible.

## 2026-12-12 — El asesor y las llamadas: ver lo suyo, contestar como el aviso  (feature: llamadas-fase-1-entrantes, task: T021)
Context   — El revisor de seguridad notó que un asesor podía listar las llamadas de una persona que su ficha le niega, y contestar una llamada asignada a otro.
Options    — (a) limitar todo por asesor asignado; (b) limitar solo lo que se ve (la lista) y dejar contestar igual que el aviso (asignada si está conectada, si no todo el equipo).
Decision   — (b). `GET /calls/persona/:id` usa la misma regla de la ficha; contestar/rechazar siguen abiertos al equipo que escribe.
Why        — La especificación manda que, sin la persona asignada conectada, el aviso (y por tanto el poder contestar) sea de todo el equipo; limitar la API lo rompería. Mostrar historial sí debe respetar «el asesor ve solo lo suyo».

## 2026-12-13 — Seguimientos: descarte con aprobación, historial y festivos
Context   — La responsable pidió motivo y aprobación al descartar, historial de cambios, avisos de festivos y horario, y tarea fijada.
Options    — (a) historial en una tabla aparte o en la misma tarea; (b) aprobación para todos o solo para el asesor; (c) horario configurable por empresa o fijo por ahora.
Decision   — (a) columna `history` en la tarea, con los últimos 50 cambios; (b) solo el asesor pide aprobación: gerencia y administración descartan directo; (c) festivos de Colombia y horario fijo (lunes a viernes 8–18, sábado 8–13), que avisa pero no impide agendar. La tarea fijada es igual para todo el equipo.
Why        — Es lo más simple que cumple lo pedido; `businessHours` de la cuenta aún no tiene pantalla donde llenarse.

## 2026-12-13 — Etapa 01, plan Básico: IA por cuenta, cobro y aprobación de Meta
Context   — Al planear la etapa 01 (vender el plan Básico sin intervención del equipo) había que cerrar cómo arranca la IA de una cuenta nueva, cómo se cobra y qué depende de terceros. Documentos: [PRD](../producto/etapa-01-prd.md) y [Tareas](../producto/etapa-01-tareas.md).
Options    — IA: (a) solo llave de la plataforma para todas las cuentas; (b) solo llave propia de cada cliente; (c) IA de arranque de la plataforma con tope diario más llave propia opcional. Cobro: renovación con enlace manual cada mes o cobro recurrente de Bold.
Decision   — (c) para la IA: la cuenta nueva responde con la IA de arranque y el cliente puede conectar hasta tres llaves gratuitas propias. El plan cuesta 80.000 pesos al mes, con prueba de 5 días, cobro recurrente de Bold y bloqueo automático al vencer. La aprobación de Redzy en Meta (tarea B0, con video) se envía antes que todo lo demás.
Why        — Una sola llave gratuita de plataforma no alcanza para cien cuentas porque el cupo se reparte; solo llave propia deja la prueba de 5 días sin IA hasta que el cliente la configure. La persona responsable confirmó que Bold permite cobro recurrente y que Meta exige el video.
Coexistencia — La tarea B2 (coexistencia con la app del teléfono) chocaba con la regla 12 de la constitución («sin coexistencia»). La persona responsable aprobó permitirla el 2026-12-13 y la regla se enmendó (v1.2.0): solo la coexistencia oficial de Meta, nunca Baileys ni WhatsApp Web.
Pendiente  — Si la IA incluida pasa a llave de pago se decide con el uso de las primeras 10 cuentas.

## 2026-12-13 — Etapa 01: acompañamiento, soporte y documentos por módulos
Context   — La persona responsable pidió que el cliente nunca quede solo y que los documentos de la etapa fueran largos, didácticos y por módulos. Documentos: [PRD](../producto/etapa-01-prd.md) y [Tareas](../producto/etapa-01-tareas.md).
Decision   — Redzy, la mascota, da un tour de bienvenida opcional; hay videos de capacitación y un tutorial dentro de «Conectar WhatsApp»; un WhatsApp de asistencia del equipo está siempre a la vista, y al pagar el equipo crea un grupo de WhatsApp de soporte dedicado. Tareas nuevas: C4, C5, C6 y A7. Redzy asistente ejecuta solo lo que la plataforma ya permite hacer a mano. Cada tarea lleva su criterio de celular y toda pantalla cumple un estándar común (375 px y 1366 px).
Why        — El plan se vende sin intervención del equipo, así que la guía y el soporte tienen que estar dentro del producto. El grupo de soporte se crea a mano porque no se ha comprobado que WhatsApp permita crearlo de forma automática.
Fuente     — Los dos documentos y sus páginas se generan desde `02-DOCS/wiki/producto/etapa-01/datos.mjs` con `generar.mjs`; se edita ese archivo, no los generados.

## 2026-12-13 — Etapa 01: ingreso con Google y Facebook, y Meta en un solo frente
Context   — La página de ingreso ya muestra los botones de Google y Facebook, pero no están conectados (el propio código lo anota como «aún sin conexión»). La persona responsable pidió que funcionen y que todo lo de Meta lo lleve una sola persona.
Decision   — Tareas nuevas A8 (ingresar con Google) y A9 (ingresar con Facebook), en la tanda 2. Edwin lleva todo lo de Meta: aprobación de la aplicación (B0), conexión guiada de WhatsApp (B1) e ingreso con Facebook (A9). Para emparejar la carga, la auditoría (G2, G3), el administrador en celular (U8) y el botón web (E4) pasan a Diego; las llaves de IA de la plataforma (D6) a Juan Pablo; el soporte dedicado (A7) a Fabián.
Why        — El ingreso con Facebook y la conexión de WhatsApp usan la misma aplicación de Meta y la misma aprobación: repartirlos entre dos personas duplicaría el trámite.

## 2026-12-13 — C3: el flujo de primer contacto se lanza al momento
Context   — A quien nunca escribió solo se le puede escribir con una plantilla; un flujo con texto libre fallaría. Hasta ahora los flujos solo se podían programar desde el chat.
Options   — Lanzar al momento, ofreciendo solo flujos que empiezan con plantilla; o reutilizar «Programar».
Decision   — La persona responsable eligió «Lanzar ya». Solo se ofrecen flujos en los que todos los caminos llegan a una plantilla (que se pueda enviar sola por ese canal) sin texto libre ni esperas antes. Si la plantilla sale y un paso posterior falla, cuenta como iniciado y se avisa en el chat.
Why        — «Iniciar» significa ahora, y así no se ofrece un flujo que WhatsApp vaya a rechazar.

## 2026-12-13 — C6: cómo se muestra la ayuda por WhatsApp  (feature: c6-whatsapp-asistencia)
Context   — La ficha pide un botón fijo que abra WhatsApp y además un texto sobre el grupo de soporte.
Options    — (a) el botón salta directo a WhatsApp y el texto va en otra pantalla; (b) el botón abre un cuadrito con el enlace y el texto.
Decision   — (b). En celular sube desde abajo. El número se incrusta al compilar (`NEXT_PUBLIC_SOPORTE_WHATSAPP`) hasta que A7 lo deje cambiar desde el administrador.
Why        — El texto y el enlace del grupo quedan donde la persona pide ayuda, con un toque más.

## 2026-12-13 — U11: etapas de la ficha en celular  (feature: u11-etapas-ficha-celular)
Context   — En celular las etapas con nombre no caben en una fila y los textos se montan. La tarea pide ver «la etapa actual y el número de las demás».
Options    — (a) círculos numerados sin nombre; (b) un contador «+N». En el panel del Embudo en computador (angosto): solo círculos, o conservar los nombres.
Decision   — (a), elegido por la persona. En computador el panel conserva los nombres mientras quepan sin montarse (variante `con-nombres`); la persona dejó esa parte a criterio («como quede mejor»).
Why        — Con círculos se puede seguir moviendo de etapa de un toque. Como el número no dice el nombre, al mover sale un aviso con la etapa y en computador el nombre aparece al pasar el mouse.

## 2026-12-14 — D5: IA de arranque (tope por plan, cuenta interna, entrenamiento)
Context   — La IA de arranque usaba un tope único para todas las cuentas, caía a la IA de prueba si faltaban llaves en el servidor, no distinguía «tope agotado» de «IA caída» y la cuenta nueva nacía respondiendo sola.
Decision   — (1) La cuenta nueva nace en modo entrenamiento: la IA propone y una persona envía. (2) Tabla `PlanAiCap` (plan → tope diario) con un tope por plan; un plan sin fila usa `AI_PLATFORM_DAILY_CAP`. Plan Básico: 400 llamadas al día (decidido por la persona responsable; cálculo: máx. 50 chats al día, unas 6 a 8 respuestas por chat más etiquetas y resúmenes; se revisa con las primeras 10 cuentas). (3) Campo `Account.internalTeam`: solo esas cuentas pueden responder con la IA de prueba; a un cliente sin IA disponible se le avisa. (4) Si fallan los pasos propios de una cuenta, responde la IA de arranque. (5) El día del tope se cuenta con la zona horaria de la cuenta. (6) Al agotarse el tope el chat pasa a una persona con un aviso y el botón «Conectar mi IA». (7) Etiquetar y resumir un chat que atiende una persona no gasta tope (`AiUsage.countsForCap`); responder y sugerir sí.
Why        — El PRD (M10) pide IA real desde el primer chat, tope diario por plan, respaldo con la de arranque y que la IA de prueba nunca responda a un cliente real.
Pendiente  — Acordar con Edwin (A6) que `PlanAiCap` sea la tabla única que él hará editable; falta que el cliente vea y acepte que Gemini y OpenRouter gratis pueden usar sus conversaciones.

## 2026-12-14 — U1: sin IA de prueba en cuentas de clientes  (feature: u1-sin-ia-de-prueba)
Context   — D5 ya dejó la cadena vacía para una cuenta de cliente cuando el servidor no tiene llaves, pero quedaban puertas abiertas: se podía probar o guardar la IA de prueba a mano, la pantalla no decía nada con la cadena vacía y «Sugerir», «Resumir» y «Probar el agente» devolvían un error genérico.
Options    — (a) borrar la IA de prueba; (b) limitarla a cuentas internas y a pruebas; (c) dejarla y solo avisar.
Decision   — (b). La IA de prueba (`mock`) existe solo para cuentas internas: `probe()` y guardar pasos la rechazan en cuentas de cliente. Sin IA, la vista trae `noAiAvailable` y la pantalla dice «No hay IA disponible en esta cuenta»; las tres acciones del asesor responden 503 con un mensaje claro; el chat pasa a una persona y el análisis en segundo plano se omite sin fallar.
Why        — El PRD (M10) pide que la IA de prueba nunca responda a un cliente real y que, si no hay IA, la app lo diga con claridad en vez de responder mal.
Pendiente  — Acordar con Edwin (U2, D1) que ninguno de los dos borre `mock`: solo se limita a cuentas internas.

## 2026-12-14 — D6: llaves de IA de la plataforma desde el panel  (feature: d6-llaves-plataforma)
Context   — Las llaves de la IA de arranque solo se leían de variables del servidor; cambiarlas exigía tocar el servidor. Los proveedores preguntan por la llave sin esperar (`hasPlatformKey`).
Options    — (a) leer la base en cada llamada; (b) guardar en la base y mantener una copia descifrada en memoria; (c) dejar solo las variables del servidor.
Decision   — (b). Tabla `PlatformAiKey` (una fila por proveedor y puesto: principal o respaldo; cifrada AES-256-GCM; solo se guarda a la vista el final) y `PlatformAiKeyChange` (quién puso, quitó o probó cada llave; nunca guarda la llave). Orden de uso decidido por la persona responsable: llave principal del panel, respaldo del panel y, al final, la del servidor. La pausa por fallo ahora distingue la llave. Los topes por plan siguen en `PlanAiCap` (D5); D6 los edita desde `admin/ai/platform/plan-caps`.
Why        — El PRD (M15) pide que el equipo ponga, pruebe y cambie las llaves sin tocar el servidor, y que nunca se muestren completas (reglas 7 y 10).
Pendiente  — Acordar con Fabián (A7) que no cree otra tabla de ajustes de plataforma; con Edwin (A6) que los topes sigan en `PlanAiCap`; con Diego (U8, G3) la entrada en el menú del celular y el uso de `PlatformAiKeyChange` en la auditoría.

## 2026-12-14 — U7: un solo nombre, «Redzy»  (feature: u7-un-solo-nombre)
Context    — Convivían «Bot», «IA», «Agente» y «Redzy» para lo mismo. Las agencias pueden tener marca propia y cada cuenta puede ponerle nombre a su agente.
Options    — (a) las agencias con marca propia ven su marca; (b) todas ven «Redzy». Alcance: (c) solo bandeja, menú y pantalla de IA; (d) todo el producto.
Decision   — (b) y (d), elegidas por la persona responsable. No cambian: el nombre que la cuenta puso a su agente, «Bot» de los flujos automáticos, «IA» como tecnología (proveedores, llaves, gasto), el panel interno ni las páginas de ingreso y privacidad. Las notas ya guardadas conservan el texto viejo.
Why        — La tarea se da por hecha cuando la IA se llama Redzy en todo el producto.
Pendiente  — D1 y U9 (asistente Redzy con sitio fijo) deben decidir cómo conviven con la entrada «Redzy» del menú, que hoy abre la configuración de la IA.

## 2026-12-14 — D3: Conecta tu IA (guía de tres pasos, hasta tres llaves)  (feature: d3-conecta-tu-ia)
Context   — La pantalla de proveedores ya permitía elegir, pegar y probar llaves y encadenar hasta 5 pasos, pero una persona no técnica no sabía de dónde sacar la llave, el aviso de datos desaparecía al pegar una llave propia y la pantalla hablaba de modelos.
Options    — La guía cubre (a) solo los tres proveedores gratuitos (Groq, Gemini, OpenRouter) o (b) también OpenAI y Claude de pago.
Decision   — (a), elegido por la persona responsable; OpenAI y Claude siguen disponibles en la pantalla técnica, sin guía. La cadena pasa de 5 a 3 pasos (servidor y pantalla). La guía solo configura la cadena de atención al cliente: pone las llaves propias primero (con su id, para que el servidor conserve las ya guardadas), deja la gratuita de la plataforma de respaldo y nunca pasa de tres; la cadena de trabajo interno no se toca. Una llave propia de Gemini u OpenRouter también muestra el aviso de privacidad (no se sabe si la llave es gratuita) y la guía pide aceptarlo antes de guardar. «Volver a la IA incluida» deja la cadena gratuita de la plataforma. Sin migración ni cambio de cifrado.
Why        — El PRD (M10) pide que un cliente no técnico conecte hasta tres llaves gratuitas con una guía, las pruebe y vea su consumo sin términos técnicos; la regla 10 se mantiene (llaves cifradas y con máscara).
Pendiente  — Cambiar las ilustraciones de `frontend/public/guia-ia/` por capturas reales de cada proveedor; U6 pliega lo técnico en «Avanzado» y pasa el consumo a porcentaje del plan; las cuentas con más de 3 pasos guardados deben quitar los que sobran para volver a guardar.

## 2026-12-14 — A1: registro público y recuperación de contraseña  (feature: a1-registro-publico)
Context   — Las cuentas las creaba el operador a mano y no había servicio de correo. Abrir el registro a internet también abre a desconocidos todo lo que antes solo usaban cuentas creadas por el equipo.
Options    — Cuenta sin verificar en la tabla de usuarios, o registro pendiente aparte. Cuentas nuevas en la agencia Redzilla, o en una agencia propia. Verificar con un toque, o pidiendo la contraseña.
Decision   — (1) Correo por SMTP de Google Workspace con `@nestjs/mail`; `MailService` es el único camino de envío (A3 lo reutiliza). (2) Agencia «Redzy · Registro público»: los miembros de la agencia Redzilla no entran a esas cuentas. (3) Tabla `PendingSignup`: la cuenta no existe hasta verificar; la tabla de usuarios no se toca. (4) Verificar pide la contraseña elegida, para que nadie cree una cuenta con el correo de otro. (5) Aceptar una invitación con un usuario existente pide su contraseña (antes abría su sesión solo con el enlace). (6) Cambiar la contraseña borra todas las sesiones. (7) La cuenta, su dueño y sus valores por defecto se crean en una sola transacción. (8) En las cuentas registradas solas la invitación se envía por correo a la persona invitada y no se le muestra a quien invita (elegido por la persona responsable).
Why        — Lo confirmó la persona responsable (correo, agencia aparte, migración); (4), (5) y (7) salen de la revisión de seguridad y corrección.
Pendiente  — Los webhooks de automatizaciones aceptan cualquier dirección, también internas (ya existía; ahora lo puede configurar cualquiera). No hay tope global de correos ni de cuentas nuevas, y cada cuenta nueva puede gastar su tope diario de IA de la plataforma. El token de acceso ya emitido sigue hasta 15 minutos tras cambiar la contraseña. La cuenta nace en la prueba de 5 días de A2. C1 engancha la bienvenida en `entrarACuentaNueva`.

## 2026-12-14 — Etapa 01: Ayuda, nombre del asistente y barra del celular
Context   — Tres puntos que comparten varias tareas: dónde vive la ayuda (C1, C4, C5, C6, A7), cómo se llama la IA (U7, D3, U6) y qué hay en la barra del celular (D1, U9). Documento: [Tareas](../producto/etapa-01-tareas.md).
Decision   — Ayuda es una sección de la app, la crea C1, y el botón «Ayuda» de las barras es el acceso rápido que lleva a ella. En la app el asistente se llama «Redzy»; «IA incluida» y «Mi propia IA» solo se usan al elegir el motor. La barra del celular queda: Bandeja, Contactos, Redzy, Ayuda y Más. D1 pone el botón de Redzy en el puesto de Resumen, que se abre desde «Más»; U9 cambia «Perfil» por «Más».
Why        — Una sola sección de ayuda para todo lo que la llena, un nombre estable para el asistente, y la ayuda siempre a la vista en el celular.
Detalle    — No se borra el nombre que cada cuenta puso a su agente. Si las fichas de Tareas o el PRD dicen otra cosa, vale esta entrada.

## 2026-12-15 — U6: Pantalla de IA en lenguaje simple (consumo en porcentaje, lo técnico en «Avanzado»)  (feature: u6-ia-lenguaje-simple)
Context   — La pantalla de IA mostraba dólares, tokens, modelos y «Tope mensual (USD)» en el resumen, en «Probar el agente» y en el consumo. El servidor no daba el tope diario ni las llamadas de hoy.
Options    — Porcentaje (a) del tope diario de la IA incluida, calculado con llamadas, o (b) del mes, o (c) calculado con dólares. Con «Mi propia IA»: (1) sin barra y solo respuestas, (2) barra solo de la respaldo, (3) texto fijo.
Decision   — (a) y (1), elegidos por la persona responsable. Endpoint nuevo `GET /ai/daily-use` (dueño, administrador y gerente; solo de la cuenta activa) con llamadas de hoy, tope del plan, porcentaje y si hay llave propia; nunca usa dólares (un modelo sin precio cuesta 0 y el tope mensual puede estar vacío). Con llave propia dice «Sin tope de Redzy» y, si la IA incluida respondió de respaldo, lo avisa. Las pestañas conservan sus direcciones (`?pestana=proveedores` y `?pestana=consumo`) pero se llaman «Tu IA» y «Consumo». Proveedores, modelos, tokens y el tope mensual en dólares (que las cuentas ya fijadas conservan, sin migración) pasan a la sección plegable «Avanzado»; en celular se abre hacia abajo en la misma pantalla. El «Consumo IA» del administrador no cambia.
Why        — El PRD (M10) pide consumo en porcentaje del plan y lo técnico en «Avanzado», y el cliente no técnico no debe ver dólares ni tokens.
Pendiente  — Acordar con Fabián (U7) los nombres de las pestañas si cambian en `origin/desarrollo`.

## 2026-12-15 — D4: Preguntas sin respuesta (la IA guarda lo que no supo y la respuesta se vuelve lección por aprobar)  (feature: d4-preguntas-sin-respuesta)
Context   — La IA ya pasaba a una persona cuando no estaba segura, pero no guardaba qué preguntó el cliente ni había lista; `handoff` también salta por compra o queja, así que no sirve para saber cuándo «no supo».
Options    — Dictado: (a) el micrófono del teclado del celular o (b) un botón propio. Respuesta: (1) sin tope propio o (2) con un tope menor que el de una lección.
Decision   — (a) y (2), elegidos por la persona responsable (a) y por límite técnico (2). Campo nuevo y opcional `notSure` en la salida de la IA (los modelos gratis no fallan si no lo mandan), aparte de `handoff`; solo se guarda al responderle al cliente (modo «reply»), nunca en «analyze». Tabla nueva `AiUnansweredQuestion` (con `accountId`; una pendiente por chat y sin repetir la misma pregunta; hasta 200 pendientes por cuenta). Endpoints `GET /ai/questions`, `POST /ai/questions/:id/answer` y `/discard` (dueño, administrador y gerente; solo de la cuenta activa). La respuesta tiene hasta 180 caracteres: con la pregunta resumida («Si preguntan «…»: respuesta», sin correos ni teléfonos del cliente) cabe en los 300 de una lección; la lección nace «por aprobar» con origen nuevo `QUESTION` y no entra a la IA hasta que se apruebe. Migración `20261226090000_ia_preguntas_sin_respuesta` (aprobada por la persona responsable).
Why        — El PRD (M10) pide la lista de preguntas sin respuesta; las lecciones tienen tope de 300 caracteres, 20 activas y 2.000 en total, y las preguntas traen datos de clientes (regla 7).
Pendiente  — La pestaña no avisa con un número cuántas preguntas hay por responder; las preguntas resueltas solo se ven las últimas 20.

## 2026-12-15 — A3: Cobro de la suscripción con Bold  (feature: a3-cobro-bold)
Context   — «Pagar» abría WhatsApp, el precio estaba vacío y no había forma de confirmar un pago sin que una persona lo anotara.
Options    — Datos de pago (a) al terminar la prueba o (b) al registrarse. Recibo por correo (1) con el servicio que entregue A1 o (2) contratar uno ya.
Decision   — (a) y (1), elegidos por la persona responsable. Precio fijo de 80.000 COP al mes en el servidor (`billing.constants.ts`) y en la pantalla. Tabla nueva `SubscriptionPayment` (migración `20261227090000_a3_pagos_de_suscripcion`): un renglón por intento, con `reference` única que viaja a Bold y `boldEventId` único para no sumar dos meses por un aviso repetido. `POST /webhooks/bold` es público y sin límite como el de Meta; verifica `x-bold-signature` (HMAC-SHA256 del cuerpo en base64, sobre el cuerpo sin modificar) y falla cerrado sin `BOLD_SECRET_KEY` (obligatoria en producción; `BOLD_SANDBOX` solo fuera de producción). Solo el aviso verificado activa la cuenta: la vuelta del navegador solo muestra el estado. La activación pasa por `TenancyService.extendSubscription` (la demo pasa a «Básico»; un plan al día se renueva desde su fecha de corte). Un monto distinto no activa y queda en estado MISMATCH. Punto único para quien reaccione al pago: evento `billing.payment_confirmed` (con `primerPago`, para A7) y `billing.payment_failed`. El recibo por correo queda tras el token `RECEIPT_SENDER`, sin implementación hasta A1.
Why        — Regla 9 (verificar el origen), regla 11 (una sola vez por aviso) y regla 4 (el módulo de cobro no toca la tabla de cuentas).
Pendiente  — Confirmar con la documentación de Bold y llaves de pruebas: el formato exacto de la firma y del link de pago, y si el cobro recurrente existe en el producto contratado (hoy cada mes se paga con «Pagar»). Reintento automático y aviso por correo de un cobro fallido, con A1. A6 lista `SubscriptionPayment`; A7 escucha `billing.payment_confirmed`.

## 2026-12-15 — E1: Secuencias de seguimiento  (feature: e1-secuencias)
Context   — No había secuencias. Los flujos ya esperan y envían, pero no se detienen cuando el contacto responde, no miran la ventana de 24 h ni a quien pidió no recibir más, y apagar o editar uno afecta las esperas ya en cola.
Options    — Fuera de las 24 h cada paso: (a) lleva texto con una plantilla de respaldo o (b) usa solo plantillas. Guardado: (1) como flujos o (2) en tablas propias.
Decision   — (a) y (2), elegidos por la persona responsable (a) y por seguridad (2). Tablas nuevas `Sequence`, `SequenceStep` y `SequenceEnrollment` (migración `20261228090000_e1_secuencias`, solo tablas nuevas; índice único parcial: una inscripción activa por persona y secuencia). Sin trabajos en cola: un reloj de cada minuto (`SEQUENCES_CLOCK_ENABLED`) lee el estado de cada inscripción al momento de enviar, así que apagar o editar una secuencia nunca deja esperas viejas. Antes de cada envío revisa: secuencia encendida, que el contacto no haya escrito después de entrar (la parada segura; el aviso `message.received` la hace al instante), `optedOutAt`, bloqueado y `TenancyService.canSendAutomatically` (cuenta suspendida: se pausa y se reintenta cada hora, no se saca a nadie; es el punto donde engancha la revisión de A4). Entra a mano, por etiqueta (el reloj revisa quién la recibió después de encender, también en lote o al importar, que no emiten `lead.tagged`) o desde un flujo con el paso nuevo «Iniciar secuencia». No aparecen en «Iniciar con un flujo» ni en «Programar» del chat porque no son flujos. `chatForSequence` crea el chat sin ruido si el contacto no tiene. Rutas `/sequences` (dueño, administrador y gerente; solo de la cuenta activa).
Why        — Reglas 7 (cada cuenta ve lo suyo) y 4 (el módulo no toca tablas ajenas); la regla del PRD M8: una secuencia se detiene sola si el contacto responde y fuera de 24 h se usan plantillas aprobadas.
Pendiente  — Enganchar la revisión de «cuenta bloqueada» de A4 en `canSendAutomatically` cuando se fusione. Las plantillas con más de un dato o con archivo por elegir no se aceptan: la lista solo ofrece las válidas, y si una deja de serlo la inscripción falla con su motivo. Un contacto que escribe justo mientras sale un paso puede recibir ese mensaje.

## 2026-12-15 — E3 · Llaves de API y webhooks
- Eventos que el cliente puede elegir (decisión de la persona responsable: lista corta): mensaje recibido, contacto nuevo, cambio de etapa y, por ser del mismo tipo, oportunidad ganada y perdida. Los demás eventos internos no salen de Redzy.
- Cada webhook recibe su propio trabajo en la cola: si uno falla se reintenta solo ese y los demás no reciben el evento repetido.
- El secreto de firma de los webhooks nuevos se guarda cifrado (AES-256-GCM, regla 10) y se muestra una sola vez; los anteriores, que están en claro, se siguen leyendo igual y no se tocan.
- Las direcciones de los webhooks (y la acción «webhook» de los flujos) no pueden apuntar a redes internas: se revisa al guardar y otra vez al conectar, y no se siguen redirecciones.
- Un webhook se marca «fallando» tras 5 intentos fallidos seguidos y queda en la auditoría; no se apaga solo. Además llega un aviso push al propietario y a los administradores (respeta su silencio general; sin ajuste propio para no ampliar el catálogo de avisos), una sola vez por marca. Encenderlo de nuevo o cambiarle la dirección quita la marca.
- Migración nueva: tabla WebhookDelivery (registro de entregas, 30 días) y campos de salud en WebhookSubscription.

## 2026-12-15 — E2: Preguntas con botones en los flujos  (feature: e2-preguntas-botones)
Context   — Los flujos solo tenían salidas «sí» y «no», `OutboundMessage` no sabía enviar botones y el adaptador de WhatsApp leía el toque de un botón (`chosenId`) pero nada lo usaba. La respuesta también es un mensaje recibido: puede disparar otros flujos o hacer que la IA conteste encima.
Options    — Si el cliente escribe otra cosa en vez de tocar un botón: (a) sigue como «no respondió», (b) se repite la pregunta o (c) pasa a una persona.
Decision   — (a), elegida por la persona responsable. Paso nuevo «Preguntar» (`kind: 'question'`): texto, de 1 a 3 botones, dato del contacto donde se guarda y tiempo límite (1 a 1.440 minutos). Salidas: una por botón («btn:<id>») y «timeout». Límites de WhatsApp (botones de respuesta, confirmados en la documentación de Meta): 3 botones, título de hasta 20 caracteres y distinto en cada uno, texto de hasta 1024. Solo sale por WhatsApp y con la ventana de 24 h abierta (la de lo último que escribió la persona en cualquiera de sus chats); si no puede enviarse, el flujo sigue por «no respondió» y lo anota en el registro. Mensaje guardado como `INTERACTIVE` con `payload.kind = 'question'`. Migración `20261230090000_e2_preguntas_botones` (aprobada por la persona responsable): dos columnas nulas en `AutomationRun` (`awaitingNodeId`, `pending`) y un índice. Primero se anota la espera y después se envía, para que un toque rapidísimo ya encuentre dónde caer. Un solo camino: el toque, el texto libre y el tiempo límite cierran la espera con una sola actualización condicionada a `awaitingNodeId`; quien la gana sigue el flujo y los demás no hacen nada. Cada botón sale con el id `rz:q:<ejecución>:<paso>:<botón>`, así un toque tardío o de otra pregunta no mueve nada. Quién atiende la respuesta: si el flujo la esperaba, la atiende la pregunta y no corre ningún otro flujo con ella; la IA no contesta encima de ningún toque de botón de una pregunta (se reconoce por el prefijo del id, sin depender de qué evento llegue primero). Guardar: `IdentityService.setCustomField(accountId, personId, nombre, valor)` suma un solo dato con una instrucción SQL (no reemplaza el objeto, con la cuenta explícita y tope de 30 datos). «Iniciar con un flujo» (`primer-contacto.ts`) no ofrece un flujo con «Preguntar» antes de la plantilla; uno justo después de la plantilla se salta solo (sin ventana, sigue por «no respondió»). El simulador (`/dev/simulate/inbound`) acepta `buttonReply`. Lienzo y lista de pasos de U4 muestran una salida por botón y «No respondió».
Why        — PRD M8 (preguntas con botones), regla 7 (la cuenta va explícita en cada consulta y en el cierre de la espera), regla 4 (el motor guarda por `identity`, no por la tabla de personas) y regla 11 (un solo camino aunque lleguen dos eventos).
Pendiente  — Un toque tardío (después del tiempo límite) queda en el chat sin que la IA lo conteste: lo ve el equipo como cualquier mensaje. Si el servidor se apaga justo entre cerrar la espera y seguir el flujo, esa ejecución queda en «en curso» sin terminar. Los botones aún no existen en Instagram ni Messenger.
## 2026-12-16 — U12: Nombres sin repetir en automatizaciones  (feature: u12-nombres-automatizaciones)
Context   — «Usar plantilla» creaba el flujo con el nombre fijo de la plantilla y el servidor no miraba nombres repetidos, así que usarla dos veces dejaba dos flujos iguales. Las cuentas ya pueden tener nombres repetidos.
Options    — (a) La regla solo para las plantillas. (b) La regla para todo: crear y renombrar, con número al repetir. (c) Rechazar el repetido con un error. (d) Regla única en la base de datos.
Decision   — (b), elegida por la persona responsable. El servidor le agrega « (2)», « (3)»… al nombre que ya existe en la misma cuenta, al crear y al renombrar, sin importar mayúsculas ni espacios de los bordes, y recortando el nombre para no pasar de 80 caracteres. Al renombrar solo se comprueba si el nombre cambió: los flujos que ya estaban repetidos se siguen editando. «Usar plantilla» abre una hoja inferior (la de U4) con un nombre libre ya propuesto, para cambiarlo antes de crear.
Why        — Regla 7 (solo se miran los flujos de la misma cuenta). Se descartó (d) porque una regla única en la base fallaría al migrar cuentas que ya tienen nombres repetidos; se descartó (c) porque obliga a reintentar a una persona no técnica. Sin migración.
Pendiente  — Dos creaciones al mismo tiempo con el mismo nombre podrían, en teoría, quedar repetidas: no hay regla en la base que lo impida, y el costo (dos nombres iguales) es el mismo que ya existía.
## 2026-12-16 — A4: Bloqueo automático por falta de pago  (feature: a4-bloqueo-automatico)
Context   — El «suspendido» solo se calculaba en el navegador, con 3 días de gracia en planes de pago. El servidor no miraba la fecha: IA, flujos, secuencias, difusiones y recordatorios seguían activos con la cuenta vencida. `status = SUSPENDED` cierra todo, también pagar y desconectar, y dice «Contacta a tu agencia».
Options    — Mensajes que llegan a una cuenta bloqueada: (a) se guardan, (b) se descartan. Forma del bloqueo: (c) por fecha, calculado al momento, (d) una marca en la base que pone un reloj.
Decision   — (a) y (c), elegidas por la persona responsable (mensajes) y por el diseño (fecha). Una sola regla en `backend/src/modules/tenancy/cuenta-bloqueada.ts`: bloqueada si `planVenceEl` es igual o anterior a ahora, el mismo día, sin gracia ni en demo ni en planes de pago; sin fecha nunca; el administrador de plataforma nunca. `AccountGuard` responde 403 con código `CUENTA_BLOQUEADA` salvo en las rutas con `@PermitidoBloqueada()` (cuenta, suscripción, comprobantes, pagar, lista de canales y `PATCH channels/:id`). Con la cuenta bloqueada ese `PATCH` solo admite `{ status: 'DISCONNECTED' }` y sigue siendo de dueño y administrador. Se frenan en el servidor: la IA antes de llamar al modelo (`AiGatewayService.run` y el disparador de `AgentService`), los flujos (no arrancan y sus pasos en espera se posponen una hora sin perderse), las secuencias (misma `canSendAutomatically`), las difusiones (el motor se detiene sin dar filas por fallidas y las programadas esperan), los recordatorios y textos programados, la API pública, el tiempo real (el socket de una cuenta bloqueada no entra a la sala de la cuenta), los webhooks salientes (no salen datos a terceros y esos eventos no se reenvían al pagar) y, como último seguro, `ChannelsService.send`. En el cliente, el aviso del servidor (`CUENTA_BLOQUEADA`) y el reloj de la pestaña abierta también muestran la pantalla de bloqueo, sin esperar a recargar. La pantalla del cliente es una sola con Redzy: Pagar, Desconectar mi WhatsApp y Escribir a asistencia (`enlaceDeAyuda`). Al pagar, A3 deja una fecha nueva y la cuenta vuelve sola: no hay nada que reactivar.
Why        — Constitución 7 (el bloqueo se mira por cuenta) y el PRD M3 (bloquear el mismo día, sin tocar datos). Se descartó (d) porque necesita un proceso que falle o se retrase y una marca que desincronizar. Se descartó usar `SUSPENDED` porque cierra también pagar y desconectar. Los mensajes entrantes se siguen guardando para no perder clientes mientras la cuenta está en pausa.
Pendiente  — (1) Cuánto tiempo se guardan los datos de una cuenta bloqueada: sigue «por decidir» en el PRD; no hay borrado automático. (2) Una difusión programada cuya hora pasó durante el bloqueo sale cuando la cuenta paga, aunque sea tarde; hay que decidir si debe cancelarse. (3) «Desconectar» solo marca el canal; Meta sigue enviando mensajes a la dirección registrada, y se guardan. (4) La hora de corte es la de `planVenceEl` (mediodía UTC, 7:00 a. m. en Colombia): el «mismo día» empieza a esa hora. (5) Al desplegar, las cuentas con fecha vencida quedan bloqueadas de golpe y las sin fecha nunca; hay consultas para revisarlas en `deploy/README.md`. (6) Una difusión detenida por el bloqueo no se da por fallida al pagar: pagar toca la cuenta y se le da un día completo antes del cierre por falta de avance. (7) Si la cuenta vence justo en mitad de un grupo de envíos ya reclamado, esas filas fallan en vez de quedar pendientes (ventana de un instante). (8) Un mensaje que la IA no pudo contestar por el bloqueo no se reencola ni pasa a una persona al pagar; el cliente tiene que volver a escribir. (9) Las secuencias de E1 ya usan esta misma regla; si A2 (Edwin) agrega otras formas de seguimiento, deben preguntar a `canSendAutomatically`.
## 2026-12-16 — A5: Límites del plan  (feature: a5-limites-plan)
Context   — El plan Básico solo tenía tope diario de IA (`PlanAiCap`). Nada impedía conectar más números, invitar más personas ni crear más contactos, y la pantalla «Suscripción» no mostraba el uso.
Options    — Contacto activo: (a) todo contacto que existe, (b) con actividad en los últimos 90 días. Al llegar al tope de contactos: (c) bloquear también al que escribe, (d) dejar entrar su mensaje y frenar solo el alta a mano, la importación y la API. Dónde guardar los topes: (e) en el código o en variables, (f) tabla `PlanLimit` junto a `PlanAiCap`.
Decision   — (b), (d) y (f), elegidas por la persona responsable el 2026-12-16. Básico: 1 número, 3 personas, 5.000 contactos activos. Un contacto activo no está fusionado y se creó o tuvo conversación en los últimos 90 días. Personas = miembros activos + invitaciones pendientes y vigentes; los canales simulados no cuentan como número. `PlanLimitsService` (módulo `plan-limits`) cuenta, impide y avisa; lo llaman `ChannelsService.create`, `UsersService.invite` y `updateMember` (reactivar), y `IdentityService` en el alta manual, `POST v1/people` (ambos con `conTope`) y la importación (carga entera o nada). `resolvePerson` por un mensaje entrante nunca se frena. Reconectar un número existente va por `PATCH channels/:id` y no pide cupo. El error es 403 con `code: 'PLAN_LIMIT'`, el límite y un mensaje que dice qué se alcanzó y cómo seguir. `GET billing/limits` entrega el uso a las barras. Al 80 % se emite una vez `plan.limit_warning` (registro `PlanLimitAlert`, se reinicia cuando el uso baja) y `PushListener` avisa a propietario y administradores. Migración `20261231100000_a5_limites_del_plan`.
Why        — Regla 7 (todo se cuenta por cuenta), regla 4 (los demás módulos usan el servicio exportado) y PRD M2. Se descartó (c) porque perder la conversación de un cliente cuesta más que pasarse del tope; se descartó (e) porque A6 necesita una tabla para editarlos desde el administrador. Una cuenta que ya supera un tope no pierde nada: solo no puede agregar más.
Revisión   — Panel de 3 revisores (corrección, seguridad, pruebas) sobre 570d01d: sin bloqueantes. Corregido: el aviso del 80 % se reinicia al cruzar de nuevo el 80 % aunque nadie abra «Suscripción»; un correo invitado dos veces cuenta una persona y reenviar su invitación no pide cupo; el mensaje de tope de personas ya no promete cancelar invitaciones (no existe); un tope de 0 se ve lleno; pruebas más estrictas (contacto activo, invitaciones vigentes, reactivar, importar con filas ya existentes, mensaje entrante).
Pendiente  — (1) A6 (Edwin) debe editar `PlanLimit` (mismos nombres de columna); mientras no exista, se cambian en la base. Las cuentas «Demo» y cualquier plan sin fila usan los topes del Básico (confirmado por la persona responsable el 2026-12-16, junto con la aprobación de la migración). No hay cómo cancelar una invitación pendiente (vence a los 7 días). (2) El tope se revisa antes de crear, sin bloqueo entre dos altas simultáneas: puede pasarse por una o dos unidades. (3) Los mensajes entrantes pueden llevar la cuenta por encima del tope de contactos; el aviso del 80 % y la barra lo muestran. (4) El conteo de contactos activos consulta la base en cada alta cerca del tope; si pesa con muchas cuentas habrá que cachearlo. (5) Los avisos de nivel 100 % comparten el del 80 %: no hay un segundo aviso al llegar al tope.
## 2026-12-17 — C1: Ventana de bienvenida y sección «Ayuda»  (feature: c1-bienvenida)
Context   — Una cuenta nueva no sabía por dónde empezar y no había sección «Ayuda»: el botón de las barras abría una ventana. El aviso de instalar la app salía en el primer ingreso sin nada antes.
Options    — Cuándo sale la bienvenida: (a) una vez por cuenta, (b) una vez por persona. Dónde llevar «Agendar llamada gratis»: (c) a WhatsApp, (d) a un calendario de Google Meet. Cómo saber el primer ingreso: (e) con `lastLoginAt`, (f) con una marca propia.
Decision   — (b), (d) y (f), elegidas por la persona responsable el 2026-12-17. Columna `User.bienvenidaVistaAt` (migración `20270102100000_c1_bienvenida`, que da por vista a quien ya existe al desplegar). `POST /ayuda/bienvenida/vista` es de la persona (sin cuenta activa), solo toca su fila y no mueve la primera fecha; `GET /auth/me` informa `bienvenidaVista`. La ventana sale antes que el aviso de instalar (que espera a que se cierre), cerrarla de cualquier forma cuenta como «explorar», y no sale ni se da por vista con la cuenta bloqueada ni en `/suscripcion`. El asesor invitado ve una bienvenida más corta (sin llamada). El enlace de la llamada es `NEXT_PUBLIC_LLAMADA_URL` (https, se incrusta al compilar); sin él, el botón escribe por WhatsApp. «Hacer el tour» queda oculto (`TOUR_DISPONIBLE` en `frontend/src/features/bienvenida/tour.ts`) hasta C4. «Ayuda» es la página `/ayuda` (sigue abierta con la cuenta bloqueada); los botones de las barras son un enlace a ella y «Aprende» (C5) se movió allí.
Why        — Regla 7 (la marca es de la persona y ningún endpoint toca la de otra) y PRD M4 (la bienvenida sale una vez, antes del aviso de instalar). Se descartó (a) porque el asesor invitado nunca la vería; se descartó (e) porque `lastLoginAt` cambia en cada ingreso y no distingue el primero.
Pendiente  — (1) C4 debe poner `TOUR_DISPONIBLE = true` y conectar el botón. (2) Falta definir el enlace real del calendario en `NEXT_PUBLIC_LLAMADA_URL` al desplegar. (3) La prueba «Prueba vencida» de `prueba-de-5-dias.spec.ts` espera un redirect a `/suscripcion` que ya no existe desde A4: falla antes de C1.

## 2026-12-17 — B1: Conexión guiada de WhatsApp  (feature: b1-conexion-guiada)
Context   — Conectar un número pedía pegar a mano el ID del número y un token, y el servidor guardaba el token sin comprobarlo con Meta: se podía ver «Conectado» sin recibir mensajes. No había asistente de Meta, ni intercambio de código, ni registro del número, ni suscripción de la app a la cuenta de WhatsApp.
Options    — Quién paga los mensajes a Meta: (a) cada cliente con su medio de pago, (b) Redzy los factura con una línea de crédito. Números que ya usa la app del teléfono: (c) esperar a B2, (d) admitirlos ya con la coexistencia oficial.
Decision   — (a) y (d), elegidas por la persona responsable el 2026-12-17. Hoja «Conectar WhatsApp» (Ajustes → Canales) que abre el asistente oficial de Meta (SDK de Meta, `response_type: code`). El navegador solo recibe el código de un solo uso y la cuenta/número que Meta avisa; el servidor (`POST channels/whatsapp/guiada`, propietario y administrador) cambia el código por el token por POST (el secreto va en el cuerpo, nunca en una dirección), comprueba que el número es de esa cuenta de WhatsApp, lo registra con un PIN que genera Redzy (no en coexistencia, donde ya está registrado), suscribe la app a la cuenta (`subscribed_apps`) y solo entonces guarda. Si cualquier paso falla no se guarda nada. Token, cuenta y PIN van cifrados (regla 10) en `credentials`; el navegador nunca los recibe ni se muestran. El número visible se guarda solo con dígitos en `displayIdentifier` y el modo en `settings.mode` (`API` o `COEXISTENCE`, lo que diga Meta con `is_on_biz_app`) para B2, B3 y E4. Reconectar actualiza la misma fila y no pide cupo; un número que ya es de otra cuenta da 409 `NUMERO_EN_USO` sin decir cuál. `GET channels/whatsapp/guiada` entrega solo App ID, configuración y versión (públicos): la web no necesita variables nuevas al compilar. Sin migración. El formulario técnico queda igual hasta U3.
Why        — Reglas 7 (cada cuenta ve solo lo suyo), 9 y 10 (tokens cifrados, secreto fuera del navegador y de los registros) y 12 (solo API oficial, coexistencia oficial). El código de Meta dura minutos y vale una vez, así que el intercambio no puede ir en el navegador. Se descartó (b) porque obliga a Redzy a financiar y compartir su línea de crédito con cada cuenta; se descartó (c) porque separar a quien ya usa la app del teléfono deja a casi toda la gente fuera de la conexión guiada.
Revisión   — Panel de 3 revisores (corrección, seguridad, pruebas): sin bloqueantes de seguridad. Corregido: el PIN con que se registra el número es estable por número (derivado del secreto de la app) y se reutiliza el guardado al reconectar, para que un reintento tras un fallo no choque con el PIN ya puesto en Meta (código 133005); el dueño del número y el cupo se miran antes de registrar o suscribir; la coexistencia la decide solo Meta (`is_on_biz_app`), no el navegador; un número sin número visible no se guarda; el PIN no se borra al editar credenciales; el SDK de Meta se precarga para que el navegador no bloquee la ventana.
Pendiente  — (1) No se probó contra el Meta real: las pruebas usan un Meta de mentira. Hay que probarlo una vez con la app real (número nuevo y número en coexistencia) antes de anunciarlo. (2) La coexistencia no trae el historial ni los mensajes enviados desde el teléfono: es B2 (`smb_message_echoes`, `history`, `smb_app_state_sync`). (3) Meta marca v2 y v3 del asistente como retiradas (oct. 2026): la hoja manda `sessionInfoVersion: 3`; si Meta la rechaza hay que subirla. (4) El servidor no guarda cuándo vence el token; si Meta lo vence habrá que pedir reconectar. (5) Con varios números en una misma cuenta de WhatsApp y sin saber cuál, pide elegir con asistencia. (6) No hay «desconectar de Meta»: «Desconectar» solo marca el canal (A4).
## 2026-12-17 — A7: Soporte dedicado  (feature: a7-soporte-dedicado)
Context   — La ventana «Ayuda» ya mostraba «Abrir mi grupo de soporte» si la cuenta traía `grupoSoporteUrl`, pero el servidor no lo guardaba ni lo enviaba. El número de asistencia se fijaba al compilar y no había dónde cargar los videos de «Aprende» (C5).
Options    — Dónde guardar el grupo: (a) columna en `Account`, (b) tabla propia `SupportGroup` en un módulo nuevo `soporte`. Cuándo nace el pendiente: (c) al activarse la cuenta, (d) al confirmarse el primer pago (`primerPago` del evento `billing.payment_confirmed`). A quién se avisa: (e) a los miembros de una cuenta, (f) a cada administrador de plataforma, por usuario y a todos sus dispositivos.
Decision   — (b), (d) y (f). Migración `20270102090000_a7_soporte_dedicado` (aprobada por la persona responsable el 2026-12-17): `SupportGroup` (una fila por cuenta, PENDING/CREATED, enlace, quién y cuándo), `PlatformSetting` (hoy solo `soporte.whatsapp`) y `TrainingVideo` (título, tema, enlace, orden; sin cuenta). `SoporteModule` es una hoja (solo depende de Cuentas); el aviso vive en `SoporteAvisoListener` dentro de Notificaciones para no crear ciclos. `PushService.sendToUserEverywhere` avisa por usuario sin filtrar por cuenta, solo para el equipo de plataforma. El enlace de cada cuenta viaja en `/auth/me` como `grupoSoporteUrl` (solo el suyo y solo si el grupo está creado). Rutas: `/admin/soporte/*` (solo administradores de plataforma), `GET /soporte/asistencia` (pública: la usa el ingreso), `GET /ayuda/videos` (cualquier miembro, también con la cuenta bloqueada). El enlace debe empezar por `https://chat.whatsapp.com/`, el número tiene de 8 a 15 dígitos y los videos van por `https` (YouTube y Vimeo se ven dentro de la app; otros se abren como enlace). Todo cambio del equipo queda en auditoría con quién lo hizo (`AuditService.logPlatform`). El número del panel manda sobre `NEXT_PUBLIC_SOPORTE_WHATSAPP`, que queda de respaldo.
Why        — Regla 4 (el módulo no toca tablas de otro), regla 7 (el cliente solo recibe lo suyo) y PRD M15. Se descartó (a) porque mezcla un dato de soporte con la tabla de cuentas y A7 no debe tocar ese módulo; se descartó (c) porque el grupo es parte de lo que se paga, no de la activación.
Pendiente  — (1) Las cuentas que pagaron antes de A7 no tienen pendiente: se pueden crear a mano en la base o con un `INSERT` en `SupportGroup`. (2) El aviso al celular del equipo exige que cada persona haya activado los avisos desde el celular (en cualquier cuenta) y que el servidor tenga las llaves VAPID. (3) El aviso no respeta «Silenciar» de cada cuenta porque es una tarea de operación, no un chat. (4) La sección «Ayuda» de C1 debe mover el enlace y «Aprende» tal como están hoy en `BotonAyuda`; el contrato (`grupoSoporteUrl`, `GET /ayuda/videos`) no cambia.

## 2026-12-17 — A6: Control de cuentas y pagos  (feature: a6-control-cuentas)
Context   — «Empresas» solo cambiaba plan, periodo y fecha, y activaba o suspendía con un interruptor sin dejar motivo ni autor. El estado (demo, vence, suspendido) se calculaba solo en la web.
Options    — «Activar» a mano: (a) un mes fijo, (b) hasta la fecha que escriba la persona. Qué es «bloqueada»: (c) `SUSPENDED`, (d) la cuenta vencida de A4.
Decision   — (b), elegida por la persona responsable el 2026-12-17, y (d): `SUSPENDED` corta la app y la API pública y no deja pagar. Estados que muestra el panel: en prueba, activa, vencida (la bloqueada por falta de pago) y suspendida (a mano). Las tres acciones (`POST admin/accounts/:id/suspender | extender-prueba | activar`) piden motivo (mínimo 5 letras) y guardan en `AuditLog`, con `logPlatform`, quién, qué cuenta y por qué. Se retiró `PATCH admin/accounts/:id/status`: dejaba suspender sin motivo ni autor. Los pagos salen de `SubscriptionPayment`; los límites, de `PlanLimit` (A5); el tope de IA sigue en `PlanAiCap`.
Why        — Regla 7 (toda ruta nueva prueba que otra cuenta no entra) y la auditoría que leerá G3. Se descartó (a) porque no sirve para pagos de varios meses ni cortesías, y (c) porque cortaría el pago.
Precio y límites — Migración `20270103090000_a6_precio_del_plan` (aprobada por la persona responsable el 2026-12-17): `PlanLimit.monthlyPriceCop` (entero, vacío = por definir) y el Básico queda en 80.000, el valor que ya se cobraba. `PlanCatalogService` (módulo de límites) lista y guarda planes (`GET admin/plans`, `PUT admin/plans/:plan`, solo operador, con auditoría de antes y después); la Demo no se edita y paga el precio del Básico. «Pagar» y «Suscripción» leen el precio de ahí; un plan sin precio no se cobra (409), en vez de cobrar un valor inventado.
Pendiente  — (1) Las rutas `plan`, `plan-vence` y `plan-periodo` siguen sin autor ni motivo en la auditoría. (2) El precio del Profesional sigue por definir hasta que el equipo lo escriba.

## 2026-12-17 — D1: Asistente Redzy, versión 1  (feature: d1-asistente-redzy)

Decisión   — Redzy (el asistente) propone una lista cerrada de acciones y el servidor las resuelve, muestra la vista previa y solo tras el «Sí, hazlo» las ejecuta con los servicios y los roles de quien pide. (1) Difusión en borrador: Redzy deja el asistente de difusión ya lleno (nombre y etiqueta de audiencia); no hay borradores reales ni tabla nueva. (2) Voz: dictado del navegador o del teclado del celular; no se transcribe audio en el servidor. (3) Consumo: reusa la tarea de IA «Resumir» (papel interno), sin migración; su gasto se mezcla con el de los resúmenes. (4) Botón de Redzy: en la barra de arriba (computador y tableta), en el puesto de Resumen de la barra del celular (Resumen queda dentro de «Perfil») y como botón redondo de 44 px en la cabecera del chat en celular. (5) Poses: se reusan las que ya existen (saluda, trabaja, celebra, atiende); no se generan nuevas. (6) Quién elige a quiénes etiquetar: una etiqueta que ya existe (la búsqueda solo mira nombre y teléfono, nunca lo que dijo el cliente); sin filtro avisa «son todos tus contactos».
Opciones   — Borradores reales de difusión (tabla y migración), transcribir el audio en el servidor, tarea de IA nueva para medir el consumo (migración): descartadas para esta versión por salirse de «usar solo funciones que ya existen» y por pedir migración.
Why        — Ficha D1 y módulo M9 del PRD: Redzy no crea funciones nuevas y actúa con los permisos de quien se lo pide. Regla 7: toda ruta nueva prueba que otra cuenta no entra.
Pendiente  — (1) Confirmar con Juan Pablo que lo que gasta Redzy cuente contra el tope diario del plan (hoy cuenta). (2) Programar un mensaje (a un solo chat, texto libre, ventana abierta) y sugerir plantilla entran en una segunda entrega de la misma tarea; el texto libre a quien no ha escrito se rechaza y se pide plantilla. (3) La cabecera del chat a 375 px ya recortaba el teléfono; con el botón de Redzy recorta más: lo resuelven quienes tocan esa barra (C4, U9). (4) Registro y deshacer son D2.
