---
author: RedzyMaster
branch: fix/bandeja-motivo-del-rechazo
status: in-progress
---

# Bandeja: cuando WhatsApp rechaza un envío, se guarda y se muestra el motivo completo

## Intent
Un audio grabado falla de vez en cuando con «Media upload error» (error 131053 de Meta) y el siguiente llega bien (08:34 falló y 08:35 llegó; antes 21:08 falló y 21:11 llegó). Ese texto corto no dice qué falló: Meta pone la explicación en otros campos (`error_user_msg`, `error_data.details`) y el código en `code` y `error_subcode`, que no se guardaban. Sin el motivo, cualquier arreglo sería adivinar (reintentar, cambiar el formato, mandar `voice: true`).

## Scope
- El mensaje fallido y el registro del servidor llevan el motivo completo: motivo corto · título · explicación · detalle, sin repetidos, en una línea, con `(código 131053/subcódigo)` y sin el token (ni en el texto ni en el registro). Máximo 500 caracteres.
- Solo cambia lo que se guarda y se muestra al fallar: no cambia el formato del audio, ni los reintentos, ni lo que recibe el cliente.
- Fuera: arreglar la causa del 131053 (hay que verla primero), la marca `voice: true`, reintento automático.

## Checklist
- [x] Pruebas que fallan antes (4 de 6): motivo con explicación y código, sin repetidos, solo motivo corto, acotado (`whatsapp-cloud.adapter.rechazo-envio.spec.ts`)
- [x] `motivoDeRechazo` y su uso al enviar (`whatsapp-cloud.adapter.ts`)
- [x] Controles: tsc, oxlint, suite completa del servidor
- [ ] PR con base `desarrollo`; tras fusionar y Redeploy, esperar el próximo audio fallido y leer su motivo en el mensaje

## Evidence
- Antes del cambio fallaron 4 de las 6 pruebas nuevas (las otras 2, sin cuerpo de error y token, ya pasaban).
- Después: servidor 1184 pruebas pasan (6 nuevas), `tsc` y `oxlint` limpios.
- Todas las pruebas de canales y bandeja (653) pasan sin cambios en las viejas.

## No verificado
- El motivo real del 131053: se sabrá cuando falle el próximo audio con este cambio desplegado.
- El texto de Meta en un rechazo real (aquí no hay Meta; se probó con respuestas simuladas con los mismos campos que documenta Meta).

## Next
Fusionar, Redeploy, grabar audios hasta que uno falle y leer el motivo en la burbuja roja (o en el registro de Dokploy, línea «WhatsApp rechazó el envío de AUDIO»).
