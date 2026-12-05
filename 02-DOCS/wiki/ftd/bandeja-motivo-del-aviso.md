---
author: RedzyMaster
branch: fix/bandeja-motivo-del-aviso
status: in-progress
---

# Bandeja: el aviso de «mensaje fallido» de WhatsApp también guarda el motivo completo

## Intent
El #112 guardó el motivo completo cuando WhatsApp rechaza al enviar. Pero el audio grabado falla por otra ruta: WhatsApp acepta el envío y unos segundos después avisa «falló» por el webhook de estados. Ese aviso trae título, código, explicación y detalle, y el CRM guardaba solo el título (`errors[0].title`): por eso seguía saliendo «Media upload error» sin código, con el #112 ya desplegado (commit `8437ed6`). Sin el código no se puede arreglar la causa del audio que falla el primero.

## Scope
- El aviso de fallo guarda: título · explicación · detalle, sin repetidos, en una línea, con `(código N)`. Máximo 500 caracteres.
- Reusa `motivoDeRechazo` del #112 (ahora acepta token vacío: el aviso no lleva token).
- Fuera: arreglar la causa del audio, `voice: true`, reintentos.

## Checklist
- [x] Pruebas que fallan antes (3 de 5): título + detalle + código, título y mensaje distintos, acotado (`whatsapp-cloud.adapter.rechazo-aviso.spec.ts`)
- [x] `parseWebhook` guarda el motivo completo
- [x] Controles: servidor 1270 pruebas pasan, `tsc` y `oxlint` limpios
- [ ] PR con base `desarrollo`; tras fusionar y Redeploy del backend, grabar audios hasta que uno falle y leer el motivo

## Evidence
- Antes: 3 de las 5 pruebas nuevas fallaban; después pasan las 5.
- Servidor: 1270 pruebas pasan, tipos y linter sin errores.

## No verificado
- El motivo real del audio que falla: se sabrá con el próximo fallo tras el despliegue.
- Un aviso real de Meta (las pruebas usan los campos que documenta Meta).

## Next
Fusionar, Redeploy del backend, grabar audios hasta que falle uno y pegar el texto rojo completo.
