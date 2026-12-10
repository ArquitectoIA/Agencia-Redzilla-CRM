---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: al asignarme a mí, mi nombre sale en el botón

Estado: en curso · Rama: `fix/bandeja-asignarme-yo` · Base del PR: `desarrollo` · Carril: FTD

## Qué pasó
Al asignarme un chat el botón del encabezado seguía diciendo «Asignar»; con los demás asesores sí salía el nombre. El servidor asignaba bien: el nombre se buscaba en la lista del equipo y, si yo no aparezco ahí, no se encontraba.

## Qué se hizo
- Si el chat es mío, el nombre sale de mi sesión (no depende de la lista del equipo).
- Si el chat tiene asesor pero no se conoce su nombre (equipo sin cargar o ya fuera de la lista), el botón dice «Asignada» y no «Asignar».
- Prueba nueva: con el equipo vacío, «Quedármela yo» deja «Asignada a <mi nombre>»; sin el arreglo falla.

## Checklist
- [x] tsc y lint limpios
- [x] 5 anchos (encabezado-asesores y menu-del-encabezado)
- [x] Mutante (quitar el arreglo) detectado
- [ ] PR con base `desarrollo`

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
