---
type: verification
title: Verification — plantillas-meta — 2026-12-03
description: Veredicto con evidencia de plantillas de Meta, parte 1 (traer y enviar).
tags: [sdd, verification, whatsapp, plantillas]
timestamp: 2026-12-03T15:00:00Z
topic: sdd
slug: plantillas-meta
source_state: be1a4bc + cambios de pantallas aún sin confirmar (entran en el commit siguiente)
---

# Verificación — plantillas-meta — 2026-12-03

Base: `origin/desarrollo` (sin commits pendientes de traer al momento de correr).

## Controles
| Control | Resultado |
|---|---|
| backend `pnpm test` | PASA · 52 archivos, 600 pruebas |
| backend `pnpm lint` / `pnpm build` / `prisma validate` | PASA |
| migraciones sobre base vacía + `prisma migrate diff` | PASA · sin diferencias |
| backend `pnpm test:e2e` (en paralelo, comando configurado) | **FALLA** · 141 de 143; caen 1 de `inbox-personal-state` y 1 de `notices-recipients` |
| backend e2e en fila (`--no-file-parallelism`) | PASA · 143 de 143 |
| frontend `tsc --noEmit` / `pnpm lint` / `pnpm build` | PASA · 2 avisos de `<img>` anteriores |
| Playwright, pruebas de plantillas, 5 anchos | PASA · 40 de 40 |
| Playwright, batería completa | **FALLA** · `historial.spec.ts` «abre en el último mensaje» (ver abajo) |
| secretos en el diff (patrones de token de Meta, claves privadas) | sin coincidencias; límite: solo esos patrones |
| `pnpm audit --prod` | **FALLA** · backend 21 avisos (7 altos), frontend 1 alto (`ws`). Esta rama no añade dependencias |

## Fallos y lo que se sabe de ellos
- **historial «abre en el último mensaje»**: quedan 12–21 px sin desplazar. Pasó en una corrida anterior (1366 y 360) y después falló siempre, también (4 de 4, 1366) con el compositor de `desarrollo` puesto en su lugar. No se probó `desarrollo` completo. Causa sin diagnosticar.
- **compositor / ficha en 1366** dentro de la batería seguida: la ficha abierta por el proyecto 1440 queda guardada como preferencia y cambia el siguiente. Solos con base nueva: 20 de 20.
- **backend e2e en paralelo**: archivos que comparten los datos de demostración. El mismo tipo de caída salió antes de añadir `templates.e2e-spec.ts`; en fila pasa todo.

## Criterios de la spec
| Criterio | Evidencia |
|---|---|
| A1 | `whatsapp-templates.spec` (páginas), `templates.service.spec` (guardar), Playwright Ajustes |
| A2 | `templates.e2e-spec` (403), Playwright (sin botón para gerente) |
| A3 | `templates.e2e-spec` (otra empresa no lista ni envía) |
| A4, A12 | `templates.service.spec`, `whatsapp-templates.spec`, `templates.e2e-spec` |
| A5, A24 | Playwright (vista previa, nombre puesto, sin nombre queda vacío) |
| A6 | `inbox.service.templates.spec`, `whatsapp-templates.spec` |
| A7, A9, A13, A16 | Playwright; A13 además contra base en `templates.e2e-spec` |
| A8 | `templates.service.spec`, `inbox.service.templates.spec` |
| A10, A11, A19 | `templates.service.spec` |
| A14, A18 | `inbox.service.templates.spec`, `automations.engine.spec` |
| A15 | `inbox.service.templates.spec`, `templates.e2e-spec` |
| A17 | `template-structure.spec`, `templates.service.spec`, Playwright (Ajustes, lista simulada en el navegador) |
| A20, A21, A22 | `inbox.service.templates.spec` (A22: el texto queda guardado en el mensaje) |
| A23 | Playwright (selector y Ajustes) |

## Capas no ejecutadas
- **Prueba real con Meta** (spec, «How it proves it»): no ejecutada; necesita desplegar. Quedan sin confirmar: botones fijos sin componente al enviar y encabezado con nombre.
- **SUSTITUIDA** — envío en Playwright: la respuesta se contesta en el navegador para no alterar la demo; no detecta fallos del servidor (los cubren las pruebas con base).
- **SUSTITUIDA** — batería de navegador: corrió en tandas, no en una sola pasada.
- **NO-APLICA** — cobertura: la constitución no fija mínimo.

## Vuelta atrás
Revertir la unión en `desarrollo` y desplegar. La migración solo añade columnas, tres valores de estado y cambia el índice único. Si ya se actualizaron plantillas desde Meta, el código anterior no conoce los estados nuevos: antes de volver atrás hay que quitar las plantillas con `wabaId` no vacío (son copias; se vuelven a traer).

## Veredicto: FALLA (estricto)
A1–A24 tienen evidencia automática. Quedan abiertos: la prueba real, la prueba de historial, la corrida en paralelo del servidor y los avisos de dependencias anteriores.
