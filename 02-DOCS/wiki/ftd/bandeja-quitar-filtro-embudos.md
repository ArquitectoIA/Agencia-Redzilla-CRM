---
author: claude
branch: feat/bandeja-quitar-filtro-embudos
status: done
---

# Quitar el filtro de «Embudos» y dejar solo «Etapas»

## Intención

La persona vio el filtro de «Embudos» (PR 198) junto al de «Etapas» (PR 200) y decidió que el de embudos sobra: las etapas ya salen agrupadas bajo el nombre de su embudo y bastan para filtrar.

## Decisiones de la persona (2026-12-10)

- Se quita la sección «Embudos» del filtro; se queda «Etapas», que ya estaba hecha.
- Trabajo en rama nueva (desarrollo cerrado).

## Qué cambia

- La columna de filtros y el desplegable ya no tienen «Embudos». «Etapas» queda justo después de «Etiquetas».
- Se quita también lo que solo servía a ese filtro: el parámetro `embudo` de la dirección y `pipelineId` del servidor. Un enlace viejo con `embudo=...` ya no filtra nada (se ignora), para no dejar un filtro invisible que la persona no pueda quitar.
- «Etapas» no cambia: sigue filtrando por una o varias etapas de uno o varios embudos.

## Alcance

- Dentro: `inbox.controller.ts` y `inbox.service.ts` (sin `pipelineId`), `types.ts`, `lib/filters.ts`, `secciones-de-filtros.tsx` (sin `SeccionDeEmbudos`), `panel-de-filtros.tsx`, `conversation-list.tsx`; pruebas de embudos eliminadas y la de etapas ajustada.
- Fuera: tocar el filtro de etapas, o el tablero de embudos.

## Checklist

- [x] La sección «Embudos» ya no sale y «Etapas» queda después de «Etiquetas». Prueba: `filtro-de-etapas.spec.ts`.
- [x] «Etapas» sigue igual: varias a la vez, agrupadas por embudo, «Quitar», «Todas», enlace con etapas. Prueba: `filtro-de-etapas.spec.ts`.
- [x] Etapas se cruza con asesores. Prueba: `filtro-de-etapas.spec.ts`; servidor: `inbox.service.etapas-varias.spec.ts`.
- [x] No se rompe lo que había. Prueba: `secciones-de-filtros`, `filtros-url`, `etapas-por-embudo`, `filtros`, `panel-de-filtros`, `filtros-canales-asesores`, `filtros-ordenados`, `listas-etiquetas`.
- [x] Controles: Vitest, `tsc`, lint, compilación del servidor.

## Evidencia

- Servidor: módulo `inbox`, 71 archivos y 846 pruebas pasan; compila.
- Pantalla: `filtro-de-etapas`, `secciones-de-filtros`, `filtros-url` y `etapas-por-embudo` en los 5 tamaños: 165 pasan. Regresión de 5 archivos de filtros en 1440 y 390: 82 pasan, 16 se saltan por tamaño, 0 fallan. `tsc` y eslint del frontend sin errores.
- Captura a 1440 px: «Etiquetas», luego «Etapas» con sus embudos como subtítulos, sin «Embudos».
- Los embudos de las pruebas de pantalla se simulan.
