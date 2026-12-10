---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: los números de «Atención» en rojo

Lane: FTD (cambio de un solo lugar). Rama: `feat/bandeja-atencion-en-rojo` (sale de `desarrollo`; base del PR: `desarrollo`).

## Intención
La persona responsable pidió que las cuatro filas de «Atención» (Sin responder, No leídas, Requiere asesor y Vencidas) lleven su número en círculo rojo, como ya lo hacía «Vencidas». Antes solo «Vencidas» era roja.

## Qué cambia
- El número de las vistas de «Atención» va en círculo rojo con la cifra en blanco. Las de «Reparto», las etiquetas y «Otros» siguen en círculo negro.
- La fila activa conserva el color de la marca.

## Alcance
`panel-de-filtros.tsx` (una lista de las vistas de Atención) y una prueba nueva en `secciones-de-filtros.spec.ts`.

## A saber
- «Requiere asesor» solo muestra círculo cuando hay chats que lo necesitan (con cero no se pinta nada).

## Checklist
- [x] tsc limpio
- [x] Prueba: Atención en rojo, Reparto en negro
- [x] 74 pruebas de filtros pasan en 1440, 1024 y 390 px
- [ ] PR con base `desarrollo`

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
