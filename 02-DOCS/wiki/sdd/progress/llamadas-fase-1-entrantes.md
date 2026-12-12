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
- files: `backend/src/modules/calls/*`, `channels/adapters/whatsapp-llamadas.ts`, `whatsapp-cloud.adapter.ts`, `channels.service.ts`, `inbox/*`, `users.service.ts`, `webhooks/*`, `realtime.service.ts`, `prisma/schema/calls.prisma`, migración `20261217000000_llamadas`.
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
- blocking: aprobación humana de la migración `20261217000000_llamadas` antes de subir (nivel 2).
