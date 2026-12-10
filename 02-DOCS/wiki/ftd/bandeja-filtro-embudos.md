---
author: claude
branch: feat/bandeja-filtro-embudos
status: done
---

# Filtro de embudos en la columna de filtros de la bandeja

## Intención

La columna de filtros de la bandeja ya filtra por canales y números, asesores y etiquetas, con varios marcados a la vez. La persona pidió un grupo más, «Embudos», igual que los otros, y puesto después de «Etiquetas».

## Decisiones de la persona (2026-12-10)

- Sección «Embudos» con varios marcados a la vez, justo después de «Etiquetas».
- Trabajo en rama nueva (desarrollo cerrado).

## Cómo funciona

- Dentro del grupo pasa el chat de quien tenga una oportunidad en cualquiera de los embudos marcados (un cliente puede estar en varios). Entre grupos se cruzan.
- Se guarda en la dirección como `embudo=a,b`; el servidor lo recibe como `pipelineId` (una o varias ids separadas por coma, máximo 20, como canales y asesores).
- Cada fila lleva el icono de su número (o un embudo si es un embudo antiguo sin número) y el nombre. Sin embudos creados, la sección no sale.
- «Todas» y «Limpiar filtros» también sueltan los embudos; «Quitar» de la sección solo limpia esa.

## Alcance

- Dentro: `inbox.controller.ts` y `inbox.service.ts` (parámetro `pipelineId`), `types.ts`, `lib/filters.ts`, `secciones-de-filtros.tsx` (`SeccionDeEmbudos`), `panel-de-filtros.tsx`, `conversation-list.tsx`.
- Fuera: contadores de chats por embudo en cada fila, y el nombre del embudo en el chip de «Filtrando por».

## Checklist

- [x] El servidor acepta uno o varios embudos, con tope, sin comas de sobra, y los cruza con canal, asesor y etiqueta. Prueba: `inbox.service.embudos-varios.spec.ts` (6 pruebas).
- [x] La sección «Embudos» sale después de «Etiquetas», con una fila por embudo. Prueba: `filtro-de-embudos.spec.ts`.
- [x] Marcar varios suma, desmarcar resta, «Quitar» limpia solo esta sección, «Todas» suelta todo, un enlace con embudos los deja marcados, sin embudos no sale. Prueba: `filtro-de-embudos.spec.ts`.
- [x] No se rompe lo que había. Prueba: `secciones-de-filtros`, `filtros-url`, `filtros`, `panel-de-filtros`, `filtros-canales-asesores`, `filtros-ordenados`, `listas-etiquetas`.
- [x] Controles: Vitest, `tsc`, lint.

## Evidencia

- Servidor: `src/modules/inbox` 71 archivos, 846 pruebas pasan; oxlint sin errores nuevos. `tsc` del servidor solo muestra errores que ya existían en `broadcasts/*.spec.ts`.
- Pantalla: `filtro-de-embudos.spec.ts`, `secciones-de-filtros.spec.ts` y `filtros-url.spec.ts` en los 5 tamaños: 115 pasan. Regresión en 1440 y 390 (6 archivos de filtros): 94 pasan, 16 se saltan por tamaño, 0 fallan. `tsc` y eslint del frontend sin errores.
- Capturas a 1440 px y 390 px: la sección se ve bajo «Etiquetas», con las filas marcadas en rojo de marca, igual que las otras secciones.
- Los embudos de las pruebas de pantalla se simulan; el filtro del servidor se comprueba sobre la consulta que arma (no contra datos reales).
