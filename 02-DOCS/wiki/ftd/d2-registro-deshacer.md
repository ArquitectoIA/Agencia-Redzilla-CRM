---
author: RedzyMaster
branch: feat/d2-registro-deshacer
status: ready-for-pr
---

# D2 · Registro y deshacer de Redzy

## Intención
Cada acción de Redzy queda anotada (fecha, qué hizo, a cuántos afectó, quién la aprobó) y las que se pueden recoger tienen botón «Deshacer». Lo que no se puede recoger (un mensaje que ya salió) se avisa antes de ejecutar.

## Alcance
- Dentro: tabla `RedzyAction` (un solo registro, lo leerán G2 y G1), lista «Lo que hizo Redzy» en el panel, «Deshacer» de etiquetar, mover de etapa, programar un mensaje y crear un seguimiento, aviso inferior con «Deshacer» tras cada acción (también en celular), avisos de lo irreversible en la vista previa.
- Fuera: borradores (Redzy no los crea: solo deja la pantalla de difusión llena, así que no hay nada que deshacer), pantalla de auditoría (G2), informes (G1).

## Decisiones (2026-12-17, persona responsable)
- Deshace quien aprobó la acción, o el dueño o el administrador de la cuenta.
- Plazo: 7 días desde que se hizo. Pasado el plazo queda en la lista, sin botón.
- Deshacer no pisa cambios posteriores: solo recoge lo que sigue como Redzy lo dejó.
- Migración `20270104090000_d2_registro_de_redzy` (tabla nueva `RedzyAction`) aprobada.
- Detalle y motivos en `02-DOCS/wiki/sdd/decisions.md` (entrada del 2026-12-18).

## Lista
- [x] Migración `20270104090000_d2_registro_de_redzy`, probada en base limpia (`prisma migrate deploy` sobre `redzy_e2e_d2` recién creada: todas las migraciones aplican y la tabla queda con sus columnas e índice).
- [x] Cada acción ejecutada queda en `RedzyAction` con quién la aprobó y, antes de ejecutar, a quiénes tocó y cómo estaban — `redzy.service.spec.ts` (qué se anota por cada tipo) y `test/redzy-deshacer.e2e-spec.ts` (fila real y línea en `AuditLog`).
- [x] Lista de acciones: otra cuenta no entra, el asesor solo ve las suyas, el observador no entra, sin sesión 401 — e2e del servidor y Playwright.
- [x] Deshacer etiquetas (solo a quienes Redzy se la puso), etapas (con motivo de pérdida, fecha de cierre y fecha de entrada), seguimientos y programaciones (devuelve el programado y la siguiente acción que se había reemplazado); respeta cargo, cuenta y plazo; no se deshace dos veces; no pisa lo cambiado después; si ya salió el mensaje, 409 sin tocar nada — e2e del servidor (14 pruebas).
- [x] Aviso en la vista previa de lo que no se recoge (mensaje programado que sale si llega la hora; qué reemplaza) — Vitest y Playwright.
- [x] Panel: pestaña «Lo que hizo Redzy», botón «Deshacer» y aviso inferior de 10 s tras cada acción (dentro del pie del panel: no tapa la barra inferior, la de escribir ni el botón principal) — Playwright en los 6 anchos.
- [x] Controles de la constitución (ver Evidencia).

## Evidencia
- Servidor: `vitest run` 289 archivos, 3315 pruebas pasan; `nest build` limpio; `tsc --noEmit -p tsconfig.build.json` limpio; `oxlint --type-aware src/ test/` sin mensajes en los archivos tocados. e2e del servidor `test/redzy-deshacer.e2e-spec.ts`: 14 pruebas pasan (primero fallaron las 13 de entonces por faltar las rutas).
- Web: `tsc --noEmit` limpio, `eslint` 0 errores, `next build` limpio. Playwright `redzy-deshacer.spec.ts` + `redzy.spec.ts` (D1) en los 6 anchos (1440, 1366, 1024, 390, 375, 360 px): 144 pasan, 6 se omiten por ser solo de celular; tras la revisión se repitió `redzy-deshacer.spec.ts` en los 6 anchos: 42 pasan.
- Capturas a 375 y 1366 px en `d2-capturas/` (`aviso-previo-*`, `aviso-deshacer-*`, `lista-*`).
- Entorno de pruebas propio: base `redzy_e2e_d2` (Postgres 5433), Redis `/13`, API 4307, web 3307. No se tocó la base `redzy` ni los puertos 3000 y 4000.

## Revisión
Un revisor independiente (corrección) leyó el diff: sin bloqueantes. Corregido: (1) si falla lo que se devuelve después de cancelar el mensaje programado, la acción queda deshecha con un aviso y no a medias; un lote que falla a mitad de «mover» informa lo alcanzado; (2) los nombres para el título se buscan sin poder romper una acción ya hecha; (3) mover en lote solo toca las que siguen en la columna de origen entre la foto y el cambio; (4) si el programado reemplazado ya no se puede devolver, el aviso lo dice; (5) un asesor recibe 404 (no 403) al probar acciones de otros. Se dejó tal cual y se anota: si la misma persona que aprobó quita y repone a mano una etiqueta, deshacer se la quita; deshacer descarta un seguimiento aunque alguien le haya cambiado la fecha mientras seguía pendiente.

## Siguiente
PR hacia `desarrollo` (la fusiona la persona responsable). Diego (G2) y Juan Pablo (G1): confirmar que los campos de `RedzyAction` les alcanzan.
