---
type: spec
title: Spec — Reenviar mensajes en la bandeja
description: QUÉ y POR QUÉ de reenviar uno o varios mensajes a uno o varios chats, como en WhatsApp.
tags: [sdd, spec]
timestamp: 2026-12-05T15:00:00Z
topic: sdd
slug: bandeja-reenviar
status: clarified
branch: feat/bandeja-reenviar
---

# Spec — Reenviar mensajes en la bandeja

> Slug: `bandeja-reenviar` · Status: clarified (plan aprobado por la persona responsable el 2026-12-05) · Created: 2026-12-05
> Inherits: [constitution](../constitution.md)

## Problem & why
Hoy, si una persona del equipo quiere pasar un mensaje (una dirección, una foto, un audio, un documento) de un chat a otro, tiene que copiarlo a mano o descargar el archivo y volver a subirlo. Es lento, se pierde el original y con varios mensajes es un trabajo tedioso. En WhatsApp se hace en dos toques y el equipo ya lo espera así.

## Cost of not building it
El equipo sigue copiando y pegando o descargando y subiendo archivos. Cuesta minutos por cada reenvío, con riesgo de mandar el mensaje equivocado o a la persona equivocada. No bloquea nada, pero es una molestia diaria en un CRM que busca parecerse a WhatsApp.

## The cheapest alternative
Copiar el texto y descargar/subir el archivo a mano, que es lo que se hace hoy. No basta cuando son varios mensajes o varios destinos, y los audios y stickers no se copian bien. Una versión más pequeña sería reenviar un solo mensaje a un solo chat; se descartó porque la persona responsable pidió explícitamente varios mensajes y varios chats.

## Goals
- Elegir uno o varios mensajes de un chat y mandarlos, en el mismo orden, a uno o varios chats de destino.
- Que lo reenviado llegue al cliente como mensajes normales y se vea en el chat de destino como cualquier mensaje del equipo.
- Que quede claro, por cada chat de destino, qué salió y qué no, y por qué.

## Non-goals / out of scope
- Eliminar mensajes: va aparte y solo si WhatsApp permite borrar de verdad; ocultarlo solo en el CRM no se hace.
- La etiqueta «Reenviado» de WhatsApp: no hay forma confirmada de ponerla; lo reenviado llega como mensaje normal.
- Reenviar plantillas, notas internas, avisos del sistema y mensajes que fallaron.
- Enviar a contactos nuevos que no tienen chat, o a números sueltos.
- Reenviar a grupos o listas de difusión.
- Editar el contenido antes de reenviarlo.
- Reenviar a un chat fuera de su ventana de 24 horas mediante plantilla.

## Users & context
Asesoras y asesores del equipo en la bandeja, trabajando varios chats a la vez. Quien tiene el rol de observador no puede escribir y por tanto tampoco reenviar. Es el mismo uso que el reenvío de WhatsApp en el teléfono.

## What the user can do
- Desde el menú de un mensaje, elegir «Reenviar»; eso entra en un modo de selección donde se marcan uno o varios mensajes del chat actual.
- Con los mensajes marcados, elegir uno o varios chats de destino de una lista con buscador.
- Confirmar el envío. Pueden reenviar quienes pueden escribir en el chat de destino; el observador no.
- Reenviar texto, imagen, video, audio, documento y sticker.
- Salir del modo de selección sin enviar nada.

## What result they get
- Los mensajes aparecen en cada chat de destino como mensajes del equipo, en el orden en que estaban en el original, y el cliente los recibe en WhatsApp.
- Al terminar, se ve un resumen por chat de destino: «enviado» o «no se envió» con el motivo.
- Referencia visual: la persona responsable aprueba el boceto o captura de la selección, la lista de destinos y el resumen antes de dar el trabajo por terminado (Pendiente: ver Points to clarify).

## What it must respect
- La ventana de 24 horas de WhatsApp: a un chat fuera de plazo no se envía, igual que con cualquier mensaje.
- El observador no puede escribir; un canal desconectado o un contacto bloqueado tampoco reciben envíos (mismas reglas del envío normal).
- El nombre de quien escribe se ve en lo reenviado, como en cualquier mensaje del equipo.
- Los envíos repetidos por doble clic o mala conexión no duplican mensajes.
- Lo ya decidido en [bandeja-adjuntos](bandeja-adjuntos.md) sobre archivos, límites y stickers, y en [bandeja-arm](bandeja-arm.md).

## How it proves it
- Pruebas automáticas por cada regla: orden, varios destinos, tipos permitidos y excluidos, ventana cerrada, observador, repetición del envío.
- Prueba de pantalla en los cinco tamaños del proyecto: seleccionar, elegir destinos, ver el resumen.
- Prueba real con el número de pruebas de Meta: reenviar texto, imagen y audio a otro chat y comprobarlo en el teléfono. Queda anotado qué se probó y qué no.

## Behaviour
- Main path: la persona abre el menú de un mensaje, elige «Reenviar», marca más mensajes si quiere, elige los chats de destino y confirma. Cada mensaje sale a cada destino, en orden, y al final ve el resumen.
- Edge cases: marcar un solo mensaje o muchos; un destino con la ventana cerrada y otro abierto (al abierto sí sale); reenviar al mismo chat de origen (no se permite elegirlo); mensajes de tipos distintos mezclados; un archivo que ya no está disponible.
- Error paths: por cada chat y mensaje que no salió, el resumen dice el motivo en palabras sencillas (ventana cerrada, contacto bloqueado, canal desconectado, archivo no disponible, rechazo de WhatsApp). Un fallo en un destino no frena los demás. No se muestra información interna ni el token.

## Acceptance criteria
- Given un chat con varios mensajes, When la persona elige «Reenviar» en uno de ellos, Then entra en modo de selección con ese mensaje marcado y puede marcar o desmarcar otros.
- Given mensajes marcados, When elige dos chats de destino y confirma, Then cada chat recibe los mensajes en el orden original.
- Given un destino con la ventana de 24 h cerrada y otro abierto, When confirma, Then el abierto recibe los mensajes y el cerrado aparece en el resumen como «no se envió» con el motivo.
- Given un mensaje de nota interna, de plantilla o fallido, When la persona intenta marcarlo, Then no se puede marcar.
- Given una imagen, un audio, un documento, un video y un sticker, When se reenvían, Then llegan al destino con su archivo y el mismo tipo.
- Given un usuario observador, When abre el menú de un mensaje, Then no ve «Reenviar».
- Given que confirma dos veces seguidas el mismo reenvío, When llegan las dos peticiones, Then cada destino recibe los mensajes una sola vez.
- Given la lista de destinos, When busca por nombre o teléfono, Then ve solo los chats que coinciden y no aparece el chat de origen.
- Given que sale del modo de selección sin confirmar, When vuelve al chat, Then no se envió nada.

## Points to clarify
- **suposición tomada** — Tope de 20 mensajes y 5 chats por reenvío. *Base:* WhatsApp usa 5 chats; 20 mensajes cubre un uso normal sin que la petición tarde de más. *Riesgo:* si la prueba real tarda demasiado con archivos grandes, se baja el tope. (Aprobada con el plan el 2026-12-05.)
- **suposición tomada** — Un archivo del cliente que ya no se puede obtener de WhatsApp sale como «no se envió» con su motivo y no frena los demás mensajes. *Base:* es lo que ya pasa al abrirlo en pantalla. *Riesgo:* ninguno visible para el cliente.
- **suposición tomada** — En el chat de destino, lo reenviado lleva un «Reenviado» pequeño solo para el equipo; el cliente lo recibe como mensaje normal. *Base:* la persona responsable lo pidió «como en WhatsApp» y no hay forma confirmada de mandar la etiqueta real. *Riesgo:* si Meta permite la etiqueta real, se cambia el aviso interno por ella.
- **suposición tomada** — El chat de origen no aparece en la lista de destinos. *Base:* WhatsApp tampoco lo ofrece. *Riesgo:* si alguien quiere duplicar un mensaje en el mismo chat, no podrá.
- **suposición tomada** — Los mensajes se reenvían respetando el orden y sin pie de foto nuevo. *Base:* es lo que hace WhatsApp. *Riesgo:* si piden agregar un texto al reenviar, es una mejora aparte.
- **decisión diferida** — Eliminar mensajes de verdad: se estudia en otro ciclo, solo si Meta lo permite.
- **área no formulable** — Cómo se ve en el chat de destino lo reenviado (con o sin marca «Reenviado» interna): hay que ver el boceto para decidirlo.
