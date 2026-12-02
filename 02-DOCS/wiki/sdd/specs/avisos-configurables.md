---
type: spec
title: Spec — Avisos configurables y más eventos de aviso (MB-4)
description: QUÉ y POR QUÉ de avisar también por mensaje nuevo, contacto nuevo y paso de la IA a una persona, y de que cada persona elija qué avisos quiere recibir.
tags: [sdd, spec, pwa, notificaciones, mb-4]
timestamp: 2026-12-02T22:45:00Z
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
Hoy solo hay dos avisos: «te asignaron una conversación» y «se te venció una respuesta». No hay aviso cuando un cliente escribe en una conversación que ya es tuya, ni cuando llega un contacto nuevo (lo que gerencia necesita ver), ni cuando el agente de IA le pasa una conversación a una persona sin que cambie el asesor. Además todos los avisos son iguales para todos: nadie puede apagar uno que le molesta ni pedir uno que le sirve.

## Cost of not building it
Un asesor con una conversación abierta se entera de la respuesta del cliente solo si mira la pantalla, y el reloj de respuesta (5 minutos por defecto) corre. Gerencia no se entera de los contactos nuevos hasta que abre Redzy. Y como los avisos no se pueden ajustar, quien recibe de más termina apagando los avisos del navegador por completo, y entonces pierde también los importantes.

## The cheapest alternative
Mandar siempre todos los avisos nuevos a todos. Es lo más simple, pero satura, y el sistema ya enseñó que lo contrario (un aviso por cada mensaje, sin control) se descartó por eso en `avisos-push`.

## Goals
- Tres avisos nuevos: **mensaje nuevo**, **contacto nuevo** y **la IA te pasó una conversación**, además de los dos que ya existen.
- Cada persona elige qué avisos recibe, con interruptores dentro de «Avisos en este dispositivo».
- Para el mensaje nuevo, la persona elige entre **no recibirlo**, **solo los chats asignados a ella** o **todos los chats** (esta última, solo dueño, administrador y gerente).
- El servidor decide con el rol y las preferencias; la pantalla no es la única barrera.
- Los avisos que ya existían siguen igual, con los mismos textos y encendidos por defecto.

## Non-goals / out of scope
- Seguimiento vencido o por vencer, conversación sin asignar, canal desconectado y tope mensual de IA (cada uno exige crear un evento nuevo o detectarlo; quedan para una entrega posterior).
- Que el aviso suba al gerente y al administrador cuando nadie responde (REP-6).
- Preferencias distintas por dispositivo (se eligen por persona y valen para todos sus dispositivos).
- Horario de «no molestar».
- Evitar el aviso doble con la aplicación abierta, cola sin conexión (MB-5) y pruebas de Playwright (T020).
- Cualquier canal de aviso distinto del push (correo, WhatsApp).

## Catálogo de avisos
Los textos son genéricos, sin nombre ni contenido del contacto, porque aparecen en la pantalla bloqueada.

| Clave | Pregunta en pantalla | Evento de origen | Quién puede recibirlo | Opciones | Por defecto | Texto del aviso |
|---|---|---|---|---|---|---|
| `assigned` | Me asignan una conversación | `conversation.assigned` | dueño, administrador, gerente, asesor | Sí / No | Sí | «Nueva conversación asignada» · «Tienes un contacto esperando tu respuesta.» (ya existe) |
| `sla` | Se me vence una respuesta | `sla.breached` | dueño, administrador, gerente, asesor | Sí / No | Sí | «Respuesta vencida» · «Una conversación pasó a otro asesor por no responder a tiempo.» (ya existe) |
| `message` | Mensajes nuevos | `message.received` | dueño, administrador, gerente, asesor | No / Solo mis chats / Todos los chats | Solo mis chats | «Mensaje nuevo» · «Un contacto te escribió.» |
| `contact` | Llega un contacto nuevo | `conversation.created` de una persona recién creada | dueño, administrador, gerente | Sí / No | Sí | «Contacto nuevo» · «Alguien escribió por primera vez.» |
| `handoff` | La IA me pasa una conversación | `conversation.handoff` | dueño, administrador, gerente, asesor | Sí / No | Sí | «La IA te pasó una conversación» · «Un contacto necesita una persona.» |

«Todos los chats» solo lo pueden elegir dueño, administrador y gerente. El observador no recibe avisos de este catálogo.

## Decisiones de diseño
- **Decididas por la persona responsable el 2026-12-02:** la primera entrega lleva mensaje nuevo, contacto nuevo y paso de la IA; las preferencias son **por persona**; el mensaje nuevo ofrece las dos opciones («solo mis chats» y «todos los chats») y las elige cada usuario; «usuario nuevo» es un contacto que escribe **por primera vez**, no cada conversación nueva.
- **Propuestas por quien redacta, pendientes de ratificar:** que el valor por defecto de «Mensajes nuevos» sea «Solo mis chats» para todos los roles; que el tope sea un aviso de mensaje por conversación y persona cada 2 minutos; que «Contacto nuevo» esté encendido por defecto para dueño, administrador y gerente.
- **Cambio de comportamiento al desplegar:** quien hoy solo recibe dos avisos empezará a recibir también los de mensaje nuevo en sus chats, porque ese es el valor por defecto. Se puede apagar desde «Avisos en este dispositivo».
- **Las preferencias son por persona y por cuenta.** Se guardan en el módulo `notifications` (tabla propia). Una clave sin fila usa el valor por defecto del rol.
- **El servidor valida el rol cada vez.** Un valor que el rol no permite se rechaza al guardarlo; y si una persona ya guardó «Todos los chats» y luego la bajan de rol, el servidor lo trata como «Solo mis chats».
- **Contacto nuevo = persona creada por el mensaje entrante.** El procesador de entrada ya sabe si la persona se creó (`resolvePerson` devuelve `created`) y lo pasa a la bandeja, que lo incluye en `conversation.created`. Crear un contacto a mano no avisa.
- **Quién recibe se pregunta a los módulos dueños.** `notifications` no lee tablas ajenas: el dueño actual de la conversación sale del servicio de la bandeja, y las personas activas por rol, del servicio de usuarios.
- **Un solo aviso visible por conversación en los pares que se solapan.** Cuando la IA pasa una conversación y a la vez se asigna a alguien, los dos avisos comparten etiqueta y el dispositivo muestra uno.
- **Los avisos solo salen a miembros activos de la cuenta,** también los dos que ya existían (cierra el riesgo anotado en `avisos-push`).

## Acceptance criteria

**Catálogo y preferencias**
- **A1.** `GET /push/preferences` devuelve, para la persona y la cuenta activas, solo los avisos que su rol puede recibir, con su etiqueta en español, las opciones permitidas, el valor actual y el valor por defecto.
- **A2.** Sin ninguna fila guardada, los valores son los de la columna «Por defecto» del catálogo.
- **A3.** `PUT /push/preferences` guarda un valor válido para el rol. Una clave desconocida o un valor que el catálogo no ofrece se rechaza con 400. Un valor que el catálogo ofrece pero no a ese rol («Todos los chats» a un asesor, «Contacto nuevo» a un asesor) se rechaza con 403.
- **A4.** Las preferencias son de la persona y la cuenta: otra persona de la misma cuenta, o la misma persona en otra cuenta, no lee ni cambia las ajenas (prueba e2e de aislamiento, regla 7).
- **A5.** Si una persona tiene guardado «Todos los chats» y su rol baja a asesor, el servidor lo trata como «Solo mis chats» sin tocar la fila.

**Envío**
- **A6.** Todo aviso del catálogo respeta la preferencia: con el aviso apagado no sale nada, aunque la persona tenga dispositivos suscritos.
- **A7.** `message`: con «Solo mis chats», le llega al dueño actual de la conversación si lo hay; sin dueño no le llega a nadie por esta vía. Con «Todos los chats», le llega a toda persona activa con ese valor y rol permitido. Si una misma persona cumple las dos, recibe un solo aviso. Solo se avisa de mensajes del contacto, nunca de los que envía una persona o la IA.
- **A8.** `message`: a lo sumo un aviso por conversación y persona cada 2 minutos; los mensajes intermedios no generan aviso.
- **A9.** `contact`: se avisa solo cuando la persona se crea con ese mensaje entrante, a las personas activas con rol dueño, administrador o gerente y el aviso encendido. Una conversación nueva de un contacto que ya existía no avisa, y crear un contacto a mano tampoco.
- **A10.** `handoff`: se avisa al asesor asignado con el aviso encendido. Si la misma conversación también genera un aviso de asignación, el dispositivo muestra uno solo (comparten etiqueta).
- **A11.** Los textos no llevan el nombre del contacto ni el contenido del mensaje. Tocar el aviso abre `/bandeja/<id>` de esa conversación.
- **A12.** Ningún aviso sale a una persona que no sea miembro activo de la cuenta del evento.
- **A13.** Los dos avisos que ya existían (`assigned`, `sla`) conservan sus textos, su etiqueta y su comportamiento, y quedan encendidos por defecto.

**Pantalla**
- **A14.** Dentro de «Avisos en este dispositivo» aparece la sección «Qué avisos quiero recibir» con un control por aviso. Un cambio se guarda al instante y, si falla, se vuelve al valor anterior y se avisa del error.
- **A15.** La sección muestra solo los avisos del rol de la persona, se usa bien en celular y cumple contraste AA (regla 13).

**Datos**
- **A16.** Una tabla nueva `NotificationPreference` (migración aditiva, nivel 2: aprobación humana, regla 5): `accountId`, `userId`, `key`, `value`, `updatedAt`; única por `(accountId, userId, key)`; borrado en cascada con la cuenta y con la persona; toda consulta filtra por `accountId`.

## Datos
- Tabla `NotificationPreference` en `prisma/schema/notifications.prisma`, junto a `PushSubscription`.
- Claves permitidas: `assigned`, `sla`, `message`, `contact`, `handoff`. Valores: `ON`/`OFF` y, para `message`, `OFF`/`MINE`/`ALL`.
- `conversation.created` suma el campo `isNewContact` (booleano).
- Sin variables de entorno nuevas.

## Riesgos y preguntas abiertas
- **Ruido por mensaje nuevo.** Con «Todos los chats» una cuenta con mucho volumen genera muchos avisos; el tope de 2 minutos por conversación lo acota pero no lo elimina. Se mide con el uso real.
- **Cambio de comportamiento al desplegar** (ver Decisiones): quien hoy no recibe avisos de mensajes los recibirá.
- **Avisos perdidos de «Contacto nuevo»** si Meta reenvía el webhook después de que la persona se creó pero antes de que la conversación se guardara: el reintento ve una persona ya existente y no avisa. Es un caso raro, se acepta y queda anotado.
- **Dónde guardar el tope de 2 minutos** (memoria del proceso o Redis): se resuelve en el plan. Con una sola instancia del backend, la memoria alcanza; con varias haría falta Redis.
- **Pendiente de ratificar** por la persona responsable: los tres valores propuestos de las decisiones de diseño.
- **El frontend sigue sin pruebas automáticas** (Playwright, T020): A14 y A15 se comprueban a mano.

## Pruebas y evidencia
Se completa al implementar: cada criterio A1 a A16 se enlazará a su prueba (Vitest y e2e) o, para la pantalla, a su comprobación manual.
