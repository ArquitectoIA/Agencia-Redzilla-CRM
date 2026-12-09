---
type: spec
title: Spec — Lo que la IA ya respondió no cuenta como no leído
description: QUÉ y POR QUÉ de que un mensaje del cliente que la IA ya contestó no deje el chat «sin leer», y que lo que la IA no contestó sí lo deje.
tags: [sdd, spec]
timestamp: 2026-12-08T20:00:00Z
topic: sdd
slug: bandeja-leido-si-responde-ia
status: clarified
branch: feat/bandeja-leido-si-responde-ia
---

# Spec — Lo que la IA ya respondió no cuenta como no leído

## Problem & why
Hoy un chat cuenta como «sin leer» mientras tenga mensajes del cliente posteriores a la última vez que la persona lo abrió. Si la IA ya contestó, el cliente quedó atendido, pero el chat sigue marcado sin leer: la lista se llena de números rojos de chats que no necesitan a nadie, y el equipo no distingue lo que de verdad espera una respuesta. Es lo que hacen otros CRM con IA, y esa confusión es lo que la persona responsable quiere evitar.

## Cost of not building it
El número y la vista «No leídas» dejan de servir como cola de trabajo: el equipo abre chats que la IA ya resolvió y el chat que nadie contestó se pierde entre ellos. Con más chats atendidos por IA, el problema crece.

## The cheapest alternative
Que la IA marque como leído el chat cuando responde (guardando una «lectura» a nombre de cada persona). Es lo más rápido, pero inventa lecturas que nadie hizo, no distingue si el cliente volvió a escribir después, y no ve si la respuesta falló.

## Goals
- Un mensaje del cliente que la IA contestó (respuesta enviada con éxito) no cuenta como no leído.
- Un mensaje que la IA no contestó, o cuya respuesta falló, sigue contando como no leído.
- Si el cliente vuelve a escribir y la IA aún no contesta, ese mensaje nuevo sí cuenta.
- La misma regla en los tres sitios donde se ve: el número de la lista, la vista «No leídas» y el número del icono de la app.

## Non-goals / out of scope
- Cambiar «marcar como no leído» a mano: sigue forzando el punto aunque la IA haya respondido.
- Cambiar los avisos al llegar un mensaje (el aviso sale al llegar, antes de que la IA conteste).
- Que una respuesta de una persona del equipo cambie lo no leído de las demás personas: no cambia.
- Cambiar el contador compartido de la conversación que usa otra parte del sistema.

## Users & context
Todo el equipo, que usa el número rojo y la vista «No leídas» como lista de pendientes.

## What the user can do
Mirar la bandeja y encontrar sin leer solo lo que la IA no atendió.

## What result they get
Un chat donde el cliente escribió y la IA respondió no muestra número rojo ni aparece en «No leídas». Un chat donde la IA no respondió (o falló, o está esperando) sí. Si el chat está entregado a una persona (la IA pasó el caso y el cliente espera), sigue sin leer aunque la IA haya contestado antes, hasta que alguien lo abra. Referencia: la petición de la persona responsable, «si la IA respondió es leído; si no respondió, que quede como no leído».

## What it must respect
La lectura sigue siendo personal de cada persona del equipo. Abrir un chat lo deja leído como siempre. Las notas internas no cuentan. Marcar a mano como no leído sigue funcionando. El alcance del asesor (solo ve lo suyo) y las cuentas no se mezclan.

## How it proves it
Pruebas contra la base de datos real (la e2e de «lo personal de cada asesor»): respuesta de la IA enviada, entregada o leída descuenta; fallida o pendiente no; cliente que vuelve a escribir cuenta solo el nuevo; respuesta de una persona no descuenta; chat entregado a persona no descuenta; chat con la IA en pausa sí descuenta lo ya contestado; respuesta con la misma hora que el mensaje no lo da por contestado; persona que nunca abrió el chat (sin registro de lectura) cuenta desde que entró al equipo y también descuenta lo contestado; marcado a mano sigue; la vista «No leídas» y el número del icono coinciden con el de la lista. Se comprobó que 5 de estas pruebas fallan con el código anterior y que cambiar el cruce de la lista (`LEFT JOIN` por `JOIN`) hace fallar la de «sin registro de lectura». Pruebas unitarias del servicio y de los avisos. Pendiente: la persona lo prueba con su IA real.

## Behaviour
Un mensaje del cliente cuenta como no leído solo si llegó después de la última lectura de la persona y no existe una respuesta de la IA, enviada con éxito, posterior a él; salvo que el chat esté entregado a una persona, caso en el que cuentan todos los posteriores a la última lectura.

## Acceptance criteria
- Given un mensaje del cliente y una respuesta de la IA enviada después, When se mira la bandeja, Then el chat no tiene número ni aparece en «No leídas».
- Given una respuesta de la IA fallida o aún pendiente, When se mira, Then el mensaje sigue contando.
- Given que la IA respondió y el cliente escribió otra vez, When se mira, Then cuenta solo el mensaje nuevo.
- Given una respuesta de una persona del equipo (no de la IA), When otra persona mira, Then el mensaje sigue contando para ella.
- Given un chat entregado a una persona, When la IA había respondido antes, Then los mensajes posteriores a la última lectura siguen contando.
- Given un chat marcado a mano como no leído, When la IA ya respondió, Then sigue marcado.
- Given esos casos, When se compara el número de la lista, la vista «No leídas» y el número del icono, Then coinciden.

## Points to clarify
- **suposición tomada** — «respondida» significa respuesta de la IA con estado enviado, entregado o leído. *Base:* una respuesta pendiente o fallida no llegó al cliente. *Riesgo:* en el instante entre que la IA empieza a responder y se confirma, el chat se ve sin leer unos segundos.
- **suposición tomada** — cualquier respuesta posterior de la IA cubre los mensajes anteriores del cliente. *Base:* la IA contesta el conjunto de lo que el cliente escribió. *Riesgo:* si la IA contesta solo el primero de varios mensajes, los demás se darían por atendidos.
- **decisión diferida** — suprimir también el aviso de llegada cuando la IA va a contestar.
