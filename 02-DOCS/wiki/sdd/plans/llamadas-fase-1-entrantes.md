---
type: plan
title: Plan — Llamadas de WhatsApp que entran (fase 1)
description: Cómo se construye recibir y contestar llamadas de WhatsApp desde el navegador del CRM, con su registro en el chat y en la ficha y el horario por cuenta.
tags: [sdd, plan, llamadas, whatsapp]
timestamp: 2026-12-11T22:00:00Z
topic: sdd
slug: llamadas-fase-1-entrantes
status: approved
branch: docs/llamadas-fase-1-plan
---

# Plan — Llamadas de WhatsApp que entran (fase 1)

> Spec: [../specs/llamadas-fase-1-entrantes.md](../specs/llamadas-fase-1-entrantes.md) · Constitution: [../constitution.md](../constitution.md) · Status: approved (2026-12-11, persona responsable)
> Last updated: 2026-12-11

## 0. Global Constraints
- **Pila:** NestJS 12, Prisma 7, PostgreSQL en `backend/`; Next.js 16, React 19, Tailwind 4, TanStack Query y Socket.IO en `frontend/`. Sin librería nueva: el audio usa `RTCPeerConnection` y `getUserMedia`, que ya trae el navegador (constitución 1).
- **WhatsApp:** solo Cloud API, sin coexistencia (constitución 12). Versión del Graph API: la de `env().META_GRAPH_VERSION`, la misma que ya usa el adaptador.
- **Webhook:** las llamadas llegan por el mismo `POST /webhooks/whatsapp`, con la misma firma verificada (constitución 9) y la misma idempotencia por id externo (constitución 11).
- **Cuentas:** toda tabla nueva lleva `accountId`, toda consulta lo filtra y cada endpoint nuevo trae su prueba de que otra cuenta no entra (constitución 7).
- **Módulos:** `calls` no toca tablas de otro módulo; usa los servicios exportados de Inbox, Identity, Channels y Realtime. Inbox no importa `calls` (sin ciclos, constitución 4).
- **Migración:** hay una (tabla `Call`, tipo de mensaje `CALL`). Es de nivel 2 (`rsc risk`): necesita aprobación humana antes de fusionar (constitución 5).
- **Pruebas:** Vitest en `backend/`, Playwright en `frontend/`; antes de cada PR pasan lint, test y build de los dos lados (constitución 2).
- **Estilo:** zod en las entradas, imports del backend terminan en `.js`, textos en español, commits con gitmoji y sin firma de IA, PR con base `desarrollo` (constitución 3 y 6).
- **Lo que no se construye:** grabación y texto (fase 2), llamar al cliente (fase 3), tono de timbre y videollamadas.

## 1. Context & constraints
Hechos de Meta confirmados en su documentación oficial (leída el 2026-12-11):
- La llamada llega por el webhook del campo `calls`, en `entry[].changes[].value.calls[]`. El aviso `connect` trae el id de la llamada, quién llama (`from` o `from_user_id`), la dirección `USER_INITIATED` y la oferta de audio (SDP) en `session.sdp`.
- Para contestar se hace `POST /<phone_number_id>/calls` con `action` igual a `pre_accept`, `accept`, `reject` o `terminate`. `pre_accept` y `accept` llevan la respuesta de audio (SDP). Si se usa `pre_accept`, el SDP de `accept` debe ser idéntico. El audio se manda solo después del 200 de `pre_accept`.
- El negocio tiene unos 30 a 60 segundos desde el aviso `connect`. Si no responde, Meta termina la llamada como «no atendida» y manda un aviso `terminate`.
- El aviso `terminate` trae `status`, y `start_time`, `end_time` y `duration` solo si alguien contestó. Una llamada no contestada llega sin duración.
- El horario se guarda con `POST /<phone_number_id>/settings`, objeto `calling.call_hours` (`status`, `timezone_id`, `weekly_operating_hours` con `day_of_week`, `open_time`, `close_time`). Máximo 2 tramos por día. Poner `call_hours` reemplaza el anterior.
- Las llamadas que entran no las cobra Meta, y están disponibles donde está Cloud API. Colombia no aparece en la lista de excepciones de las llamadas que salen; para las que entran no se encontró ninguna restricción. Se confirma con una llamada real.
- Hay que suscribir la app al campo `calls` del webhook. Es un paso en el panel de Meta, no en el código.

Lo que ya existe en el repositorio:
- `WebhooksController.receive` ya verifica la firma, resuelve el canal por `phone_number_id` y encola trabajos en `INBOUND_QUEUE` con `jobId` igual al id externo. `avisosDeMeta` hoy marca los campos distintos de `messages` como «aviso de otro tipo»: hay que enseñarle `calls`.
- `RealtimeService` ya tiene `toUser` y `toAccount` y el gateway mete a cada socket en las salas `user:<id>` y `account:<id>`.
- `Message` tiene `payload` (JSON), `externalId` único por cuenta y el enum `MessageType`; la fila de llamada en el chat usa eso.
- Roles: `WRITE_ROLES` pueden escribir; `VIEWER` no recibe avisos. `MANAGE_ROLES` administran.
- Notificaciones: hay avisos push por persona con preferencias (`notification-catalog`); el aviso de «nadie conectado» se apoya en eso.
- El simulador de desarrollo (`dev-simulator.controller.ts`) ya permite probar el webhook sin Meta.

## 2. Architecture
```
 Celular del cliente ──llamada──► Meta ──webhook calls (connect)──► POST /webhooks/whatsapp
                                                                         │ firma ok, canal resuelto
                                                                         ▼
                                                      INBOUND_QUEUE (jobId = id de llamada + evento)
                                                                         ▼
 ┌────────────── backend: módulo calls ──────────────────┐
 │ CallsService (estados de la llamada)                  │──► InboxService: contacto, chat y fila «Llamada» (Message CALL)
 │   · reparte el aviso (asignada → equipo → push)       │──► RealtimeService: call.incoming / call.updated
 │   · reclama la llamada (la primera persona gana)      │──► WhatsAppCloudAdapter: calls (pre_accept/accept/reject/terminate)
 │ CallsController (contestar, rechazar, colgar, listar) │──► ChannelsService: horario (settings) del número
 └───────────────────────────────────────────────────────┘
                     ▲ HTTP + socket                              
 ┌────────────── frontend: features/calls ───────────────┐
 │ Aviso global de llamada (en el shell)                 │
 │ Control de llamada en curso (duración, silenciar, colgar) │
 │ useLlamadaWebRtc: RTCPeerConnection + micrófono       │◄──── audio directo con Meta (WebRTC)
 │ Fila «Llamada» en el chat · sección «Llamadas» en la ficha · editor de horario por cuenta │
 └───────────────────────────────────────────────────────┘
```
- **`calls` (backend, nuevo, interno):** guarda la llamada, lleva su estado y reparte el aviso. Es la única que habla con Meta sobre llamadas.
- **`WhatsAppCloudAdapter` (externo → Meta):** gana cuatro operaciones (`responderLlamada`, `rechazarLlamada`, `terminarLlamada`, y leer/guardar los ajustes de llamada). Mantiene el patrón del adaptador actual (token cifrado del canal, `graph.facebook.com`).
- **`features/calls` (frontend, nuevo):** todo lo visible y toda la parte de audio.
- **El navegador es el extremo del audio.** Meta manda su oferta, el navegador arma la respuesta y el audio va directo entre el navegador y Meta. El servidor del CRM solo pasa las órdenes (contestar, rechazar, colgar) y no toca el audio.

**La decisión principal: el audio va en el navegador, sin servidor de medios.**
- *Alternativa descartada:* un servidor de audio propio (SFU o puente SIP) que reciba la llamada y la reenvíe al navegador. Daría más control (grabación en la fase 2, transferencias), pero exige montar y operar otro servicio en el VPS, justo lo contrario de lo que la persona responsable pidió («desde el navegador del CRM»).
- *Por qué esta:* es lo que Meta documenta para este caso y no suma piezas al despliegue.
- *Lo que cuesta:* la fase 2 (grabar) puede tener que usar la grabación de Meta (`call_recording_available`) en lugar de grabar en el servidor. Ya estaba previsto así en la investigación; se decide en esa fase.
- *Se apoya en:* el requisito de la especificación «contestar desde el navegador» y el límite de la constitución 1 (sin infraestructura nueva sin enmendarla).

**Segunda decisión: contestar en dos pasos (`pre_accept`, luego `accept`).** El navegador arma su respuesta, el servidor la manda con `pre_accept`, y solo cuando el audio del navegador está conectado se manda `accept`. Así no se pierden las primeras palabras. Es lo que recomienda Meta; se paga con un paso más y un estado más.

**Tercera decisión: el horario vive en Meta, no en nuestra base.** Se lee y se guarda directo en los ajustes del número. Así lo que ve el gerente es exactamente lo que aplica Meta (criterio de la spec: «Meta lo tiene aplicado») y no hay dos copias que se desfasen.

## 3. Interfaces & contracts
**Webhook → trabajo en cola**
```text
parseCalls(body, resolveChannel) -> CallEvent[]
CallEvent = Connect { accountId, channelId, callId, from{identifiers, name?}, timestamp, sdpOffer }
          | Terminate { accountId, channelId, callId, status, startTime?, endTime?, durationSec?, errors? }
          | Status { callId, status: RINGING | ACCEPTED | REJECTED }   // solo informativo
  - un cuerpo sin llamadas devuelve lista vacía; un campo desconocido no lanza
  - jobId = `${callId}:${evento}`: Meta repite el aviso y no se procesa dos veces
```

**Servicio de llamadas**
```text
registrarLlamadaEntrante(Connect) -> Call | YaRegistrada
  - crea (o encuentra) contacto y chat, crea la fila «Llamada» en el chat, estado RINGING, reparte el aviso
  - el SDP de Meta se guarda en la llamada y NO viaja en el evento de tiempo real
reclamar(callId, userId) -> Reclamada | YaTomada | NoDisponible
  - atómica: solo una persona pasa de RINGING a ANSWERING; a las demás se les quita el aviso
responder(callId, userId, sdpAnswer) -> pre_accept a Meta   // paso 1
confirmarAudio(callId, userId) -> accept a Meta; estado ACCEPTED   // paso 2
rechazar(callId, userId) -> reject a Meta; estado REJECTED
colgar(callId, userId) -> terminate a Meta; estado ENDED
cerrar(Terminate) -> estado final según el aviso; actualiza la fila del chat; avisa a todos
```
Estados: `RINGING` → `ANSWERING` → `ACCEPTED` → `ENDED`; salidas laterales `REJECTED` y `MISSED`. Un `terminate` sin duración es `MISSED`; con duración es `ENDED`. Un estado final no cambia (idempotente).

**HTTP (todo con `accountId` del token, zod en las entradas)**
```text
GET  /calls/:id/oferta            (quien tiene el aviso) -> { sdp }
POST /calls/:id/responder         { sdp }      -> 204 | 409 si otra persona ya la tomó
POST /calls/:id/audio-conectado   {}           -> 204
POST /calls/:id/rechazar          {}           -> 204
POST /calls/:id/colgar            {}           -> 204
GET  /people/:personId/calls      -> lista de llamadas, de la más nueva a la más vieja (para la ficha)
GET  /channels/:id/llamadas       (MANAGE_ROLES) -> { activo, zonaHoraria, dias:[{dia, abre, cierra}] }
PUT  /channels/:id/llamadas       (MANAGE_ROLES) -> guarda en Meta y devuelve lo que Meta quedó con
```
Roles: contestar, rechazar y colgar piden `WRITE_ROLES` y acceso al chat; el observador solo lista. El horario pide `MANAGE_ROLES`.

**Tiempo real (nuevos eventos):** `call.incoming` ({ callId, conversationId, nombre o número }) solo a las personas que deben recibirlo; `call.updated` ({ callId, estado, duración? }) a la cuenta, para que la fila del chat y la ficha se actualicen y el aviso se quite a quien no la tomó.

**Reparto del aviso (regla de la spec)**
```text
destinatarios(chat) =
  si el chat tiene persona asignada y está conectada -> [asignada]
  si no -> todas las personas con rol de escritura y acceso al chat que estén conectadas
  si no hay nadie conectado -> nadie ve el aviso; la llamada espera su fin como MISSED y se manda push a las
     personas de escritura y al gerente
```
«Conectada» significa tener al menos un socket en la sala `user:<id>`; `RealtimeService` gana una pregunta `estaConectado(userId)`.

**Lo que el navegador debe ofrecer:** `useLlamadaWebRtc(callId)` con `contestar()`, `silenciar()`, `colgar()` y el estado (`sonando`, `conectando`, `en-curso`, `error-micrófono`).

## 4. Data model & flow
**Tabla nueva `Call`** (migración): `id`, `accountId`, `channelId`, `conversationId`, `personId`, `externalId` (el id de Meta, único por cuenta), `estado`, `sdpOferta` (texto, se borra al terminar), `iniciadaAt`, `contestadaAt?`, `terminadaAt?`, `duracionSeg?`, `contestadaPorUserId?`, `motivoFin?`. Índices por `accountId + personId + iniciadaAt` y por `accountId + externalId`.

**Valor nuevo `CALL` en `MessageType`:** la fila del chat es un `Message` con `payload` { callId, estado, duracionSeg? }. Se crea al sonar y se actualiza al terminar (`message.updated`). Así el chat y la bandeja (último mensaje, orden) funcionan sin trato especial, y la búsqueda no se rompe.

**Flujo de una llamada contestada**
1. Meta manda `connect` → webhook verifica firma → trabajo en cola con `jobId`.
2. El trabajo resuelve la persona (`IdentityService.resolvePerson`, igual que un mensaje), crea la `Call` y la fila del chat, calcula destinatarios y emite `call.incoming`.
3. La persona pulsa «Contestar»: el navegador pide el micrófono, pide la oferta (`GET oferta`), arma su respuesta y la manda a `responder`. El servidor reclama la llamada (si otra persona ya la tomó, responde 409) y manda `pre_accept`.
4. Cuando el audio del navegador queda conectado, el navegador avisa a `audio-conectado` y el servidor manda `accept`. La fila pasa a «en curso».
5. Cualquiera cuelga: si es la persona, `colgar` manda `terminate`; si es el cliente, Meta manda `terminate` por webhook. Ambos caminos terminan en `cerrar`, que fija duración y estado y actualiza la fila del chat y la sección de la ficha.

**Casos de borde**
- *Nadie contesta:* Meta manda `terminate` sin duración → `MISSED`. Como red de seguridad, un trabajo con retraso de 75 s revisa las llamadas que siguen en `RINGING` y las cierra como `MISSED`.
- *La persona cierra la pestaña a media llamada:* al desconectarse el socket de quien tiene la llamada, a los 10 s sin volver el servidor manda `terminate`. Otro trabajo barre llamadas `ACCEPTED` de más de 4 horas y las cierra.
- *Meta repite un aviso:* el `jobId` y el estado final inmutable evitan duplicar fila y aviso.
- *La persona rechaza el micrófono:* el aviso sigue sonando y muestra «Permite el micrófono para contestar». La llamada no cambia de estado.
- *Llamada de alguien sin contacto:* se crea contacto y chat como con un mensaje.
- *Cuenta ajena:* toda búsqueda por id exige `accountId`; otra cuenta recibe «no existe».

**Horario:** `GET`/`PUT /channels/:id/llamadas` leen y escriben en Meta. Al activar llamadas en una cuenta, el servidor manda el horario inicial de lunes a viernes de 08:00 a 18:00 y zona `America/Bogotá` (suposición de la spec). Un día sin tramos se manda como cerrado. Se guarda un solo tramo por día en la fase 1 (Meta permite dos).

## 5. Testing strategy
| Criterio de la spec | Nivel | Qué comprueba | Qué se simula |
|---|---|---|---|
| Aviso en menos de 3 s | e2e (Playwright) | Al llegar una llamada simulada el aviso aparece con el nombre en < 3 s | El webhook de Meta, con el simulador de desarrollo |
| Contestar: audio ambos sentidos | e2e + prueba real | e2e: la negociación de audio se completa, el control muestra la duración. Real: llamada desde un celular al número de prueba, audio en las dos direcciones | e2e: oferta de audio hecha por una segunda conexión en la propia prueba y micrófono falso de Chromium. Real: nada |
| Fila «Llamada contestada · mm:ss» | Vitest + e2e | `cerrar` fija duración y estado; la fila se actualiza en pantalla | Meta (`terminate` simulado) |
| Rechazar | Vitest + e2e | `reject` sale a Meta, estado `REJECTED`, fila «rechazada», aviso fuera | Llamadas a Meta |
| No atendida al agotarse el tiempo | Vitest | `terminate` sin duración → `MISSED`; el trabajo de 75 s cierra una `RINGING` colgada | Reloj y Meta |
| Dos personas, una contesta | Vitest + e2e | La segunda recibe 409 y su aviso se quita; solo hay un `pre_accept` | Meta |
| Aviso repetido | Vitest | El mismo `connect` y el mismo `terminate` dos veces dejan una fila y un aviso | Cola |
| Ficha «Llamadas» | e2e | Lista fecha, resultado y duración de la más nueva a la más vieja | Datos sembrados |
| Observador | Vitest + e2e | Ve el registro; contestar devuelve 403 y no recibe aviso | — |
| Chat sin acceso | Vitest | No recibe `call.incoming` ni ve la llamada | Salas de socket |
| Persona asignada | Vitest | El aviso va solo a la persona asignada conectada | Presencia |
| Sin persona asignada | Vitest | El aviso va a todo el equipo con acceso y conectado | Presencia |
| Horario por cuenta | Vitest | `PUT` manda a Meta el cuerpo `calling.call_hours` esperado y `GET` devuelve lo guardado | Meta |
| Dos cuentas con horarios distintos | Vitest + e2e | Cambiar una no manda nada a la otra | Meta |
| Nadie conectado | Vitest | Estado `MISSED` y push al gerente | Push y presencia |
| Firma y cuentas (constitución 7 y 9) | Vitest | `connect` con firma mala se rechaza; un endpoint no sirve datos de otra cuenta | — |

Además: una prueba de `parseCalls` con cuerpos reales de la documentación de Meta (connect, terminate contestada, terminate sin contestar) y una de «cuerpo raro no lanza». Para el e2e, el simulador de desarrollo gana una orden «llamada entrante» y el adaptador de llamadas se sustituye por uno falso al arrancar en modo prueba. La prueba real con el número de prueba deja como evidencia capturas del aviso, de la fila y de la ficha.

## 6. Sequencing & dependencies
Un PR por rebanada, cada una con su prueba, en este orden:
1. **Núcleo del servidor** (nivel 2, migración): tabla `Call`, tipo `CALL`, `parseCalls`, estados, reparto del aviso, endpoints de contestar/rechazar/colgar, eventos de tiempo real y las pruebas. Se prueba con el simulador, sin pantalla.
2. **Horario por cuenta** (servidor + pantalla de configuración): leer y guardar en Meta, activar llamadas con el horario inicial. Hace falta antes de cualquier prueba real, porque el número tiene que tener las llamadas activadas.
3. **Pantalla de la llamada:** aviso global, contestar con audio, control en curso, silenciar y colgar.
4. **Registro visible:** fila «Llamada» en el chat y sección «Llamadas» en la ficha.
5. **Sin nadie conectado y cierre:** aviso al gerente por push, cierre al cortarse el socket y barrido de llamadas viejas.
6. **Prueba real** con el número de prueba (paso manual de la persona responsable más mío) y ajustes que salgan de ella.

Los pasos 3 y 4 solo dependen del 1; el 2 puede ir en paralelo con el 3. El 5 depende del 1 y del 3.

**Pasos fuera del código** (los hace la persona responsable): suscribir la app de Meta al campo `calls` del webhook; confirmar que el número de prueba es Cloud API puro; tener el micrófono y audífonos para la prueba real.

## 7. Risks & open decisions
| # | Riesgo | Cuándo salta | Impacto | Cómo se retira |
|---|---|---|---|---|
| 1 | Colombia no permite la llamada o el número de prueba no tiene llamadas | La primera prueba real | Alto: la fase se detiene | Hacer la prueba real lo antes posible con solo el paso 2 activado, antes de construir la pantalla (reordenar si falla) |
| 2 | La documentación de Meta tiene incoherencias (`sdp_type` «offer» o «answer»; `open_time` como texto o entero; `status` como texto o lista) | Al armar los cuerpos | Medio | Tratar `sdp_type` como dato de entrada sin depender del valor; el formato de horas se confirma con la primera llamada de ajustes real y queda en una sola función |
| 3 | Audio cortado o sin audio por redes con cortafuegos estrictos (falta un servidor TURN) | En oficinas con red cerrada | Medio | Usar STUN público en la fase 1; si falla en una oficina real, se añade TURN en una decisión aparte |
| 4 | Dos pasos (`pre_accept` y `accept`) con SDP idéntico: un error en uno cuelga la llamada | En la prueba real | Medio | Prueba que verifica el mismo SDP en los dos pasos; si Meta lo permite, contestar con solo `accept` |
| 5 | El navegador bloquea el micrófono o no hay micrófono | Al contestar | Bajo | Mensaje claro y el aviso sigue activo; la prueba lo cubre |
| 6 | El tiempo (30 a 60 s) se agota mientras la persona permite el micrófono | Primera vez de cada persona | Bajo | Permitir el micrófono desde Ajustes antes de la primera llamada; mensaje al entrar al CRM la primera vez (se valora en la tarea 3) |
| 7 | Llamada que queda colgada si se pierde el aviso `terminate` | Fallo de Meta o de red | Medio | Trabajo de 75 s para `RINGING` y barrido de 4 h para `ACCEPTED` |
| 8 | La migración falla en producción | Despliegue | Alto | Es aditiva (tabla nueva y un valor de enum); no toca datos existentes. Revisión humana obligatoria (nivel 2) |
| 9 | Las llamadas que entran sí tienen costo | Primera factura | Medio | La documentación oficial dice que no se cobran; se mira la cuenta de Meta tras la primera llamada real |

**Decisiones que quedan para la persona responsable:** ninguna bloquea el plan. Dos cosas que no están en la spec y que no se construyen salvo que se pidan: un tono de timbre al llegar una llamada, y limitar a una llamada a la vez por persona (en la fase 1, quien ya está en una llamada y recibe otra ve el aviso igual).

**Decisiones tomadas en el plan** (se anotan en `decisions.md`): audio en el navegador sin servidor de medios; contestar en dos pasos; el horario vive en Meta; la fila del chat es un `Message` de tipo `CALL`.
