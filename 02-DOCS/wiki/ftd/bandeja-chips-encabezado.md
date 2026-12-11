---
branch: fix/bandeja-chips-encabezado
status: done
---

# Encabezado del chat: la pastilla del usuario ya no se corta a medias

## Intent
En el encabezado del chat, con teléfono, ID y @usuario, la última pastilla (`@e…`) quedaba recortada de golpe en el borde, sin aviso. Se ve roto.

## Scope
`datos-del-cliente.tsx`: la pastilla del usuario puede encogerse y su texto se acorta con «…»; el icono de copiar no se aplasta. El teléfono y el ID no cambian. En pantallas angostas (donde teléfono e ID ya llenan la fila) sigue el deslizamiento lateral de antes. Fuera: rediseñar la fila de botones.

## Checklist
- [x] La pastilla del usuario termina dentro de la fila en 1440 y 1366 — Evidence: nueva prueba e2e «con un usuario muy largo…» pasa; sin el arreglo falla en ambos anchos.
- [x] Resto del encabezado sin cambios — Evidence: 71 pruebas de encabezado, menú y asesores pasan en 1440, 1024 y 390.
- [x] Tipos limpios — Evidence: `tsc --noEmit` sin errores.

## Next
PR a `desarrollo`.
