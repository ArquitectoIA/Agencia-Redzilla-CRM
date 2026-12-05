---
type: progress
title: Avance — difusiones
description: Estado de las tareas, evidencia y cola de decisiones de las difusiones por WhatsApp.
tags: [sdd, progress, whatsapp, difusiones]
timestamp: 2026-12-05T22:00:00Z
topic: sdd
slug: difusiones
---

# Avance — difusiones

## Versión 2 (desde el 2026-12-05)

### Ledger
- 2026-12-05 — La persona responsable pidió dejar la versión 1 («nos estamos enredando») y dio un requerimiento nuevo: envío masivo sencillo, sin horarios ni restricciones puestas por Redzy.
- 2026-12-05 — Spec versión 2 escrita, con cuatro preguntas respondidas (acepta las cuatro recomendaciones), informe reducido a un resumen por fila y sin motivos de fallo en pantalla. Aprobada: «Sí, apruebo».
- 2026-12-05 — Plan versión 2 escrito (T01–T19, seis entregas). Espera aprobación.
- 2026-12-05 — Plan aprobado por la persona responsable («Sí, apruebo»), después de la lectura cruzada.
- 2026-12-05 — Panel de tres lentes sobre la spec y el plan (commit b710f25). Pruebas: sin bloqueos, 8 mejoras. Seguridad: 2 bloqueos (el aviso en vivo llegaba a toda la cuenta; el alcance del asesor no estaba fijado en las rutas con identificadores) y 7 mejoras. Corrección: 4 bloqueos (un estado de Meta podía perderse; una difusión podía quedar colgada; una fila podía cerrarse dos veces; la programada de un asesor corría sin su alcance) y 8 mejoras. Todo incorporado como reglas R1 a R28 del plan y en los done-checks.
- 2026-12-05 — Lectura cruzada independiente del plan contra la spec y el código: 3 bloqueos y 9 mejoras, todos incorporados. Bloqueos: el interruptor del permiso no existía en el frontend (va en T13); la reapertura del chat silencioso se saltaba la oportunidad, el reparto y los avisos (T04 la trata como chat nuevo); una fila colgada con mensaje a medias no tenía estado final (queda fallida «sin confirmar», nunca se reenvía; T11). Mejoras: idempotencia propia en el envío, código de error de Meta que nadie guardaba, archivo subido una vez, avisos y estados que no atascan la bandeja, recuento de contadores.
- 2026-12-05 — Panel, ronda 2 (commit 6ed224f): las tres lentes sin bloqueos. Mejoras menores de esa ronda incorporadas al plan en la rama de la entrega 1 (casilla al editar una programada, `sent` sin doble suma, cuatro afirmaciones más en T09, T11 y T12). PR 127, base `desarrollo`.

### Decision queue
- [review-after] V1 — El chat silencioso de quien nunca escribió: confirmar al ver las capturas, T04 y T14.
- [review-after] V2 — Capturas de las pantallas: no hay boceto aprobado; las confirma la persona responsable al terminar, T13, T14 y T18.
- [blocking para uso real, no para construir] V3 — Trámites de Meta de la persona responsable: verificar el negocio, pasar la aplicación a modo real y conectar un número propio. Sin ellos la prueba real se limita a cinco números.
- [review-after] V4 — Conviene que los términos de uso de Redzy digan que cada cliente responde por sus envíos masivos (horario, autorización y calidad del número).
- [review-after] V6 — Un asesor con permiso solo ve y maneja las difusiones y cargas que él creó; propietario, administrador y gerente ven todas (R1). Lo fijó el plan por seguridad; confirmar con la persona responsable.
- [review-after] V7 — Si una persona recibe dos difusiones en 7 días, su respuesta cuenta para la más reciente (R21).
- [review-after] V8 — Las filas de un archivo cargado se borran a los 30 días si ninguna difusión pendiente las usa (R24).
- [review-after] V9 — El plan decía reutilizar cualquier chat resuelto de la persona. Se cambió: solo se reutiliza un chat resuelto sin mensajes entrantes (silencioso); si la persona tiene chats resueltos con historia, se crea uno silencioso aparte. Motivo: reabrir un chat con historia borraba de qué anuncio vino y movía los informes de periodos pasados. Es lo mismo que ya pasa cuando alguien con un chat resuelto vuelve a escribir.
- [review-after] V10 — Cuando alguien responde a una difusión, el identificador de esa difusión viaja en el evento `message.received`, que también llega a los webhooks de la misma cuenta. Es solo un código, sin nombre ni contenido. Se acepta porque el plan (§3) lo pide para contar respuestas.
- [review-after] V11 — Un aviso de «falló» que llega tarde ya no marca como fallido un mensaje que ya llegó o se vio; aplica también al chat normal (R20).
- [resuelta 2026-12-05] V5 — La migración borra seis tablas de la versión 1 que solo existen en el servidor de desarrollo: necesita el visto bueno de la persona responsable antes de aplicarse. **La persona responsable lo aprobó el 2026-12-05 («Sí, apruebo»).**

### T01 — 2026-12-05
- status: complete
- qué: se borraron las reglas puras (`legal-hours`, `quota`, `batch-health`, `schedule-estimate`, `cost-estimate`), los ajustes de descanso (servicio y rutas), las palabras de baja y la semilla de tarifas y festivos, con sus pruebas.
- green: `pnpm lint` 0 errores, `pnpm build` y `pnpm test` (116 archivos, 1 204 pruebas) verdes; no queda ningún import a lo borrado; `test/broadcasts-access.e2e-spec.ts` verde.
- files: `backend/src/modules/broadcasts/*`, `backend/src/modules/inbox/opt-out-keywords*`, `backend/prisma/seed.ts`, `backend/prisma/seed-broadcasts.ts`, dos pruebas e2e.
- risk: tier 1; va con T02 (tier 2) — tres lentes.
- controls: tests ✅ build ✅ traceability ✅ (M38). Lo borrado solo se usaba dentro de `broadcasts` y en sus propias pruebas.

### T02 — 2026-12-05
- status: complete
- red: `test/broadcasts-schema.e2e-spec.ts` falló antes de aplicar la migración.
- green: 10 pruebas. La migración `20261205200000_difusiones_v2` corre limpia sobre una base con todas las migraciones anteriores; con una difusión guardada se niega a correr y no borra nada (R28); con solo datos de siembra corre y deja fuera las seis tablas. La siembra ya no usa ninguna de las tablas quitadas (sin referencias en `prisma/seed*.ts`, `src` ni `test`).
- files: `backend/prisma/schema/broadcasts.prisma`, `tenancy.prisma`, la migración, la prueba.
- risk: tier 2 (migración que borra tablas) — tres lentes y aprobación humana (V5).
- controls: tests ✅ build ✅ traceability ✅ (M3, M28, M34). Probado en una base de datos aparte (`redzy_difv2`), sin tocar la base local de trabajo.
- decision: el esquema ya incluye lo que piden las reglas del panel: `pendingCount`, `claimToken`, `failedAt` y el motivo de cancelación `PERMISSION`.

### Entrega 1 — controles — 2026-12-05
- `pnpm lint` 0 errores ✅ · `pnpm build` ✅ · `pnpm test` 1 204 ✅ · e2e en fila: 180 de 183.
- no pasa, ajeno a este cambio: `test/notification-preferences.e2e-spec.ts` (2 pruebas; esperan cuatro y cinco avisos y el catálogo ya trae «silencio»; lo arregla la PR 120) y `test/templates.e2e-spec.ts` A2, que pasa sola (6 de 6) y falla en fila por el estado que deja otra prueba. Este cambio no toca esos archivos.
- frontend: no se tocó.

### Entrega 1 — revisión de tres lentes (código) — 2026-12-05
- seguridad: sin bloqueos. corrección: sin bloqueos. pruebas: 3 bloqueos, los tres atendidos abajo.
- la migración ya no lleva `BEGIN/COMMIT` internos: la guarda corre primero, antes de cualquier cambio, y el resto va en una sola transacción. La negativa de la guarda está probada; el fallo a mitad de camino no tiene prueba propia.
- `ContactImportRow` gana `createdAt`, para la limpieza por antigüedad (R24).
- la prueba de la guarda cubre las seis tablas, una por una, y exige que el mensaje nombre esa tabla; tras cada negativa comprueba que nada cambió.
- la prueba de «corre limpia» compara la base migrada con el esquema (`prisma migrate diff --exit-code`), mira que los dos enums viejos ya no existan y que los contadores nazcan en cero con un INSERT crudo.
- la prueba de la migración se niega a arrancar si `DATABASE_URL` no apunta a la propia máquina.
- pruebas quitadas en T01, todas de código también quitado: 52 unitarias (tandas 8, costo 10, horario 9, cupo 9, estimación 8, palabras de baja 8) y 17 e2e (siembra 7, ajustes 10). `git diff --stat 6ed224f HEAD` no muestra ninguna otra prueba tocada fuera de `broadcasts-schema`.
- aceptado, no se cambia: los ajustes de descanso (`BroadcastSettings`) que una cuenta haya cambiado se pierden, porque la versión 2 no tiene descansos. `accountId` de filas y destinatarios no se ata por clave al padre; lo valida el servicio y se prueba en T07 y T16.
- controles tras los cambios: `pnpm lint` 0 errores ✅ · `pnpm build` ✅ · `pnpm test` 1 204 ✅ · base local igual al esquema (`migrate diff`: sin diferencias) ✅.
- `test/broadcasts-schema.e2e-spec.ts`: 15 de 15 ✅ (la persona autorizó ejecutarla: crea y borra una base temporal propia). e2e en fila: 185 de 188; las 3 que no pasan son las mismas ajenas de arriba.
- segunda ronda, lente de pruebas: sin bloqueos; sus dos notas de redacción quedaron aplicadas aquí.

### T03 — 2026-12-05
- status: complete · commits `c1b86d5`, `133c2d6`
- green: `Message.errorCode` se guarda al fallar el envío y al llegar un estado fallido (solo enteros de 32 bits); aviso interno `message.status` solo para mensajes con marca de difusión, sin pasar por el outbox; estados de Meta con prioridad menor que los mensajes entrantes.
- revisión (corrección): sin bloqueos; aplicado: el cambio de estado es atómico (`updateMany` condicionado, avisa solo si cambió), un oyente que falla no daña el envío, un estado que llega antes de guardarse el identificador se reintenta mientras haya un envío en curso, y el prefijo `bc:` queda reservado en las entradas del chat.
- controls: tests ✅ build ✅ traceability ✅ (M30, M34).

### T04 — 2026-12-05
- status: complete · commits `e9996a7`, `2ad210f`
- green: `inbox.ensureQuietConversation` bajo candado por cuenta, persona y canal; la respuesta dentro de 7 días (contados desde la creación del mensaje de difusión) reabre el chat como uno nuevo y publica `conversation.created`; `message.received` lleva `broadcastId`, también con el chat abierto.
- revisión (corrección y seguridad): 1 bloqueo, cerrado: una difusión FAILED o PENDING ya no cuenta como recibida. Aplicado además: el mensaje entrante sin chat abierto comparte el candado, un `bc:` sin marca completa no cuenta, y solo se reutilizan chats sin historia (V9).
- controls: tests ✅ build ✅ traceability ✅ (M32, M33, M38). La concurrencia se prueba con un doble que imita el candado; contra la base real queda cubierta por la prueba e2e de T05 solo para el envío.

### T05 — 2026-12-05
- status: complete · commit `2b110f9`
- green: `inbox.sendTemplateForBroadcast` idempotente por la restricción única `(accountId, conversationId, clientId)`; `inbox.uploadBroadcastMedia` sube el archivo una vez; en un chat silencioso no se avisa a las pantallas ni se toca ningún chat abierto. `test/inbox-broadcast-send.e2e-spec.ts` (2 pruebas) lo demuestra contra la base real.
- decisiones: el resultado puede ser `PENDING` para la llamada que pierde la carrera; `BroadcastMedia` lleva tipo y nombre además del identificador.
- controls: tests ✅ build ✅ traceability ✅ (M10, M28, M29, M30, M32).

### Entrega 2 — controles — 2026-12-05
- `pnpm lint` 0 errores ✅ · `pnpm build` ✅ · `pnpm test` 1 360 ✅ (1 378 tras reforzar pruebas) · e2e en fila: 187 de 190 (las 3 ajenas de la entrega 1).
- `tsc --noEmit`: 3 avisos, los mismos de la entrega 1 (ninguno nuevo; `ed8b969` quitó los 27 que metió T03).
- riesgo: tier 1 (`rsc risk`), un revisor por tarea.

### Entrega 2 — cierre de tres lentes — 2026-12-05
- corrección: sin bloqueos · seguridad: sin bloqueos · pruebas: sin bloqueos. Las mejoras aplicadas: una difusión no se envía dos veces a la misma persona aunque su chat cambie entre intento y reintento (`caf86cf`), y pruebas reforzadas (`39aa1fe`). Lo demás quedó como reglas R29 a R36 del plan.
- controles finales: `pnpm lint` 0 errores ✅ · `pnpm build` ✅ · `pnpm test` 1 378 ✅ · `test/inbox-broadcast-send.e2e-spec.ts` 5 de 5 contra la base real ✅.
- comprobado quitando los candados a mano: las pruebas e2e de «tres chats silenciosos a la vez» y «la respuesta reabre el chat» fallan sin candado, como deben. La de «dos envíos a la vez a dos chats de la misma persona» NO falla sin candado contra la base real (la carrera no llega a cruzarse en la prueba); esa garantía la demuestra solo la prueba unitaria con el doble.
- sin prueba: que al publicar `conversation.created` en la reapertura se cree la oportunidad y corra la automatización (se prueba el evento, no sus efectos).

## Versión 1 (2026-12-04, reemplazada)

Lo que sigue es el registro de la versión 1. Sus tareas T001 a T007 se construyeron y están en `desarrollo`; el plan de la versión 2 dice cuáles se recuperan y cuáles se quitan. Las decisiones Q1 a Q15 de abajo ya no aplican, salvo Q6 (ahora V3).


### Ledger (versión 1)
- 2026-12-04 — Spec escrita y aprobada por la persona responsable punto por punto (cuatro preguntas de alcance y cuatro valores). PR 96, base `desarrollo`.
- 2026-12-04 — Lectura independiente de la spec (10 observaciones) y panel de tres lentes en tres rondas, sin bloqueos. Las mejoras de la ronda 1 se incorporaron con visto bueno de la persona.
- 2026-12-04 — Plan y tareas T001–T037 escritos; lectura cruzada independiente: pasa con ajustes, 12 hallazgos incorporados. Los 56 criterios tienen tarea. 
- 2026-12-04 — Plan aprobado por la persona responsable («Sí, apruebo»), incluido el aviso por push (P8).
- 2026-12-04 — Panel de tres lentes sobre el plan aprobado: un bloqueo (D23 sin prueba en empezar y programar) y 17 mejoras. Incorporados: D23 pasa a T024; el cupo cuenta también lo reclamado y las pruebas; se distingue «reclamada» de «enviándose» tras un reinicio; la baja se corta antes de reabrir el chat y no se repite; topes de la carga al recibir; muestras anonimizadas; el archivo subido no se guarda; cierre (T037) sin criterios «no probados».

### Decision queue (versión 1)
- [review-after] Q1 — Precisiones P1 a P7 y P10 a P12 del plan sobre la spec (medida de fallos, cupo con reserva gastada, estado «sin confirmar», responsable de contactos existentes, rechazos sin fuga, topes del archivo, baja por empresa, qué es «atendida», baja que abre chat, prueba sin crear contacto). No cambian decisiones; conviene pasarlas a la spec, `02-DOCS/wiki/sdd/plans/difusiones.md` §1.
- [resuelta 2026-12-04] Q2 — P8: la persona responsable aprobó que el aviso sea push más el motivo visible en la lista. Un buzón de notificaciones queda fuera.
- [review-after] Q3 — P9: quien nunca escribió recibe la difusión en un chat cerrado y silencioso que se reabre si responde en 7 días. Confirmar al ver las capturas, T009.
- [review-after] Q4 — Capturas de las pantallas: no hay boceto aprobado; las confirma la persona responsable al terminar, T032 a T036.
- [review-after] Q5 — La decisión «reciben todos salvo bajas y bloqueados» y las de este plan no están en `02-DOCS/wiki/sdd/decisions.md`, porque ese archivo choca con `rsc/knowledge`. Anotarlas cuando se resuelva el choque.
- [blocking para uso real, no para construir] Q6 — Trámites de Meta de la persona responsable: verificar el negocio, pasar la aplicación a modo real y conectar un número propio. Sin ellos la prueba real se limita a cinco números.
- [review-after] Q7 — Confirmar con un abogado la decisión de enviar a todos salvo bajas (Ley 1581) y el tope de contactos de la Ley 2300, antes de usar difusiones con clientes reales.
- [review-after] Q8 — Baja por palabra en un chat que un asesor está atendiendo: hoy el plan no le avisa al asesor. Decidir si debe recibir un aviso, T014.
- [review-after] Q9 — Quién puede pausar, reanudar o cancelar una difusión de otra persona, y si el asesor ve los totales completos del informe. El plan deja que lo haga cualquiera con permiso de difusiones y muestra totales completos; confirmar antes de T024 y T031.
- [review-after] Q10 — Festivo de Nuestra Señora de Chiquinquirá (Ley 2578 de 2026; 13 de julio de 2026 y 12 de julio de 2027): está sembrado como festivo con base en prensa, sin leer el texto oficial. Si no aplica, ese día no se envía sin necesidad. Confirmar, T002.
- [review-after] Q11 — Tarifas de Meta para Colombia sembradas en dólares (promoción 0,0125; utilidad 0,0008 hasta el 2026-12-31 y 0,002 desde el 2027-01-01), tomadas de la hoja de tarifas oficial el 2026-12-04. Si la cuenta paga en pesos el costo estimado se verá en dólares. Confirmar la moneda, T022.
- [review-after] Q12 — Los festivos sembrados terminan en 2027. El horario legal (T005) debe negar o avisar una fecha posterior al último año sembrado, en vez de tratarla como día hábil.
- [review-after] Q13 — El plan dice «otra cuenta 404» en cada ruta. El control de acceso existente responde 403 («No tienes acceso a esta cuenta») cuando alguien pide una cuenta ajena, y 404 cuando pide un dato ajeno dentro de su cuenta. Las pruebas afirman ese comportamiento real; conviene corregir la frase del plan.
- [review-after] Q14 — «Baja.», «¡Baja!» o «baja 👍» cuentan como baja: se ignoran signos y emojis pegados a la palabra. La spec dice «exactamente»; se eligió no perder una baja por un punto. Letras de ancho completo o caracteres invisibles en medio de la palabra no se reconocen.
- [review-after] Q15 — `legalHours.nextOpen` devuelve vacío (no un instante) cuando ya no quedan días dentro de los festivos cargados (hoy, fin de 2027). Quien lo use en T016/T017 debe tratar ese caso como «no se puede programar» (ver Q12).

## T001 — 2026-12-04
- status: complete
- red: `test/broadcasts-schema.e2e-spec.ts` falló con «falta la tabla Broadcast» y modelos inexistentes
- green: 9 pruebas; migración `20261205130000_difusiones_cimientos` aplicada desde cero en una base nueva
- files: `backend/prisma/schema/broadcasts.prisma`, `users.prisma`, `inbox.prisma`, `tenancy.prisma`, la migración, la prueba
- risk: tier 2 (migración) — tres lectores
- controls: tests ✅ build ✅ traceability ✅ (D3, D32); migración solo añade (4 tipos, 9 tablas, 2 columnas)
- decision: las referencias a tablas de otros módulos (persona, canal, conversación, mensaje, usuario) son identificadores sin llave foránea, para que `broadcasts` no toque tablas ajenas

## T002 — 2026-12-04
- status: complete
- red: 4 aserciones fallidas con la semilla vacía
- green: 7 pruebas; `pnpm db:seed` dos veces seguidas deja 5 tarifas y 38 festivos
- files: `backend/prisma/seed-broadcasts.ts`, `backend/prisma/seed.ts`, `backend/test/broadcasts-seed.e2e-spec.ts`
- risk: tier 2 (va con la migración) — tres lectores
- controls: tests ✅ build ✅ traceability ✅ (D19, D20, D22)
- decision: la semilla de referencia corre siempre, también sobre una base que ya tiene la demo; fuentes citadas en el archivo; ver Q10 y Q11

## T003 — 2026-12-04
- status: complete
- red: 10 pruebas fallidas (rutas inexistentes; el permiso se ignoraba)
- green: 12 pruebas e2e y 5 de unidad
- files: `backend/src/modules/broadcasts/*`, `backend/src/modules/users/users.service.ts`, `users.controller.ts`, `backend/src/app.module.ts`, pruebas
- risk: tier 2 (misma entrega) — tres lectores
- controls: tests ✅ build ✅ security ✅ (lente de seguridad sin hallazgos) traceability ✅ (D1, D2, D3)
- decision: `GET /api/broadcasts/access` responde a cualquier miembro (dos banderas) para que la pantalla oculte la sección; el permiso se consulta en cada acción a través de `UsersService`

## T004 — 2026-12-04
- status: complete
- red: 9 pruebas fallidas (rutas inexistentes)
- green: 10 pruebas e2e
- files: `backend/src/modules/broadcasts/broadcast-settings.service.ts`, `broadcasts.controller.ts`, `broadcasts.module.ts`, prueba
- risk: tier 2 (misma entrega) — tres lectores
- controls: tests ✅ build ✅ security ✅ traceability ✅ (D42, D36)
- decision: días de descanso entre 0 y 90; una cuenta sin fila usa 7 días y excluir atendidos, sin crear la fila al leer

## Entrega 1 — revisión y controles — 2026-12-04
- review ronda 1: corrección, seguridad y pruebas sin bloqueos; 2 mejoras de pruebas y 1 índice incorporados (administrador y gerente probados, datos aislados entre archivos, `@@index([batchId])`)
- controls: `pnpm lint` 0 errores ✅ · `pnpm build` ✅ · `pnpm test` 1144 ✅ (una prueba de avisos push falló una vez y pasó sola: intermitente, ajena) · e2e en fila 197 de 199 ✅
- no pasa, ajeno a este cambio: `test/notification-preferences.e2e-spec.ts` (2 pruebas) espera cuatro y cinco avisos y el catálogo ya trae «silencio»; al correr todos los archivos e2e a la vez varios se quedan sin tiempo al arrancar
- security: `pnpm audit --prod` informa 21 avisos en dependencias ya existentes; este cambio no añade dependencias
- frontend: no se tocó; `pnpm lint` y `pnpm build` del frontend no se corrieron

## T005 — 2026-12-04
- status: complete
- red: `pnpm vitest run src/modules/broadcasts/legal-hours.spec.ts` falló por afirmación con el módulo vacío
- green: 30 pruebas (06:59, 07:00, 18:59, 19:00, sábado 07:59/08:00/14:59/15:00, domingo, festivo, viernes→sábado 08:00, sábado→lunes 07:00, lunes festivo→martes)
- triangulation: fecha leída en hora de Bogotá y no del servidor; festivo en sábado; fuera de los festivos cargados está cerrado
- files: `backend/src/modules/broadcasts/legal-hours.ts`, `legal-hours.spec.ts`
- risk: tier 1 (`rsc risk --base af6b033`) — se pasaron las tres lentes porque la rama lleva la entrega 1
- controls: tests ✅ build ✅ security ✅ traceability ✅ (D22, D24)
- decision: los festivos llegan como dato con «cubierto hasta»; pasado ese día no se da por abierto y `nextOpen` devuelve vacío (Q15)

## T006 — 2026-12-04
- status: complete
- red: `quota.spec.ts`, `batch-health.spec.ts` y `schedule-estimate.spec.ts` fallaron por afirmación
- green: 250→225; reserva gastada por el chat→0; 5/50 OK, 6/50 PAUSE; 20/200 OK, 21/200 PAUSE; 20 fallos + 10 de 131049 sobre 200 → PAUSE; 10 sin resultado a los 15 min → OK, antes → WAIT; 600 con cupo 250 → 3 días
- files: `backend/src/modules/broadcasts/quota.ts`, `batch-health.ts`, `schedule-estimate.ts` y sus pruebas
- risk: tier 1
- controls: tests ✅ build ✅ security ✅ traceability ✅ (D19, D25, D26, D27, D45, D51)
- decision: `scheduleEstimate.days` cuenta días con horario abierto, como dice el plan §3 (la primera versión contaba días del calendario; corregido en la ronda 1). Un dato de cupo que falta da 0 disponible. D26 (dos difusiones a la vez) depende de cómo T026 lea y reserve los contadores: esta función sola no lo garantiza

## T007 — 2026-12-04
- status: complete
- red: `opt-out-keywords.spec.ts` y `cost-estimate.spec.ts` fallaron por afirmación
- green: «baja», «STOP», «Bája»; «cancelar» con y sin difusión reciente; frase larga no cuenta; 88 destinatarios × tarifa; país sin tarifa cuenta en `withoutRate`
- files: `backend/src/modules/inbox/opt-out-keywords.ts`, `backend/src/modules/broadcasts/cost-estimate.ts` y sus pruebas
- risk: tier 1
- controls: tests ✅ build ✅ security ✅ traceability ✅ (D11, D12, D41, D19, D20)
- decision: el costo se suma en millonésimas de dólar; una tarifa en otra moneda, vacía o inválida cuenta como «sin tarifa»; se añadió `currentRates` (tarifa vigente por fecha) porque la tabla de tarifas tiene vigencias; mensajes de más de 64 caracteres no se analizan como baja (Q14)

## Entrega 2 — revisión y controles — 2026-12-04
- review ronda 1 (corrección, seguridad, pruebas): sin bloqueos; 2 mejoras incorporadas (días abiertos según el plan; inicio antes de abrir probado) y endurecimientos menores (cupo con dato faltante, mensaje muy largo, precio como texto)
- controls: `pnpm lint` sin avisos en los archivos nuevos ✅ · `pnpm build` ✅ · `pnpm test` ✅ · e2e no se corrió: la entrega no toca base de datos ni rutas
- review ronda 2: sin bloqueos; incorporado: un contador de cupo vacío, negativo o no numérico da 0 disponible; el tope de largo de una baja se mide sin los espacios de relleno; el precio solo acepta un decimal corriente; pruebas para cupo sin número en los días estimados
- queda anotado, sin cambio: el día de inicio cuenta como día completo aunque le queden minutos (es una estimación); una tarifa 0 se toma como gratis
- review ronda 3: corrección y seguridad sin hallazgos que corregir; la lente de pruebas pidió tres comprobaciones más (relleno delante de la palabra, el tope exacto de 64 caracteres, precio con espacios); añadidas como pruebas, sin cambiar el código
