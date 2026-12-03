---
type: verification
title: Verification — plantillas-meta — 2026-12-03 (r2)
description: Veredicto tras la revisión en tres lentes, las correcciones y la unión con desarrollo.
tags: [sdd, verification, whatsapp, plantillas]
timestamp: 2026-12-03T17:00:00Z
topic: sdd
slug: plantillas-meta
source_state: c7090d7 (código; el árbol principal del worktree sin cambios de código)
---

# Verificación — plantillas-meta — 2026-12-03 (segunda corrida)

Base: `origin/desarrollo` con las PR 47 a 53 ya unidas (0 commits pendientes al correr). Sustituye a la
[primera corrida](plantillas-meta-2026-12-03.md).

## Controles
| Control | Resultado |
|---|---|
| backend `pnpm test` | PASA · 62 archivos, 663 pruebas |
| backend `pnpm lint` / `pnpm build` | PASA |
| migraciones sobre base vacía, semilla y `prisma migrate diff` | PASA · sin diferencias |
| backend e2e en fila (`--no-file-parallelism`) | PASA · 12 archivos, 145 pruebas |
| frontend `tsc --noEmit` / `pnpm lint` / `pnpm build` | PASA |
| Playwright, batería completa, 1366 y 360 | **FALLA** · 203 pasan, 18 omitidas, 3 fallan (ver abajo) |
| `pnpm audit --prod` | **FALLA** · backend 21 avisos (7 altos), frontend 1 alto. La rama no añade dependencias |

## Los 3 fallos de navegador
- `fondos.spec.ts` «ofrece los ocho fondos» (1366 y 360): el menú tiene 10 opciones. La rama no toca ni la prueba
  ni el menú; ambos son iguales a `desarrollo`, donde `7c4e602` / `0f79ce0` añadieron opciones.
- `historial.spec.ts` «abre en el último mensaje» (360): quedan unos píxeles sin desplazar. Visto antes también
  con el compositor de `desarrollo`. Causa sin diagnosticar.

## Revisión en tres lentes (sobre el código antes de las uniones)
- Seguridad: 2 detalles. Corrección: 3 detalles. Pruebas: faltaban pruebas ante cambios deliberados del código.
- Corregido en `01d0cd6`: el token no sale en los errores de envío; una lista de Meta incompleta se rechaza;
  la elección por nombre con varios idiomas se queda con las aprobadas; pruebas añadidas.

## Criterios de la spec
La tabla A1–A24 de la primera corrida sigue valiendo; las pruebas citadas pasan en esta.

## Capas no ejecutadas
- **Prueba real con Meta**: no ejecutada; necesita desplegar. Sin confirmar: botones fijos sin componente al
  enviar y encabezado con nombre.
- Playwright en 1440, 1024 y 390: no corridos sobre la unión final.
- backend e2e en paralelo: no corrido sobre la unión final (antes fallaba de forma intermitente).
- **SUSTITUIDA** — envío en Playwright: la respuesta se contesta en el navegador; no detecta fallos del servidor
  (los cubren las pruebas con base).
- **NO-APLICA** — cobertura: la constitución no fija mínimo.

## Nota sobre el montaje de pruebas
Dos fallos de una corrida intermedia eran del montaje: la prueba de presencia necesita
`NEXT_PUBLIC_SOCKET_URL` apuntando al puerto de la API, y las pruebas de archivos de WhatsApp necesitan las
variables de entorno obligatorias (`JWT_*`, `ENCRYPTION_KEY`). Con ellas pasan.

## Vuelta atrás
Revertir la unión en `desarrollo` y desplegar. La migración solo añade columnas, tres valores de estado y cambia
el índice único. Si ya se actualizaron plantillas desde Meta, el código anterior no conoce los estados nuevos:
antes de volver atrás hay que quitar las plantillas con `wabaId` no vacío (son copias; se vuelven a traer).

## Veredicto: FALLA (estricto)
A1–A24 tienen evidencia automática. Quedan abiertos: la prueba real, dos pruebas de navegador ajenas a la rama
y los avisos de dependencias anteriores.
