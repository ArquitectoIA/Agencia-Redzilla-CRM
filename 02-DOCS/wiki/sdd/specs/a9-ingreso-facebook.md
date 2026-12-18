---
type: spec
title: Spec — A9 · Ingresar con Facebook
description: QUÉ y POR QUÉ de crear la cuenta o entrar con la cuenta de Facebook sin escribir contraseña, demostrando el correo con un código.
tags: [sdd, spec, autenticacion, facebook]
timestamp: 2026-12-18T12:00:00Z
topic: sdd
slug: a9-ingreso-facebook
status: clarified
branch: feat/a9-ingreso-facebook
---

# Spec — A9 · Ingresar con Facebook

> Ficha: `producto/etapa-01-tareas.md` (A9) · Módulo M1 de `producto/etapa-01-prd.md`. Reusa la base de A8 (`AuthIdentity`, sesión, pantallas).
> La persona responsable aprobó el 2026-12-18 el diseño y la migración de una tabla nueva.

## Problem & why
El botón «Facebook» del ingreso solo dice «muy pronto». Quien tiene Facebook en el teléfono tiene que inventarse otra contraseña.

## Cost of not building it
Más abandono al crear la cuenta, sobre todo en celular: quien usa Facebook tiene que inventar otra contraseña. El plan de la etapa 01 (M1) lo promete.

## The cheapest alternative
Dejar solo correo y contraseña y Google (A8). No cumple la ficha A9 ni el caso de uso «entrar con mi Facebook».

## Users & context
Dueños de negocio, muchos desde el celular, que ya tienen Facebook en el teléfono y ya usan Meta para WhatsApp.

## What the user can do
Tocar «Continuar con Facebook» en el ingreso o en el registro, dar permiso a Redzy en Facebook (solo nombre y correo), escribir o confirmar su correo y el nombre del negocio la primera vez, y poner el código de 6 números que llega a ese correo. Las veces siguientes entra con un toque.

## What result they get
Dentro de su cuenta (nueva, en prueba de 5 días, o la que ya tenía con ese correo), sin escribir contraseña.

## How it proves it
Vitest (unidades y e2e contra base propia, con un Facebook falso; con pruebas de que una cuenta no entra a otra) y Playwright a 375 px y 1366 px con un Facebook falso que levanta la propia prueba. La pantalla de permiso de Facebook y abrir su app en el teléfono son de Facebook y no se prueban en automático.

## Goals
- Crear la cuenta o entrar con Facebook sin escribir contraseña.
- Si el correo ya tiene cuenta, entrar a esa; nunca crear otra.
- Si Facebook no entrega correo, pedirlo antes de crear la cuenta.

## Non-goals
- Ingreso con Apple, desvincular Facebook, cambiar el correo de una cuenta.
- «Dar permiso una sola vez» junto con WhatsApp: no es posible (ver abajo).

## Out of scope
Ingreso con Apple, desvincular Facebook, cambiar el correo de una cuenta, aviso automático de eliminación de datos de Meta.

## What it must respect
Constitución 3, 5, 7, 9, 10, 13 y 14. Cada cuenta ve solo sus datos. Estándar de celular. Autenticación y migración: aprobación humana antes de fusionar.

## Behaviour
- `GET /auth/facebook/start` guarda `state` en una cookie `httpOnly` de 10 minutos y manda a Facebook pidiendo solo `public_profile,email`. La vuelta (`/callback`) exige el mismo `state` y termina siempre en una pantalla fija de Redzy.
- Se reconoce a la persona por el identificador de Facebook (`AuthIdentity`, `provider='facebook'`). Quien ya lo tiene entra directo.
- Primera vez: no se crea ni se une nada. Se guarda lo que Facebook dijo (15 minutos, un solo uso) y la pantalla pide correo y nombre del negocio. **Facebook no dice si el correo está verificado**, así que ni el que entrega ni el que escribe la persona sirve hasta que ponga el código de 6 números que llega a ese buzón (10 minutos, máximo 3 envíos por ingreso y 3 por correo, 5 intentos). Los topes cuentan por correo y no se reinician (se leen y se escriben bajo candado, así que peticiones simultáneas no los superan; como mucho 3 códigos por correo cada 15 minutos y 5 intentos por código, o sea 15 intentos sobre 1.000.000): volver a entrar con Facebook o cambiar el correo no borra lo ya mandado ni los intentos gastados (la fila queda, bloqueada, hasta que vence a los 15 minutos). El código se guarda mezclado con la llave del enlace, que no se guarda.
- Con el código bueno: si ese correo ya tiene cuenta, se une la identidad de Facebook a ella y se entra (no se crea otra; si ya está unida a otra cuenta de Facebook, no se entra); si no, se crea la cuenta verificada, sin contraseña, con la persona como dueña. Un registro pendiente por correo y contraseña de ese correo se descarta.
- La respuesta de «mandar el código» es la misma tenga o no cuenta ese correo.
- Sin `META_APP_ID` y `META_APP_SECRET` el botón avisa «no disponible».

## Why a code and not a link
Con un enlace, alguien podría escribir el correo de otra persona y, si esta lo toca, unir la cuenta de Facebook del atacante a la de la víctima. El código se escribe en la misma pantalla que lo pidió.

## «Dar permiso una sola vez»
Ingreso con Facebook y conexión de WhatsApp usan la misma aplicación de Meta, pero son dos flujos y dos pantallas de permiso: el ingreso pide nombre y correo; WhatsApp pide permisos del negocio. No se pueden unir.

## Acceptance criteria
- Given una persona sin cuenta, When toca Facebook, confirma el correo con el código y escribe el negocio, Then queda dentro de su cuenta nueva, verificada y sin contraseña.
- Given un correo de Facebook que ya tiene cuenta, When no pone el código, Then no se une ni entra.
- Given un correo con cuenta (otras mayúsculas), When pone el código, Then entra a esa y no se crea otra.
- Given Facebook sin correo, When la persona lo escribe y lo confirma, Then se crea la cuenta con ese correo.
- Given un `state` ajeno, un código equivocado (5 veces), vencido o un enlace usado/inventado, Then no entra; dos peticiones a la vez crean una sola cuenta.
- Given otra cuenta, When intenta leer la creada con Facebook, Then recibe 403 (y a la inversa).
- Given 375 px y 1366 px, Then nada se desplaza de lado, lo táctil mide al menos 44 px y el botón principal queda a la vista.

## Points to clarify
- **decisión tomada** — código por correo y no enlace, y siempre (incluso si Facebook da correo): Facebook no dice si el correo está verificado. Aprobada por la persona responsable el 2026-12-18.
- **suposición tomada** — los topes (3 códigos y 5 intentos por correo cada 15 minutos) bastan frente a 1.000.000 de códigos; el mismo nivel que el registro por correo. *Riesgo:* bajo; con más tráfico se lleva a Redis.
- **decisión diferida** — pasar la app de Meta a «Activo» y registrar la dirección de retorno (la persona responsable).
- **decisión diferida** — si quien entra con Facebook debe ver su estado en «Perfil» (hoy solo Google).
