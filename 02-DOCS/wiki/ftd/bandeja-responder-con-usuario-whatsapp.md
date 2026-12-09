---
author: claude
branch: fix/bandeja-responder-con-usuario
status: in-progress
---

# Responder a quien escribe con usuario de WhatsApp

## Intención

Quien escribe con nombre de usuario de WhatsApp llega sin teléfono, solo con un código de Meta (BSUID, por ejemplo `CO.145…9414`). Hoy, al responderle, el código se manda en el campo `to` (de teléfonos) y Meta lo rechaza con el error 131030 («número no incluido en la lista de autorizados»). Hay que mandarlo en el campo `recipient`.

## Alcance

- Dentro: tipo de identificador (teléfono o BSUID) desde la bandeja hasta el adaptador de WhatsApp; `recipient` para BSUID y `to` para teléfono, en texto, archivos, plantillas y reacciones.
- Fuera: bloquear contactos, difusiones, otros canales, pedir el teléfono a la persona.

## Checklist (cómo se prueba cada punto)

- [ ] `buildPayload` con BSUID usa `recipient` y no `to`; con teléfono, lo de siempre. Prueba: `whatsapp-cloud.adapter.destinatario.spec.ts`.
- [ ] `send` manda ese cuerpo a Meta. Prueba: misma spec, con `fetch` simulado.
- [ ] La bandeja pasa el tipo en envío y reacción. Prueba: spec del servicio de bandeja.
- [ ] `tsc`, `oxlint` y toda la suite de Vitest limpios.

## Evidencia

(pendiente)

## Siguiente

Ver las pruebas fallar, arreglar, correr controles, PR a `desarrollo`.

## Sin confirmar

El campo `recipient` sale de la documentación de terceros y del registro de cambios de Meta, no de la referencia oficial. Si Meta rechaza con otro error, se ajusta.
