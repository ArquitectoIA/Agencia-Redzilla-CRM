---
type: spec
title: Spec — Ajustes de Reenviar tras usarlo
description: QUÉ y POR QUÉ de tres ajustes a «Reenviar mensajes»: barra abajo, atajos al pasar el mouse y videos pesados.
tags: [sdd, spec]
timestamp: 2026-12-05T20:00:00Z
topic: sdd
slug: bandeja-reenviar-ajustes
status: clarified
branch: fix/reenviar-boton-tapado
---

# Spec — Ajustes de Reenviar tras usarlo

Continúa [[bandeja-reenviar]]. La persona responsable lo usó y pidió tres cambios, en sus palabras: el botón estorba, que salgan reenviar y reaccionar al pasar el mouse «como en WhatsApp» (además del menú de ahora) y que deje reenviar los videos pesados.

## Problem & why
- Al elegir mensajes, el botón «Reenviar» queda arriba, justo debajo de la flecha roja de la ficha, que lo tapa. Sin ver ese botón no se puede reenviar.
- Para reenviar o reaccionar hay que abrir un menú; en WhatsApp basta pasar el mouse.
- Un video que mandó el cliente y pesa más de 16 MB no se deja reenviar: WhatsApp (Meta) solo acepta 16 MB como video.

## Cost of not building it
Reenviar es difícil de usar a diario (botón tapado) y los videos pesados, que el CRM ya permite ver hasta 100 MB, no se pueden pasar a otro chat. El equipo tendría que descargarlos y volver a subirlos a mano.

## The cheapest alternative
Mover solo la flecha de la ficha hacia abajo. Arreglaría lo tapado, pero la persona pidió la barra abajo como WhatsApp, y no resuelve los videos ni los atajos.

## Goals
- La barra de selección va abajo, en el lugar del campo de escribir, con el botón «Reenviar» grande y llamativo.
- Al pasar el mouse sobre un mensaje salen una carita (reaccionar) y una flecha (reenviar), además del menú de siempre.
- Un video o audio de más de 16 MB y hasta 100 MB sale como archivo, como hace WhatsApp.

## Non-goals / out of scope
- Eliminar mensaje (Meta no permite borrar para el cliente).
- Atajos al pasar el mouse en pantallas táctiles: ahí sigue el menú.
- Reenviar archivos de más de 100 MB.

## Users & context
Asesores y gerentes del equipo que atienden chats de WhatsApp desde la bandeja, en computador y en móvil.

## What the user can do
Elegir uno o varios mensajes y pulsar «Reenviar» sin que nada lo tape; reaccionar o reenviar un mensaje desde su costado con el mouse; reenviar un video pesado.

## What result they get
Abajo aparece «N seleccionados» con un botón rojo grande «Reenviar»; el campo de escribir vuelve al cancelar con lo que se había escrito. Un video pesado llega al otro chat como archivo con su nombre y extensión. De más de 100 MB no sale y se explica por qué. Referencia aprobada: la captura de WhatsApp de la persona (barra «1 seleccionado» y flecha abajo).

## What it must respect
Las reglas de [[bandeja-reenviar]] (topes de 20 mensajes y 5 chats, ventana de 24 h, permisos, cuota de espacio). El menú de la esquina sigue igual. Los videos de menos de 16 MB siguen saliendo como video.

## How it proves it
Pruebas del servicio (video de 40 MB sale como archivo, 16 MB como video, sin nombre lleva extensión, 120 MB no sale y los demás mensajes sí) y pruebas de pantalla en los 5 tamaños (barra abajo y sin chocar con la flecha, borrador conservado, atajos al pasar el mouse). Verificación real con un video pesado: pendiente de la persona.

## Behaviour
Seleccionando: el campo de escribir se oculta (sigue montado) y se muestra la barra abajo. Al pasar el mouse sobre un mensaje reenviable o reaccionable, aparecen los atajos a su costado. Al reenviar un video o audio que pasa del tope de su clase, se manda como documento con el mismo nombre.

## Acceptance criteria
- Given un chat con mensajes, When se entra en la selección, Then el botón «Reenviar» queda en la parte baja de la pantalla, mide al menos 44 px y no se cruza con la flecha de la ficha.
- Given un borrador escrito, When se selecciona y se cancela, Then el borrador sigue ahí.
- Given un mensaje y un mouse, When se pasa por encima, Then salen «Reaccionar a este mensaje» y «Reenviar este mensaje» y funcionan.
- Given un video de 40 MB, When se reenvía, Then sale como documento con su nombre; de 16 MB, como video; de 120 MB, no sale y se avisa del tope de 100 MB.

## Points to clarify
- **suposición tomada** — el video pesado fallaba porque Meta no acepta más de 16 MB como video. *Base:* el límite documentado de Meta y cómo envía WhatsApp los videos grandes. *Riesgo:* si el error real era otro, se verá en el texto rojo del mensaje.
- **decisión diferida** — que la selección se conserve al cambiar de chat y volver.
