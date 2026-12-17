---
author: RedzyMaster
branch: feat/c1-bienvenida
status: in-progress
---

# C1 · Ventana de bienvenida

## Intención
En el primer ingreso Redzy saluda por el nombre y ofrece tres caminos: el tour, una llamada gratis o explorar. Sale antes que el aviso de instalar la app. Nace la sección «Ayuda» (computador y celular) y desde ahí se puede reabrir la bienvenida.

## Alcance
- Dentro: marca por persona (`User.bienvenidaVistaAt`), endpoint para marcarla, ventana (hoja a pantalla completa en celular), sección «Ayuda» con ruta propia, botones «Ayuda» de las barras que llevan a ella, quitar el saludo del login en el primer ingreso.
- Fuera: el tour (C4, «Hacer el tour» queda oculto), la lista de primeros pasos (C2), el aviso de instalar como franja (U5).

## Decisiones (persona responsable, 2026-12-17)
- «Agendar llamada gratis» abre un enlace a un calendario de Google Meet (`NEXT_PUBLIC_LLAMADA_URL`).
- La bienvenida sale una vez por persona.
- Migración `20270102090000_c1_bienvenida`: columna `bienvenidaVistaAt`; a quien ya existe se le da por vista.

## Lista
- [ ] Marca por persona y endpoint (otra persona no la toca) — Vitest.
- [ ] `GET /auth/me` informa `bienvenidaVista`.
- [ ] Ventana de bienvenida antes del aviso de instalar — Playwright 375 y 1366.
- [ ] Sección «Ayuda» y botones de las barras — Playwright 375 y 1366.
- [ ] Reabrir desde Ayuda — Playwright.
- [ ] Controles de la constitución limpios.

## Evidencia
(pendiente)

## Siguiente
Backend: servicio, endpoint y pruebas.
