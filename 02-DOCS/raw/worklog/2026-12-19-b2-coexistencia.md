# 2026-12-19 · B2 Coexistencia real

Rama `feat/b2-coexistencia` (worktree `.worktrees/b2`). Base `redzy_e2e_b2`, Redis `/13`, API 4501, web 3501.

- Spec aprobada: `02-DOCS/wiki/sdd/specs/b2-coexistencia.md`. Decisión en `decisions.md`.
- Backend: analizador `whatsapp-coexistencia.ts`, `InboxService.ingestFromPhone`, trabajos `phone` y `history` en la cola de entrada, `ChannelsService.anotarHistorial`, `pedirHistorial`. Migración `20270106090000_b2_coexistencia`.
- Frontend: marca «Desde el teléfono» (icono + texto), «Se eliminó desde el teléfono», avance del historial en Canales.
- Lo que encontró la prueba contra base real y no las pruebas con simulacros: `Conversation.lastMessageAt` no admite nulo; un reintento tras fallo parcial dejaba el chat sin actualizar (ahora mensaje y chat van en una sola transacción).
- Cruce de colas: otra ventana (b3) usaba Redis `/8` y su proceso consumió mis trabajos; mi `.env` pasó a `/13`.
- Pruebas: backend 3468 de 3469 (la que falló, VAPID, pasa sola: carga); e2e de base real 8/8 tres veces; Playwright 18/18 a 375 y 1366 px.
