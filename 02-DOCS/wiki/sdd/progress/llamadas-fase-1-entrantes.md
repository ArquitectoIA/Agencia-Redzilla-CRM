---
type: progress
feature: llamadas-fase-1-entrantes
timestamp: 2026-12-11T21:30:00-05:00
---

# Avance — llamadas entrantes, parte 1 (PR A)

Archivo de solo agregar. Rama `feat/llamadas-nucleo`. Estado reconstruido del árbol y del historial de git.

## T001–T016 — núcleo de llamadas (2026-12-11)
- status: complete
- red/green: cada pieza empezó con su prueba en rojo por aserción (con módulos vacíos para que no fallara por importación): `parseCalls`, avisos de Meta, webhook, migración (e2e-spec contra `redzy_e2e`), fila de llamada en el chat, eventos en tiempo real, reparto del aviso, estados, acciones del canal, servicio, controlador, simulador.
- files: `backend/src/modules/calls/*`, `channels/adapters/whatsapp-llamadas.ts`, `whatsapp-cloud.adapter.ts`, `channels.service.ts`, `inbox/*`, `users.service.ts`, `webhooks/*`, `realtime.service.ts`, `prisma/schema/calls.prisma`, migración `20261218110000_llamadas`.
- risk: tier 2 (migración) — tres revisores y aprobación humana.
- controls: pruebas del backend 215 archivos / 2533 verdes; `tsc -p tsconfig.build.json` limpio; lint solo avisos; humo real: API de pruebas en 4100 contra `redzy_e2e`, «llamar» por el simulador creó contacto, fila «Llamada entrante» y la llamada en RINGING.

## T017–T020 — horario de llamadas por número (2026-12-11)
- status: complete
- red: `whatsapp-cloud.adapter.ajustes-llamada.spec.ts` (6) y `channels.llamadas.spec.ts` (12) fallaron por funciones inexistentes.
- green: adaptador `leerAjustesLlamada`/`guardarAjustesLlamada`; `ChannelsService.ajustesDeLlamada/guardarAjustesDeLlamada`; `GET/PUT /channels/:id/llamadas` (OWNER/ADMIN/MANAGER); pantalla «Llamadas» en Ajustes → Canales; `e2e/llamadas-horario.spec.ts` verde en escritorio 1440/1024 y móvil 360.
- controls: frontend `tsc` limpio, `eslint` sin errores, `next build` verde.

## Desviaciones del plan (registradas)
- `destinatarios` devuelve `{ aviso: string[], pushA: string[] }` en lugar de `{ aviso, avisarPorPush: boolean }` (T010): la parte 3 necesita saber a quién mandar el push.
- `audio-conectado` lleva el SDP otra vez (el cliente lo reenvía) para no guardar la respuesta en el servidor.
- Cola propia `call-events`; ids de trabajo con `_` (BullMQ no admite `:`).
- El horario del canal de pruebas vive en `settings.llamadas`; el de un número real vive en Meta.
- T005/T006: la prueba de concurrencia contra Postgres real de la reclamación atómica queda pendiente (la base falsa de la prueba unitaria imita `updateMany`).

## Cola de decisiones
- review-after: Colombia y tarifa de Meta se confirman con la llamada real (parte 3).
- blocking: aprobación humana de la migración `20261218110000_llamadas` antes de subir (nivel 2).

## T021 — revisión de la parte 1, ronda 1 (2026-12-11)
- status: corregido; ronda 2 en curso
- risk: tier 2 (migración) — tres revisores en paralelo (corrección, seguridad, pruebas). Ninguno halló bloqueantes.
- review: 3 informes → hallazgos reales corregidos en el commit `08fd4bd`:
  - Aviso a la pestaña equivocada (persona con dos cuentas): `estaConectado`/`toUserEnCuenta` ahora miran la cuenta.
  - Trabajo que falla tras crear la llamada y se reintenta: se completa aviso y cierre (`reintento`).
  - «Terminó» antes que «entró»: el procesador reintenta hasta que la llamada exista.
  - Llamada tomada sin audio o devuelta a «sonando»: cierres por tiempo propios (fase `contestando` a 60 s, `sonando` a 30 s tras el fallo).
  - Regla de «la llamada ya terminó» sin la palabra `already`.
  - Oferta de audio y teléfono se borran de los datos del trabajo en Redis (al atender o en el último intento).
  - `Cache-Control: no-store` en la oferta; el simulador limita los trabajos que guarda Redis.
  - Pruebas: guarda de estados previos de `finalizar`, observador al rechazar/colgar/confirmar, rechazo con Meta caído, idempotencia de `responder`, rama P2002, aviso sin nombre, `estadosPrevios`, filtro de cuenta en la fila del chat, reclamación contra Postgres real (3 carreras).
- controls: backend 219 archivos / 2587 pruebas verdes; e2e-spec contra Postgres 8/8; `tsc` de build limpio; lint solo avisos.
- no corregido (anotado, no bloquea): rastro de auditoría al contestar/rechazar/colgar; llamada conectada (ACCEPTED) sin cierre propio si Meta nunca manda el fin (barrido de 4 h y desconexión → parte 3, T030/T031); número DISCONNECTED igual hace sonar; push cuando nadie está conectado (parte 3, T029); `colgar` concurrente con `confirmarAudio` (ventana muy estrecha).

## T021 — ronda 2 de revisión (2026-12-11)
- status: complete (T021 cerrada, falta aprobación humana de la migración al fusionar la PR)
- review: revisor de corrección sobre solo el diff nuevo: sin bloqueantes; 3 «debería arreglarse» y 4 menores.
- corregido: el cierre de 75 s se programa ANTES de avisar (si avisar falla siempre, igual se cierra); el cierre tras un fallo de Meta respeta lo que le queda de vida a la llamada; un canal ya inexistente no hace fallar el cierre «contestando».
- anotado para la parte 2 (pantalla): el aviso puede llegar dos veces al mismo navegador si un reintento ocurre tras avisar → el frontend debe deduplicar por `callId` (T022).
- anotado, no corregido (poco probable o ya planeado en la parte 3): `accept` en vuelo justo a los 60 s; fila del chat de una llamada «demasiado vieja» si falla su actualización; socket que aún se autentica (milisegundos) no recibe el aviso.
- controls: backend 219 archivos / 2590 pruebas verdes; e2e-spec contra Postgres real 3/3; `tsc` de build limpio.

## T021 — panel de cierre (2026-12-12)
- status: en curso. Corrección: revisada (sin bloqueantes; 1 «debería arreglarse» y 1 menor, ambos corregidos). Seguridad y pruebas: se cortaron por el límite de uso de la cuenta; se retoman cuando se reinicie.
- corregido: el cierre «sonando» solo cierra desde «sonando» (no pisa a quien tomó la llamada justo antes); el cierre «contestando» solo desde «tomada»; el reintento de un connect programa el cierre según lo que le queda a la llamada.
- controls: backend 219 archivos / 2601 pruebas verdes; e2e-spec Postgres 3/3; `tsc` de build limpio.

## T021 — panel de cierre, seguridad (2026-12-12)
- review: sin bloqueantes; 1 «debería arreglarse» y 1 menor.
- corregido: la lista de llamadas de una persona (`GET /calls/persona/:id`) ahora aplica la regla de la ficha (`IdentityService.puedeVer`): el asesor que no puede ver a esa persona recibe lista vacía. El usuario de WhatsApp también se borra de los datos del trabajo en Redis.
- decisión (se deja así, anotada): contestar y rechazar no se limitan por asesor asignado. La especificación manda que, si la persona asignada no está conectada, el aviso va a todo el equipo que escribe; limitar la API lo contradiría. Se revisa si algún día hay acceso por chat.

## T021 — panel de cierre, pruebas; cierre de la parte 1 (2026-12-12)
- review (pruebas, 27 mutantes sobre lo nuevo): sin bloqueantes; 3 huecos «debería arreglarse» y varios menores.
- corregido (el código ya era correcto; faltaba fijarlo): se pregunta por la conexión EN la cuenta; los ids de cierre «sonando» y «contestando» son distintos; contestar funciona aunque no se pueda programar el cierre; el cierre «contestando» con lectura vieja no corta una llamada viva; el teléfono no queda en Redis; espera de cierre nunca negativa. Cada hueco se comprobó con un mutante que ahora hace fallar las pruebas.
- panel de cierre registrado con las tres lentes. Honestidad: corrección se revisó en `3afcf8a` y seguridad y pruebas en `9d1798f`; después solo hubo correcciones derivadas de esos informes (`f2a1e2e` y las pruebas de este commit), sin una nueva ronda completa.
- controls: backend 220 archivos / 2612 pruebas verdes; e2e-spec Postgres 3/3; frontend `tsc`, `eslint` y `next build` verdes; `tsc` de build del backend limpio.
- pendiente humano: aprobar la migración `20261218110000_llamadas` al fusionar la PR.

## T022–T028 — parte 2: pantalla de la llamada y registro visible (2026-12-12)
- rama: `feat/llamadas-pantalla` (desde `desarrollo` con la PR #252 ya fusionada).
- hecho: `frontend/src/features/calls/` (estado de llamadas activas, `useLlamadaWebRtc`, aviso global montado en el shell, sección «Llamadas de WhatsApp» en la ficha), eventos `call.incoming`/`call.updated` en el puente de tiempo real, fila «Llamada» en la burbuja del chat (el tipo `CALL`).
- observador: no recibe el aviso (el servidor no se lo manda y la pantalla lo ignora por si acaso); el servidor le responde 403 al intentar contestar.
- pruebas: `llamadas-estado.spec.ts` (lógica pura, 5) y `llamadas-aviso.spec.ts` (6, contra la API real de pruebas): aviso en menos de 3 s, rechazar deja «Llamada rechazada», otra persona la toma, contestar con micrófono falso de Chromium y una segunda pestaña que hace de WhatsApp (audio WebRTC real: conecta, corre el contador, silenciar, colgar y queda «contestada · mm:ss»), sin micrófono, ficha y observador. Verdes en escritorio 1440/1024 y móvil 360.
- sin cambios de servidor en esta parte.

## T022–T028 — panel de cierre de la parte 2 (2026-12-12)
- review: corrección, seguridad y pruebas (3 revisores independientes, un solo informe cada uno). Sin bloqueantes; varios «debería arreglarse» repetidos entre lentes.
- corregido: la llamada en pantalla se limpia al cambiar de cuenta o sesión; si contesté en otra pestaña mía, esta quita la tarjeta; un aviso viejo no resucita la tarjeta y una tarjeta que se quedó sin noticias del servidor se va sola a los 90 s; si falla un paso antes de tomar la llamada se puede reintentar, y si falla después (confirmación o audio) se cuelga y se avisa; el micrófono y la conexión se sueltan aunque la tarjeta se cierre a mitad de camino y si el audio se cae; «Colgar» no da por terminada una llamada si el servidor falla; «Rechazar» con 409 quita la tarjeta; mensaje propio cuando el navegador no da micrófono por no ser https; la ficha se refresca sola al entrar una llamada.
- pruebas: 7 de lógica y 10 de pantalla (antes 5 y 6). Se comprobó con cambios deliberados (mutantes) que fallan si se rompe: limpiar al cambiar de cuenta, silenciar de verdad, pestañas del mismo usuario y colgar tras fallo de confirmación. Se agregó medición de audio en los dos sentidos y de que el micrófono se abre, se silencia y se cierra.
- decisión: el reintento tras un 502 de «responder» se prueba hasta que vuelve a llegar al servidor; que Meta acepte una segunda respuesta de audio sobre la misma oferta solo se puede confirmar en la prueba real (parte 3).
- no cubierto (menor): AC5 (fila «no atendida») y la fila en la vista previa de la lista solo están probadas por la prueba de servidor y por la captura; el guard del observador en el puente es defensa extra (el servidor ya no le manda el aviso). Si se cuelga la pestaña de quien contestó, el cierre por desconexión es de la parte 3 (T030).

## T029 y T030 — panel de cierre (2026-12-12)
- panel: correctitud (3 should-fix, ya corregidos arriba), seguridad (sin hallazgos), pruebas (29 mutantes: 10 muertos, 15 supervivientes reales). Corregido en pruebas: duración exacta al cortar por desconexión y en el barrido; límite de 4 h fijado (3 h 59 no cierra, 4 h 1 sí); la reconexión se mira en la cuenta correcta; caso sin gerente ni asignada; vigilancia también antes de conectar el audio; error al vigilar no sale al cerrar el socket; texto del aviso; prueba nueva `realtime.gateway.desconexion.spec.ts` que fija el cableado socket → evento → llamadas y el `@Cron`.
- decisión (suposición tomada, `review-after`): el barrido de 4 h no estaba en la spec; es un seguro contra llamadas que Meta nunca avisó que terminaron. Además del gerente, el aviso push también llega a la persona asignada.
- sin prueba de integración que una `events.publish` real con el listener (los tipos coinciden por inspección); se cubrirá en la prueba real (T031).
