---
author: RedzyMaster
branch: feat/c1-bienvenida
status: ready-for-pr
---

# C1 · Ventana de bienvenida

## Intención
En el primer ingreso Redzy saluda por el nombre y ofrece tres caminos: el tour, una llamada gratis o explorar. Sale antes que el aviso de instalar la app. Nace la sección «Ayuda» (computador y celular) y desde ahí se puede reabrir la bienvenida.

## Alcance
- Dentro: marca por persona (`User.bienvenidaVistaAt`), endpoint para marcarla, ventana (hoja a pantalla completa en celular), sección «Ayuda» con ruta propia (`/ayuda`), botones «Ayuda» de las barras que llevan a ella, quitar el saludo del login en el primer ingreso.
- Fuera: el tour (C4, «Hacer el tour» queda oculto), la lista de primeros pasos (C2), el aviso de instalar como franja (U5).

## Decisiones (persona responsable, 2026-12-17)
- «Agendar llamada gratis» abre un enlace a un calendario de Google Meet (`NEXT_PUBLIC_LLAMADA_URL`).
- La bienvenida sale una vez por persona.
- Migración `20270102100000_c1_bienvenida`: columna `bienvenidaVistaAt`; a quien ya existe se le da por vista.

## Lista
- [x] Marca por persona y endpoint (otra persona no la toca) — Vitest `bienvenida.service.spec.ts` (3) y e2e `test/bienvenida.e2e-spec.ts` (3, contra la base).
- [x] `GET /auth/me` informa `bienvenidaVista` — e2e del backend.
- [x] Ventana de bienvenida antes del aviso de instalar — Playwright `bienvenida.spec.ts`.
- [x] Sección «Ayuda» y botones de las barras — Playwright `bienvenida.spec.ts` y `ayuda-whatsapp.spec.ts`.
- [x] Reabrir desde Ayuda — Playwright.
- [x] Controles de la constitución limpios — ver Evidencia.

## Evidencia
- Backend: `pnpm lint` sin errores, `pnpm test` 3146 pruebas, `pnpm build`.
- Frontend: `pnpm lint` sin errores, `pnpm build`, Playwright de bienvenida y ayuda.
- Migración comprobada a mano sobre una base con 7 usuarios: los 7 quedan con la bienvenida vista y un usuario nuevo queda sin ver.
- Revisión de 3 revisores (corrección, seguridad, pruebas): corregido que una renovación de sesión reabría la bienvenida (la marca solo sube, nunca baja) y que el aviso de instalar podía salir antes de verla en Suscripción; se añadieron pruebas de cuenta bloqueada, de la renovación y de la migración; se quitó una prueba que no podía fallar.
- Tras traer `desarrollo` (A7): migración renombrada para quedar después de la de A7 y probada en una base limpia; backend 3170 pruebas; Playwright a 375 y 1366 px; la prueba de A7 «número del panel en Ayuda» se adaptó a la página. Segunda revisión de 3 revisores sobre lo nuevo, sin pendientes.
- Límite conocido: el botón de la llamada, cuando `NEXT_PUBLIC_LLAMADA_URL` no está definida, cae a WhatsApp con el número del panel; esa rama no tiene prueba de pantalla porque la variable se fija al compilar.
- Capturas a 375 y 1366 px: `c1-bienvenida-capturas/`.
- Falla ya existente, no de C1: `prueba-de-5-dias.spec.ts` «vencida dice Prueba vencida» espera un redirect a `/suscripcion` que A4 quitó.

## Siguiente
PR hacia `desarrollo`; la persona responsable lo fusiona.
