---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: nota del sistema al cambiar de asesor

Estado: en curso · Rama: `feat/bandeja-nota-cambio-asesor` · Base del PR: `desarrollo` · Carril: FTD

## Intención
Pedido de la persona responsable: cuando cambia quién atiende un chat debe quedar una nota del sistema en la conversación, y verse más llamativa que las notas normales.

## Decisiones
- La nota se deja al asignar (`RoutingService.assign`), así cubre la asignación manual y los cambios automáticos. Texto en `routing/nota-de-asignacion.ts` (función pura, con pruebas).
- Manual, siempre que cambie algo: «X cambió el chat de A a B», «X asignó el chat a B», «X se asignó el chat», «X tomó el chat que tenía A», «X dejó el chat sin asignar (lo tenía A)».
- Automático: solo si pasa de una persona a otra (demora en responder, cobertura). El primer reparto de un chat nuevo y el paso desde la IA no dejan nota (ya dejan la suya y llenaría cada chat).
- Sin cambio real (mismo asesor) no hay nota. Si la nota falla, la asignación sigue valiendo (se anota en el registro).
- La nota lleva `payload { kind: "assignment" }`; la pantalla la dibuja como tarjeta: borde azul de 2 px, fondo blanco, icono de intercambio y título «Cambio de asesor», sin el emoji del texto. Las demás notas del sistema no cambian.
- Sin migración: el campo `payload` ya existía.

## Alcance
- Servidor: `routing/nota-de-asignacion.ts`, `routing.service.ts`, `inbox.service.ts` (`addSystemNote` acepta payload).
- Pantalla: `message-bubble.tsx`.
- Fuera: reescribir notas antiguas; avisos al asesor (ya existe la notificación de «Nueva conversación asignada»).

## Checklist
- [x] Servidor: 843+ pruebas de inbox y routing pasan (textos, motivos, falla de nota, sin cambio)
- [x] Pantalla: 2 pruebas nuevas (tarjeta simulada y cambio real), 5 anchos
- [x] Cuatro mutantes detectados (sin nota, nota sin cambio, sin marca, sin tarjeta)
- [x] Captura real de la tarjeta
- [x] Revisión independiente: sin bloqueantes; corregido que la lectura previa pueda romper la asignación (ahora, si falla, se omite la nota) y añadidas pruebas (cambio por demora, lectura que falla)
- [ ] PR con base `desarrollo`

## Aviso aceptado
La API pública lista los mensajes de tipo nota, así que quien tenga una clave de API verá también estas notas con nombres del equipo, igual que ya ve las del bot («X desactivó el bot…»).

## Nota de pruebas
La prueba real cambia el asesor del chat de María y lo devuelve: cada corrida deja unas tarjetas en esa base de pruebas (`redzy_e2e`). La prueba de dibujo cuenta solo su tarjeta simulada, no el total.

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
