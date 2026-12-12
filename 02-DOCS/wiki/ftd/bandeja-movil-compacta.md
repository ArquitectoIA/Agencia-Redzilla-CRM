---
author: RedzyMaster
branch: feat/bandeja-movil-compacta
status: in-progress
---
# Bandeja en el celular: encabezado y pie del chat como WhatsApp

## Intent
La persona probó en el teléfono y pidió, solo para la vista de celular (pantallas de menos de 640 px) y la app: sacar «Archivar» y «Etiquetas» de la barra y ordenarlas en el menú ⋮; dejar en el encabezado solo nombre y teléfono (el ID y el usuario pasan a la ficha, siempre visibles); juntar «Ventana» y «Programar siguiente mensaje» en una sola franja; y dejar el pie del chat limpio, con una sola fila como la de WhatsApp.

## Scope
Dentro: menú ⋮ del chat (orden y color), encabezado del chat, franja de ventana y siguiente mensaje, ficha lateral (identificadores), caja de respuesta. Fuera: escritorio y tableta (≥ 640 px no cambian), la lista de chats, grabar voz.

## Checklist
- [x] T1 Menú ⋮: silenciar, fijar, no leído; luego etiquetas, favoritos y archivar (en el color de la marca); al final los tres rojos. Fuera de la barra: Etiquetas y Archivar.
- [x] T2 Encabezado: nombre y teléfono. En la ficha: teléfono, ID y usuario en pastillas, siempre a la vista.
- [x] T3 Franja: ventana a la izquierda y «Programar mensaje» a la derecha en el mismo renglón; la insignia «IA atendiendo» sobra (la dice el interruptor).
- [x] T4 Pie del chat: una fila (emoji, caja, clip, nota, micrófono/enviar). Biblioteca y respuestas rápidas dentro del clip. Plantillas, sugerir con IA y ocultar notas pasan al menú ⋮. Sin pestañas ni texto de «Enter para enviar».
- [x] T5 Pruebas hechas; PR hacia `desarrollo`.

## Evidence
- `tsc` y ESLint sin errores. Capturas reales a 360 px: menú ⋮ ordenado con Archivar en el color de la marca, pie del chat en una fila, clip con biblioteca y respuestas rápidas.
- e2e a 360 px sobre base nueva: encabezado, menú, siguiente mensaje, composición, borrador, biblioteca, clip, stickers, ubicación, ficha, notas, IA y densidad pasan. Las pruebas que buscaban pestañas, botones sueltos o el orden viejo se adaptaron con ayudantes (`modoNota`, `modoMensaje`, `abrirRapidas`, `abrirBiblioteca`) y se añadieron pruebas del menú ⋮ y del encabezado en celular.
- Un hallazgo real de las pruebas: sin poder responder o con la ventana cerrada no había cómo pasar a nota en el celular; se añadió el botón de nota en esos avisos.
- Fallas que no son de este cambio: `soltar-archivos` «ventana cerrada» (busca a un contacto «Jorge Ramírez» que no está en los datos; falla también en escritorio) y `nota-de-voz`, que en una base con un borrador viejo muestra «Enviar» en lugar del micrófono; con base nueva no se repitió al final por falta de tiempo, pasó en la tanda de base nueva junto a las demás.
- Escritorio (≥ 640 px) comprobado en las pruebas de encabezado, menú, composición, borrador y fila; la tanda amplia de escritorio de plantillas no se pudo usar porque la base se contaminó.
- No probado: teléfono real, modo oscuro.

## Next
Pruebas, revisor, PR con base `desarrollo`.
