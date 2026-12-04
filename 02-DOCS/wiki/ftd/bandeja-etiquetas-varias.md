---
author: RedzyMaster
branch: feat/bandeja-etiquetas-varias
status: in-progress
---

# Bandeja: «Etiquetas» (antes «Listas») con varias a la vez

## Intent
La persona vio que el botón se llama «Listas» pero lo que filtra son etiquetas, que el símbolo de «Todas» repetía el de etiquetas, y quiere poder elegir varias etiquetas a la vez (por ejemplo «Interesado» y «Listo para comprar»), dejando «Todas» y «Favoritos» como opciones aparte.

## Scope
- El botón y su menú pasan a llamarse «Etiquetas». «Todas» lleva un icono propio (bandeja). «Favoritos» se queda como está.
- Las etiquetas se marcan varias a la vez; el menú sigue abierto mientras se marcan. Salen los chats que tengan **cualquiera** de las marcadas (decisión de la persona).
- «Todas» suelta todo; «Favoritos» suelta las etiquetas; marcar una etiqueta suelta «Favoritos».
- El filtro `tagId` (dirección `etiqueta=`) acepta ids separadas por coma, máximo 20. Una sola etiqueta se comporta igual que antes (las vistas guardadas y direcciones viejas siguen valiendo).
- Fuera: administrar etiquetas (crear, renombrar), «todas a la vez» (Y), contadores combinados.

## Checklist
- [x] Servidor filtra con `in` por varias etiquetas, con tope y limpieza (`inbox.service.etiquetas-varias.spec.ts`, 5 pruebas)
- [x] Menú de etiquetas con selección múltiple y nombres nuevos
- [x] Filtro en la dirección con coma y funciones de apoyo (`filtros-url.spec.ts`)
- [x] e2e `listas-etiquetas.spec.ts` con varias etiquetas, recarga, desmarcar, Favoritos y Todas
- [x] Revisión independiente: 1 fallo real corregido (guardar una vista con 4 o más etiquetas daba error: tope de 80 letras; ahora «etiqueta» admite 20 ids), 2 detalles corregidos (dos clics seguidos perdían el primero; «Favoritos» con una etiqueta escrita a mano), 1 prueba floja quitada
- [ ] PR con base `desarrollo`

## Evidence
- Backend: `vitest run src/modules/inbox` → 47 archivos, 462 pruebas pasan (incluidas las 5 nuevas, que antes de tocar el servidor fallaron por el motivo correcto). `tsc` limpio.
- Frontend: `tsc`, `eslint` y `next build` limpios. e2e en 1440: 50 pruebas (filtros, etiquetas, silenciar/favoritos, vistas guardadas) pasan; la de etiquetas y la de direcciones también pasan en 1366, 1024, 390 y 360.
- Vistas guardadas: `saved-views.service.spec.ts` con la prueba nueva (rojo con el código viejo, verde con el arreglo).
- Después de la revisión: e2e en 1440 y 390 (etiquetas, vistas guardadas, direcciones) 44 pasan; `vitest run src/modules/inbox` 462 pasan.
- Riesgo: `rsc risk` → tier 1 (un revisor).

## Next
PR abierto con base `desarrollo`; la persona lo fusiona y avisa. Después: actualizar `desarrollo` y borrar la rama.
