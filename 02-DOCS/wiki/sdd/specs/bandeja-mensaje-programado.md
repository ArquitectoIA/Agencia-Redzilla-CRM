---
type: spec
title: Spec — Bandeja, «siguiente mensaje» programado para el cliente
description: QUÉ y POR QUÉ de reemplazar la tarea «siguiente acción» por un mensaje de texto que se programa y se entrega solo al cliente, siempre antes de que cierre la ventana de 24 horas.
tags: [sdd, spec, inbox, scheduled-message]
timestamp: 2026-12-11T12:00:00Z
topic: sdd
slug: bandeja-mensaje-programado
status: approved (la persona responsable dijo «Aprobada, sigue» el 2026-12-11, con las recomendaciones a la vista)
branch: feat/bandeja-mensaje-programado
---

# Spec — Bandeja: «siguiente mensaje» programado

> Slug: `bandeja-mensaje-programado` · Status: aprobada y aclarada (2026-12-11) · Created: 2026-12-11
> Inherits: [constitution](../constitution.md) · Toca lo que hoy hacen la franja amarilla «Programe la siguiente acción» y «Programar recordatorio».
> Decisiones ya tomadas por la persona responsable (2026-12-11): el mensaje es **solo texto libre**; si el cliente responde antes de la hora, **se cancela solo**; la franja amarilla pasa a ser el mensaje programado; el trabajo va en rama nueva con base `desarrollo`.

## Problem & why

Hoy, al terminar un chat, la franja amarilla pide «Programe la siguiente acción». Lo que se programa es una **tarea interna** («Dar seguimiento») con fecha: nadie le escribe al cliente. La persona asesora tiene que acordarse, abrir el chat y escribir. Si se acuerda tarde, la **ventana de 24 horas de WhatsApp** ya cerró y solo puede mandar plantillas aprobadas.

Lo que se quiere es que el seguimiento **sea el mensaje**: el asesor lo escribe ahora, elige cuándo sale, y el sistema lo entrega solo. Como el texto libre solo se puede mandar mientras la ventana está abierta, la hora elegida tiene que caer **antes** de que cierre.

## Cost of not building it

- Los seguimientos dependen de la memoria del asesor: se hacen tarde o no se hacen.
- Cuando se hacen tarde, la ventana ya cerró y el seguimiento sale como plantilla, o no sale.
- «Programar recordatorio» hoy no revisa la ventana al crear: un flujo con texto libre puede fallar al enviarse horas después, sin que quien lo programó lo sepa en el momento.

## The cheapest alternative

Dejar la tarea como está y sumar un aviso «la ventana cierra a las X» en la tarea. Resuelve el olvido a medias (el asesor sigue escribiendo a mano) y no entrega nada al cliente. Tampoco arregla que «Programar recordatorio» deje programar fuera de ventana.

## Goals

- Un asesor deja escrito, en el chat, el mensaje que quiere mandar y la hora; el cliente lo recibe solo.
- Nunca se programa un texto libre para una hora en que la ventana ya estará cerrada.
- Si el cliente escribe antes, el mensaje no sale y el asesor lo ve en el chat.
- Un solo lugar y un solo concepto: «el siguiente mensaje» de esta conversación.

## Non-goals / out of scope

- **Plantillas y flujos** en el siguiente mensaje: esta entrega es solo texto libre.
- Adjuntos, fotos, audios o ubicaciones en el mensaje programado.
- Repetir el mensaje (todos los lunes) o programar varios a la vez por conversación.
- Redactar el mensaje con IA o programarlo sin que una persona lo apruebe.
- Cambiar cómo funciona la ventana de 24 horas, las plantillas ni las difusiones.
- Convertir las tareas «siguiente acción» ya abiertas en mensajes (no hay texto que inventar).

## Users & context

Asesores (y gerentes) que atienden chats en la bandeja y cierran cada conversación con un seguimiento. El cliente es una persona que escribió por un canal con ventana de 24 horas (WhatsApp) u otro canal sin ventana.

## What the user can do

- Quien puede escribir en el chat (no en modo solo lectura) puede **programar el siguiente mensaje**: escribe el texto y elige la hora.
- Si la conversación tiene ventana de 24 horas, la hora solo puede ser **anterior al cierre** de la ventana; el selector lo dice («la ventana cierra a las 18:40») y no deja pasar de ahí.
- Puede **ver** el mensaje programado en la franja del chat (texto y hora), **cambiarlo** y **cancelarlo** hasta que salga.
- Hay **uno solo** pendiente por conversación: programar otro reemplaza al anterior.
- Si la ventana ya está cerrada, no puede programar texto libre; la franja se lo explica y deja el camino de la plantilla que ya existe.

## What result they get

- La franja amarilla del encabezado del chat deja de decir «Programe la siguiente acción» y pasa a «Programa el siguiente mensaje». Con uno pendiente muestra el texto, la hora y los botones Cambiar y Cancelar. **Referencia visual:** la captura de la franja actual que la persona compartió el 2026-12-11; la nueva se aprueba en pantalla antes de cerrar (ver Cómo lo demuestra).
- A la hora elegida el cliente recibe el texto en el chat, como un mensaje normal del asesor, y el chat lo muestra enviado.
- Si el cliente escribe antes, el mensaje se cancela y el chat deja una nota («Se canceló el mensaje programado porque el cliente respondió»).
- Si el envío falla, el chat deja una nota con el motivo y queda como no leído (igual que hoy con los recordatorios fallidos).

## What it must respect

- La ventana de 24 horas: texto libre solo dentro de ella; fuera, solo plantillas aprobadas. Ya existen en el chat el contador de la ventana y los rechazos `WINDOW_CLOSED`.
- «Programar recordatorio» ya existe (plantillas o flujos a una hora, revisión por minuto, hasta 1 año). Esta entrega no debe romperlo.
- Hoy hay **una sola** siguiente acción abierta por conversación y programar otra reemplaza a la anterior: se conserva la regla.
- La conversación en solo lectura no muestra la franja (como hoy).
- Un mensaje programado es un envío real a un cliente real: sale a nombre de quien lo programó, una sola vez, nunca duplicado aunque el proceso se reinicie.
- Las conversaciones vencidas (reloj de atención) y los avisos que usan la siguiente acción no deben quedar rotos.

## How it proves it

- Un criterio de aceptación, una prueba automática (backend y navegador), con el reloj simulado para la ventana; las pruebas de navegador simulan la ventana abierta, porque los datos de demostración envejecen.
- Prueba en el navegador aislado (puertos aparte) de: programar, ver, cambiar, cancelar, hora tope y cancelación cuando el cliente responde, en escritorio y móvil, con capturas.
- La franja nueva se muestra a la persona responsable y se aprueba antes de la entrega.
- Lo que no se pueda probar sin Meta real (el envío de verdad por WhatsApp) se dice «no probado con Meta» y queda como revisión posterior.

## Behaviour

- **Programar:** con la ventana abierta, el texto no está vacío y la hora es futura y anterior al cierre → queda pendiente y la franja lo muestra.
- **Salir:** a la hora, si la ventana sigue abierta y el cliente no ha escrito, se envía una vez y se marca enviado.
- **Cliente responde antes:** se cancela y se deja la nota en el chat; no sale.
- **Ventana cerrada antes de la hora** (por ejemplo, el reloj del cliente): no se envía texto libre; se marca fallido con nota.
- **Reemplazar/cancelar:** programar otro reemplaza al pendiente; Cancelar lo quita sin dejar rastro de envío.
- **Canal sin ventana:** el tope de «antes del cierre» no aplica.
- **Error de envío:** nota en el chat + chat como no leído.

## Acceptance criteria

1. Given un chat con ventana abierta que cierra a las 18:40, When el asesor abre el selector de hora, Then no puede elegir una hora posterior a las 18:40 y ve el motivo.
2. Given un mensaje programado a las 17:00, When llegan las 17:00 y el cliente no escribió, Then el cliente recibe el texto una sola vez y el chat lo muestra enviado.
3. Given un mensaje pendiente, When el cliente escribe antes de la hora, Then no se envía y el chat muestra la nota de cancelación.
4. Given un chat con ventana cerrada, When el asesor intenta programar texto libre, Then no se guarda y la franja explica por qué.
5. Given un mensaje pendiente, When el asesor programa otro, Then solo queda el nuevo; When pulsa Cancelar, Then no queda ninguno.
6. Given un chat en solo lectura, Then no aparece la franja.
7. Given un fallo de envío, Then hay una nota con el motivo y el chat queda como no leído.
8. Given el proceso se reinicia justo a la hora, Then el mensaje sale una vez, no cero ni dos.
9. Given las siguientes acciones ya abiertas antes del cambio, Then siguen visibles hasta que se cierren (no se pierden).

## Points to clarify

- **suposición tomada** (antes pregunta abierta, aprobada con la spec) — Cuando la IA entrega un chat a una persona, deja un **borrador** de texto en la franja (el resumen de la IA ya trae una «siguiente acción» en texto); el asesor lo confirma, lo cambia o lo ignora. La IA no programa nada por su cuenta. *Base:* un envío real al cliente no sale sin una persona que lo apruebe. *Riesgo:* si el borrador no se ve, el seguimiento sugerido se pierde.
- **suposición tomada** (antes pregunta abierta, aprobada con la spec) — Si la conversación se reasigna, el mensaje sale igual a nombre de quien lo programó; si esa persona ya no puede enviar (desactivada), se cancela con nota en el chat. *Base:* el cliente espera el seguimiento que se le prometió. *Riesgo:* el nuevo responsable puede no saber que saldrá un mensaje; la franja lo muestra a quien abra el chat.
- **suposición tomada** — «Programar recordatorio» (plantillas y flujos) sigue donde está, para cuando la ventana ya cerró; no se retira en esta entrega. *Base:* la persona pidió solo texto libre. *Riesgo:* quedan dos caminos de programar; se decide después si se fusionan.
- **suposición tomada** — El tope es el momento exacto de cierre menos un margen corto (2 minutos) para absorber el desfase del reloj por minuto. *Base:* el barrido corre cada minuto. *Riesgo:* si el margen es muy grande, el asesor no puede elegir horas cercanas al cierre.
- **suposición tomada** — Que el asesor escriba a mano otro mensaje al cliente **no** cancela el programado (solo cancela que el cliente escriba). *Riesgo:* puede salir un seguimiento tras una respuesta ya dada por el asesor.
- **suposición tomada** — Las siguientes acciones abiertas antes del cambio no se convierten ni se borran. *Base:* no hay texto que inventar.
- **decisión diferida** — Plantillas y flujos dentro del siguiente mensaje; repetidos; adjuntos.
- **suposición tomada** (antes área no formulable) — Quién lee hoy la «siguiente acción»: solo la franja del chat, la lista de tareas, la entrega de la IA y el resumen de la IA. No hay informes ni tableros que la cuenten (revisado en el código el 2026-12-11).

## Clarifications

- 2026-12-11 · ¿Qué se programa? → solo texto libre, hora tope antes del cierre de la ventana. *Por qué:* decisión de la persona responsable; las plantillas siguen en «Programar recordatorio».
- 2026-12-11 · ¿Y si el cliente responde antes? → se cancela solo con nota en el chat. *Por qué:* ya no hace falta el seguimiento.
- 2026-12-11 · ¿Qué pasa con la tarea y el recordatorio? → la franja amarilla se vuelve el mensaje programado; el recordatorio de plantillas/flujos se queda como está. *Por qué:* se pidió solo texto libre.
- 2026-12-11 · Entrega de la IA y reasignación → ver las dos suposiciones de arriba. Aprobadas junto con la especificación.
- 2026-12-11 · Pasada de huecos: el margen de 2 minutos, que escribir a mano no cancele y que las tareas ya abiertas se conserven siguen como suposiciones, sin pregunta nueva (no cambian lo que se construye de forma que valga molestar).
