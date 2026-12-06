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

## Entrega 3 — difusión por filtros en el servidor (rama `feat/difusiones-v2-filtros`) — 2026-12-05

### Ledger
- La persona responsable decidió a mitad de la entrega: **sin borradores** («o se envía de una o se programa, y lo programado solo se puede cancelar»). Spec y plan actualizados (R37–R42); T07 y T09 se rehicieron como T09b.
- La persona responsable decidió: **no se cambia el cargo de quien tiene difusiones programadas o en curso** (R43), solo para difusiones por ahora.
- La persona responsable confirmó: el masivo de un asesor llega **solo a sus contactos** (queda como estaba, R1/R9).
- La persona responsable pidió abrir la PR al cerrar la entrega, base `desarrollo`. Unirla sigue siendo decisión suya.

### Tareas
- **T06 audiencia por filtros** — complete. `audience.service.ts`; «todos los contactos» solo con `all: true`. Commits 2bcea52, 5bc5a7e.
- **T07 borrador** — sustituida por T09b. Se conserva la validación de plantilla, huecos y archivo (`definition.service.ts`).
- **T08 valores de los huecos** — complete. `variables.service.ts`; el recorte no parte un emoji. Commits 02d4b70, 93ca0f7, fe6460e.
- **T09 resumen, enviar, programar, cancelar** — sustituida por T09b.
- **T09b crear sin borradores** — complete. `POST /broadcasts/preview` no escribe; `POST /broadcasts` envía o programa en un acto; `requestKey` contra la doble pulsación; excluidos guardados; misma llave con otro cuerpo → 409; hora máxima un año. Migración aditiva `20261205230000_difusiones_sin_borradores`. Commits b5dd0a2, 11f46bf.
- **T10 motor** — complete. Cola propia, reclamo atómico (`WITH … AS MATERIALIZED … SKIP LOCKED`), cierre con `claimToken`, 4 trabajos, 6 envíos en vuelo, 20 envíos/s por proceso. Commits c833d2b, ebecf6b.
- **T11 reloj** — complete. Arranca programadas, las cancela con motivo, retoma filas colgadas sin reenviar, vuelve a encolar y cierra. Topes por edad: 24 h para filas y difusiones, 1 h para una programada que no logra arrancar. Commits f030669, 393e263.
- **T12 contadores e informe en vivo** — complete. Commit e320f8c.
- **T12b chats silenciosos fuera de informes y API pública** — complete, sin marca nueva ni migración. Commit 4acb301.
- **R43 cargo bloqueado** — complete. Registro de guardas en `users`, sin ciclo de módulos. Commit 3ad6a9c.
- Reloj y recuento apagables con `BROADCASTS_CLOCK_ENABLED` (apagados en e2e). Commit 383cc1b.

### Revisión por tarea
- T06, T07, T08: revisadas en su momento; arreglos en 5bc5a7e y 93ca0f7.
- T09: 1 bloqueo (editar mientras se envía mezclaba versiones). Desaparece con «sin borradores»: ya no hay edición.
- T10: corrección 0 bloqueos, 5 mejoras; seguridad 0 bloqueos, 5 mejoras. Aplicadas en ebecf6b, salvo el reparto por cuenta (decisión abajo).
- T09b: 0 bloqueos, 7 mejoras. Aplicadas en f030669 y 11f46bf.
- T11: 0 bloqueos, 6 mejoras. Aplicadas en 393e263.

### Controles (verificados por el coordinador sobre 393e263)
- `pnpm build` ✅ · `pnpm lint` 0 errores ✅ · `pnpm test` 138 archivos, 1 592 pruebas ✅.
- `pnpm test:e2e`: 324 de 328. No pasan, ajenos: `notification-preferences` (2, lo arregla la PR 120), `templates` A2/A15 (pasa sola) y `push-subscriptions` «clave pública» (pasa sola, 10 de 10; inestable con todo en fila).
- Inestables vistos en otras corridas, sin causa demostrada: `identity-lists` «teléfono retirado», `inbox-personal-state` «marcar como no leído», `app.e2e` «aísla los datos». Comparten la cuenta de demo.
- No comprobado: el disparo real del `@Cron`; el aviso en vivo con un navegador real; la clasificación de errores de subida contra Meta real; el recuento con 5 000 destinatarios reales.
- `prisma migrate dev` pide reiniciar la base local `redzy_difv2` porque la migración de la entrega 1 se corrigió después de aplicarse ahí. No se aceptó. La migración nueva se aplicó con `prisma migrate deploy`. El servidor de desarrollo no está afectado: aún no tiene aplicada ninguna de las dos.

### Decision queue (entrega 3)
- [resuelta] V12 — «Enviar a todos» exige pedirlo expresamente (`all: true`). Pendiente de confirmación expresa de la persona responsable; construido así.
- [resuelta 2026-12-05] V13 — Quien crea es quien envía; el alcance es siempre el de quien creó (R39). El caso del ascenso lo cierra R43.
- [review-after] V14 — Al cancelar una difusión en curso pueden salir hasta 6 mensajes que ya iban en camino.
- [review-after] V15 — Tras un corte, un mensaje a medias no se reenvía y se cuenta como fallido aunque haya llegado; Meta no permite reconciliarlo.
- [review-after] V16 — Tope de 24 h: lo que no haya salido se marca fallido y la difusión se cierra.
- [review-after] V17 — Reparto por cuenta: hoy las difusiones salen por orden de llegada, 4 a la vez; una cuenta con varias muy grandes retrasa a las demás. Recomendado limitar por cuenta después de esta entrega.
- [review-after] V18 — Ritmo de 20 envíos/s por proceso. La cifra de Meta (80/s por número) está sin verificar a mano.
- [review-after] V19 — Una programada que se cancela sola por audiencia vacía o datos que ya no sirven queda sin motivo en `cancelReason`; el motivo está en la auditoría. La pantalla (entrega 4) debe distinguirla de una cancelación manual.
- [review-after] V20 — La etapa «Ganado» como filtro incluye oportunidades cerradas hace tiempo (el tablero solo muestra 30 días).
- [review-after] V21 — Si un humano escribe en un chat silencioso, ese chat pasa a contar en informes y API pública.

### Entrega 3 — cierre — 2026-12-05
- Decisiones de la persona responsable durante el cierre: una difusión en curso termina de salir aunque se desactive a quien la creó (R44); tope de destinatarios = límite de Meta con máximo 10 000, o 5 000 si no se puede leer (R45); el bloqueo del cambio de cargo vale solo para difusiones (R43).
- Revisión de cierre, tres lentes sobre toda la rama (393e263): corrección 0 bloqueos, seguridad 0 bloqueos, pruebas 0 bloqueos. La lente de pruebas ejecutó 185 pruebas y 20 mutantes en una copia: 2 sobrevivían (relectura del estado antes de cada fila; mensaje aceptado por Meta tras un corte). Mejoras aplicadas en b068c53, b013d2d y 66eeaac.
- R45 construido en 0c02889 (`channels/messaging-limit.ts`).
- Revisión del tramo final (393e263..2db162c): **1 bloqueo** — el tope «sin avance» contaba el reclamo como avance y una fila que falla siempre impedía cerrar la difusión. Arreglado en eb627a2 y a031a62 (el avance es solo un envío o un fallo real; el cierre por rendición no cuenta). 5 mejoras aplicadas en eb627a2.
- Unión con `desarrollo` (21 commits de la bandeja) en 2e7fed6; choque de imports en `inbox.service.ts` resuelto conservando ambos.
- Controles finales verificados por el coordinador sobre a031a62: `pnpm build` ✅ · `pnpm lint` 0 errores ✅ · `pnpm test` 148 archivos, 1 762 pruebas ✅ · `pnpm test:e2e` 356 de 359; no pasan, ajenos: `notification-preferences` (2) y `templates` A2/A15.
- Inestables vistos en corridas intermedias, cada uno una vez y verde al repetir solo: `inbox-search`, `inbox-personal-state`, `push-subscriptions`, `identity-lists`. Causa sin demostrar; sospecha: la cuenta de demo compartida.
- Sin verificar: la llamada real a Graph para el límite de mensajes y los nombres de nivel distintos de `TIER_250`; el disparo real del `@Cron`; el aviso en vivo en un navegador; el coste del filtro de chat silencioso en cuentas con millones de mensajes; el ritmo de 80/s por número de Meta.
- Nada desplegado: las dos migraciones de difusiones v2 no están aplicadas en el servidor de desarrollo.

### Decision queue (cierre de la entrega 3)
- [resuelta 2026-12-05] Alcance del asesor: solo sus contactos. · [resuelta] V16 tope de 24 h: ahora por falta de avance. · [resuelta] tope de destinatarios (R45).
- [fuera de esta entrega] Seguridad en `auth.acceptInvitation`: con un usuario que ya existe emite sesión sin comprobar identidad y puede bajar el cargo de un propietario. Leído en el código, sin reproducir. Propuesta una tarea aparte.
- [para la entrega 4] La pantalla aún no conoce `cap`, `over`, `AUDIENCE_TOO_LARGE`, `REQUEST_KEY_REUSED` ni la cancelación automática sin motivo (V19).
- [review-after] V22 — Un operador de plataforma o de agencia sin membresía puede crear una difusión, pero su programada se cancela como `PERMISSION` y no recibe el aviso en vivo.

## Entrega 4 — pantallas (rama `feat/difusiones-v2-pantallas`) — 2026-12-05/06

### Ledger
- La persona responsable pidió arrancar la entrega 4 tras unir la PR 137.
- La persona responsable pidió añadir el acceso a Difusiones desde el menú del celular («Sí, añádela»).
- Con «sin borradores» (R37) la lista muestra cuatro estados, no los cinco de la fila T13 del plan.

### Tareas
- **T13 permiso en Equipo, sección y lista** — complete. Interruptor «Difusiones» para gerente y asesor; sección en el menú por permiso (`/broadcasts/access`); lista con estado, seis números, cancelar y aviso en vivo `broadcast.updated`. Commits 2946a0e, a88299b.
- **Acceso en el celular** — complete. Difusiones en el menú «Perfil», solo con permiso. Commit 8a15bbc.
- **T14 asistente de cuatro pasos y marca en el chat** — complete. Plantilla, datos (dato del contacto o texto fijo; sin «columna del archivo»), audiencia por filtros o «todos» (`all: true` solo), revisar con excluidos, tope y casilla; enviar ahora o programar en hora de Colombia; `requestKey` por definición exacta; marca «Difusión: nombre» en la burbuja. Commits 8bd283c, fcfdfee, 4f51f4a, 4e3520d.
- Sin cambios en el servidor ni migraciones.

### Revisión por tarea
- T13 (corrección): 0 bloqueos, 4 mejoras importantes («La cancelaste» era falso para quien no la canceló; fallo al leer el permiso mostrado como «sin permiso»; respuesta vieja de la lista que pisaba el aviso en vivo; permiso retirado con la pantalla abierta). Aplicadas en fcfdfee.
- T14 (corrección): 0 bloqueos, 3 mejoras importantes (fecha de filtro inválida descartada en silencio; el resumen no decía a quién va; filtro borrado que atascaba el asistente). Aplicadas en 4e3520d.
- T14 (pruebas): 0 bloqueos; red de seguridad contra envíos reales en el borde de su umbral, fechas fijas que caducan, falta de barrido, y mutantes sin detectar (firma de la llave, `REQUEST_KEY_TAKEN`, `field: name`, topes, imagen fija, doble pulsación). Aplicadas en 4e3520d.

### Controles (verificados por el coordinador sobre 4e3520d, en `frontend/`)
- `pnpm lint` 0 errores (3 avisos que ya existían) ✅ · `pnpm exec tsc --noEmit` ✅ · `pnpm build` ✅.
- `difusiones-enviar`, `difusiones-lista`, `difusiones-menu-celular` y `humo`, un ancho por corrida: 1440, 1366 y 1024 → 96 pasan y 2 se saltan (las del menú del celular); 390 y 360 → 98 pasan. Al terminar no queda ninguna difusión `SCHEDULED` en la base local.
- Una corrida anterior tuvo 5 fallos en 1440 mientras la API local se reiniciaba; no se repitieron.
- No se corrió la suite completa de pantallas (65 archivos). De las de plantillas fallan 2 ajenas (`plantillas-selector-ux` C11 y `plantillas` A13/A16): buscan el chat de «Jorge Ramírez», resuelto en la demo, y desde 7845da8 la vista «todas» excluye los resueltos. Causa leída en el código, no comprobada con una corrida sobre el commit anterior.
- Real contra el servidor: permiso, conteo por filtros, programar y cancelar, alcance del asesor, aviso en vivo al cancelar. Fingido en el navegador: todo «Enviar ahora», estados Enviando y Terminada con sus números, plantilla con imagen y biblioteca, mensajes de chat con marca.
- No comprobado: un envío real con Meta; la subida real de un archivo a la biblioteca; el modo oscuro; el contraste AA medido; el reinicio del asistente al cambiar de cuenta (haría falta un usuario con dos cuentas); la aprobación visual de las capturas por la persona responsable.

### Decision queue (entrega 4)
- [resuelta 2026-12-05] Acceso a Difusiones en el celular: sí, desde «Perfil».
- [review-after] V23 — Informes, Automatizaciones y Ajustes siguen sin acceso desde el celular (limitación anterior del menú).
- [review-after] V24 — Salir del asistente por un enlace del menú no avisa (Next solo frena `<Link>`); avisan «Cancelar» y cerrar o recargar. No se pierde nada guardado porque no hay borradores.
- [review-after] V25 — «Destinatarios» va sin porcentaje; una programada no muestra números hasta que empieza.
- [review-after] V26 — Dos pruebas ajenas de plantillas fallan por la vista «todas» sin resueltos; corregirlas en un trabajo aparte.
- [resuelta] V19 — Una cancelación automática sin motivo se muestra solo como «Cancelada».

## Entrega 5 — archivo como audiencia (rama `feat/difusiones-v2-archivo`) — 2026-12-06

### T18 — frontend de la carga de archivo — complete
- red: `e2e/difusiones-archivo.spec.ts` (47 pruebas) falló antes de escribir la pantalla (no existía la sección de archivo).
- green: `difusiones-archivo` + `difusiones-enviar` + `difusiones-lista`: 138 pasan en cada uno de los cinco anchos (1440, 1366, 1024, 390, 360). `pnpm lint` 0 errores (3 avisos ya existentes), `pnpm exec tsc --noEmit` limpio.
- files: `frontend/src/features/broadcasts/` (`components/carga-archivo.tsx`, `hooks/use-archivo.ts`, `lib/archivo.ts`, y cambios en tipos, borrador, errores, pasos de audiencia, datos y revisar) y `frontend/e2e/difusiones-archivo.spec.ts`.
- decisions: (1) El archivo se suma a los filtros; «todos» va solo: con «todos» el archivo (ya confirmado) queda guardado pero no entra ni ofrece columnas, y reaparece al volver a «con filtros». (2) «Columna del archivo» solo existe con un archivo confirmado (no con uno solo leído); al quitar el archivo, los huecos de columna vuelven a «sin elegir». (3) Las columnas se identifican por su título exacto, tal como las manda el servidor. (4) Tipo, tamaño (5 MB) y archivo vacío se revisan en pantalla antes de subir, para no gastar el límite de 10 subidas por minuto. (5) Tres motivos de rechazo en palabras sencillas; un motivo desconocido se dice como «No se pudo cargar este contacto». (6) Una carga vencida, de otra persona o inexistente se descarta de la pantalla para subir el archivo otra vez.
- límite conocido: no hay ruta para borrar una carga leída y abandonada (por ejemplo, quitar el archivo antes de confirmar); cuenta en las 20 sin confirmar por persona hasta que venza (30 días).

### T18 ronda 2 — arreglos tras la revisión independiente — complete

- Backend (`a831f34`): `DELETE /api/broadcasts/imports/:id` y fila de espera de 3 confirmaciones.
- Frontend: puntos 1 a 8 de la revisión; el paso de audiencia exige también los datos pendientes.
- Pruebas: `frontend/e2e/difusiones-archivo.spec.ts` (mutantes a-g); los tres specs pasan en los cinco anchos (161 cada uno).

### T18 ronda final — cierre de la entrega 5 — complete

Commits: `f750161` (producto P1 a P4), `d9d96ea` (pruebas de tiempo del lector y mutantes), `96d5202` (T2, T3, T5 del servidor), `324bb67` (red de seguridad y cargas fijas en pantalla).

**Producto (backend)**
- P1. Las cargas que NUNCA se confirmaron se borran enteras a las 24 horas (constante `UNCONFIRMED_IMPORT_TTL_HOURS`); las filas de las confirmadas siguen a 30 días. El borrado vuelve a exigir `confirmedAt: null`. Prueba con fechas: 23 h se queda, 25 h se va, una confirmada de 25 h no se toca. Texto de `IMPORT_TOO_MANY_PENDING` cambiado en servidor y pantalla: «Tienes muchos archivos subidos sin terminar. Se liberan solos en un día; si necesitas subir ya, avisa a soporte.»
- P2. `ImportQueue.run(accountId, tarea)`: 3 en total y 2 por cuenta; quien espera de otra cuenta adelanta a una cuenta que ya llenó sus 2 lugares. Pruebas de unidad: A con 5 en cola y B con 1 (B entra en el tercer hueco), nunca más de 2 por cuenta ni de 3 en total, 503 por espera, falla de la tarea y sin temporizadores vivos.
- P3. `DELETE /api/broadcasts/imports/:id` pasa por el guarda de ritmo de «confirmar» (10 por minuto por persona) antes de abrir la transacción: el 11.º da 429 `IMPORT_RATE_LIMITED`. La prueba de pantalla que ya existía («si descartar falla en el servidor, igual se quita en pantalla y no se muestra ningún error») pasa en los cinco anchos.
- P4. El descarte usa `pg_try_advisory_xact_lock`: si la carga se está confirmando, responde 409 `IMPORT_BUSY_CONFIRMING` al momento (prueba que toma el candado desde otra conexión y mide que no espera).
- Rojo comprobado por mutación: sin el guarda, con 30 días y con el candado que espera, las pruebas P3, P4 y R24 fallan.

**Pruebas (backend)**
- T1. `import-reader.spec.ts`: sin umbrales absolutos de 1 000 ms. Cada ataque se mide a un tamaño y a otro 10 veces mayor (mejor de 3) y se exige menos de 40 veces; techo de 10 s solo como red; tiempos medidos en esta máquina: B3 ×10,8 (lineal), una regresión cuadrática puesta a propósito en una copia del lector (fuera del repositorio) dio ×206 y falló. Una prueba de la propia comparación detecta un coste cuadrático (×104) y deja pasar uno lineal. Las dos pruebas de bomba tenían el límite de 5 s por defecto y ahora 120 s; la de «cede el control» exige una respiración por cada 32 ms de trabajo. Con 24 procesos quemando CPU en 12 núcleos (8,5 s pasó a 87 s) las 87 pruebas del lector pasan. `import-reader.ts` no se tocó.
- T2. Contra la base real: `importContacts` repetido con las mismas filas y la misma etiqueta no lanza ni duplica; y «confirmar cae después de importContacts» deja la carga sin confirmar ni auditar, y el reintento termina sin duplicar contactos, etiqueta ni auditoría. El doble de `identity.service.import.spec.ts` ahora lanza P2002 sin `skipDuplicates` y respeta `type` y `scope`. Quitar `skipDuplicates` del servicio hace fallar 2 pruebas de unidad y 2 de la base real.
- T3. Con literales: ritmo 10, 20 cargas (19 entran, 21.ª no), 5 242 880 bytes (+1 falla), 5 000 filas, 200 columnas (201 falla), 1 000 entradas del zip (1 001 falla), profundidad 64 (65 falla), celda de 1 000 (1 001 se recorta), título de 120, 20 MB guardados, 30 días y 24 horas.
- T4. 16 mutantes del lector que sobrevivían quedan muertos (probados uno por uno en una copia): umbral de teléfono 0,6 (55 % no, 60 % y 65 % sí), 50 filas mirando, 7 a 15 dígitos, `rPh` en cadenas compartidas, empate `a,b;c`, control 0x1F (y 0x08, 0x1E) en CSV, serie de fecha 59/60/61/62, serie menor que 1 y negativa, límite 2 958 465, acumulación de 2 000 por celda. Equivalente sin poder matarse: quitar el tope de acumulación dentro del CSV (`add`), porque `cleanValue` repite el mismo corte; solo cambiaría la memoria.
- T5. `events.service.publish-many.spec.ts` fija el `where` del conteo de webhooks (cuenta, activo, tipo), el nombre `domain.<tipo>`, el guardado, y las opciones de reintento (5 intentos, exponencial 5 s). Orden de guardas (cuenta, permiso, ritmo, servicio) para leer, confirmar y descartar. La limpieza global (sin cuentas) no toca lo reciente de ninguna cuenta y borra lo viejo de todas; con fechas inventadas (2001-2002) para no tocar datos reales.

**Pruebas de pantalla**
- F1. Un solo ayudante `frontend/e2e/red-de-envios.ts` para `difusiones-archivo` y `difusiones-enviar` (acepta barra final y consulta; deja pasar con `fallback`, no `continue`). Una prueba por condición: prefijo sin `at` bloqueado; `at` lejana sin prefijo bloqueada; prefijo y 149 días bloqueada; prefijo y 151 días pasa hasta un doble en el contexto y nunca al servidor.
- F2. La prueba REAL usa los teléfonos fijos 3000000101 y 3000000102 (rango reservado 57300000xxxx): las corridas reutilizan los mismos dos contactos. En `finally` se borran con `DELETE /api/tags/:id` las etiquetas «Carga e2e-…». NO se pueden borrar: los contactos (solo se crean la primera vez), la ficha de cada carga confirmada y sus filas (se van a los 30 días por el barrido). Las etiquetas «Carga e2e-…» se acumulaban porque cada corrida crea una nueva por carga y no había nada que las borrara.
- F3. No se reprodujo. 1440 corrió 3 veces (170 pasan, 2 se saltan): dos con la máquina libre y una con 10 procesos quemando CPU (9,7 min en vez de 6,6): 0 fallos. Los 3 fallos de la corrida anterior quedan sin causa demostrada; sospecha, sin probar: la corrida de esa hora compartía API y cuenta de demostración con otro proceso.

**Controles**
- Backend: `pnpm lint` 0 errores, 22 avisos (ya existían; ninguno nuevo de mis archivos). `tsc --noEmit`: 36 errores, todos en archivos que no toqué (los de `pg`, `JobType`, tuplas de `mock.calls` en `clock.spec`, `lifecycle.spec`, `sender.spec`, `variables.spec`, `engine.media.spec` e `import-rate.spec` línea 30, que ya estaba). `pnpm test` dos veces: 156 archivos, 2 017 pruebas, todas pasan, 46,4 s y 45,9 s.
- Pantalla: `pnpm lint` 0 errores (3 avisos que ya existían), `tsc --noEmit` limpio. Playwright (difusiones-archivo, difusiones-enviar, difusiones-lista, difusiones-menu-celular, humo): 1440, 1366 y 1024 → 170 pasan y 2 se saltan; 390 y 360 → 172 pasan.
- `pnpm test:e2e` del servidor, dos corridas completas: 420 pruebas en 30 archivos; 417 pasan y 3 fallan en cada una. Siempre las 2 ajenas de `notification-preferences` (A1/A2). La tercera cambió: la primera vez `saved-places` (tope de 30, un 403 al crear) y la segunda `broadcasts-engine` («300 pendientes», 180 de 300 reclamados al momento de mirar); cada una pasa sola (8 de 8 y 27 de 27), así que son carreras de tiempo con la suite entera en paralelo, en módulos que esta ronda no toca. `templates` A2/A15 no aparecieron. `broadcasts-import` sola: 45 de 45.

### Entrega 5 — cierre — 2026-12-06

**Controles (verificados por el coordinador sobre a3fa7dc, máquina libre):**
- Backend `pnpm lint`: 0 errores. `pnpm test`: 2 017 de 2 017, dos corridas seguidas (más 2 pruebas añadidas después: fila y comas finales, 121 de 121 en sus archivos). `pnpm test:e2e`: 418 de 420; fallan solo las 2 conocidas y ajenas de `notification-preferences` (A1/A2). `pnpm build`: bien.
- Frontend `pnpm lint`: 0 errores (3 avisos previos). `tsc --noEmit`: limpio. `pnpm build`: bien. Playwright (difusiones-archivo, difusiones-enviar, difusiones-lista, difusiones-menu-celular, humo): 1440, 1366 y 1024 → 170 pasan, 2 se saltan; 390 y 360 → 172 pasan. 0 fallos.
- `origin/desarrollo` no traía nada nuevo: la rama está al día.

**Panel de cierre (tier 2, hay migración):** corrección APRUEBA; seguridad APRUEBA; pruebas NO APROBÓ en la primera pasada y APRUEBA en la segunda, tras la ronda final. Su hueco principal (la regla «entra el de otra cuenta que sí cabe» de la fila) quedó con prueba y mutante muerto (a3fa7dc).

**Fragilidades anotadas, sin causa demostrada:**
- 3 fallos de pantalla en 1440 en una sola corrida, con tres revisores usando la máquina. No reaparecieron en 4 corridas posteriores. No se sabe cuáles eran.
- En una corrida completa de e2e del servidor fallaron además `broadcasts-engine` «300 pendientes» y 2 de `inbox-search`; pasan solas y en la corrida siguiente. Carrera de la suite entera en paralelo sobre la misma base; el revisor no halló estado compartido de esta entrega que la cause.

**No comprobado:** un archivo hecho con Excel de verdad (no hay Excel en la máquina); un envío real por Meta; Redis caído de verdad; el candado y la fila con varios procesos del servidor (la fila es por proceso); 20 confirmaciones simultáneas; modo oscuro; lector de pantalla; un archivo de 5 000 filas por HTTP desde la pantalla; el barrido horario real (solo se llamó a la función).

**Mutantes que siguen vivos en el lector (pruebas de una línea, no son riesgo):** `maxTotalChars` ×2, `maxXmlTokens` ×2, `maxNumberChars` 40→80, CDATA literal, `t="str"`, exponente 400→4000.

**Notas menores de seguridad sin tocar:** un archivo de 87 KB puede costar ~4 s de CPU; un CSV de líneas en blanco pausa el bucle ~330 ms; el nombre del archivo se vuelve nombre de etiqueta visible para la cuenta; la ficha de una carga confirmada se guarda sin vencimiento.

### Decision queue (cierre de la entrega 5)
- M18: la persona responsable eligió «dejarlo como está» (2026-12-06).
- Tomadas por el coordinador como recomendadas y reversibles, pendientes de confirmar: vencimiento de 24 h de cargas sin confirmar; «Quitar archivo» borra la carga en el servidor; el rol se mira al confirmar, no al subir; un gerente puede confirmar o descartar la carga de otra persona de su cuenta.
- Sin respuesta: si usan automatizaciones disparadas por etiqueta (las cargas no emiten `lead.tagged`); un Excel real de muestra con teléfonos inventados; si se aprieta el coste de CPU de 4 s.
