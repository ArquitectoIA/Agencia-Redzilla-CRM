---
type: spec
title: Spec — Etiquetas de día del chat que no se pisan
description: QUÉ y POR QUÉ de que la etiqueta del día («Jueves 3 de diciembre», «Hoy») se quede arriba al desplazarse sin montarse sobre las de otros días.
tags: [sdd, spec]
timestamp: 2026-12-06T10:00:00Z
topic: sdd
slug: bandeja-etiquetas-de-dia
status: clarified
branch: fix/etiquetas-de-dia-chat
---

# Spec — Etiquetas de día del chat que no se pisan

## Problem & why
En un chat de varios días, al desplazarse hacia arriba o abajo, las etiquetas de día («Jueves 3 de diciembre», «Hoy») se amontonaban en la parte de arriba y sus letras se pisaban (se leía «Jueves · Hoy · …iembre»). La persona responsable lo mandó en una captura. Causa: cada etiqueta se pega arriba por sí sola y ninguna soltaba a la anterior.

## Cost of not building it
Es un defecto visible en cualquier chat de más de un día, que es casi todos. Afea la bandeja, la parte más usada, y hace pensar que algo está roto.

## The cheapest alternative
Quitar el efecto de «pegarse arriba» y dejar las etiquetas fijas en su sitio. Es lo más simple y elimina el choque, pero se pierde saber de qué día es lo que se está leyendo cuando se baja por un día largo.

## Goals
- La etiqueta del día visible se queda pegada arriba mientras se lee ese día.
- Al llegar el día siguiente, su etiqueta empuja a la anterior; nunca se montan.

## Non-goals / out of scope
- Cambiar el texto o el formato de las etiquetas («Hoy», «Ayer», día de la semana).
- Cambiar los separadores de «mensajes nuevos».
- Cualquier otra parte de la bandeja.

## Users & context
Todo el equipo, al leer conversaciones largas en la bandeja, en computador y en celular.

## What the user can do
Abrir un chat de varios días y desplazarse por él.

## What result they get
Siempre hay una sola etiqueta de día pegada arriba, la del día que se está leyendo. Cuando termina ese día, la etiqueta del siguiente la empuja hacia arriba como en WhatsApp, sin que dos etiquetas se toquen. Referencia: la captura que mandó la persona, con las letras de «Jueves», «Hoy» y «diciembre» pisadas.

## What it must respect
El orden y el contenido de los mensajes, el separador de «mensajes nuevos», seleccionar para reenviar, citar, reaccionar, el desplazamiento al último mensaje y la carga de mensajes anteriores. No cambia ningún dato ni el servidor.

## How it proves it
Prueba de pantalla que abre un chat de cuatro días (con mensajes justo antes y después de medianoche, para que el corte de día sea el local) y recorre todo el desplazamiento midiendo las etiquetas: nunca se solapan, cada una queda dentro del bloque de su día y la del día que se está leyendo queda pegada arriba. También se comprobó que la prueba falla si se rompe el efecto «pegada» sin quitar su clase. El separador de «mensajes nuevos» se comprueba en `historial.spec.ts`, ahora también en su orden (antes del primer mensaje nuevo). Se comprobó que **falla con el código anterior** (dos etiquetas pisadas 24,5 px al llegar a 1080 px de desplazamiento) y pasa con el nuevo, en los cinco tamaños de pantalla. Además, las pruebas de pantalla de burbujas, citar, reenviar, historial, búsqueda y stickers siguen en verde.

## Behaviour
Los mensajes se reparten por día (en la hora de quien mira) y cada día se dibuja en su propio bloque con su etiqueta; la etiqueta solo se pega arriba dentro de su bloque.

## Acceptance criteria
- Given un chat de cuatro días, When se abre, Then hay exactamente cuatro etiquetas y la del día actual dice «Hoy».
- Given ese chat, When se desplaza de arriba abajo en pasos de 120 px, Then en ningún momento dos etiquetas visibles se solapan.
- Given ese chat, When se desplaza, Then cada etiqueta queda siempre dentro del bloque de su propio día.
- Given un chat con mensajes nuevos sin leer, When se abre, Then el separador de nuevos sigue apareciendo antes del primer mensaje nuevo.

## Points to clarify
- **suposición tomada** — los días se agrupan por la hora local de quien mira. *Base:* así se calculaba antes la etiqueta de cada día. *Riesgo:* ninguno nuevo.
- **decisión diferida** — que al tocar la etiqueta del día se pueda saltar a una fecha.
