---
author: RedzyMaster
branch: fix/bandeja-revision-responsive
status: in-progress
---
# Revisión de la Bandeja en celular y tableta

## Intent
La persona pidió revisar de verdad cómo se ve y funciona la Bandeja en versión celular («como aplicación») y arreglar lo que haga falta de UX, UI y gráfica.

## Qué se revisó
Lista, chat, ficha, panel de filtros, modo «Elegir», menú del chat y menú de un mensaje a 360, 390, 768 y 1024 px, con capturas reales y medición de desborde, zonas de toque y letra chica. App instalable: `manifest.webmanifest` (modo `standalone`, iconos 192/512, color), `sw.js` (solo avisos push, sin caché), `theme-color`, barra inferior con margen seguro. Se mantiene sin cambios.

## Hallazgos y arreglos
- [x] Tableta vertical (768 px): lista + chat no cabían; el nombre quedaba en «M…», el teléfono cortado y los botones «Ocultar notas» y «Sugerir» salían de la pantalla. Ahora, con un chat abierto, se ve una sola columna (lista y chat lado a lado desde 1024 px, como antes). La flecha «Volver» se ve hasta 1023 px.
- [x] Celular (360 px): el nombre del contacto quedaba en «Ma…». Sin foto en el encabezado el nombre gana ancho (el botón «Etiquetas» se queda).
- [x] Modo «Elegir» en celular: las acciones ocupaban 4 filas y dejaban 2 chats visibles. Ahora van en una sola fila que se desliza.
- [x] Zonas de toque: el botón del bot en la fila (24 px) y el ⌄ de cada mensaje (24 px) responden en 40 px sin cambiar lo que se ve.
- [x] Letra: iniciales de avatares chicos de 6 px a 9 px; contadores de 10 px a 11 px.

## Checklist de pruebas
- [x] `tsc` y ESLint sin errores.
- [x] e2e relacionados (ver Evidence).
- [ ] Revisor tier 1 y PR hacia `desarrollo`.

## Evidence
- `tsc` y ESLint: sin errores (queda 1 aviso viejo de `<img>` en `contact-sidebar.tsx`).
- e2e de Bandeja a 1024, 1366 y 360 px: en una base de prueba ya ensuciada por corridas anteriores fallaron 52; con una base nueva y vuelta a correr 360 y 1366, 130 pasan y 17 fallan. De esas 17, 12 (`reenviar`, `etiquetas`, `menu-del-encabezado`) eran por mi cambio de ocultar «Etiquetas» (revertido) o por arrastre de datos: al repetirlas solas a 360 pasan 26 de 27.
- Siguen fallando y no los toca este cambio: `fila-lista:26` (espera «IA:» y la base tiene un borrador) y 4 de `ficha-y-menu` a 1366 px (miden el ancho del menú lateral y la flecha con la barra de desplazamiento de 15 px). No las comprobé en `desarrollo` limpio.
- Capturas reales a 360, 768 y 1024 px antes y después: a 768 ahora se ve el chat completo.
- Tras el revisor se subió a 1024 px la apertura automática del primer chat y la selección de texto de la fila; solo se comprobó con `tsc` y ESLint, sin repetir los e2e.
- No probado: teléfono real, instalación como app, modo oscuro.

## No cambiado a propósito
- La barra azul «Siguiente acción» ocupa 3 líneas a 360 px: legible, se deja.
- Las zonas de toque de 18–22 px dentro de la ficha (enlaces de texto) y la pestaña de la ficha quedan como están.
- No se probó en un teléfono real ni la instalación como app: solo en navegador de escritorio con el tamaño de pantalla cambiado.

## Next
Pruebas, revisor, PR con base `desarrollo`.
