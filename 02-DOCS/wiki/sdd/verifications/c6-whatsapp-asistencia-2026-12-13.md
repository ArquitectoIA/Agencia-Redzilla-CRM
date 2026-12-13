---
type: verification
title: Verification — c6-whatsapp-asistencia — 2026-12-13
description: Controles y criterios de C6, con lo que no se ejecutó.
tags: [sdd, verification]
timestamp: 2026-12-13T23:00:00Z
topic: sdd
slug: c6-whatsapp-asistencia
source_state: commit que corrige la lista en tableta (el código verificado es el que entra con él)
---

# Verification — c6-whatsapp-asistencia — 2026-12-13

## Controles
- Sobre la versión final: `tsc --noEmit` → salida 0 · eslint → 0 errores, 4 avisos · `build` → ok · `ayuda-whatsapp.spec.ts` en los seis anchos → 107 aprobadas, 8 saltadas. El servidor no cambió desde su corrida.
- Las pruebas de la lista (390 y 820 px) y de «Siguiente» en Nueva difusión se vieron fallar sin su arreglo.
- Las líneas siguientes son de rondas anteriores, con su commit indicado.
- Sobre `c5165ae`: backend `lint` → salida 0 (solo avisos) · `test` → 2758 aprobadas en 233 archivos · `build` → salida 0.
- frontend `lint` → 0 errores, 4 avisos · `tsc --noEmit` → sin errores · `build` → salida 0.
- El número de prueba aparece en `.next/static` después de compilar.
- `ayuda-whatsapp.spec.ts`, seis anchos → 87 aprobadas, 8 saltadas (sobre `c5165ae`).
- Sobre `eb69144`: `ayuda-whatsapp`, `lote-pantalla` y `difusiones-enviar` en 1366 y 390 px → 170 aprobadas, 20 fallas, 2 saltadas. Las 20 son de `difusiones-enviar` en 1366 px (desplazamiento −15) y son las mismas con la web de `origin/desarrollo`.
- Las pruebas de avisos y de selección múltiple se vieron fallar al quitar su arreglo.
- Sobre `c5165ae`, pruebas vecinas (compositor, contactos-paginas, canales, historial, burbujas-y-notas, humo, apertura, menu-del-encabezado, archivar, difusiones-menu-celular; 1366 y 390 px) → 140 aprobadas, 22 fallas, 14 saltadas. Las mismas 22 fallan en `origin/desarrollo` sin este cambio (140 / 22 / 14).

## Criterios de la spec
- [x] «Ayuda» en cualquier pantalla con el nombre de la cuenta — 5 rutas.
- [x] Cuenta bloqueada: «Ayuda» en Suscripción.
- [x] La barra de escribir crece y el botón no la cruza.
- [x] «Conectar un canal» trae su enlace.
- [x] En prueba: aviso del grupo, sin enlace.
- [x] Pagada: enlace del grupo o «Tu grupo estará listo pronto».

## Revisión (nivel 2, tres revisores)
- Corregido: el botón tapaba la lista de respuestas rápidas y «Página siguiente» en Contactos.
- Corregido: huecos de las pruebas (número exigido, avisos en celular, enlace de grupo falso, plan Básico, vuelta desde el chat).
- Corregido en la segunda ronda: el botón tapaba las acciones de varios chats, el final de la lista y el pie de Nueva difusión; la prueba de avisos no podía fallar.
- Corregido en la ronda final: en tableta vertical el botón tapaba el último chat de la lista.
- Aceptado: mientras hay respuestas rápidas o chats elegidos, el botón se esconde también en computador.
- Aceptado: la barra de acciones de Contactos tapa el botón mientras hay contactos marcados; con la ficha superpuesta en tableta, el botón flota sobre ella.
- Para A7: decidir en el servidor quién recibe el enlace del grupo y validarlo al guardarlo.

## Rollback plan
`git revert` del merge. Sin migraciones ni cambios de datos.

## Capas no ejecutadas
- **SUSTITUIDA** — `pnpm test:e2e` completo (4825 casos): se cortó por duración. Corrieron la prueba nueva y 10 archivos vecinos. No detecta una regresión en las demás pantallas.

## Verdict: FAIL — la batería completa de pantallas no se ejecutó, y hay 42 pruebas que ya fallan en `desarrollo` (22 vecinas y 20 de difusiones). La spec sigue pendiente de aprobación.
