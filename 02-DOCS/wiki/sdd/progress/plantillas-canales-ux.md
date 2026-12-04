---
type: progress
title: Avance — plantillas-canales-ux
description: Estado de las tareas y evidencia de las mejoras de uso de plantillas (Bandeja y Ajustes) y canales.
tags: [sdd, progress, ux, plantillas, canales, bandeja]
timestamp: 2026-12-04T23:00:00Z
topic: sdd
slug: plantillas-canales-ux
branch: feat/ux-plantillas-bandeja
---

# Avance — plantillas-canales-ux

| Tarea | Estado |
|---|---|
| T1 ayudas puras y `Aviso` | hecho |
| T2 selector: buscador, filtro, filas y estados (C1–C4, C10) | hecho |
| T3 selector: datos, lo que falta, foco, avisos y móvil (C5–C9) | hecho |
| T4 aviso de 24 h y nombre legible en el chat (C11–C13) | hecho |
| T5 Canales (C20–C27) | pendiente (entrega 2) |
| T6–T7 Plantillas en Ajustes (C30–C35) | pendiente (entrega 3) |

## Entrega 1 — evidencia (2026-12-04)
- `rsc risk --base origin/desarrollo`: nivel 1, un revisor, sin aprobación humana obligatoria.
- Revisión independiente (lente de corrección): sin bloqueos. Corregido: el enlace a Ajustes → Canales no abría esa pestaña (ahora `/ajustes?tab=canales` la abre, adelantando parte de C20); «Otra plantilla» se podía pulsar con un envío en curso y se perdía el aviso; contraste del dato resaltado; el texto «Falta: …» ya no se anuncia en cada tecla; foco cuando solo falta el archivo; la prueba de C9 ahora exige que el contenido no quepa.
- Decidido y no cambiado: si el envío falla, el motivo sale en la ventana y también en el aviso emergente que ya existía.
- `e2e/plantillas-selector-ux.spec.ts`: contra el código anterior fallaban los 13 casos; con el cambio pasan los 13 en 1440, 1024, 390 y 360 px (1366 no se corrió limpio: dos corridas chocaron en el mismo servidor).
- Corrida final de `plantillas`, `plantillas-gestion`, `plantillas-selector-ux`, `canales` y `recordatorio` en 1440 y 360: 111 de 114; tras corregir un desborde a 360 px con un dato muy largo, solo falla A7 (ver Q1). `pnpm lint` sin errores y `pnpm build` bien.
- No se corrió la batería completa de Playwright: depende de datos de demostración recientes (Q1).
- Panel de cierre de tres lentes (el control de subida compara contra `main` y lo clasifica nivel 2 por las migraciones que `desarrollo` ya trae; contra `desarrollo` este cambio es nivel 1). Corrección: sin hallazgos. Seguridad: sin hallazgos. Pruebas: sin bloqueos; se reforzaron C1 (búsqueda sin tildes, por nombre de Meta y por pie) y C7 (foco en el primer dato vacío cuando el primero ya viene lleno). 28 de 28 en 1440 y 360 px tras el refuerzo.
- Anotado sin cambiar: con solo plantillas de promoción y de autenticación, el filtro «Utilidad» queda vacío; el cierre de la ventana se calcula con el reloj del navegador.
- El pie fijo del botón va dentro del selector; `Dialog` no se tocó (el plan lo preveía en `Dialog`).

## Cola de decisiones
- [review-after] Q1 — Los datos de demostración locales envejecen: con la base sembrada hace días, las pruebas que escriben en el chat de Carlos (compositor, adjuntos y otras) fallan porque su ventana de 24 h ya cerró, y `plantillas.spec.ts` A7 no encuentra `aviso_horario`. Se arregla con `pnpm db:reset` en `backend/`, que borra la base local: lo decide la persona responsable. T2–T4.
- [review-after] Q2 — La entrega 1 suma unas 550 líneas de código y pruebas, por encima de las 400 del presupuesto; la mitad son pruebas. T1–T4.
