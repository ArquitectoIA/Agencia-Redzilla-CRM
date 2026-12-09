---
author: claude
branch: fix/bandeja-responder-con-usuario
status: ready-for-review
---

# Responder a quien escribe con usuario de WhatsApp

## Intención

Quien escribe con nombre de usuario de WhatsApp llega sin teléfono, solo con un código de Meta (BSUID, por ejemplo `CO.145…9414`). Hoy, al responderle, el código se manda en el campo `to` (de teléfonos) y Meta lo rechaza con el error 131030 («número no incluido en la lista de autorizados»). Hay que mandarlo en el campo `recipient`.

## Alcance

- Dentro: tipo de identificador (teléfono o BSUID) desde la bandeja hasta el adaptador de WhatsApp; `recipient` para BSUID y `to` para teléfono, en texto, archivos, plantillas y reacciones.
- Fuera: bloquear contactos, difusiones, otros canales, pedir el teléfono a la persona.

## Checklist (cómo se prueba cada punto)

- [x] `buildPayload` con BSUID usa `recipient` y no `to`; con teléfono, lo de siempre. Prueba: `whatsapp-cloud.adapter.destinatario.spec.ts`.
- [x] `send` manda ese cuerpo a Meta. Prueba: misma spec, con `fetch` simulado.
- [x] La bandeja pasa el tipo en envío y reacción. Prueba: `deliver-recipient.spec.ts` y `inbox.service.citar-reaccionar.spec.ts`.
- [x] Vitest completo limpio; `tsc` y `oxlint` sin errores nuevos.

## Evidencia

- Antes del arreglo, la spec nueva falló 3 de 5: el código salía en `to`.
- Después: Vitest 165 archivos y 2104 pruebas pasan (2026-12-09).
- `deliver-recipient.spec.ts` exige `recipientType: 'BSUID'` al escribir a quien usa usuario, y `'PHONE'` con teléfono.
- `tsc`: 21 errores en specs de `broadcasts` y otros en `test/`, todos en archivos que este cambio no toca. `oxlint`: solo avisos en archivos ajenos.
- No probado contra Meta real.

## Siguiente

PR a `desarrollo`; la persona lo fusiona. Después, probar con un mensaje real de alguien con usuario.

## Sin confirmar

El campo `recipient` sale de la documentación de terceros y del registro de cambios de Meta, no de la referencia oficial. Si Meta rechaza con otro error, se ajusta.
