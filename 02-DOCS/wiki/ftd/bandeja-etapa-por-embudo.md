---
author: claude
branch: feat/bandeja-etapa-por-embudo
status: ready-for-review
---

# Etapa del pipeline por embudo en la ficha de la bandeja

## Intención

La ficha de la bandeja mostraba una sola oportunidad con un desplegable de etapas («Oportunidad y notas»). La cuenta tiene un módulo de embudos con varios embudos, y una persona puede estar en más de uno. La ficha debe mostrar, por cada embudo en el que está la persona, sus etapas en vertical (hechas, actual y pendientes).

## Decisiones de la persona (2026-12-09)

- La tarjeta «Oportunidad y notas» desaparece y se reemplaza por «Etapa del pipeline».
- Las notas pasan a un bloque «Notas» propio (con la precalificación, si la hay).
- Un bloque por embudo, uno bajo otro, con un botón para añadir a la persona a otro embudo.
- Cada embudo conserva su valor, el puntaje y los botones Ganado y Perdido.

## Alcance

- Dentro: ficha (`contact-sidebar.tsx`, `etapas-del-embudo.tsx`, `lib/etapas-por-embudo.ts`); el servidor acepta `pipelineId` al crear una oportunidad.
- Fuera: el tablero de embudos, crear o editar embudos, mover varias oportunidades a la vez.

## Checklist (cómo se prueba cada punto)

- [x] Crear en el embudo elegido, rechazar embudo ajeno o inexistente, etapa de otro embudo y duplicado abierto. Prueba: `pipeline.service.embudo-elegido.spec.ts`.
- [x] Etapas en vertical con la actual marcada; ya no existe «Oportunidad y notas». Prueba: `etapas-por-embudo.spec.ts`.
- [x] Dos embudos, un bloque cada uno. Prueba: `etapas-por-embudo.spec.ts`.
- [x] Pulsar etapa mueve la oportunidad de ese embudo; las de cierre piden datos. Prueba: `etapas-por-embudo.spec.ts`.
- [x] «Añadir a otro embudo» crea en el elegido y solo ofrece donde no está abierta. Prueba: `etapas-por-embudo.spec.ts`.
- [x] Solo lectura: se ve, no se toca. Prueba: `etapas-por-embudo.spec.ts` (rol observador).
- [x] El orden de la ficha sigue bien. Prueba: `ficha-orden.spec.ts` actualizado.
- [x] Controles: Vitest, `tsc`, lint.

## Evidencia

- Servidor: la spec nueva falló 4 de 7 antes del arreglo; después pasa. Vitest completo: 2113 pruebas, una intermitente de web-push que pasa sola (no tiene que ver).
- Servidor con la base real (API 4300, base propia `redzy_e2e_embudos`): embudo inexistente 400, etapa ajena 400, crear en el embudo elegido 201 con el embudo correcto, duplicado 409. La demo solo trae un embudo: el segundo se cubre con simulación.
- Panel: `etapas-por-embudo.spec.ts`, 7 pruebas en 5 anchos de pantalla = 35 pasan (la de «Añadir» falló una vez por mi simulación al cerrar la página; arreglada).
- Regresión de la ficha: `ficha-orden`, `notas-y-registro`, `ficha-y-menu`, `errores-ficha`, `burbujas-y-notas`: 67 pasan, 15 omitidas por ancho (ya lo estaban), 0 fallan.
- `tsc` del frontend limpio; `eslint` sin errores. `tsc` del backend: errores que ya había en specs de difusiones, ninguno en archivos de este cambio.
- Captura revisada a mano con dos embudos.

## Siguiente

PR a `desarrollo`; la persona fusiona. Después, mirar el panel con una persona real que esté en dos embudos.

## Sin confirmar

Con muchas etapas la lista vertical alarga el panel; si molesta, se puede plegar. No se probó con una persona real en dos embudos, solo con embudos simulados en el navegador y la creación contra la base de prueba. El puntaje es de la persona y se repite bajo cada embudo.
