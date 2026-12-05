---
author: RedzyMaster
branch: fix/bandeja-archivo-tras-ticks
status: in-progress
---

# Bandeja: el audio, la imagen y el documento ya no desaparecen cuando llegan los ticks de WhatsApp

## Intent
En el servidor en línea, un audio enviado desde el CRM llegaba bien a WhatsApp pero en el chat salía «Audio · todavía no se muestra aquí, se ve en WhatsApp»; lo mismo pasaba con las imágenes. Causa: cuando WhatsApp avisa que un mensaje fue entregado o leído, el servidor mandaba a la pantalla el mensaje **sin su archivo ni el nombre de quien lo escribió**, y la pantalla **reemplazaba** el mensaje entero por esa versión recortada. El archivo se veía al enviar y desaparecía con los ticks.

## Scope
- Servidor: el aviso en vivo de cambio de estado (`updateStatusByExternalId`) lleva el mensaje completo: archivo (solo campos visibles, nunca la ruta del disco) y nombre de quien lo escribió.
- Pantalla: un aviso de un mensaje que ya está en la lista se junta con lo que había (`combinarMensaje`); lo que el aviso no trae (archivo, nombre, reacciones) se conserva.
- Sin migración. No cambia nada de lo que recibe el cliente.
- Fuera: el rechazo ocasional de WhatsApp (error 131053, «Media upload error») de un audio, y la marca `voice: true` de Meta; ver «No verificado».

## Checklist
- [x] Pruebas que fallan antes: aviso del servidor sin archivo ni nombre; pantalla sin `combinarMensaje`
- [x] Servidor: el aviso de estado incluye archivo y nombre (`inbox.service.estado-del-mensaje.spec.ts`)
- [x] Pantalla: `combinarMensaje` y su uso en el aviso en vivo (`mensaje-actualizado.spec.ts`)
- [x] Controles: tsc, eslint, oxlint, suite completa del servidor
- [ ] PR con base `desarrollo`; tras fusionar, Redeploy y comprobar con un audio nuevo que sigue visible tras los ticks

## Evidence
- Antes: el servidor emitía la fila sin `attachment` (2 de las 3 pruebas fallaron) y el módulo `mensajes` no existía.
- Después: servidor 1172 pruebas pasan (3 nuevas), `tsc` y `oxlint` limpios; pantalla `tsc` y `eslint` limpios; 20/20 en las pruebas nuevas de pantalla (4 pruebas en 5 anchos).
- Local: un audio enviado desde el CRM queda con su archivo y se ve como reproductor; el archivo se descarga bien. El fallo solo aparece al llegar el aviso de estado, que aquí no se puede provocar sin firma de Meta.

## No verificado
- En el servidor en línea con tu usuario: se confirma tras el Redeploy mandando un audio y esperando los ticks.
- El aviso de estado real de Meta de punta a punta (solo probado con el servicio y la función por separado).
- El error 131053 que dio un audio una vez (21:08) y no otra (21:11): sin ffmpeg local no se pudo inspeccionar el archivo que produce el servidor. Meta dice que una nota de voz lleva `voice: true` y debe ser OGG/Opus en mono; hoy se manda como audio con esa conversión, sin la marca.

## Next
Fusionar, Redeploy y probar un audio nuevo; después decidir si se añade `voice: true` y se mejora el registro del rechazo de Meta.
