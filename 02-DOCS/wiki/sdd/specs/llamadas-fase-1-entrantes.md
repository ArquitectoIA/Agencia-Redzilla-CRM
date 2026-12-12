---
type: spec
title: Spec — Llamadas de WhatsApp que entran (fase 1)
description: QUÉ y POR QUÉ de recibir y contestar llamadas de WhatsApp desde la bandeja y dejar su registro en la ficha.
tags: [sdd, spec]
timestamp: 2026-12-11T12:00:00Z
topic: sdd
slug: llamadas-fase-1-entrantes
status: approved
branch: docs/llamadas-fase-1-plan
---

# Spec — Llamadas de WhatsApp que entran (fase 1)

> Slug: `llamadas-fase-1-entrantes` · Status: approved (2026-12-11, persona responsable) · Created: 2026-12-11
> Inherits: [constitution](../constitution.md)

## Problem & why
Los clientes de WhatsApp también llaman, no solo escriben. En un número conectado por API pura el celular no timbra: la llamada llega al servidor y, si nadie la contesta en menos de un minuto, el cliente la ve como «no contestada». Hoy el CRM no sabe nada de llamadas. La persona responsable quiere que las llamadas aparezcan en la bandeja, se contesten desde el CRM y queden registradas en la ficha del cliente.

La petición completa tiene tres fases: (1) llamadas que entran, (2) audio y texto de cada llamada, (3) llamar a un cliente desde el CRM. Este documento es solo la fase 1, que es el cimiento de las otras dos.

## Cost of not building it
Con llamadas activadas en el número y sin esta fase, los clientes que llamen no serán atendidos, lo cual es peor que no tener llamadas. Con llamadas desactivadas, el cliente que quiere hablar tiene que escribir, y se pierde la ventaja de atender por voz. Hoy solo hay un número de prueba, así que el costo actual es de oportunidad y no de ventas perdidas.

## The cheapest alternative
Dejar las llamadas desactivadas en el número y atender solo por mensajes (lo de hoy). Otra salida más barata sería desviar las llamadas a un teléfono aparte, pero un número en API pura no tiene teléfono donde timbrar, y el desvío haría perder el registro en la ficha. Por eso no basta: la persona responsable pidió contestar y registrar dentro del CRM.

## Goals
- Que el equipo vea una llamada entrante en la bandeja al instante y pueda contestarla sin salir del CRM.
- Que cada llamada quede en el chat y en la ficha del cliente: quién llamó, cuándo, cuánto duró y cómo terminó.
- Que una llamada que nadie alcanzó a contestar quede igual registrada, para devolverla.

## Non-goals / out of scope
- Grabar el audio y la transcripción: fase 2.
- Llamar a un cliente desde el CRM, y los permisos previos que Meta pide para eso: fase 3.
- Videollamadas.
- Llamadas desde canales que no sean WhatsApp.
- Números conectados por coexistencia (el número que sigue en la app del celular): por lo que se encontró, Meta no ofrece llamadas por API ahí.
- Pasar una llamada en curso a otra persona del equipo.
- Mensajes de voz del cliente (siguen como hasta hoy).

## Users & context
Asesores y gerentes que atienden la bandeja, con el CRM abierto en su navegador, micrófono y audífonos. La persona responsable prueba con un número de prueba en API pura antes de usarlo con clientes.

## What the user can do
- Ver un aviso de llamada entrante, visible estando en cualquier pantalla del CRM, con el nombre o número de quien llama.
- Contestar o rechazar la llamada desde ese aviso.
- Hablar y escuchar durante la llamada, silenciar su micrófono y colgar.
- Ver el registro de cada llamada en el chat del cliente y en una sección «Llamadas» de la ficha lateral.
- Quién puede hacerlo: las personas con acceso a la bandeja que pueden escribir en ese chat; un observador solo ve el registro.
- El gerente define el horario de llamadas de cada cuenta (cada número de WhatsApp conectado) por separado, por día de la semana (por ejemplo, lunes a viernes de 8:00 a 18:00). Fuera de ese horario el cliente no puede llamar a esa cuenta. Cambiar el horario de una cuenta no cambia el de las otras.

## What result they get
- Al contestar, la conversación de voz se oye en las dos direcciones en pocos segundos.
- Cada llamada deja una fila en el chat con su resultado: contestada (con duración), rechazada, perdida o no atendida.
- La sección «Llamadas» de la ficha lista las llamadas del cliente, de la más nueva a la más vieja.
- Referencia visual: la persona responsable aprueba un boceto del aviso de llamada, de la fila en el chat y de la sección en la ficha antes de dar el trabajo por terminado (pendiente).

## What it must respect
- La conexión del número por API pura: coexistencia queda fuera (ver Non-goals).
- Las personas de otra cuenta no ven las llamadas de esta cuenta ni reciben el aviso. Hoy el acceso en el CRM es por cuenta y por rol: no existe acceso por chat.
- El tiempo que da Meta para contestar (menos de un minuto): si nadie contesta, la llamada se registra como no atendida.
- Cada llamada se registra una sola vez, aunque Meta repita el aviso.
- Lo ya existente de la bandeja (mensajes, etiquetas, asignación) sigue funcionando igual.
- Los países donde Meta permite la llamada (ver Points to clarify). El costo se asume nulo para las que entran.

## How it proves it
- Una llamada real de prueba desde un celular al número de prueba, contestada desde el navegador, con audio en las dos direcciones, y la fila y la ficha mostrando el resultado.
- Una llamada de prueba que nadie contesta y una rechazada, cada una con su registro.
- Pruebas automáticas del registro de llamadas (avisos repetidos, orden, permisos) y de la pantalla (aviso, contestar, rechazar, colgar) sin necesidad de un celular.
- Capturas de pantalla del aviso, la fila y la ficha para que la persona responsable las apruebe.

## Behaviour
- Cuando entra una llamada, el aviso le llega a la persona asignada al chat. Si el chat no tiene a nadie asignado, le llega a todo el equipo con acceso. La primera en contestar se queda con ella y a las demás el aviso se les quita.
- Si la persona asignada no está conectada, el aviso pasa a todo el equipo con acceso, sin esperar.
- El horario de llamadas se guarda en Meta para el número de cada cuenta: fuera de horario, el cliente no puede llamar a esa cuenta. El CRM muestra y edita el horario de cada cuenta por separado.
- Si nadie contesta a tiempo, el aviso desaparece y la llamada queda como no atendida, con una nota visible en el chat para devolverla.
- Rechazar una llamada la registra como rechazada.
- Si la persona cierra la pestaña o pierde internet en plena llamada, la llamada se corta y queda registrada con la duración hasta ese momento.
- Si no hay nadie conectado, la llamada queda como no atendida y se avisa por las notificaciones del dispositivo y al gerente, igual que otros pendientes del equipo.
- Una persona que llama y aún no es contacto crea su contacto y su chat, igual que con un mensaje.

## Acceptance criteria
- Dado un cliente que llama al número de prueba y una persona con el CRM abierto, cuando suena la llamada, entonces ve el aviso con el nombre o número del cliente en menos de 3 segundos.
- Dado el aviso visible, cuando la persona pulsa «Contestar», entonces se escucha audio en ambos sentidos y el aviso pasa a un control de llamada con duración corriendo, silenciar y colgar.
- Dado una llamada en curso, cuando cualquiera de las dos partes cuelga, entonces el control de llamada se cierra y el chat muestra una fila «Llamada contestada · mm:ss».
- Dado un aviso visible, cuando la persona pulsa «Rechazar», entonces el aviso se quita y el chat muestra una fila «Llamada rechazada».
- Dado un aviso visible, cuando nadie contesta y se agota el tiempo, entonces el aviso desaparece y el chat muestra «Llamada no atendida».
- Dado que dos personas ven el mismo aviso, cuando una contesta, entonces la otra deja de verlo y no puede contestar la misma llamada.
- Dado que Meta repite el mismo aviso de llamada, cuando llega la segunda vez, entonces no se duplica la fila ni el aviso.
- Dado una llamada registrada, cuando se abre la ficha del cliente, entonces la sección «Llamadas» la lista con fecha, resultado y duración.
- Dado un observador en un chat, cuando entra una llamada de ese cliente, entonces ve el registro pero no puede contestar.
- Dado una persona de otra cuenta, cuando un cliente llama a esta cuenta, entonces esa persona no recibe el aviso ni puede ver, contestar ni listar la llamada.
- Dado un chat con persona asignada, cuando el cliente llama, entonces el aviso le llega solo a esa persona y a nadie más del equipo.
- Dado un chat sin persona asignada, cuando el cliente llama, entonces el aviso le llega a todo el equipo con acceso.
- Dado un gerente que guarda un horario de llamadas para una cuenta, cuando se vuelve a abrir la configuración de esa cuenta, entonces el horario aparece igual y Meta lo tiene aplicado.
- Dado que hay dos cuentas con horarios distintos, cuando el gerente cambia el horario de una, entonces el de la otra queda sin cambios.
- Dado que nadie está conectado, cuando un cliente llama, entonces la llamada queda «no atendida» y el gerente recibe una notificación.

## Points to clarify
- **suposición tomada** — «Tener acceso» al chat significa ser de la cuenta con rol de escritura; el CRM no tiene acceso por chat. *Base:* se revisó el código de la bandeja (2026-12-12). *Riesgo:* si más adelante se agrega acceso por chat, el reparto del aviso debe respetarlo.
- **suposición tomada** — El aviso va a la persona asignada y, si no hay asignada, a todo el equipo con acceso (decidido por la persona responsable el 2026-12-11). *Base:* su respuesta. *Riesgo:* si la asignada está ausente y conectada, no contesta; por eso se pasa al equipo si no está conectada.
- **suposición tomada** — Al activar llamadas en una cuenta, el horario inicial es lunes a viernes de 8:00 a 18:00, editable. *Base:* la persona responsable aprobó sin fijar otro. *Riesgo:* horario que no calza con la operación; se cambia desde la configuración de la cuenta.
- **suposición tomada** — Sin nadie conectado se avisa por notificaciones del dispositivo y al gerente. *Base:* propuesta aceptada por la persona responsable el 2026-12-11. *Riesgo:* depende de que las notificaciones del dispositivo ya funcionen.
- **suposición tomada** — La fase 1 se prueba solo con el número de prueba en API pura. *Base:* es lo que la persona responsable tiene hoy. *Riesgo:* con otro número puede variar lo que Meta permite.
- **suposición tomada** — Colombia está dentro de los países donde Meta permite las llamadas de clientes a empresas. *Base:* ninguna fuente leída lo excluye. *Riesgo:* si no está permitido, la fase se detiene antes de construir; se confirma con una llamada real.
- **suposición tomada** — Activar llamadas en el número es una decisión de la persona responsable y cambia lo que ven los clientes (aparece el botón de llamar). *Base:* en API pura el teléfono no timbra. *Riesgo:* clientes que llamen cuando nadie está conectado.
- **suposición tomada** — Las llamadas que entran no tienen costo para el negocio. *Base:* lo dijo la persona responsable el 2026-12-11; no se verificó en la tarifa oficial de Meta. *Riesgo:* si hubiera cargo, cambia el presupuesto; se revisa en la cuenta de Meta tras la primera llamada real. Las llamadas que salen (fase 3) se revisan aparte.
- **decisión diferida** — Grabar y transcribir (fase 2) y llamar al cliente (fase 3): cada una tendrá su propia especificación.
- **área no formulable** — Cómo se ve la llamada en el celular del asesor si en el futuro se quiere contestar fuera del navegador; no está claro todavía.
- **suposición tomada** — Contestar desde el navegador exige micrófono y audífonos y un navegador actual. *Base:* es como funciona el audio por internet. *Riesgo:* algunos equipos de oficina no tienen micrófono; la prueba lo detecta y avisa.
