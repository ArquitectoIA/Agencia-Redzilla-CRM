---
type: progress
title: Avance — Bandeja, siguiente mensaje programado
description: Registro de lo programado, probado y decidido en cada tarea.
tags: [sdd, progress, inbox]
timestamp: 2026-12-11T18:00:00Z
topic: sdd
slug: bandeja-mensaje-programado
---

# Avance — bandeja-mensaje-programado

Spec aprobada el 2026-12-11. Plan y 14 tareas en [el plan](../plans/bandeja-mensaje-programado.md). Riesgo calculado por `rsc risk`: **nivel 2** (migración) → panel de tres revisores y aprobación humana al fusionar.

## T001–T002 — completas
- Prueba del esquema (`backend/test/mensaje-programado-schema.e2e-spec.ts`, 7 pruebas): sin la migración, la suite ni cargaba (rojo por columna/valor inexistentes, no por una aserción); con ella, 7 de 7 verdes.
- Migración en dos archivos (el valor nuevo del enum no se puede usar en la misma transacción que lo crea): `20261215100000_mensaje_programado_enum` y `20261215100100_mensaje_programado_columna` (columna `body` + índice único parcial «un texto activo por conversación»). Aplicada **solo** a la base de pruebas `redzy_e2e_embudos`.

## T003–T004 — completas
- `InboxService.sendScheduledText` (envía como la persona que programó, con `clientId` `sm:<id>`; revisa que el cliente no haya escrito después de programar y que quien programó siga activo). Prefijo `sm:` reservado. 8 pruebas, rojo → verde; suite `inbox` 856 verdes.

## T005–T009 — completas
- `RemindersService.scheduleText/activeText/cancelText` + rutas `PUT/GET/DELETE conversations/:id/next-message`; `TasksService.dismissNextAction`; ejecución del tipo TEXT en `runDue`; oyente de `message.received` que cancela al responder el cliente (sin que Inbox llame a Reminders: evita el ciclo).
- Pruebas: `reminders.mensaje` (18), `reminders.mensaje-ejecucion` (9), `reminders.respuesta-cancela` (4), e2e HTTP `mensaje-programado.e2e-spec.ts` (11: tope por ventana, reemplazo, carrera de dos, cancelar, observador 403, otra empresa 404, sin sesión 401).

## T010–T012 — completas
- Franja nueva `next-message-bar.tsx` (invitación, formulario con hora tope, mensaje programado con Cambiar/Cancelar, ventana cerrada, tarea de antes). `next-action-bar.tsx` retirada. Realtime: el aviso de conversación refresca el mensaje programado.
- Pruebas de navegador `siguiente-mensaje.spec.ts`: 12 pruebas × 5 tamaños = 60 verdes. Capturas revisadas a 1440 y 390.

## T013 — regresión
- Backend completo (con las variables de entorno de pruebas): 197 archivos, 2 376 pruebas verdes. Frontend: `tsc` y `eslint` sin errores; `next build` correcto.
- Navegador, 1440 y 390: recordatorio, encabezado, plazos, menú del encabezado, humo, nota de cambio de asesor y aviso sin envío: 79 verdes, 3 omitidas, 0 fallos.
- `compositor.spec.ts` falla **antes y después**: pide la caja de mensaje sin simular la ventana de 24 h y los datos de demostración envejecieron (último mensaje de cliente: 2026-12-09), así que la ventana está cerrada. No lo causa este cambio; queda como tarea aparte.

## Cola de decisiones
- [review-after] Q1 — La sugerencia de la IA al entregar un chat es una *instrucción* («Dar seguimiento con información de precios»), no un texto para el cliente; por eso la franja la muestra como la tarea de antes con «Escribir el mensaje» (formulario vacío) y no la copia como borrador. Registrado en decisions.md. — T011
- [review-after] Q2 — No probado con Meta real: el envío de verdad por WhatsApp. Las pruebas cubren el programador y el envío con el canal simulado. — T008

## Revisión de nivel 2 (tres revisores independientes: corrección, seguridad, pruebas) — 2026-12-11
Hallazgos y qué se hizo (ronda 1, todos cerrados):
- Reinicio entre enviar y anotar → marcaba FALLIDO un mensaje que sí salió (AC8, «no cero, no dos»). **Corregido**: antes de marcar fallido se busca el mensaje `sm:<id>`; si existe, queda ENVIADO. Con prueba.
- Cancelar justo cuando el programador ya lo tomó respondía «cancelado» y salía igual. **Corregido**: responde 409 «ya se está enviando». Con prueba.
- Un administrador de agencia sin membresía podía programar y luego fallaba al enviar sin explicar. **Corregido**: se rechaza al programar (`hasActiveMembership`).
- Un error interno podía llegar al chat como nota. **Corregido**: solo los motivos de negocio (HttpException) se muestran.
- El 409 por doble petición decía «se está enviando ahora mismo». **Corregido**: texto neutro.
- El botón «Programar» no hacía nada si la hora ya había pasado con el formulario abierto. **Corregido**: refresca «ahora» y el aviso aparece.
- Pruebas: cerrar la siguiente acción sin prueba real → prueba unitaria y prueba contra la base real (solo esa tarea, solo ese chat); `isActive` de la membresía fijado; prueba del observador esperaba antes de comprobar → ahora espera a que cargue el chat.
- No se hizo (aceptado, nivel nit): el oyente del evento `message.received` se prueba llamando al método, no publicando el evento (la revisión de `lastInboundAt` al enviar es la garantía); frontera exacta ±1 min en el navegador (la fija el backend); igualdad `lastInboundAt === createdAt`; prueba integrada con canal falso (el envío real queda «no probado con Meta»).
