---
author: claude
branch: feat/bandeja-filtro-etapas
status: done
---

# Filtro de etapas de los embudos en la columna de filtros de la bandeja

## Intención

El filtro de «Embudos» (PR 198) filtra por embudo, pero la persona necesita filtrar también por las etapas de dentro de los embudos, con varias marcadas a la vez, y que se vea bonito como las etiquetas.

## Decisiones de la persona (2026-12-10)

- Etapas con selección múltiple, con el mismo estilo de las etiquetas (punto de color, nombre, fila marcada en rojo de marca).
- Trabajo en rama nueva (desarrollo cerrado).

## Cómo funciona

- Sección «Etapas» justo después de «Embudos». Las etapas van en el orden del embudo, agrupadas bajo el nombre de su embudo (con un solo embudo no se repite el nombre).
- Pasa el chat de quien tenga una oportunidad en cualquiera de las etapas marcadas, de uno o de varios embudos. Se cruza con embudos, canales, asesores y etiquetas.
- Se guarda en la dirección como `etapa=a,b`; el servidor lo recibe como `stageId` (una o varias ids separadas por coma, máximo 20).
- Sin embudos con etapas, la sección no sale. «Quitar» limpia solo esta sección; «Todas» y «Limpiar filtros» también la sueltan.
- Embudo y etapa se evalúan cada uno por su lado: marcar el embudo A y una etapa del embudo B deja pasar a quien esté en A y también tenga una oportunidad en esa etapa de B.

## Alcance

- Dentro: `inbox.controller.ts` y `inbox.service.ts` (parámetro `stageId`), `types.ts`, `lib/filters.ts`, `secciones-de-filtros.tsx` (`SeccionDeEtapas`), `panel-de-filtros.tsx`, `conversation-list.tsx`.
- Fuera: contadores de chats por etapa, y que marcar un embudo muestre solo sus etapas.

## Checklist

- [x] El servidor acepta una o varias etapas, con tope, sin comas de sobra, y las cruza con embudo, canal, asesor y etiqueta. Prueba: `inbox.service.etapas-varias.spec.ts` (6 pruebas).
- [x] La sección «Etapas» sale después de «Embudos», con las etapas en orden bajo su embudo. Prueba: `filtro-de-etapas.spec.ts`.
- [x] Marcar varias suma (también de embudos distintos), desmarcar resta, «Quitar» limpia solo esta sección, «Todas» suelta todo, marcar seguido no pierde ninguna, un enlace las deja marcadas, sin embudos no sale. Prueba: `filtro-de-etapas.spec.ts`.
- [x] No se rompe lo que había. Prueba: `filtro-de-embudos`, `secciones-de-filtros`, `filtros-url`, `filtros`, `panel-de-filtros`, `filtros-canales-asesores`, `filtros-ordenados`, `listas-etiquetas`.
- [x] Controles: Vitest, `tsc`, lint.

## Evidencia

- Servidor: módulo `inbox`, 72 archivos y 852 pruebas pasan; oxlint sin avisos en lo tocado.
- Pantalla: `filtro-de-etapas`, `filtro-de-embudos`, `secciones-de-filtros` y `filtros-url` en los 5 tamaños: 160 pasan. Regresión de 5 archivos de filtros en 1440 y 390: 82 pasan, 16 se saltan por tamaño, 0 fallan. `tsc` y eslint del frontend sin errores.
- Capturas a 1440 px y 390 px: etapas con su punto de color bajo el nombre de cada embudo, las marcadas en rojo de marca, igual que las etiquetas.
- Los embudos de las pruebas de pantalla se simulan; el filtro del servidor se comprueba sobre la consulta que arma, no contra datos reales.
