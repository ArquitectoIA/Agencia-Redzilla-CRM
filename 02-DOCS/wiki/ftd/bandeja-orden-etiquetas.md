---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: orden de Etiquetas, Etapas y Etiquetas del sistema

Lane: FTD (cambio de un solo lugar). Rama: `feat/bandeja-orden-etiquetas` (sale de `desarrollo`; base del PR: `desarrollo`).

## Intención
La persona responsable pidió que en la columna de filtros vayan primero **Etiquetas**, luego **Etapas** y al final **Etiquetas del sistema**. Antes las del sistema iban arriba.

## Qué cambia
- Orden de la columna: Todas · Canales · Asesores · Atención · Reparto · **Etiquetas · Etapas · Etiquetas del sistema** · Otros.
- Es el mismo componente en la columna fija y en el desplegable «Filtrando por», así que cambia en los dos.

## Alcance
`panel-de-filtros.tsx` (el orden) y la prueba de orden en `panel-de-filtros.spec.ts`.

## Checklist
- [x] tsc limpio
- [x] Prueba de orden con las nueve secciones
- [x] 101 pruebas de filtros pasan en 1440, 1024 y 390 px
- [ ] PR con base `desarrollo`

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
