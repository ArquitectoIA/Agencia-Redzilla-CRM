---
type: ftd
title: C5 · Capacitación y tutorial de conexión (parte adelantada)
author: RedzyIAjuanpablo
branch: feat/c5-capacitacion
status: in-progress
topic: ftd
timestamp: 2026-12-16
---

# C5 · Capacitación y tutorial de conexión

## Intención

Que el cliente aprenda con videos cortos dentro de la app (sección «Aprende») y vea el tutorial de conexión sin salir de la pantalla. Los videos son **enlaces** de YouTube o Vimeo (decisión de la persona responsable, 2026-12-16).

## Alcance de esta entrega (lo que se puede adelantar)

C5 depende de B1 (conexión guiada), A7 (videos desde el administrador) y C1 (sección Ayuda). Ninguna está en `desarrollo`. Se adelanta:

- «Visto» por persona y cuenta: tabla `VideoVisto`, migración `20270101090000_c5_videos_vistos` (aprobada) y tres endpoints.
- «Aprende»: lista por tema, reproductor incrustado a todo el ancho, marcar como visto y tutorial de conexión cuando no hay videos.
- Montaje **provisional** dentro de la ventana «Ayuda» que ya existe (`boton-ayuda.tsx`, de C6/Fabián); con C1 se mueve el bloque.

Pendiente (no se hizo a propósito):

- Mover «Aprende» a la sección Ayuda cuando C1 la cree.
- Montar `TutorialConexion` dentro de «Conectar un canal» cuando B1 (Edwin) fusione; el enlace de ayuda de Fabián se conserva.
- La lista de videos real: A7 debe publicar `GET /ayuda/videos` → `{ items: [{ id, titulo, tema, url }] }`. Hasta entonces el 404 se toma como «aún no hay videos».

## Checklist y cómo se prueba

- [x] Marcar y desmarcar un video, sin duplicar → `videos-vistos.service.spec.ts` y `test/videos-vistos.e2e-spec.ts`.
- [x] Otra persona y otra cuenta no ven ni tocan lo marcado; sin sesión, 401; con la cuenta de otro, 403 (regla 7) → `test/videos-vistos.e2e-spec.ts`.
- [x] Migración probada en una base limpia (`redzy_e2e_c5`) y sin diferencias con el esquema (`prisma migrate diff`).
- [x] Solo se incrustan YouTube y Vimeo, por https; el resto se rechaza → `e2e/ayuda-enlaces.spec.ts`.
- [x] Videos por tema, reproductor dentro de la app a todo el ancho, marca visible en menos de 400 ms y guardada → `e2e/ayuda-aprende.spec.ts` (375 y 1366 px, videos simulados).
- [x] Sin videos: tutorial paso a paso → `e2e/ayuda-aprende.spec.ts`.
- [x] Con la cuenta bloqueada, «Aprende» y «visto» siguen abiertos → `test/videos-vistos.e2e-spec.ts` y `e2e/ayuda-aprende.spec.ts`.
- [ ] Tutorial dentro de «Conectar un canal» (espera a B1).
- [ ] «Aprende» dentro de la sección Ayuda (espera a C1).

## Evidencia

- Backend: `pnpm test` 266 archivos / 3086 pruebas verdes; `pnpm lint` sin avisos nuevos; `pnpm build` correcto.
- Frontend: `pnpm lint` sin errores; `pnpm build` correcto; Playwright de C5 y de `ayuda-whatsapp` verdes a 375 y 1366 px.
- Capturas en `c5-capturas/` (sin videos, lista por tema, video visto; 375 y 1366 px).

## Siguiente

Avisar a Fabián (C1/A7) y a Edwin (B1) del contrato y de los dos montajes pendientes.
