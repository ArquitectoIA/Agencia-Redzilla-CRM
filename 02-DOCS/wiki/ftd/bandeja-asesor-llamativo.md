---
author: RedzyMaster
branch: feat/embudo-sin-ultimo-mensaje
status: done
merged: 2026-12-10
pr: #221
---

# Bandeja: el asesor asignado, a la vista

Estado: en curso · Rama: `feat/bandeja-asesor-llamativo` · Base del PR: `desarrollo` · Carril: FTD

## Intención
Pedido de la persona responsable al ver el botón del asesor en el encabezado («Laura»): que se vea más llamativo, y lo mismo donde salen los asesores. Además, revisar que quede bonito y funcione.

## Qué se hizo
- Encabezado: el botón del asesor es una pastilla azul con borde de 2 px y la foto más grande. Sin asesor, borde discontinuo ámbar que pide que alguien lo tome. Si el chat es mío, el texto dice «Tú» (a partir de 1536 px; antes solo la foto).
- Fila de la lista: pastilla con foto y primer nombre (`chip-de-asesor.tsx`); si el chat es mío, «Tú» en azul sólido, para ver mis chats de un vistazo. Con asesor sin nombre conocido dice «Asignada».
- Revisión: en la lista el nombre se buscaba igual que se buscaba en el encabezado (arreglado en el PR #172), así que mis propios chats podían salir sin nombre. Ahora mi nombre sale de mi sesión.
- Las iniciales del avatar son decorativas para lectores de pantalla.

## Alcance
- `components/chip-de-asesor.tsx` (nuevo), `conversation-item.tsx`, `conversation-list.tsx`, `selector-de-asesor.tsx`.
- Fuera: el desplegable ya rediseñado en el PR #170; filtros; la página de tareas.

## Checklist
- [x] tsc y lint limpios
- [x] Pruebas nuevas `asesor-llamativo.spec.ts` (fila con pastilla; botón discontinuo/sólido; «Tú» aunque no aparezca en el equipo)
- [x] Capturas reales de los tres estados
- [x] 5 anchos (escritorio 1440/1366/1024, móvil 390/360), en serie
- [x] Mutantes: sin «Tú», borde no discontinuo y nombre solo del equipo; la prueba falla las tres veces
- [x] Revisión independiente: sin bloqueantes; se aplicó el `trim()` del nombre
- [x] PR con base `desarrollo`

## Notas
- `ficha-y-menu.spec.ts` (161, 207, 217) ya falla en `desarrollo` sin este cambio (nombre cortado con la ficha abierta y menú lateral contraído). Fuera de alcance.
- Pendiente de mirar a ojo: contraste del texto azul en modo oscuro.
- `nota-cambio-asesor.spec.ts`: ahora mira la última tarjeta y no el total, porque la base de pruebas acumula tarjetas.

## Next
Fusionado en desarrollo el 2026-12-10 (1f4f212).
