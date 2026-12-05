---
type: spec
title: Spec — Bandeja ARM (plan por etapas)
description: Inventario verificado, decisiones de diseño y plan por etapas (P0, P1, P2) para que la Bandeja funcione como un WhatsApp de equipo con las limitaciones de la API oficial, sin dañar el móvil actual.
tags: [sdd, spec, bandeja, frontend, arm]
timestamp: 2026-12-02T21:30:00Z
topic: sdd
slug: bandeja-arm
status: draft
branch: docs/bandeja-arm-plan
---

# Spec — Bandeja ARM: plan por etapas

> Slug: `bandeja-arm` · Status: clarified (D1, D2, D4 y D6 resueltas el 2026-12-02; D3, D5 y D7 pendientes y no bloquean P0) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md)
> Fuentes: «Redzy · Instrucción maestra para Claude Code» (especificación de la Bandeja ARM), documento «MEJORAS Y CORRECCIONES» (6 puntos con capturas) y las indicaciones de la persona responsable del 2026-12-02. Relacionado: [whatsapp-entrega-a](whatsapp-entrega-a.md) (archivos, reacciones, ubicación; tareas T007–T020 pendientes).

## 1. Qué se pidió, en una frase

Que la Bandeja **funcione como WhatsApp, pero para un equipo de ventas** (un ARM: atención + ventas), con las limitaciones de la API oficial: lectura clara, fijar chats, ver quién atiende cada conversación, filtros intuitivos, reacciones, stickers, responder citando un mensaje, adjuntos y audio, fondos bonitos de la marca y la mascota en poses nuevas. **Sin dañar el móvil tipo app que ya funciona.** Primero se planifica; se desarrolla después de aprobar.

## 2. Estado actual verificado (2026-12-02, datos de demo, rama `desarrollo` en 4eb2c7d)

Probado en la app real con el usuario de demo «Gerente», a 1366 px, 1024 px y 375 px (móvil emulado; no se probó aún en un teléfono real con teclado virtual).

| # | Problema | Reproducido | Causa encontrada en el código |
|---|---|---|---|
| E1 | Al abrir un chat desde «Todas», la lista vuelve a «Sin responder» y el chat abierto desaparece de la lista (Word, punto 3) | **Sí** | Los filtros viven en la memoria del componente de la lista (`useState` en `conversation-list.tsx`); al navegar a `/bandeja/[id]` se pierden. No están en la dirección (URL). |
| E2 | Los filtros obligan a desplazarse de lado (Word, punto 2) | **Sí** | Una sola fila de 8 botones con `overflow-x-auto`. |
| E3 | Buscar «por mensaje» no encuentra frases que no sean el último mensaje (Word, punto 4) | Por código | El backend solo busca en `lastMessagePreview`, no en los mensajes. |
| E4 | La fila no muestra si el último mensaje fue del asesor ni sus chulitos (Word, punto 5) | **Sí** | La lista solo trae el texto del último mensaje; no su dirección, estado ni autor. |
| E5 | La ficha derecha no se puede plegar (Word, punto 1) y **desaparece por completo por debajo de 1280 px**, sin botón para abrirla. En el móvil no existe. | **Sí** (1024 px y 375 px) | `contact-sidebar.tsx` usa `hidden … xl:block`. |
| E6 | El nombre y la cuenta se cortan en el encabezado («Carlos A…», «WhatsApp · Wl…») | **Sí** (1366 y 1024 px) | Encabezado con avatar, asignar y resolver compitiendo por el ancho, y la ficha fija ocupando un tercio. |
| E7 | El chat web falla al responder: «La persona no tiene un identificador para este canal» (Word, imagen 1) | Por código | El chat web responde por `VISIT_ID`; el visitante de la demo solo tiene teléfono. La interfaz deja escribir y enviar y **falla después**, en vez de avisar antes. |
| E8 | El historial salta al final cada vez que llega un mensaje; no se pueden cargar mensajes anteriores | Por código | `chat-panel.tsx` fuerza `scrollTop = scrollHeight` en cada cambio; el backend devuelve los 60 últimos y la interfaz no pide más. |
| E9 | El borrador de «Nota interna» y el de «Responder» son el mismo texto | Por código | Un solo borrador por conversación (`redzy.draft.<id>`), sin modo ni asesor. |
| E10 | «No leído» es un contador compartido por todo el equipo, no por asesor | Por código | `Conversation.unreadCount` único; abrir el chat lo pone en 0 para todos. |
| E11 | En el móvil, la barra inferior de navegación sigue visible dentro del chat y le quita espacio a la escritura | **Sí** | `MobileNav` se muestra en todas las rutas. |
| E12 | Reacciones, stickers, ubicación, archivos y audio no se ven | Por código | El parser de WhatsApp solo entiende texto, imagen, audio, video y documento (de estos últimos guarda solo la leyenda); no descarga archivos; la interfaz no tiene burbujas para esos tipos. Es el trabajo pendiente de la Entrega A (T007–T020). |
| E13 | No se puede responder citando un mensaje anterior | Por código | Ni el modelo de datos ni el adaptador de WhatsApp manejan la cita (`context.message_id`). |
| E14 | El compositor no tiene botones de emojis, respuestas rápidas, adjuntar ni grabar audio (Word, punto 6) | **Sí** | Solo atajo «/» y texto. |

Lo que **funciona bien y se conserva**: el flujo móvil lista → chat como app, el envío optimista, los estados enviado/entregado/leído en las burbujas, la nota interna con fondo amarillo, la sugerencia de IA, las plantillas fuera de la ventana de 24 h, el contador de la ventana, la asignación, resolver/reabrir, la «siguiente acción», el resumen IA, el origen, la oportunidad, la identidad y el agente de IA en la ficha, la búsqueda global Ctrl+K, el simulador de la demo y el tiempo real por Socket.IO.

## 3. Inventario de requisitos (especificación maestra + Word + indicaciones)

**Existente** = ya funciona; **Parcial** = existe pero incompleto o con fallos; **Pendiente** = no existe; **Proveedor** = depende de Meta, de credenciales o de almacenamiento.

| Requisito | Estado | Nota |
|---|---|---|
| Lista, chat y ficha en escritorio; lista → chat en móvil | Existente | Base a conservar. |
| Navegación compacta (solo íconos) dentro de la Bandeja | Pendiente | |
| Ficha plegable con botón «Ficha»; panel superpuesto en anchos intermedios; preferencia recordada | Pendiente | E5. |
| Encabezado prioriza nombre completo, plataforma, cuenta y estado; acciones secundarias en ⋯ | Parcial | E6. |
| Encabezado y compositor fijos, historial sin saltos, «Ir al último mensaje» | Parcial | E8. |
| Filtros en el orden pedido: Todos, No leídos, Sin responder, Asignadas a mí, Sin asignar, Vencidas, Con la IA, Resueltas | Parcial | Existen, en otro orden y con desplazamiento lateral (E2). Se suma «Requiere asesor». |
| Conservar vista, filtros, búsqueda, orden y posición al volver (app y navegador) | Pendiente | E1. |
| Fila al estilo WhatsApp: nombre, hora o «Ayer», último mensaje con autor y chulitos, contador real | Parcial | E4. |
| Canal + cuenta visibles (WhatsApp · Ventas · •0001) en fila, encabezado y junto a Enviar | Parcial | Solo ícono en la fila; nombre de canal en el encabezado. |
| Quién atiende la conversación (asesor o IA) visible en la fila | Parcial | Primer nombre del asesor pequeño; IA como etiqueta. |
| Etiquetas: dos y «+N», legibles | Parcial | Hoy se cortan. |
| Lectura por asesor, marcar como no leído (punto), fijar | Pendiente | E10. |
| Menú ⋯ por fila (leído/no leído, fijar, etiquetas, asignar, resolver) y pulsación larga en móvil | Pendiente | |
| Búsqueda por nombre, teléfono, mensaje y alias de cuenta | Parcial | E3. |
| Vacíos con nombre del filtro y «Ver todas» / «Limpiar filtros» | Parcial | |
| Emojis con categorías, búsqueda y recientes | Pendiente | |
| Botón visible de respuestas rápidas, con crear y editar ahí mismo | Parcial | Solo «/». |
| Adjuntar imágenes y archivos con vista previa y progreso | Pendiente · **Proveedor** | Necesita almacenamiento privado (Cloudinary, Q3 de la Entrega A, bloqueante) y el envío por WhatsApp (T013). |
| Grabar audio y enviarlo | Pendiente · **Proveedor** | Además del almacenamiento: el navegador graba en un formato que WhatsApp no acepta tal cual; hay que convertirlo en el servidor. |
| Biblioteca de medios | Pendiente · **Proveedor** | Depende del almacenamiento. |
| Ver imágenes, stickers, audio, video, documentos y ubicación | Pendiente · **Proveedor** | Depende de la Entrega A (T009–T012, T016). |
| Ver reacciones del cliente | Pendiente | Entrega A (A20, A21). La tabla ya existe (T004). |
| Reaccionar a un mensaje (enviar) | Pendiente | **La Entrega A lo dejó fuera** (decisión diferida). WhatsApp Cloud API sí permite enviar reacciones. |
| Responder citando un mensaje anterior | Pendiente | No está en ningún plan. La API lo permite (`context.message_id`). |
| Borradores por conversación, asesor y modo | Parcial | E9. |
| Estados de envío y reintento sin duplicados | Parcial | Estados sí; reintento sin duplicados no (falta un identificador del lado del cliente). |
| Avisar **antes** de enviar si no se puede (sin identificador, ventana cerrada, cuenta desconectada) | Parcial | Ventana sí; identificador y cuenta desconectada no (E7). |
| Historial: agrupar por fecha, cargar anteriores, divisor de mensajes nuevos | Parcial | Agrupa por fecha; no carga anteriores ni marca nuevos. |
| Fondo marfil con patrón propio de Redzy, opción lisa, burbujas suaves | Pendiente | Hoy hay una retícula de puntos. |
| Mascota en poses nuevas (no las fotos actuales) | Pendiente | Hoy se usan 3 fotos 3D (`/brand/mascota-*.jpg`). |
| Ficha: responsable, etapa y próximo paso arriba | Parcial | El orden actual pone primero resumen y etiquetas. |
| Tomar, asignar, transferir, pausar y devolver a la IA | Parcial | Tomar, asignar y pausar existen; falta «devolver a la IA» y el estado «Requiere asesor» como vista. |
| Aviso de que otro asesor está viendo o escribiendo | Pendiente | Hay tiempo real; no hay eventos de presencia por conversación. |
| Plazos SLA diferenciados (primera respuesta, siguiente, resolución) | Parcial | Hay un solo `slaDueAt`. |
| Vistas guardadas, acciones en lote, atajos de teclado | Pendiente | Fase P2. |
| Pruebas de interfaz con Playwright en 1024, 1366, 1440, 360 y 390 px | Pendiente | La constitución (regla 2) exige `pnpm test:e2e` en el frontend y **aún no existe** (T020). |

## 4. Decisiones de diseño propuestas

1. **La dirección (URL) es la fuente de verdad de la lista.** Vista, filtros, búsqueda y orden se guardan en la dirección (`/bandeja?vista=todas&cuenta=…`), y la lista vive en un diseño compartido de la ruta para no volver a montarse al abrir un chat. Así se arreglan E1, el botón atrás del navegador y del móvil, y los enlaces directos. La posición de desplazamiento se guarda por vista.
2. **Estado personal por asesor, en el servidor.** Una tabla nueva `ConversationUserState` (cuenta, usuario, conversación, último mensaje leído, «marcado como no leído», fijado). Los mensajes nuevos se calculan por asesor contando los mensajes entrantes después de su última lectura. Al migrar, **todas las conversaciones existentes arrancan como leídas hasta su último mensaje**, para no convertir el histórico en «nuevos». El contador compartido actual se conserva para lo que ya lo usa (SLA, reparto, «Sin responder»), que es un estado del equipo.
3. **La fila sabe cómo terminó la conversación.** La conversación guarda un resumen del último mensaje (dirección, tipo, estado y autor), que se actualiza con cada mensaje y con cada cambio de estado (enviado, entregado, leído). La fila muestra «Tú: … ✓✓» o «Valentina: …» o «🎤 Audio» o «📷 Foto», con la hora o «Ayer».
4. **Búsqueda real en los mensajes**, filtrada por cuenta y por permisos (el asesor solo encuentra lo suyo), con un índice de texto de PostgreSQL para que sea rápida con miles de mensajes, y mostrando el fragmento encontrado en la fila.
5. **Filtros sin desplazamiento lateral:** las vistas principales (Todos, No leídos, Sin responder, Asignadas a mí) siempre visibles, y el resto (Sin asignar, Requiere asesor, Vencidas, Con la IA, Resueltas) en un «Más ▾» con sus contadores. Cuenta, responsable y etiqueta se combinan, y cada filtro activo se ve como una ficha que se quita con ×.
6. **Identidad plataforma + cuenta en todas partes:** «WhatsApp · Ventas · •0001» (alias del canal más los últimos 4 dígitos) en la fila, el encabezado y junto al botón Enviar.
7. **Avisar antes de enviar.** El detalle de la conversación dice si se puede enviar y, si no, por qué (sin identificador para ese canal, ventana cerrada, cuenta desconectada). El compositor lo muestra antes de escribir y conserva el borrador.
8. **Envío sin duplicados:** cada mensaje lleva un identificador creado en el navegador. Si se reintenta tras un error de red, el servidor reconoce el mismo mensaje y no lo envía dos veces, igual que la idempotencia de la API pública.
9. **Preferencias de vista por usuario y cuenta en el servidor** (ficha abierta o cerrada, navegación compacta, fondo), para que se conserven en otro equipo o en el celular.
10. **Móvil: no se rehace.** Se conserva el diseño actual. Dentro del chat se oculta la barra inferior; la ficha se abre como panel completo desde el encabezado; el menú ⋯ y la pulsación larga dan las acciones por fila; se respetan las áreas seguras y el teclado virtual.
11. **Diseño de marca:** fondo marfil con patrones propios de Redzy (por ejemplo contornos de burbujas con las púas del dino, huellas de dino, el isotipo en trama muy suave) y opción lisa; burbujas entrantes claras, salientes con tinte rojo muy suave y notas en amarillo; el rojo intenso solo para la acción principal, los mensajes nuevos y los fallos. Modo oscuro equivalente.
12. **Mascota en poses nuevas, como ilustraciones vectoriales originales** (ver D4): bandeja en cero, sin resultados, cargando, sin conexión, elige una conversación, resuelto y fuera de horario.

## 5. Plan por etapas

Cada PR sale de `desarrollo` y vuelve a `desarrollo`, con pruebas y capturas en escritorio y móvil. Tamaños: S (1–2 días), M (3–4 días), L (una semana o más).

### P0 · Bandeja confiable

| PR | Qué incluye | Arregla | Tamaño | Depende de |
|---|---|---|---|---|
| P0-1 | Pruebas de interfaz con Playwright (T020) y capturas de referencia a 1024, 1366, 1440, 360 y 390 px | Regla 2 de la constitución | S | — |
| P0-2 | Filtros, búsqueda y orden en la dirección; la lista no se vuelve a montar; posición y chat activo conservados; botón atrás; nuevo orden de filtros sin desplazamiento lateral; vacíos con nombre | E1, E2 | M | P0-1 |
| P0-3 | Fila al estilo WhatsApp: autor y chulitos del último mensaje, hora o «Ayer», canal · cuenta · •0001, responsable con avatar o IA, dos etiquetas y «+N» | E4, parte de E6 | M | P0-2 |
| P0-4 | Lectura por asesor, marcar como no leído, fijar; menú ⋯ por fila y pulsación larga (migración) | E10 | L | P0-3 |
| P0-5 | Búsqueda real en mensajes y por alias de cuenta, con fragmento | E3 | M | P0-2 |
| P0-6 | Ficha plegable, panel superpuesto en anchos intermedios, navegación compacta, preferencias por usuario; encabezado sin cortes; móvil: ficha bajo demanda y sin barra inferior dentro del chat | E5, E6, E11 | L | P0-2 |
| P0-7 | Avisar antes de enviar (sin identificador, ventana, cuenta desconectada) y arreglar el visitante del chat web en la demo | E7 | S | — |

**Avance (2026-12-02):** **Todo P0 está fusionado** (P0-1 a P0-7: #24, #25, #26, #27, #31, #32, #37, #38), **P1-2** (#39), los fondos de **P1-1** (#40) y la primera parte de **P1-3** (#41). rendimiento al abrir un chat y selector de emojis más claro (#42). **P1-4 primera parte** (#43): mensajes ricos recibidos. **P1-3 resto** (#45): envío sin duplicados. **P1-5** (#46), citar y reaccionar. **P2-2 primera parte** (#47). **En revisión** (esta PR): **ver imágenes y stickers** recibidos, sin esperar a D3. Al llegar el mensaje se guarda el id del archivo en Meta (`MessageAttachment.providerMediaId`, tabla que ya existía; sin migración) y el archivo no se descarga ni se guarda en nuestro lado: la pantalla lo pide a `GET /conversations/:id/messages/:messageId/media` con su sesión y el servidor se lo pide a WhatsApp en el momento (token del número, solo desde servidores de Meta, solo tipos de imagen seguros, nunca SVG). Meta conserva el archivo unos 30 días; pasado eso la burbuja dice que ya no está disponible. Las imágenes y stickers **anteriores a este cambio** no se pueden recuperar (el id no se guardaba): siguen con el aviso «se ve en WhatsApp». Audio, video y documentos ya guardan su id pero todavía no se muestran. Antes: primera parte de **P2-2**, señales de concurrencia: dentro de un chat aparece «Ana está viendo este chat» o «Ana está escribiendo…» cuando otra persona del equipo lo tiene abierto (solo tiempo real: el servidor lo lleva en memoria, `ConversationPresence`, y la pantalla lo renueva cada 20 s; no se guarda nada ni bloquea a nadie). De paso se arregló que el socket rechazaba todo mensaje del navegador (el guardia HTTP global no aplicaba a WebSocket; el gateway ahora es `@Public()` y revisa su propia autenticación). **Pendiente de P2-2**: validación en el servidor al tomar el chat. Antes: **P1-5**, citar y reaccionar. Desde el menú de cada burbuja (chevron; siempre visible en pantallas táctiles) el equipo reacciona con 👍❤️😂😮😢🙏 (`PUT /conversations/:id/messages/:messageId/reaction`, `emoji: null` la quita; una por mensaje, `MessageReaction.actor = USER`, migración `20261203130000_reaction_actor_user`) o cita el mensaje para responderle (`replyToMessageId`; WhatsApp lo muestra citado con `context.message_id`; la cita queda en `payload.replyTo` sin columna nueva). Solo con la ventana de 24 h abierta, canal de WhatsApp y permiso de escribir; a las notas no. Los stickers siguen solo de lectura (D2). Antes: **P1-3 resto** (#45), envío sin duplicados. Cada envío lleva un identificador (`Message.clientId`, único por cuenta y conversación; migración `20261203120000_message_client_id`); repetirlo devuelve el mensaje que ya existe en vez de mandar otro, también si dos peticiones llegan a la vez. Si se corta la conexión (o el proxy responde 502/503/504) la pantalla reintenta sola hasta 2 veces con el mismo identificador. Lo anterior de P1-4: La reacción del cliente se guarda (`MessageReaction`, actor CONTACT) y se ve pegada a su mensaje en tiempo real; ubicación (con enlace al mapa), sticker, respuesta a un botón y mensajes no compatibles se muestran en vez de quedar vacíos; la vista previa de la lista dice qué llegó. Imágenes y stickers se ven (#50) y los audios y videos se reproducen al tocarlos: el servidor guarda solo el id del archivo en Meta y lo pide al abrirlo (Meta lo conserva unos 30 días; lo anterior no se recupera; tope 25 MB). Los documentos (PDF, Word, Excel, texto, zip) se descargan con su nombre al tocarlos y nunca se abren dentro de la página; el texto que acompaña a un video o documento ahora se guarda. **P2-1**: vista «Requiere asesor» (chats que la IA entregó y siguen esperando a una persona, en «Más» con contador), «Devolver a la IA» que de verdad reactiva a la IA (vuelve al estado de bot, quita el reloj de respuesta y deja nota) y la IA ya no contesta encima de una persona si esta intervino mientras ella pensaba. Sin cambios de base de datos. Las notas de voz ogg/opus pueden no sonar en Safari/iOS: cambiarlo exige convertir con ffmpeg (D7). Sin cambios de base de datos. **P2-3**: plazos diferenciados: cada chat dice cuál corre («Primera respuesta», «Siguiente respuesta») y cuál venció, y la cuenta puede fijar un plazo de **resolución** (horas desde que se abre; vacío = sin plazo) que también cuenta en «Vencidas». Una columna nueva en la cuenta (migración, a revisar). **P2-4 (1/3)**: acciones en lote: el botón «Elegir varios chats» pone casillas en la lista y una barra deja marcar leídos, archivar/desarchivar, resolver o asignarme a todos los elegidos (de 4 en 4; si alguno falla, los demás se hacen y el aviso dice cuántos salieron). Quien solo mira no lo ve. Sin cambios de base de datos. **P2-4 (2/3)**: atajos de teclado en la bandeja (solo cuando no se escribe en un campo): J/K chat siguiente/anterior, E archiva (o desarchiva) el chat abierto, / va a la búsqueda y ? muestra la ayuda; quien solo mira no archiva. Sin cambios de base de datos. **P2-4 (3/3)**: vistas guardadas: el icono de marcador de la lista guarda los filtros de ahora (vista, canal, responsable, etiqueta, búsqueda, orden) con un nombre y los vuelve a poner con un toque; son personales (hasta 20 por persona, nombre único) y se borran desde el mismo panel. Tabla nueva `SavedView` (migración `20261203235000_saved_views`, a revisar): guarda la misma cadena de consulta de la dirección, filtrada en el servidor a los filtros conocidos. Con esto P2-4 queda completo. **P1-6 (1/3)**: adjuntar archivos: el clip de la caja de escribir envía imágenes JPG/PNG, video MP4, audio y documentos por WhatsApp, con vista previa, avance y cancelar; el archivo se guarda en la carpeta privada de la cuenta (disco del servidor, volumen `mediadata`, tope de 1 GB por cuenta) y se muestra en la conversación. Detalle en [bandeja-adjuntos](./bandeja-adjuntos.md). Sin cambios de base de datos. **P1-6 (2/3)**: grabar una nota de voz: el micrófono de la caja de escribir graba, se escucha y se envía; el servidor la convierte con ffmpeg (ya instalado en la imagen) a OGG/Opus y la manda como audio, sin texto de pie. **P1-6 (3/3)**: biblioteca de archivos: el botón de la carpeta junto al clip abre los archivos guardados de la cuenta; se envían a la conversación sin volver a subirlos (el texto de la caja va de pie, salvo en audios), se pueden guardar archivos nuevos sin enviarlos, y lo que se envía en un chat se guarda solo (las notas de voz no). Borrar queda para dueño, administración y gerencia (no se guarda quién subió cada archivo). Sin cambios de base de datos. Con esto P1-6 queda completo. La mascota en poses nuevas sigue pendiente de aprobar los bocetos.

Rendimiento (diagnóstico del 2026-12-02, con 5.000 conversaciones y 200.000 mensajes cargados en local): la lista, los contadores, el detalle y los mensajes responden en menos de 75 ms y la búsqueda en unos 250 ms; la base de datos no es el cuello de botella. En el sitio en producción cada petición tarda unos 0,35 s (red) y se sirve por HTTP/1.1, así que pesa el **número de peticiones en cadena** al abrir. Cambio de esta PR: abrir un chat ya leído ya no envía «marcar como leída» (ahorraba esa petición y 5 de refresco). Pendiente: habilitar HTTP/2 en el proxy y medir en producción con la pestaña Network.

Decisiones de P1-3 (primera parte):
- **D5 resuelta sin dependencia nueva**: selector de emojis propio y liviano (`lib/emojis.ts`, unas 130 con palabras para buscarlos). Si luego hace falta el catálogo completo, se cambia ese archivo.
- Botón de emojis y botón de respuestas rápidas dentro de la caja de escribir; insertan donde está el cursor.
- Respuestas rápidas: quien tiene rol de dueño, administrador o gerente crea, edita y borra desde el mismo botón (`PATCH` y `DELETE /quick-replies/:id`); el asesor solo las usa. Un atajo repetido se avisa con 409.
- Borradores: uno por conversación, **por modo** (respuesta y nota no se mezclan) y **por persona** en el mismo equipo. El borrador antiguo (uno solo por conversación) se migra solo.
- **Pendiente de P1-3**: envío sin duplicados con reintento (necesita un identificador de envío del cliente y cambios en el servidor).

Decisiones de P1-1 (fondos):
Decisiones de P1-1 (fondos):
- Ocho fondos elegibles desde el botón de paleta en la lista de la Bandeja: Puntos (el de siempre), Liso, **Beige** y **Verde suave** (al estilo de los chats de mensajería, con puntos casi invisibles), Color de la marca, Ondas, Cuadrícula y Diagonales. Todos son tenues a propósito: la lectura manda.
- Se aplican con `data-fondo` en `<html>` y funcionan en modo oscuro (se mezclan con el color base del chat).
- Se guardan solo en este navegador (no en el servidor; no justifica otra migración).

Decisiones de P1-2:

Decisiones de P1-2 (solo interfaz, sin cambios en el servidor):
- Al abrir una conversación va al último mensaje. Si llega algo mientras se lee más arriba, la pantalla **no se mueve** y aparece «N mensajes nuevos» (o «Ir al último»); lo que escribe la propia persona sí baja al final.
- «Cargar mensajes anteriores» (páginas de 60) conserva exactamente lo que se estaba leyendo.
- Divisor «N mensajes nuevos» donde empiezan los que esa persona no había leído al abrir (cuenta solo mensajes recibidos, no notas).
- Queda para después abrir el chat directamente en el mensaje encontrado por la búsqueda.

Decisiones de P0-6b (fusionada):

Decisiones de P0-6b:
- Tabla nueva `UserViewPreference` (migración `20261203000000_user_view_preference`), única por persona y cuenta; `null` = sin elegir (decide el ancho de la pantalla).
- `GET` y `PUT /members/me/view`; el `PUT` guarda solo lo que llega.
- El navegador sigue guardando una copia (`redzy.vista`) para que no parpadee al cargar. Al entrar se lee el servidor y manda; si el servidor no tiene nada, lo que la persona ya había elegido en ese navegador sube una vez. Si el servidor falla, la vista sigue con lo del navegador.

Decisiones de P0-7:
- El detalle de la conversación trae `send: { canSend, reason }`. `reason` es `NO_RECIPIENT` (la persona no tiene un identificador que sirva para ese canal), `CHANNEL_DISCONNECTED` (cuenta del canal desconectada o con error) o `WINDOW_CLOSED` (solo plantillas; sigue permitido enviar).
- Si no se puede enviar, el servidor responde 422 con ese código **antes** de crear el mensaje (antes quedaba un mensaje fallido). Las notas internas siempre se pueden.
- El compositor muestra el aviso en lugar del cuadro de texto al responder y deja a mano la nota interna; lo ya escrito en el borrador no se pierde.
- Demo: «Visitante web» ahora tiene identificador `VISIT_ID` (el chat web responde por ese). Para verlo hay que volver a sembrar la base local (`pnpm db:reset`).

Decisiones de P0-6a:
- La ficha tiene botón en el encabezado. **Desde 1280 px** es una columna fija que se puede plegar y se recuerda; **entre 768 y 1279 px** se abre como panel sobre el chat (Escape o su X la cierran); **en el celular** ocupa toda la pantalla. Arranca abierta solo desde **1500 px**.
- El menú lateral se puede contraer a íconos (botón al pie). Si la persona no ha elegido, en la Bandeja se contrae solo cuando el chat necesita el sitio: por debajo de 1280 px, o con la ficha abierta por debajo de 1500 px.
- Por ahora las preferencias se guardan **en el navegador** (`redzy.vista`), no en el servidor.
- Encabezado: la cuenta ya no repite la plataforma («WhatsApp Ventas», no «WhatsApp · WhatsApp Ventas»); «Ficha» y «Asignar» muestran el texto solo desde 1536 px, con tooltip en el resto; en el celular los espacios son menores para que quepa el nombre.
- En el celular la barra inferior se oculta dentro del chat (se vuelve con «Volver»).

P0-5 (anterior): busca en cualquier mensaje (no en notas internas), por nombre, teléfono y nombre o número de la cuenta del canal; usa un índice `pg_trgm`; muestra el fragmento encontrado y resalta lo buscado. Un texto como «5 sedes» ya no se confunde con un teléfono. Queda para P1-2 abrir el chat directamente en el mensaje encontrado. Decisiones de P0-4:
- Sin registro de lectura, un miembro cuenta como «nuevo» solo lo que llegó **después de entrar al equipo** (no hereda el histórico). La migración da registro de lectura «hasta ahora» a todos los miembros en todas las conversaciones que ya existen.
- Máximo de **5 conversaciones fijadas** por persona (error `PIN_LIMIT`).
- Quien responde deja la conversación leída para sí; los demás conservan sus no leídos.
- El contador compartido `Conversation.unreadCount` se sigue guardando (lo usa el equipo), pero la bandeja muestra el personal.
- El aviso en tiempo real de cambios personales va solo a las pantallas de esa persona.

### P1 · Conversación

| PR | Qué incluye | Arregla | Tamaño | Depende de |
|---|---|---|---|---|
| P1-1 | Fondos de marca (varios, elegibles, y liso) y mascota en poses nuevas en vacíos y estados | Diseño | M | D4 |
| P1-2 | Historial que no salta, «Ir al último mensaje», cargar anteriores, divisor «N mensajes nuevos» | E8 | M | P0-4 |
| P1-3 | Compositor: emojis, botón de respuestas rápidas con crear y editar, borradores por modo y asesor, envío sin duplicados con reintento | E9, E14 (parte) | L | D5 |
| P1-4 | Mensajes ricos recibidos: imagen, sticker, audio, video, documento, ubicación, botones y **reacciones del cliente** | E12 | L | **D1, D2** y Entrega A (T009–T012) |
| P1-5 | Responder citando un mensaje y **reaccionar** a un mensaje (enviar) | E13 | M | **D2** |
| P1-6 | Adjuntar archivos e imágenes, grabar y enviar audio, biblioteca de medios | E14 (parte) | L | **D3** (almacenamiento) y Entrega A (T013) |

### P2 · Operación de equipo

| PR | Qué incluye | Tamaño |
|---|---|---|
| P2-1 | Vista y estado «Requiere asesor», derivación IA → humano y «devolver a la IA», sin envíos duplicados de IA y humano | M |
| P2-2 | Señales de concurrencia: «Valentina está viendo / escribiendo» y validación en servidor al tomar el chat | M |
| P2-3 | Plazos diferenciados (primera respuesta, siguiente respuesta, resolución) donde haya política configurada | M |
| P2-4 | Vistas guardadas (por cuenta, equipo, etiqueta y estado), acciones en lote y atajos de teclado | L |

## 6. Decisiones de la persona responsable

**Resueltas el 2026-12-02:**
- **D1.** Otra persona del equipo **solo conectó el número de WhatsApp de pruebas** (ya se puede escribir por WhatsApp con la API oficial). **Nadie más está haciendo la recepción de fotos, audios, stickers, ubicación y reacciones** (Entrega A, T007–T020): la hace este plan, en P1-4 y P1-6. El número de pruebas permite verificar con mensajes reales.
- **D2.** Ver **stickers** y **reacciones del cliente**; **enviar emojis** como texto; **reaccionar** a un mensaje y **responder citando** uno anterior. **Ver un sticker no implica poder enviarlo**: los stickers solo se reciben y se muestran, no se envían (decisión del 2026-12-02). Amplía la Entrega A (A23, que los trataba como «no soportado», y la decisión diferida de reacciones enviadas).
- **D4.** Mascota en **ilustración vectorial plana** diseñada para Redzy, con bocetos para aprobar antes de usarla.
- **D6.** «No leído» **personal por asesor**; «Sin responder» sigue siendo del equipo.

- **D2 (cambio del 2026-12-04).** Ahora **sí se pueden enviar stickers**, pero solo los que el equipo sube en formato WebP, desde una pestaña «Stickers» dentro del selector de emojis. Los GIF no se hacen. Detalle en `bandeja-adjuntos.md`.

**Pendientes (no bloquean P0):** D3 (almacenamiento: confirmar el plan de Cloudinary), D5 (selector de emojis) y D7 (conversión de audio en el servidor). Se deciden antes de P1-3 y P1-6.

### Texto original de las decisiones

- **D1. ¿Quién hace la Entrega A de WhatsApp** (descargar archivos, parser de reacciones, ubicación, stickers; T007–T020)? Antes se dijo que otra persona trabajaba en la bandeja; hoy no hay ninguna rama de eso en GitHub. Si sigue esa persona, P1-4 y P1-6 esperan su trabajo; si no, se integran a este plan.
- **D2. Ampliar la Entrega A**: mostrar **stickers** (hoy la spec los trata como «no soportado», A23), **enviar reacciones** (hoy diferido) y **responder citando** (no estaba). Se pidieron en estas indicaciones; cambian una spec aprobada.
- **D3. Almacenamiento de archivos**: sigue bloqueado por la pregunta Q3 de la Entrega A (si el plan de Cloudinary contratado permite entrega privada). Sin esto no hay adjuntos, audio ni biblioteca de medios.
- **D4. Estilo de la mascota**: ilustración vectorial plana diseñada por mí, consistente con el isotipo y el peluche (se ve nítida en cualquier tamaño y modo oscuro), o renders 3D como las imágenes actuales (eso requiere un ilustrador o un generador de imágenes; no puedo producir renders 3D con calidad de marca).
- **D5. Selector de emojis**: componente propio liviano (sin dependencia nueva) o una librería conocida como `emoji-mart` (más completo, pero la regla 1 pide justificar dependencias nuevas).
- **D6. Lectura por asesor**: que «no leído» pase a ser personal (cada asesor ve lo suyo) en vez de compartido. Cambia lo que ve todo el equipo.
- **D7. Audio grabado**: para enviarlo por WhatsApp hay que convertir el formato en el servidor (por ejemplo con ffmpeg en el contenedor). ¿Se acepta esa pieza de infraestructura?

## 7. Riesgos

- **Superposición con la Entrega A** (D1): sin coordinar, dos personas tocarían el parser, el procesador de entrada y las burbujas a la vez.
- **Migración de lectura por asesor** (P0-4): toca el esquema y la lógica de «no leídos»; requiere revisión humana (`REVIEW.md`).
- **Rendimiento de la búsqueda en mensajes** con muchas conversaciones: se mitiga con índice de texto y paginación.
- **Móvil**: cualquier cambio de escritorio se verifica en 360 y 390 px para no romper lo que funciona; la verificación con teclado virtual real (iOS y Android) necesita un teléfono.
- **Capacidades de proveedor**: Instagram, Messenger y TikTok siguen sin conexión real; la interfaz debe mostrar solo lo que cada canal soporta.

## 8. Fuera de alcance de este plan

Informes, Ajustes, Embudo y Automatizaciones (salvo lo que la Bandeja necesite), publicación en producción, conexión de nuevas cuentas reales, Instagram/Messenger/TikTok en vivo, y la recuperación de mensajes ya guardados sin su archivo.

## 9. Cómo se verifica (resumen de los criterios de la especificación maestra)

Cada etapa se prueba con Playwright y capturas: misma empresa con WhatsApp Ventas y Soporte (cuenta correcta en fila, encabezado y envío), lectura personal de dos asesores, fijados tras recargar, navegación con filtros y vuelta atrás, derivación IA → asesor, compositor (emoji entre dos palabras, borrador por chat y por modo), fallo de envío sin duplicados, historial con mensaje entrante mientras se lee atrás, escritorio a 1024, 1366 y 1440 px, móvil a 360 y 390 px, dos empresas y roles distintos, y conversaciones creadas antes del cambio.
