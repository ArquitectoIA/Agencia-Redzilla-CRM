---
author: RedzyMaster
branch: fix/u6-ia-en-lenguaje-simple
status: in-progress
---
# U6 · Pantalla de IA en lenguaje simple

## Intent

La pantalla de IA hablaba de dólares, tokens y modelos. Debe decir «IA incluida» o «Mi propia IA», mostrar el consumo en
porcentaje del plan y dejar lo técnico en «Avanzado» (ficha U6, módulo M10).

## Scope

- Dentro: `GET /ai/daily-use`; barra de porcentaje del día; «Avanzado» plegable con proveedores, modelos, tokens y tope en
  dólares; sin dólares en «Probar el agente» fuera de «Avanzado».
- Fuera: el «Consumo IA» del administrador (sigue en dólares); migraciones; cambiar cómo se aplica el tope.

## Checklist

- [x] Servidor: porcentaje con llamadas del día, sin dólares; otra cuenta no entra — Vitest y e2e.
- [x] Pantalla: porcentaje, «Mi propia IA» sin tope y «Avanzado» — Playwright en 1366 px y 375 px.
- [x] Capturas en `u6-capturas/`.
