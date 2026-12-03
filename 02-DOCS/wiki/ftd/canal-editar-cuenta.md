---
author: CCRC-98
branch: fix/canal-editar-cuenta
status: active
---

# Cambiar la cuenta de mensajes y el token de un canal desde la pantalla

## Intent
Poder corregir el ID de la cuenta de un número ya conectado, sin borrar el canal ni sus chats.

## Scope
Botón «Editar» en Ajustes → Canales (propietario o administrador, números reales de WhatsApp), nombre del campo y devolver el ID guardado. Sin cambios en la base de datos. Fuera: comprobar la conexión al guardar, `subscribed_apps`.

## Por qué
Al traer plantillas con 1145969935083691, Meta respondió 100/2388339 «This API is not supported for this WhatsApp Business Account». Meta documenta que las plantillas viven en la cuenta de mensajes ([Updates to WhatsApp Business accounts](https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution.md)). Que ese código signifique justo esto lo dicen terceros: se confirma al probar con 2333366284060313.

## Checklist
- [x] La API devuelve el ID guardado y nunca el token (prueba que falló antes)
- [ ] Botón, ventana y pruebas de navegador en verde
- [ ] Revisión independiente
- [ ] Unir a `desarrollo`, desplegar, cambiar el ID y actualizar plantillas contra Meta

## Next
Prueba real: actualizar plantillas, enviar `hello_world` y una plantilla con un dato.
