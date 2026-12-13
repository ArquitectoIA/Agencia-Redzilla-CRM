---
type: verification
title: Verification — c6-whatsapp-asistencia — 2026-12-13
description: Controles y criterios de C6, con lo que no se ejecutó.
tags: [sdd, verification]
timestamp: 2026-12-13T23:00:00Z
topic: sdd
slug: c6-whatsapp-asistencia
source_state: f96291c (dirty, antes del commit)
---

# Verification — c6-whatsapp-asistencia — 2026-12-13

## Controles
- backend `lint` → salida 0 (solo avisos) · `test` → 2758 aprobadas en 233 archivos · `build` → salida 0.
- frontend `lint` → 0 errores, 4 avisos · `tsc --noEmit` → sin errores · `build` → salida 0.
- El número de prueba aparece en `.next/static` después de compilar.
- `ayuda-whatsapp.spec.ts`, seis anchos → 87 aprobadas, 8 saltadas (casos de un solo ancho).
- Pruebas vecinas (10 archivos, 1366 y 390 px) → 140 aprobadas, 22 fallas, 14 saltadas. Las mismas 22 fallan en `origin/desarrollo` sin este cambio (140 / 22 / 14).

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
- Aceptado: la barra de acciones de Contactos tapa el botón mientras hay contactos marcados.
- Para A7: decidir en el servidor quién recibe el enlace del grupo y validarlo al guardarlo.

## Rollback plan
`git revert` del merge. Sin migraciones ni cambios de datos.

## Capas no ejecutadas
- **SUSTITUIDA** — `pnpm test:e2e` completo (4825 casos): se cortó por duración. Corrieron la prueba nueva y 10 archivos vecinos. No detecta una regresión en las demás pantallas.

## Verdict: FAIL — la batería completa de pantallas no se ejecutó, y 22 pruebas vecinas ya fallan en `desarrollo`. La spec sigue pendiente de aprobación.
