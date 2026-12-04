---
type: progress
title: Progreso — bandeja-sonido-silenciar-favoritos
description: Registro de tareas de sonido, silenciar y favoritos (solo se añade, no se reescribe).
timestamp: 2026-12-04T17:40:00Z
topic: sdd
slug: bandeja-sonido-silenciar-favoritos
---

## T001–T005 — 2026-12-04
- status: complete (PR A, parte del servidor, fusionado como PR 86)

## T006–T011 — 2026-12-04
- status: complete (PR B, pantalla y tono, rama `feat/bandeja-sonido-pantalla`)
- red/green: `e2e/silenciar-favoritos.spec.ts` (15 pruebas), 1440, 1366, 1024, 390 y 360 en verde
- files: `frontend/src/features/inbox/{types.ts,api/inbox.service.ts,hooks/use-inbox.ts,lib/filters.ts,lib/sonido.ts,components/{barra-de-listas,chat-panel,conversation-item,conversation-list,interruptor-silencio}.tsx}`, `frontend/src/features/shell/components/realtime-bridge.tsx`
- risk: tier 1 (`rsc risk`) — un revisor
- review: 3 hallazgos → 1 corregido (contraste del ámbar), 2 aceptados sin cambio
- controls: tests ✅ build ✅ lint ✅ tipos ✅ traceability ✅ security no ejecutada como auditoría aparte
- nota: «tampoco con la ficha abierta en pantallas anchas» (`ficha-y-menu`) ya fallaba en `desarrollo` antes de este cambio
- verificación: `02-DOCS/wiki/sdd/verifications/bandeja-sonido-silenciar-favoritos-pantalla-2026-12-04.md`

## Decision queue
