---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: filtros ordenados y sobrios, «Todas» primero

Estado: en curso · Rama: `feat/bandeja-filtros-ordenados` · Base del PR: `desarrollo` · Carril: FTD

## Intención
Pedido de la persona responsable al ver la columna de filtros: hay mucho ruido. Quitar el título «Filtros», poner «Todas» de primero, ordenar bien la jerarquía (Atención y Reparto se quedan), revisar los números, dar un hover claro y resaltar el filtro activo sin hacer ruido, y bajar el ruido de los íconos. Al entrar a la Bandeja debe verse «Todas» y un chat ya abierto (el último).

## Decisiones (de la persona responsable)
- Rama nueva desde `desarrollo`.
- Íconos: línea fina de un solo color (gris; color de marca solo en el activo). No se usan íconos propios de Redzilla por ahora.

## Qué se hizo
- Se quitó el título «Filtros» de la columna.
- «Todas» va primera y sola, arriba; debajo, Atención y Reparto (sin «Todas» dentro).
- Íconos de línea fina en gris, sin recuadros de colores; el activo, en el color de la marca con tinte suave y una barrita a la izquierda; el hover, un gris suave.
- Los números: texto sencillo a la derecha (rojo en «Vencidas»), sin bolitas. La burbuja de «Archivadas» y la pastilla negra de la lista activa (en el desplegable) pasan a estilos suaves.
- Vista inicial: «Todas» para el equipo; el asesor sigue en «Asignadas a mí» (no tiene «Todas»).
- Al entrar a «/bandeja» limpio (sin nada más en la dirección) en pantalla grande (desde 768 px) se abre el chat de arriba, una sola vez por visita. Con una búsqueda, una vista, Archivadas o Bloqueados en el enlace no se abre nada: la lista se eligió a propósito. En el celular la lista sigue siendo la pantalla. Efecto a saber: abrir un chat lo marca como leído.

## Alcance
`panel-de-filtros.tsx`, `conversation-list.tsx`, `use-filtros-bandeja.ts`, `lib/filters.ts` y las pruebas de filtros. Fuera: el desplegable de etiquetas (otra persona trabaja ahí), el menú de la app.

## A saber
- Abrir un chat lo marca como leído: entrar a la Bandeja deja leído el chat de arriba si estaba sin leer.
- La dirección ya no escribe `vista=todas` (es la de por defecto).

## Checklist
- [x] tsc y lint limpios
- [x] Pruebas nuevas `filtros-ordenados.spec.ts`; adaptadas `filtros`, `panel-de-filtros`, `humo`, `busqueda-mensajes`
- [x] Capturas reales (normal, hover, activo)
- [x] Suite completa en 1440 (en dos mitades; la sesión de prueba caduca en tandas de más de 2 h y los chats de demo envejecen: se refrescan con refrescar-demo) y filtros/humo/búsqueda/audios en 1366, 1024, 390 y 360: pasan
- [x] Mutantes (vista por defecto, guarda de la dirección, «Todas» fuera de Atención/Reparto): las pruebas los detectan. Revisión independiente: ver PR
- [ ] PR con base `desarrollo`

## Aparte (no es de este PR)
- El campo de búsqueda cambió de texto en `desarrollo` y las pruebas de `humo`, `filtros` y `busqueda-mensajes` seguían buscando el viejo: se actualizaron aquí porque sin eso no se podía comprobar.
- `archivar.spec.ts` (3 pruebas) busca el botón «Volver a la bandeja», que la columna fija ya no tiene en pantallas anchas.

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
