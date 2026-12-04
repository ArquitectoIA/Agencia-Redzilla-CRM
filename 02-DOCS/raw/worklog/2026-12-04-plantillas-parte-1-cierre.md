---
type: worklog
title: Plantillas de Meta, cierre de la parte 1 e inicio de la parte 2
description: La parte 1 quedó probada con Meta tras tres correcciones; se redacta la spec de crear, editar y borrar.
timestamp: 2026-12-04T15:00:00Z
topic: whatsapp
status: processed
sources: []
---

## What we did
- PR 57: parte 1 (traer y enviar) unida a `desarrollo` y desplegada.
- PR 60: la consulta a Meta ya no pide campos sueltos y el error muestra el detalle completo.
- PR 63: botón para cambiar el ID de la cuenta de mensajes y el token de un canal.
- PR 73: la Bandeja muestra los botones de la plantilla enviada.
- Hoy: spec `plantillas-gestion` (parte 2) en la rama `feat/plantillas-gestion`.

## Why
«Actualizar plantillas» fallaba con «Invalid parameter». El detalle del error mostró la causa: el canal tenía el ID de la cuenta de WhatsApp y Meta pide el de la cuenta de mensajes.

## Outcome
Parte 1 probada con Meta por la persona responsable: actualizar funciona con el ID de la cuenta de mensajes, la plantilla con dato y botón llegó al celular y el toque de «Recibido» apareció en la Bandeja (2026-12-04).

## Open questions / next
- Aprobar la spec de la parte 2 y construirla.
- Detalle conocido: un ID mal escrito seguido de «Actualizar» borra las plantillas ya traídas.
- Pruebas ajenas que fallan o son inestables (bloquear contadores, borrador, fondos, historial): arreglar aparte.
