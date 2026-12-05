---
type: spec
title: Spec — Adjuntos, notas de voz y biblioteca de archivos en la Bandeja
description: QUÉ y POR QUÉ de enviar archivos, imágenes y audios grabados (como nota de voz de WhatsApp) desde la Bandeja, y de una biblioteca de archivos para reusar. P1-6 del plan bandeja-arm, en 3 etapas.
tags: [sdd, spec, bandeja, adjuntos, audio, biblioteca]
timestamp: 2026-12-04T15:00:00Z
topic: sdd
slug: bandeja-adjuntos
status: clarified (piloto automático, 2026-12-04)
branch: feat/bandeja-adjuntos
---

# Spec — Adjuntos, notas de voz y biblioteca de archivos en la Bandeja

> Slug: `bandeja-adjuntos` · Status: draft, pendiente de lectura y aprobación de la persona responsable · Created: 2026-12-04
> Inherits: [constitution](../constitution.md) · Parte de [bandeja-arm](./bandeja-arm.md) (P1-6). Decisiones tomadas el 2026-12-04: D3 = archivos en el disco del servidor; D7 = se instala ffmpeg en el contenedor.

## Problem & why
Hoy la Bandeja recibe fotos, audios y documentos, pero **no puede enviarlos**: solo se escribe texto o plantillas. Quien atiende tiene que pasar al celular para mandar un catálogo, una foto o un audio, y vuelve a buscar el mismo archivo cada vez. El plan aprobado (P1-6) pide adjuntar, grabar audio y una biblioteca para reusar.

## Cost of not building it
Cada envío de un archivo (catálogo, cotización, foto de producto, audio explicativo) se hace fuera del CRM: no queda en la conversación ni en el historial, y se repite a mano. Es un costo diario de tiempo y de trazabilidad, no un bloqueo total: el texto sigue funcionando.

## The cheapest alternative
Solo adjuntar archivos, subiéndolos directo a WhatsApp, sin guardarlos nosotros ni biblioteca ni audio. Sirve para la etapa 1 y por eso va primero, pero no cubre grabar notas de voz que suenen como las de WhatsApp (hay que convertirlas) ni reusar un archivo sin volver a buscarlo en el computador. Por eso se hace en 3 etapas y no se recorta la meta.

## Goals
- Enviar imágenes, videos y documentos desde la Bandeja, con vista previa y progreso, y que queden en la conversación.
- Grabar un audio en la Bandeja y que la persona lo reciba como **nota de voz de WhatsApp** (con su reproductor y onda).
- Una **biblioteca de archivos** de la cuenta para reusar, además (no en lugar) de adjuntar un archivo nuevo desde el equipo.

## Non-goals / out of scope
- Enviar a canales distintos de WhatsApp (los demás canales no están conectados).
- Editar imágenes, recortar audio o videos, ni comprimir videos.
- Carpetas, etiquetas o búsqueda avanzada en la biblioteca (en la primera versión: lista con nombre, tipo y tamaño, y borrar).
- Enviar varios archivos como un solo mensaje con álbum.
- Plantillas con cabecera de imagen o documento.
- Mover los archivos a un servicio externo (queda como decisión diferida).

## Users & context
Asesores y gerentes que atienden por WhatsApp desde computador y celular. El observador no envía nada. En el celular, adjuntar abre la cámara o la galería; grabar usa el micrófono del dispositivo.

## What the user can do
- Quien puede responder en una conversación (asesor, gerente, administrador; no el observador) puede adjuntar un archivo desde su equipo, grabar un audio, o elegir uno de la biblioteca.
- Cualquiera de esas personas puede guardar un archivo en la biblioteca de la cuenta; borrar archivos de la biblioteca lo puede hacer quien los subió y el gerente o administrador.
- Los envíos siguen las mismas reglas del texto: dentro de la ventana de 24 h de WhatsApp; fuera de ella solo plantillas.

## What result they get
- En la caja de escribir aparece un clip para adjuntar y un micrófono para grabar; el archivo elegido se ve como una vista previa con barra de progreso antes y durante el envío, y se puede cancelar antes de enviar.
- Un audio grabado se puede escuchar antes de enviar y se envía como nota de voz.
- En la conversación el mensaje enviado se ve igual que los recibidos (imagen, video, documento, audio) y con las mismas marcas de enviado, entregado y leído.
- Un botón de biblioteca junto al clip abre la lista de la cuenta; elegir un archivo lo envía sin volver a subirlo.
- Referencia que aprueba la persona responsable: la pantalla en cada PR, revisada con la caja de escribir en los 5 tamaños de pantalla.

## What it must respect
- Reglas de WhatsApp: tipos y tamaños permitidos por Meta (imágenes hasta 5 MB, audios y videos hasta 16 MB, documentos hasta 100 MB; nota de voz solo en formato OGG/Opus). Lo que no cumple se rechaza con un aviso claro antes de enviar.
- Los archivos son **privados de la cuenta**: solo los ve quien tiene sesión en esa cuenta; nadie accede a ellos por un enlace público ni de otra cuenta.
- Los archivos viven en el disco del servidor (D3); hay que poder respaldarlos y la carpeta debe sobrevivir a una actualización del contenedor.
- Cambio de base de datos: tablas nuevas y su migración, sin tocar datos existentes; requiere revisión humana (REVIEW.md).
- Lo recibido de WhatsApp (descarga bajo demanda por id de Meta) sigue funcionando igual.
- Observador y ventana de 24 h: mismas reglas del texto.
- Seguridad de subida: el tipo real del archivo se comprueba en el servidor, no solo su extensión; el nombre se limpia; ningún archivo se ejecuta ni se sirve con un tipo que el navegador pueda interpretar como página.

## How it proves it
- Pruebas del servidor por etapa: tipos y tamaños aceptados y rechazados, aislamiento por cuenta, permisos por rol, ventana de 24 h, conversión de audio (con un archivo real de prueba, no solo simulado).
- Pruebas de pantalla con el servidor simulado en los 5 tamaños: adjuntar, progreso, cancelar, grabar, elegir de la biblioteca.
- Prueba con el servidor real y Postgres, y con el **número de pruebas de WhatsApp**: enviar una imagen, un documento y una nota de voz y confirmar en el teléfono que llegan; el resultado se anota en la PR (si no se puede hacer, se dice «no verificado»).
- Revisión de 3 revisores independientes por PR, y `prisma migrate diff` vacío tras aplicar la migración.

## Behaviour
- **Etapa 1 · Adjuntar:** elegir imagen, video o documento; vista previa; enviar; aparece como mensaje saliente. El archivo queda guardado en la cuenta.
- **Etapa 2 · Grabar:** mantener o tocar el micrófono, grabar, escuchar, enviar o descartar; el servidor lo convierte y lo envía como nota de voz.
- **Etapa 3 · Biblioteca:** lista de archivos de la cuenta (los enviados quedan ahí; también se pueden subir sin enviar); elegir para enviar de nuevo; borrar.
- Bordes: archivo vacío, demasiado grande, tipo no permitido, nombre con caracteres raros, grabación muy corta (menos de 1 s se descarta), micrófono sin permiso, dos envíos a la vez.
- Errores: si WhatsApp rechaza el archivo, el mensaje queda como «no enviado» con el motivo en español y se puede reintentar; nunca se muestra el token ni rutas del servidor.

## Acceptance criteria
- Given una conversación dentro de las 24 h y una persona con rol de responder, When adjunta una imagen válida, Then se ve la vista previa, se envía y aparece como mensaje saliente con sus marcas de estado.
- Given un archivo de un tipo no permitido o por encima del límite, When lo elige, Then se rechaza antes de enviar con un aviso que dice por qué.
- Given una grabación de más de 1 s, When la envía, Then el servidor la entrega a WhatsApp como OGG/Opus de nota de voz y en la conversación se ve como audio.
- Given el observador, When abre una conversación, Then no ve clip, micrófono ni biblioteca para enviar.
- Given una conversación fuera de la ventana de 24 h, When intenta adjuntar, Then recibe el mismo aviso que con texto y no se envía.
- Given dos cuentas distintas, When una sube un archivo, Then la otra no lo ve, no lo lista y no lo puede descargar ni enviar.
- Given un archivo de la biblioteca, When se elige para enviar, Then se envía sin volver a subirlo desde el equipo.
- Given un archivo en la biblioteca, When lo borra quien lo subió o un gerente, Then desaparece de la lista; cuando lo intenta otro asesor, Then se rechaza.
- Given WhatsApp rechaza un envío, When ocurre, Then el mensaje queda «no enviado» con el motivo y la opción de reintentar.

## Avance (piloto automático, 2026-12-04)

### Plan de la etapa 1 (adjuntar y enviar archivos)
- El archivo viaja como cuerpo de la petición (sin formularios); el nombre, el pie y el identificador de envío van en cabeceras. Así no hace falta una librería nueva de subidas.
- El servidor comprueba tipo, contenido real, tamaño por clase, espacio de la cuenta y reglas de envío (observador, canal, ventana de 24 h) antes de guardar.
- El archivo se guarda en `MEDIA_DIR` (carpeta por cuenta, nombres generados por el servidor), se sube a WhatsApp y se envía con su id. Lo enviado se sirve desde el disco.
- Protección del servidor: como máximo 6 subidas a la vez (las demás reciben «inténtalo en unos segundos») y el espacio de la cuenta se reserva en un solo paso para que dos subidas simultáneas no pasen del tope.
- Sin cambios de base de datos: se usa la tabla de archivos de mensajes que ya existía.

### Tareas de la etapa 1 (todas con prueba)
- [x] Reglas de archivos (tipos, límites, contenido, nombre). Pruebas: `attachment-rules*.spec.ts`.
- [x] Almacenamiento privado por cuenta. Pruebas: `media-storage.service.spec.ts`.
- [x] Lectura limitada del cuerpo y tope de subidas a la vez. Pruebas: `read-limited-body.spec.ts`, `upload-gate.spec.ts`.
- [x] Subida a WhatsApp y envío del archivo. Pruebas: `whatsapp-cloud.adapter.envio-*.spec.ts`, `deliver-archivo.spec.ts`.
- [x] Envío desde la bandeja con cuota, reintento sin duplicar y limpieza. Pruebas: `inbox.service.envio-archivos*.spec.ts`, `inbox.controller.adjuntar.spec.ts`.
- [x] Servidor real (canal simulado): imagen, repetición con el mismo identificador, lectura del archivo, rechazos (HTML, PNG falso, vacío, más de 5 MB), nombre con ruta peligrosa, observador (403), 20 subidas de 8 MB a la vez (6 pasan, 14 reciben 429, la API sigue viva).
- [x] Pantalla: clip, vista previa, progreso, cancelar, reintentar con el mismo identificador, nota interna y observador sin clip. Pruebas: `adjuntar-archivo.spec.ts`, `archivos.spec.ts`.
- [x] Despliegue: volumen `mediadata` y `MEDIA_DIR` en `docker-compose.prod.yml`.

### No verificado en la etapa 1
- Envío real a un teléfono con el número de pruebas de WhatsApp (se usó un canal simulado): la subida a Meta está probada con respuestas simuladas.
- El avance de la barra con una subida real lenta; solo se comprobó que aparece y que se puede cancelar.
- Con varios servidores a la vez el tope de espacio por cuenta no es exacto (hoy hay uno).

### Plan de la etapa 2 (grabar una nota de voz) — 2026-12-04
- El micrófono de la caja de escribir graba en el navegador (WebM en Chrome, Edge y Opera; OGG en Firefox; MP4 en Safari). Se puede escuchar antes de enviar y descartar. Menos de 1 s se descarta; a los 5 minutos se detiene sola.
- La grabación viaja por el mismo envío de archivos, marcada con la cabecera `X-Voice-Note: 1`. Sin la marca, WebM sigue sin aceptarse: esa marca es la única puerta.
- El servidor la comprueba (tipo de audio, contenido real, no vacía, hasta 16 MB), la **convierte con ffmpeg a OGG/Opus mono de 48 kHz** y envía eso como audio. La nota de voz no lleva texto de pie.
- ffmpeg corre sin shell, con la entrada y la salida por tubería, **solo con el protocolo `pipe`** (lo que traiga el archivo no puede mandar a ffmpeg a leer otros archivos ni abrir redes), con tope de 30 s de proceso, 16 MB de salida y 10 minutos de audio. Como máximo 6 subidas a la vez (la misma compuerta de la etapa 1), así que nunca hay más de 6 ffmpeg.
- Si el servidor no tiene ffmpeg avisa «todavía no puede convertir grabaciones» (503) sin mostrar rutas; si ffmpeg no entiende el archivo, «no se pudo procesar la grabación» (400) sin su texto técnico.
- El ffmpeg se instala en la imagen del servidor (`backend/Dockerfile`, paquete de Debian). La ruta se puede cambiar con `FFMPEG_PATH`. Sin cambios de base de datos.
- Decisión tomada en piloto automático: tope de grabación de **5 minutos** y mínimo de **1 segundo**.

### Tareas de la etapa 2 (todas con prueba)
- [x] Reglas de la grabación (tipos de navegador, contenido real, límite). Pruebas: `attachment-rules.grabacion.spec.ts`.
- [x] Convertidor con ffmpeg: argumentos, errores en lenguaje claro, tope de tiempo y de salida, EPIPE. Pruebas: `audio-converter.spec.ts`.
- [x] Envío como nota de voz (conversión tras las comprobaciones, espacio de la cuenta con el tamaño ya convertido, sin pie). Pruebas: `inbox.service.nota-de-voz.spec.ts`.
- [x] Punto de entrada con la cabecera `X-Voice-Note`. Pruebas: `inbox.controller.nota-de-voz.spec.ts`.
- [x] ffmpeg en la imagen del servidor: `backend/Dockerfile`.
- [x] Pantalla: micrófono, contador, terminar, escuchar, enviar, descartar, cancelar el envío, reintento con el mismo identificador, sin permiso, grabación muy corta, micrófono liberado, sin micrófono para observador ni en notas internas. Pruebas: `nota-de-voz.spec.ts`, `grabacion.spec.ts`.

### Verificado en la etapa 2
- Backend: suite completa 1095/1095, `tsc` sin errores, oxlint sin errores nuevos.
- **ffmpeg real** (Debian, ffmpeg 5.1, imagen construida desde la misma capa del `Dockerfile`): el código real del convertidor, empaquetado y ejecutado dentro de esa imagen, convierte WebM de Chrome, OGG de Firefox, MP4 fragmentado de Safari y MP4 clásico a OGG/Opus mono de 48 kHz; un texto cualquiera, un manifiesto `concat` que intenta leer `/etc/passwd`, una lista HLS que intenta abrir una red y una entrada vacía fallan sin salida; una entrada de 20 minutos sale de 10; sin ffmpeg da el aviso 503 sin mostrar la ruta.
- Pantalla con el micrófono falso de Chromium en los 5 tamaños: 165/165 (incluye las de adjuntar archivos de la etapa 1).

### No verificado en la etapa 2
- **Que WhatsApp la muestre como nota de voz en un teléfono** (con su onda y su reproductor). Se envía OGG/Opus mono, que es el formato que WhatsApp documenta para notas de voz, pero no se probó con el número de pruebas de Meta. No se añadió ningún indicador `voice` al mensaje porque no se verificó en la documentación vigente.
- La grabación en **Safari/iOS y Firefox** (solo se probó Chromium/Edge) y la detención automática a los 5 minutos (la constante está, pero no se esperó ese tiempo).
- El servidor de la API en un contenedor completo (se probó el convertidor dentro de la imagen, no la API entera).
- Las pruebas de pantalla se escribieron junto con el código y pasaron a la primera: no se vio ninguna fallar antes de la implementación.

### Plan de la etapa 3 (biblioteca de archivos) — 2026-12-04
- La biblioteca es de la cuenta: todo el equipo ve los mismos archivos (los más nuevos primero, hasta 200). Se abre con el botón de la carpeta junto al clip, solo al responder (no en notas internas ni para quien solo mira).
- **Enviar desde la biblioteca no vuelve a subir el archivo**: el servidor lo lee de su disco y lo manda. El texto de la caja viaja como pie (salvo en audios, que no llevan texto; ahí el texto se queda en la caja).
- **Guardar sin enviar**: botón «Guardar un archivo nuevo» dentro de la biblioteca, con las mismas reglas de tipo, contenido real y tamaño que al adjuntar.
- **Lo que se envía en un chat se guarda solo** en la biblioteca (suposición del documento). Las notas de voz no: son de un solo uso.
- **Sin cambios de base de datos**: un archivo de la biblioteca es un adjunto sin mensaje. El archivo en disco se comparte entre la biblioteca y los mensajes que lo usaron; se borra del disco solo cuando ya no lo usa nadie.
- **El espacio de la cuenta** (1 GB) cuenta cada archivo en disco una sola vez, aunque esté en la biblioteca y en varios mensajes.
- **Borrar** de la biblioteca: solo dueño, administración y gerencia. Se desvía del criterio original («quien lo subió o gerencia») porque no se guarda quién subió cada archivo; hacerlo exigiría una migración. Los mensajes ya enviados conservan su archivo.
- Si un archivo se borra mientras alguien lo iba a enviar, el envío avisa «Ese archivo ya no está en la biblioteca». Un reintento usa el mismo identificador de envío, así que no se manda dos veces.

### Tareas de la etapa 3 (todas con prueba)
- [x] Servicio de la biblioteca (listar, subir, borrar con permisos y sin tocar archivos compartidos). Pruebas: `library.service.spec.ts`.
- [x] Puntos de entrada `GET/POST/DELETE /library` (cabeceras, límites, roles). Pruebas: `library.controller.spec.ts`.
- [x] Enviar desde la biblioteca, guardado automático de lo enviado y espacio contado una vez por archivo. Pruebas: `inbox.service.biblioteca.spec.ts` y las de envío de archivos, nota de voz y espacio, ajustadas.
- [x] Pantalla: lista, vacía, enviar con pie, audio sin pie, fallo con reintento del mismo identificador, guardar sin enviar, borrar, sin botón en notas internas ni para observador. Pruebas: `biblioteca.spec.ts`.

### Verificado en la etapa 3
- Backend: suite completa 1127/1127, `tsc` y oxlint sin errores. Frontend: `tsc` y eslint sin errores.
- Pantalla en los 5 tamaños: 45/45 (9 pruebas × 5).
- **Servidor real** (base de pruebas aparte, sin mocks): subir un PDF → 201, aparece en la lista, un archivo con contenido falso → 400, borrar → 200, borrar otra vez → 404, quien solo mira no puede subir → 403.

### No verificado en la etapa 3
- Un envío real desde la biblioteca a un teléfono con el número de pruebas de Meta.
- El borrado del archivo en disco cuando ya no lo usa nadie, contra un disco real (solo con pruebas que simulan el almacenamiento).
- Las pruebas de pantalla simulan las respuestas de la biblioteca; se probó aparte el servidor real, pero no los dos juntos.
- Las pruebas de pantalla pasaron a la primera: no se vio ninguna fallar antes de la implementación.

### Mejoras tras probar las 3 etapas — 2026-12-04
Pedidas por la persona responsable al probar la bandeja.
- **El clip se separa en tres**: «Foto o video» (JPG, PNG, MP4), «Audio» y «Documento». Cada opción abre el selector del sistema ya filtrado. Si se elige un archivo que no es de lo pedido (un PDF en «Audio»), se explica y se manda a la opción correcta.
- **Audio adjuntado = audio; audio grabado = nota de voz.** Un MP3 elegido en «Audio» llega a WhatsApp como archivo de audio. Lo grabado con el micrófono se convierte a OGG/Opus y llega como nota de voz (sin cambios: era la etapa 2).
- **Grabar con pausa**: durante la grabación hay pausar/seguir (el contador no cuenta la pausa), terminar para escucharla y «Enviar ahora», que termina y manda de un toque, también estando en pausa. Ya grabada, el reproductor trae pausa y el envío queda a un toque.
- **La biblioteca es solo de documentos** (PDF, Word, Excel, texto). Subir una foto, video o audio se rechaza con una explicación; al enviar desde el chat solo los documentos se guardan solos. Las filas que ya hubiera de otro tipo dejan de listarse (siguen en sus mensajes).

### Verificado en las mejoras
- Backend: 1130/1130, `tsc` y oxlint sin errores. Frontend: `tsc` y eslint sin errores.
- Pantalla: 255 pruebas de adjuntos, biblioteca, nota de voz y grabación en los 5 tamaños (254 a la primera; una fallo una vez bajo carga y pasó 5/5 al repetirla, causa sin identificar).
- Servidor real con base de pruebas: foto a la biblioteca → 400 con su explicación; PDF → 201; la lista trae solo documentos; borrar → 200.
- Con mensajes salientes con archivo (foto, audio, documento), la burbuja los muestra y no el aviso «se ve en WhatsApp» (respuestas simuladas).

### No verificado en las mejoras
- **Que los mensajes de la captura que motivó esto vengan del CRM**: en las bases locales no estaban esos mensajes (son de otro servidor). Si salen de un servidor sin el código nuevo, hay que desplegar; los mensajes enviados desde el celular no se guardan en el CRM.
- La nota de voz grabada en un teléfono real de WhatsApp (con su onda), y la pausa en Safari/iOS y Firefox.
- Las pruebas de pantalla pasaron a la primera: no se vio ninguna fallar antes de implementar.

### La caja de respuesta como WhatsApp — 2026-12-04
- **Orden de los botones**: a la izquierda emoji, clip (con su menú de Foto o video, Audio y Documento), biblioteca y respuestas rápidas; a la derecha, **el micrófono, que se cambia por «Enviar» en cuanto hay texto o un archivo elegido**, y vuelve al borrar. En una nota interna siempre es «Enviar».
- **Emojis, GIF y stickers**: el selector de emojis ganó una pestaña de stickers (ver el bloque «Stickers en el selector de emojis», más abajo; cambia la D2). Los GIF no se hacen, por decisión de la persona responsable.
- Verificado: pantalla: 216 de 230 pruebas pasaron en la primera corrida de 20 min; las 14 que fallaron eran todas del último tamaño (móvil 360) y de la cola de la corrida, cuando la sesión de prueba (15 min) ya había caducado; esas pruebas pasaron 26/26 al repetirlas en móvil 360 y 390. tsc y eslint sin errores. El backend no cambió.

## Stickers en el selector de emojis (2026-12-04)

**Qué se pidió.** Poder enviar stickers desde el mismo botón de emojis, con una pestaña propia, y dejar muy claro que hay que subirlos en formato **WebP**. Los GIF **no se hacen**, por decisión de la persona responsable.

**Decisión que cambia.** La D2 del 2026-12-02 decía que los stickers solo se reciben. El 2026-12-04 la persona responsable pidió enviarlos. Queda así: **se pueden enviar, pero solo los que el equipo sube** (WebP). El panel de stickers de WhatsApp no se puede usar desde la API oficial.

**Qué se hace.**
- El botón de emojis ahora abre un panel con dos pestañas: **Emojis** y **Stickers**. En una nota interna solo hay emojis.
- La pestaña Stickers tiene siempre a la vista un recuadro que dice: sube tus stickers en WebP, pesan hasta 100 KB (500 KB si son animados), tamaño recomendado 512 × 512 px, y si tu imagen es PNG o JPG hay que convertirla antes.
- Subir un archivo que no es WebP se rechaza en pantalla con ese mismo mensaje, sin llegar a subirse. El servidor lo vuelve a comprobar mirando el contenido del archivo, no solo el nombre.
- Tocar un sticker lo envía al instante, sin texto. Quien gestiona el equipo (propietario, administrador, gerente) puede borrarlos; el asesor los usa; el observador no ve la caja.
- Un sticker enviado queda en el chat como los que llegan de clientes (mensaje de imagen marcado como sticker).
- Los stickers viven aparte de la biblioteca de documentos: la biblioteca no los muestra y los stickers no aparecen como archivos para adjuntar.

**Datos y despliegue.** Sin migración: un sticker es un archivo de imagen de la cuenta con tipo WebP. Cuenta para el mismo límite de 1 GB por cuenta.

**Límites (fuente: documentación de Meta).** Sticker estático hasta 100 KB, animado hasta 500 KB, solo WebP. Meta no confirma que deba ser 512 × 512; por eso la pantalla dice «recomendado».

**Fuera de alcance, a propósito.** GIF (WhatsApp no tiene mensaje GIF; haría falta una clave de GIPHY propia y su atribución). Conversión automática de PNG/JPG a WebP. Packs de stickers.

**Verificado (2026-12-04).** Pruebas del servidor: 1166 pasan, tipos y linter sin errores. Pruebas de pantalla: 10 nuevas en los 5 tamaños (100/100 junto al compositor). API real contra la base de pruebas: PNG y un «.webp» falso se rechazan con 400, un WebP válido se guarda (201), aparece en la lista de stickers y no en la biblioteca, el observador recibe 403 al subir y borrar, el gerente borra (200).

**No verificado.**
- Envío real a un teléfono con el número de pruebas de Meta (queda pendiente probar un sticker estático y uno animado).
- Si WhatsApp exige 512 × 512 para mostrarlo bien.
- La fase roja de las pruebas: pasaron en la primera ejecución, no vi el fallo antes de escribir el código.

## Points to clarify
- **suposición tomada** — los archivos van al disco del servidor, en un volumen respaldado. *Base:* decisión D3 de la persona responsable, 2026-12-04. *Riesgo:* si el servidor se pierde sin respaldo, se pierden los archivos; el almacenamiento se puede migrar después.
- **suposición tomada** — se instala ffmpeg en el contenedor del servidor (D7). *Base:* decisión de la persona responsable. *Riesgo:* aumenta el tamaño de la imagen y es una pieza más que actualizar.
- **suposición tomada** — límites de tamaño: los de Meta (imágenes 5 MB, audio/video 16 MB, documentos 100 MB). *Base:* documentación de Meta. *Riesgo:* si Meta los cambia, es una constante.
- **suposición tomada** — los archivos enviados quedan en la biblioteca automáticamente. *Base:* «reusar» es el objetivo. *Riesgo:* la biblioteca se llena de archivos de un solo uso; se puede cambiar a «guardar solo si se marca».
- **suposición tomada** — tope de 1 GB de archivos por cuenta, sin caducidad; al llegar al tope se avisa y hay que borrar. *Base:* piloto automático, valor prudente para un disco de servidor. *Riesgo:* si hace falta más, es una constante.
- **suposición tomada** — borrar un archivo de la biblioteca no borra los mensajes ya enviados: el mensaje se queda con su archivo. *Base:* la conversación es un registro. *Riesgo:* el espacio no se libera hasta borrar también el mensaje, que hoy no se puede.
- **decisión diferida** — migrar el almacenamiento a un servicio externo (Cloudinary u otro), carpetas y búsqueda en la biblioteca.
- **área no formulable** — Safari/iOS al reproducir en el navegador de la Bandeja los audios OGG/Opus recibidos; el envío no depende de ello.
