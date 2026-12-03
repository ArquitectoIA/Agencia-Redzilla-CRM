---
type: spec
title: Spec — Avisos configurables y más eventos de aviso (MB-4)
description: QUÉ y POR QUÉ de avisar también por mensaje nuevo, contacto nuevo y paso de la IA a una persona, con datos del contacto en el aviso, y de que cada persona elija qué avisos quiere recibir.
tags: [sdd, spec, pwa, notificaciones, mb-4]
timestamp: 2026-12-02T23:10:00Z
topic: sdd
slug: avisos-configurables
status: draft
branch: docs/avisos-configurables
---

# Spec — Avisos configurables y más eventos de aviso (MB-4)

> Slug: `avisos-configurables` · Status: **borrador, pendiente de aprobar por la persona responsable** · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md) · Amplía: [avisos-push](avisos-push.md)
> Esta spec se escribe **antes** de implementar. Los criterios son el plan de aceptación; todavía no hay código.

## Problem & why
Hoy solo hay dos avisos: «te asignaron una conversación» y «se te venció una respuesta». No hay aviso cuando un cliente escribe en una conversación que ya es tuya, ni cuando llega un contacto nuevo (lo que gerencia necesita ver), ni cuando el agente de IA le pasa una conversación a una persona sin que cambie el asesor. Además todos los avisos son iguales para todos: nadie puede apagar uno que le molesta ni pedir uno que le sirve. Y los avisos actuales no dicen de quién se trata («tienes un contacto esperando»), así que hay que abrir Redzy para saberlo.

## Cost of not building it
Un asesor con una conversación abierta se entera de la respuesta del cliente solo si mira la pantalla, y el reloj de respuesta (5 minutos por defecto) corre. Gerencia no se entera de los contactos nuevos hasta que abre Redzy. Y como los avisos no se pueden ajustar, quien recibe de más termina apagando los avisos del navegador por completo, y entonces pierde también los importantes.

## The cheapest alternative
Mandar siempre todos los avisos nuevos a todos, con texto genérico. Es lo más simple, pero satura, y no deja decidir si abrir Redzy; `avisos-push` ya descartó un aviso por cada mensaje, sin control, por eso.

## Goals
- Tres avisos nuevos: **mensaje nuevo**, **contacto nuevo** y **la IA te pasó una conversación**, además de los dos que ya existen.
- Cada persona elige qué avisos recibe, con controles dentro de «Avisos en este dispositivo».
- Para el mensaje nuevo, la persona elige entre **no recibirlo**, **solo los chats asignados a ella** o **todos los chats** (esta última, solo dueño, administrador y gerente).
- Cada aviso lleva datos para identificar al contacto (nombre y teléfono, o el identificador que haya) y, en el mensaje nuevo y el contacto nuevo, el texto del mensaje.
- Los mensajes sin atender de una conversación se acumulan en un solo aviso que se va actualizando, como en WhatsApp: «María López · 3 mensajes» con las últimas líneas. Las fotos, videos, audios, documentos y ubicaciones se muestran con un emoji y un texto corto.
- Un mismo hecho no genera dos avisos: un contacto nuevo que escribe produce solo «Contacto nuevo», no también «Mensaje nuevo».
- El servidor decide con el rol y las preferencias; la pantalla no es la única barrera.

## Non-goals / out of scope
- Seguimiento vencido o por vencer, conversación sin asignar, canal desconectado y tope mensual de IA (cada uno exige crear un evento nuevo o detectarlo; quedan para una entrega posterior).
- Que el aviso suba al gerente y al administrador cuando nadie responde (REP-6).
- Preferencias distintas por dispositivo (se eligen por persona y valen para todos sus dispositivos).
- Una opción para ocultar los datos del contacto en el aviso (cada teléfono tiene su propio ajuste para ocultar el contenido en la pantalla bloqueada).
- Un botón «Responder» en el aviso y escribir la respuesta dentro del aviso: el iPhone no admite botones en avisos web, y escribir dentro del aviso no funciona de forma fiable en ninguna plataforma. Tocar el aviso ya abre la conversación.
- La duración de los audios: WhatsApp no la envía con el mensaje; mostrarla exigiría descargar y medir cada audio.
- Reconocer los stickers de WhatsApp: hoy llegan como texto vacío y el reconocimiento pertenece al trabajo de adjuntos del canal de WhatsApp (se coordina con quien lo hace).
- Horario de «no molestar».
- Evitar el aviso doble con la aplicación abierta, cola sin conexión (MB-5) y pruebas de Playwright (T020).
- Cualquier canal de aviso distinto del push (correo, WhatsApp).

## Catálogo de avisos
«Contacto» es el nombre del contacto y su teléfono, por ejemplo «María López · +57 300 123 4567»; si no tiene nombre, solo el teléfono; si no tiene teléfono, el correo; si no hay nada, «Contacto sin nombre».

| Clave | Pregunta en pantalla | Evento de origen | Quién puede recibirlo | Opciones | Por defecto | Aviso (título · cuerpo) |
|---|---|---|---|---|---|---|
| `assigned` | Me asignan una conversación | `conversation.assigned` | dueño, administrador, gerente, asesor | Sí / No | Sí | «Nueva conversación asignada» · «*Contacto* espera tu respuesta.» |
| `sla` | Se me vence una respuesta | `sla.breached` | dueño, administrador, gerente, asesor | Sí / No | Sí | «Respuesta vencida» · «La conversación con *Contacto* pasó a otro asesor por no responder a tiempo.» |
| `message` | Mensajes nuevos | `message.received` | dueño, administrador, gerente, asesor | No / Solo mis chats / Todos los chats | Solo mis chats | *Contacto* · texto del mensaje; con varios sin atender: *Contacto* · «N mensajes» y las últimas líneas |
| `contact` | Llega un contacto nuevo | `conversation.created` de una persona recién creada | dueño, administrador, gerente | Sí / No | **No** | «Contacto nuevo» · «*Contacto*: texto del primer mensaje» |
| `handoff` | La IA me pasa una conversación | `conversation.handoff` | dueño, administrador, gerente, asesor | Sí / No | Sí | «La IA te pasó una conversación» · «*Contacto* necesita una persona.» |

- El texto del mensaje se recorta a 100 caracteres. Si el mensaje no es de texto, se muestra con un emoji:

| Tipo de mensaje | Se muestra |
|---|---|
| Imagen | «📷 Foto», o «📷 » seguido de su texto si lo tiene |
| Video | «🎥 Video», o con su texto si lo tiene |
| Audio | «🎤 Audio» (sin duración) |
| Documento | «📄 Documento» |
| Ubicación | «📍 Ubicación» |
| Sticker | «🖼️ Sticker», cuando el canal lo reconozca como tipo propio |
| Otro tipo o texto vacío | «Mensaje sin texto» |
- «Todos los chats» solo lo pueden elegir dueño, administrador y gerente. El observador no recibe avisos de este catálogo.

## Decisiones de diseño
- **Decididas por la persona responsable el 2026-12-02:**
  - La primera entrega lleva mensaje nuevo, contacto nuevo y paso de la IA.
  - Las preferencias son **por persona**.
  - El mensaje nuevo ofrece «solo mis chats» y «todos los chats», y las elige cada usuario.
  - «Usuario nuevo» es un contacto que escribe **por primera vez**, no cada conversación nueva.
  - «Solo mis chats» es el valor por defecto de los mensajes nuevos.
  - Los mensajes sin atender se acumulan en un solo aviso por conversación, como WhatsApp, con emojis para fotos, videos, audios y documentos. Esto **reemplaza** el tope de «un aviso cada 2 minutos» que se había ratificado antes.
  - Sin botón «Responder» en el aviso.
  - «Contacto nuevo» viene **apagado** por defecto, también para gerencia.
  - Un mismo hecho no genera dos avisos (ver abajo).
  - **Los avisos llevan datos del contacto** y, en mensaje nuevo y contacto nuevo, el texto del mensaje. Esto **sustituye** la decisión de `avisos-push` de usar textos genéricos por la pantalla bloqueada.
- **Datos del contacto en la pantalla bloqueada.** El contenido del aviso viaja cifrado de extremo a extremo entre nuestro servidor y el dispositivo (Web Push), así que Google y Apple no lo leen, pero el sistema operativo lo muestra tal cual en la pantalla bloqueada. El riesgo es de quien mire esa pantalla. Cada teléfono tiene un ajuste propio para ocultar el contenido de las notificaciones bloqueadas. Los registros del backend no guardan el contenido del aviso (solo el identificador del dispositivo, como hoy).
- **Cambio de comportamiento al desplegar:** quien hoy recibe dos avisos empezará a recibir también los de mensaje nuevo en sus chats, porque ese es el valor por defecto. Además, los dos avisos que ya existían cambian de texto: ahora dicen de quién se trata. Se puede apagar desde «Avisos en este dispositivo».
- **Acumulación calculada en el servidor.** Cada mensaje nuevo envía un aviso con la misma etiqueta de la conversación (`msg-<id>`), de modo que reemplaza al anterior. «Sin atender» significa los mensajes del contacto que siguen sin leer en la bandeja: de ahí salen el número y las últimas líneas (hasta 3). El primero suena; los siguientes actualizan el aviso sin sonar ni vibrar. Así no depende de lo que el dispositivo tenga en pantalla. Cuando la conversación se lee y el contacto vuelve a escribir, empieza un aviso nuevo que sí suena.
- **El aviso se cierra al abrir la conversación en ese dispositivo.** No se cierra si se atiende desde otro dispositivo.
- **No duplicar avisos.**
  - Un mensaje que abre una conversación nueva **sin dueño** (`isNewConversation` y no `humanHandling`) no genera aviso de mensaje a quien recibe «Solo mis chats»: a esa persona le avisa la asignación.
  - A quien recibe «Todos los chats» ese mismo mensaje solo le llega si no le llegó ya «Contacto nuevo» por él.
  - Un mensaje que abre una conversación nueva con dueño heredado (el cliente ya tenía asesor) sí avisa como «Mensaje nuevo» al dueño, porque en ese caso no hay aviso de asignación.
  - Los avisos que abren una conversación (`contact`, `assigned` y `handoff`) comparten etiqueta `open-<id de conversación>`, de modo que el dispositivo muestra uno solo si coinciden.
- **Las preferencias son por persona y por cuenta.** Se guardan en el módulo `notifications` (tabla propia). Una clave sin fila usa el valor por defecto del rol.
- **El servidor valida el rol cada vez.** Un valor que el rol no permite se rechaza al guardarlo; y si una persona ya guardó «Todos los chats» y luego la bajan de rol, el servidor lo trata como «Solo mis chats».
- **Contacto nuevo = persona creada por el mensaje entrante.** El procesador de entrada ya sabe si la persona se creó (`resolvePerson` devuelve `created`) y lo pasa a la bandeja, que lo incluye en `conversation.created` como `isNewContact`. Crear un contacto a mano no avisa.
- **Quién recibe y los datos del contacto se piden a los módulos dueños.** `notifications` no lee tablas ajenas (regla 4): el dueño de la conversación y el contacto salen de los servicios de bandeja e identidad, y las personas activas por rol, del servicio de usuarios.
- **Los avisos solo salen a miembros activos de la cuenta,** también los dos que ya existían (cierra el riesgo anotado en `avisos-push`).

## Acceptance criteria

**Catálogo y preferencias**
- **A1.** `GET /push/preferences` devuelve, para la persona y la cuenta activas, solo los avisos que su rol puede recibir, con su etiqueta en español, las opciones permitidas, el valor actual y el valor por defecto.
- **A2.** Sin ninguna fila guardada, los valores son los de la columna «Por defecto» del catálogo.
- **A3.** `PUT /push/preferences` guarda un valor válido para el rol. Una clave desconocida o un valor que el catálogo no ofrece se rechaza con 400. Un valor que el catálogo ofrece pero no a ese rol («Todos los chats» o «Contacto nuevo» a un asesor) se rechaza con 403.
- **A4.** Las preferencias son de la persona y la cuenta: otra persona de la misma cuenta, o la misma persona en otra cuenta, no lee ni cambia las ajenas (prueba e2e de aislamiento, regla 7).
- **A5.** Si una persona tiene guardado «Todos los chats» y su rol baja a asesor, el servidor lo trata como «Solo mis chats» sin tocar la fila.

**Envío**
- **A6.** Todo aviso del catálogo respeta la preferencia: con el aviso apagado no sale nada, aunque la persona tenga dispositivos suscritos.
- **A7.** `message`: con «Solo mis chats», le llega al dueño actual de la conversación si lo hay; sin dueño no le llega a nadie por esta vía. Con «Todos los chats», le llega a toda persona activa con ese valor y rol permitido. Si una misma persona cumple las dos, recibe un solo aviso. Solo se avisa de mensajes del contacto, nunca de los que envía una persona o la IA.
- **A8.** `message`: hay un solo aviso por conversación y persona. El primer mensaje suena; los siguientes, mientras sigan sin leerse, actualizan ese mismo aviso (misma etiqueta) con el número de mensajes y las últimas líneas (hasta 3), sin sonar ni vibrar de nuevo. Cuando la conversación se lee y el contacto vuelve a escribir, el aviso nuevo suena.
- **A9.** Al abrir una conversación en un dispositivo, el aviso de esa conversación en ese dispositivo se cierra.
- **A10.** `contact`: se avisa solo cuando la persona se crea con ese mensaje entrante, a las personas activas con rol dueño, administrador o gerente y el aviso encendido. Una conversación nueva de un contacto que ya existía no avisa, y crear un contacto a mano tampoco.
- **A11.** No duplicar: las reglas de «No duplicar avisos» se cumplen. En concreto, un contacto nuevo que escribe produce «Contacto nuevo» y no «Mensaje nuevo» para quien tiene ambos encendidos; y `contact`, `assigned` y `handoff` de una misma conversación comparten etiqueta.
- **A12.** `handoff`: se avisa al asesor asignado con el aviso encendido.
- **A13.** Cada aviso lleva los datos del contacto según el catálogo: nombre y teléfono, o el correo, o «Contacto sin nombre»; y en `message` y `contact` el texto del mensaje recortado a 100 caracteres o, si no es texto, su emoji y texto corto de la tabla del catálogo (los audios sin duración). Se quitan los saltos de línea y los caracteres de control. Tocar el aviso abre `/bandeja/<id>` de esa conversación.
- **A14.** El contenido del aviso (nombre, teléfono, texto) no se escribe en los registros del backend. Los avisos que ya existían (`assigned`, `sla`) quedan encendidos por defecto y siguen abriendo su conversación.
- **A15.** Ningún aviso sale a una persona que no sea miembro activa de la cuenta del evento.

**Pantalla**
- **A16.** Dentro de «Avisos en este dispositivo» aparece la sección «Qué avisos quiero recibir» con un control por aviso. Un cambio se guarda al instante y, si falla, se vuelve al valor anterior y se avisa del error.
- **A17.** La sección muestra solo los avisos del rol de la persona, se usa bien en celular y cumple contraste AA (regla 13).

**Datos**
- **A18.** Una tabla nueva `NotificationPreference` (migración aditiva, nivel 2: aprobación humana, regla 5): `accountId`, `userId`, `key`, `value`, `updatedAt`; única por `(accountId, userId, key)`; borrado en cascada con la cuenta y con la persona; toda consulta filtra por `accountId`.

## Datos
- Tabla `NotificationPreference` en `prisma/schema/notifications.prisma`, junto a `PushSubscription`.
- Claves permitidas: `assigned`, `sla`, `message`, `contact`, `handoff`. Valores: `ON`/`OFF` y, para `message`, `OFF`/`MINE`/`ALL`.
- `conversation.created` y `message.received` suman el campo `isNewContact` (booleano). No hace falta `messageType`: el aviso lee el tipo de cada mensaje sin leer directamente.
- El servicio de la bandeja expone `unreadForUser`: lo no leído **por esa persona** (misma regla que el número de la bandeja: su última lectura o, si no hay, la fecha en que entró al equipo) y hasta 3 últimas líneas.
- Cada aviso solo llega a personas activas de la cuenta (`UsersService.activeMembers`) y con la preferencia que el rol de hoy permite (`PreferencesService.valuesFor`).
- El aviso lleva `conversationId` y `silent`: el primero de una ráfaga suena y los siguientes actualizan el mismo aviso sin sonar.
- En el navegador, la pantalla de la conversación cierra los avisos de ella (`useCloseConversationNotices`) al abrirla o cuando llega otro mensaje con ella abierta.
- **Número sobre el icono de la app:** `InboxService.unreadConversationsFor` cuenta las conversaciones sin leer de una persona (igual que la vista «No leídas»). Los avisos de mensaje nuevo llevan `badge` y `sw.js` lo pone con la API de insignias; dentro de la app lo mantiene `useAppBadge` con el contador de la bandeja y se quita al salir de la sesión.
- Sin variables de entorno nuevas.

## Riesgos y preguntas abiertas
- **Datos de clientes en la pantalla bloqueada** (ver Decisiones). Es una decisión de la persona responsable; el riesgo queda registrado.
- **Gerencia no verá «Contacto nuevo» hasta que lo encienda,** porque viene apagado por defecto. Quien administre debe avisarles que existe ese interruptor.
- **Ruido por mensaje nuevo.** Con «Todos los chats» una cuenta con mucho volumen genera muchos avisos. Como los mensajes de una misma conversación actualizan un solo aviso sin sonar, el ruido se limita a una vez por conversación, pero no desaparece. Se mide con el uso real.
- **iPhone, sin probar:** no se sabe si iOS reemplaza el aviso con la misma etiqueta o si vuelve a sonar con cada actualización. Se comprueba a mano al implementar; si suena cada vez, se anota como limitación.
- **Más datos en la pantalla bloqueada:** un aviso acumulado muestra hasta 3 líneas de mensajes del cliente, no solo una.
- **Stickers y audios:** los stickers dependen del trabajo de adjuntos de WhatsApp; los audios se muestran sin duración.
- **Avisos perdidos de «Contacto nuevo»** si Meta reenvía el webhook después de que la persona se creó pero antes de que la conversación se guardara: el reintento ve una persona ya existente y no avisa. Es un caso raro, se acepta y queda anotado.
- **Más consultas por aviso:** cada aviso ahora consulta al contacto y a los destinatarios. Se mide al implementar; no debe retrasar el flujo que lo origina, porque el envío nunca lanza errores.
- **El frontend sigue sin pruebas automáticas** (Playwright, T020): A9, A16 y A17 se comprueban a mano.

## Pruebas y evidencia
- **A1–A6, A18 (preferencias):** `notification-catalog.spec.ts`, `preferences.service.spec.ts` (incluye `valuesFor`), `test/notification-preferences.e2e-spec.ts`.
- **A7–A15 (avisos nuevos, acumulación, datos del contacto, solo personas activas):** `notice-text.spec.ts`, `notices.spec.ts`, `push.listener.spec.ts`, `test/notices-recipients.e2e-spec.ts`.
- **Pantalla «Qué avisos quiero recibir»** (`PushSettingsDialog`): tipos y lint del frontend limpios; **comprobación manual pendiente** (cambiar una opción, recarga, rol asesor sin «todos los chats», celular) y prueba en iPhone real de la actualización silenciosa de un aviso.
