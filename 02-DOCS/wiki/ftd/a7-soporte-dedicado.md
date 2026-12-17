---
type: ftd
title: A7 · Soporte dedicado
author: RedzyMaster
branch: feat/a7-soporte-dedicado
status: ready-for-review
timestamp: 2026-12-17T00:00:00Z
---

# A7 · Soporte dedicado

## Intención
Al confirmarse el primer pago de una cuenta, el equipo recibe el pendiente «Crear grupo de soporte» (también como aviso al celular), pega el enlace del grupo y el cliente lo ve en su Ayuda. Desde el mismo panel se cambian el número de asistencia y los videos de «Aprende».

## Alcance
- Servidor: módulo `soporte` (grupo por cuenta, número, videos), aviso push a administradores de plataforma, enlace en `/auth/me`, `GET /ayuda/videos`, `GET /soporte/asistencia` (público).
- Migración `20270102090000_a7_soporte_dedicado` (aprobada por la persona responsable): `SupportGroup`, `PlatformSetting`, `TrainingVideo`.
- Panel: pantalla «Soporte» en el administrador (computador y celular).
- App: el número de asistencia sale del servidor en ingreso, Perfil, Pagar y Ayuda.
- Fuera de alcance: crear otra sección «Ayuda» (es de C1); pendientes de cuentas que pagaron antes de A7.

## Lista de control (cada casilla se marca con su prueba en «Evidencia»)
- [x] Primer pago crea un solo pendiente (Vitest)
- [x] Aviso al celular de cada administrador de plataforma, sin filtrar por cuenta (Vitest)
- [x] Enlace inválido rechazado; válido marca creado y queda en auditoría (Vitest + e2e servidor)
- [x] Otra cuenta / no administrador no entra a los endpoints de admin (e2e servidor)
- [x] La cuenta ve solo su enlace en `/auth/me` (e2e servidor)
- [x] Número y enlace se leen con la cuenta bloqueada y sin sesión (e2e servidor)
- [x] Pantalla «Soporte» en 375 px y 1366 px (Playwright)
- [x] Estándar de celular punto por punto
- [x] Controles de la constitución limpios

## Evidencia
- Servidor: `soporte.service.spec.ts`, `soporte.schemas.spec.ts`, `soporte-aviso.listener.spec.ts` (Vitest) y `test/soporte.e2e-spec.ts` (10 pruebas contra base limpia `redzy_e2e_a7`): un solo pendiente por primer pago, enlace inválido 400, 401/403 sin permiso o desde otra cuenta, cada cuenta ve solo su enlace, número y videos con la cuenta bloqueada. Aviso a administradores de plataforma por usuario, sin filtrar por cuenta (unitaria; el envío real exige llaves VAPID).
- Migración aplicada en base limpia, sin diferencias con el esquema (`prisma migrate diff`).
- Pantalla: `frontend/e2e/soporte-admin.spec.ts` (7 pruebas) en 375 y 1366 px, más `ayuda-whatsapp`, `ayuda-aprende`, `ayuda-enlaces`, `admin-celular`, `cuenta-bloqueada` y `suscripcion-cobro` en los mismos dos anchos. Capturas en `02-DOCS/wiki/ftd/a7-capturas/`.
- Controles: backend `lint` (solo avisos de antes), `test` (3159 pasan; `import-reader.spec.ts` falló una vez por tiempo bajo carga y pasa solo), `build`; frontend `lint` (0 errores), `build`.
- No se corrió el `test:e2e` completo de las 6 resoluciones (varias horas): solo las pantallas tocadas y vecinas, a 375 y 1366 px.

## Siguiente
Abrir el PR hacia `desarrollo`. Antes: traer `origin/desarrollo` y, si C4 ya entró, rehacer la migración encima.

## Revisión (panel de 3: corrección, seguridad, pruebas)
Sin bloqueantes. Corregido: reordenar videos rechaza ids repetidos o inexistentes y deja el resto al final; la URL de video no admite usuario ni clave; pruebas nuevas de administradores de plataforma, envío sin filtrar por cuenta (`sendToUserEverywhere`), `skipDuplicates`, auditoría de número y videos, `enlacesDe` con grupo pendiente, y del número del panel en ingreso, Pagar y Perfil.
Se dejan anotados (sin cambio): el push se pierde si la base falla justo entre crear el pendiente y leer el nombre (el pendiente sigue en el panel); la auditoría no guarda el valor anterior del enlace; los enlaces de video pueden ser de cualquier sitio https (los ve el equipo de plataforma, no el cliente que los cargue); `/auth/me` entrega el enlace de grupo a quien ya ve esa cuenta, incluida una agencia.
