---
author: RedzyMaster
branch: fix/pruebas-compositor
status: done
merged: 2026-12-04
pr: #81
---
# Pruebas del compositor al día

## Intent
Tres pruebas de `frontend/e2e/compositor.spec.ts` fallan en `desarrollo` (commit 1090735) porque otros PR añadieron un botón «Guardar nota» y un menú nativo «Nuevo · 5%». La app funciona; las pruebas buscan de forma demasiado amplia.

## Scope
- Dentro: afinar los selectores de esas 3 pruebas (`Guardar` exacto; opción de emoji, no cualquier opción).
- Fuera: cambiar la app, las otras pruebas, los fallos de ficha/historial (pasan solos; solo fallan con carga).

## Checklist
- [x] Prueba «sin resultados…» pasa (prueba: corre sola en verde)
- [x] Pruebas «crea, edita y borra…» y «atajo repetido…» pasan (prueba: corren en verde)
- [x] Todo `compositor.spec.ts` en verde y tsc/eslint limpios

## Evidence
- Antes: 3 fallos en la corrida de verify sobre 1090735 (202 pasan en 1440).
- Después: `compositor.spec.ts` 8/8 en 1440; `tsc --noEmit` limpio.
- Los 5 anchos: 36 pasan, 4 fallan en una prueba que no toqué (`categorías`); las 4 pasan al correrlas solas (1366, 1024, 390, 360): fallo por carga, no del arreglo.
- No ejecutado: build de producción, `test:e2e` del backend, resto de la batería en los otros anchos.

## Next
Fusionado en desarrollo el 2026-12-04 (dbfea01).
