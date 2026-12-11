---
author: RedzyMaster
branch: feat/bandeja-celular-limpio
status: in-progress
---
# Bandeja en el celular: más limpia, como WhatsApp

## Intent
La persona probó la app en un teléfono real y mandó 11 capturas con lo que se ve apretado o recargado. Pidió acercar la experiencia a WhatsApp.

## Scope
Dentro: etiquetas del sistema en el chat, encabezado (usuarios), franja de programar, pie del chat, filtros rápidos, biblioteca de archivos, emojis y stickers. Fuera: modo oscuro, escritorio (salvo no romperlo), el flujo de grabar voz.

## Checklist
- [x] T1 Etiquetas del sistema con icono de chispa en la ventana «Etiquetas» del chat (como en «Administrar etiquetas», imagen 2). Supuesto: «cambiaron» se refiere a que ahí salían con puntos de color.
- [x] T2 Encabezado: el usuario (@…) ya no se encoge a nada en el celular; la fila de datos se desliza de lado.
- [x] T3 Franjas de «siguiente acción», «programa el siguiente mensaje» y «mensaje programado»: se parten en dos filas en el celular y dejan sitio a la pestaña roja. El aviso de «ventana cerrada» de arriba se oculta en el celular (el pie y la insignia ya lo dicen).
- [x] T4 Pie del chat: caja de texto en una fila propia (antes el texto se partía en 4 líneas), herramientas debajo, aviso de 24 h en una frase, «Nota interna» pasa a «Nota».
- [x] T5 Filtros rápidos (Todas, Sin leer, Sin responder, Favoritos) como pastillas arriba de la lista, además del desplegable.
- [x] T6 Biblioteca de archivos: en el celular dice «Toca para elegir archivos» (sin «arrastra»).
- [x] T7 Emojis y stickers: en el celular se abren debajo de la caja de texto, como WhatsApp (el chat se encoge, la caja sigue a la vista); la ayuda de WebP va plegada. Arregla también un aviso de React por emojis repetidos.
- [x] T8 Pruebas hechas; falta revisor y PR hacia `desarrollo`.

## Evidence
- `tsc` y ESLint: sin errores (1 aviso viejo de `<img>`).
- Capturas reales a 360 px antes y después: lista con pastillas, chat con franjas limpias, pie del chat en dos filas, ventana de etiquetas con chispas, emojis y stickers debajo de la caja de texto.
- e2e a 360 y 1366 px (stickers, compositor, siguiente-mensaje, etiquetas, filtros, biblioteca, encabezado, menú, borrador, adjuntos): 221 pasan, 39 fallan en la primera corrida. Repetidas solas a 360, stickers y siguiente-mensaje pasan (25 de 25 tras ajustar la prueba de «ventana cerrada», que esperaba la franja larga que ahora se oculta en el celular).
- Siguen fallando sin que este cambio las toque: 3 de «El tono al llegar un mensaje» (`silenciar-favoritos` 267, 281, 303) y `compositor:25` a 360, que recibe un borrador viejo guardado en la base de prueba («👍👍Hola Carlos»). No las comprobé en `desarrollo` limpio.
- La primera corrida arrastró datos entre pruebas (muchas fallas de «no encuentra el chat» que desaparecen al repetir).
- Tras el revisor (sin bloqueantes): «Todas» solo si la persona puede verla (el asesor ve «Mis chats»), «Favoritos» reinicia la vista, Escape cierra el panel de emojis del celular y la ayuda de stickers no se pliega con teclado en escritorio. Solo se comprobó con `tsc` y ESLint, sin repetir los e2e.
- No probado: teléfono real, modo oscuro, el panel con el teclado del teléfono abierto.

## Next
Pruebas, revisor, PR con base `desarrollo`.
