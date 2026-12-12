---
author: RedzyMaster
branch: fix/bandeja-barras-por-defecto
status: in-progress
---
# Bandeja: barras de fábrica y Modo Compacto

## Intent
Tras los cambios de la barra lateral, el Modo Compacto cerraba también la ficha y los filtros, y la Bandeja entraba con todo abierto. Se devuelve el orden esperado.

## Scope
- Modo Compacto: solo contrae o abre el menú lateral principal.
- De fábrica: Modo Compacto encendido (migración única para quien lo tenía apagado), ficha cerrada la primera vez y, si se abre, se recuerda; filtros con solo Atención y Etiquetas abiertos, y lo que la persona abra o cierre se recuerda.
- Fuera: el celular (otra tarea), cambios de servidor.

## Checklist
- [x] T1 El interruptor solo toca el menú lateral.
- [x] T2 Modo Compacto encendido de fábrica; el inicio de sesión ya no lo fuerza.
- [x] T3 Ficha cerrada la primera vez y recordada.
- [x] T4 Filtros: Atención y Etiquetas abiertos de fábrica y recordados.

## Evidence
- `tsc` y ESLint sin errores.
- e2e nuevo `barras-por-defecto.spec.ts` (3 pruebas) y `secciones-de-filtros` pasan en escritorio 1440.
- Regresión en 1366 y 360 px: ficha, filtros, etiquetas, etapas, notas, plazos, siguiente mensaje, reenviar. Se adaptaron las pruebas que daban por hecho el menú abierto o la ficha reiniciada, y la de etiquetas del sistema en celular (Etiquetas está en el ⋮ desde la PR 249).
- Siguen fallando 2 pruebas que ya fallaban antes (`ficha-y-menu` 63 y 169, a 1366 px).
- No probado: modo oscuro, teléfono real.

## Next
Abrir la PR hacia `desarrollo`.
