---
type: spec
title: Spec — A2 · Prueba de 5 días
description: QUÉ y POR QUÉ de que toda cuenta nueva nazca en prueba de 5 días, muestre cuánto le queda y avise al equipo el día 4 y el día 5.
tags: [sdd, spec, prueba, suscripcion, avisos]
timestamp: 2026-12-16T12:00:00Z
topic: sdd
slug: a2-prueba-5-dias
status: draft
branch: feat/a2-prueba-5-dias
---

# Spec — A2 · Prueba de 5 días

> Slug: `a2-prueba-5-dias` · Inherits: [constitution](../constitution.md) · Origen: ficha A2 de la etapa 01 y módulo M2 del PRD.
> Se escribió con el código ya hecho: el nivel de riesgo 2 (hay una migración) se conoció al medir el cambio. El contenido sale de la ficha y de lo que la persona responsable decidió en el chat: los avisos van a todo el equipo (2026-12-15) y la migración está aprobada (2026-12-16). La persona responsable aún no ha revisado este documento.

## Problem & why
Hoy la demo dura 3 días y el cliente no ve cuánto le queda ni recibe un recordatorio antes de que se le acabe. Sin eso no decide a tiempo si paga.

## Cost of not building it
Cuentas que se vencen sin enterarse y se pierden antes de pagar los 80.000 pesos mensuales.

## The cheapest alternative
Solo cambiar 3 por 5 días. No alcanza: la ficha pide contador y avisos, y sin ellos nadie sabe que la prueba corre.

## Goals
- Toda cuenta nueva nace en prueba con 5 días.
- Se ve «Te quedan N días» en el encabezado de todas las pantallas.
- El día 4 y el día 5 hay un aviso dentro de la app y otro al celular de todo el equipo.

## Non-goals / out of scope
- El bloqueo real al llegar a cero (A4, Juan Pablo): aquí la pantalla solo dice «Prueba vencida».
- Cambiar la fecha de las cuentas demo que ya existen.
- Cambiar `DIAS_DE_AVISO` (gracia de los planes de pago).
- Probar con una cuenta que se registra sola: espera A1 (registro público), que no está fusionada.

## Users & context
Dueño y equipo de una cuenta nueva, en celular o computador. El administrador de la plataforma nunca se bloquea.

## What the user can do
Ver cuántos días le quedan, tocar la pastilla para ir a pagar y cerrar el aviso dentro de la app.

## What result they get
Una pastilla «Te quedan N días»; el día 4 (quedan 2) y el día 5 (queda 1), un aviso con botón «Pagar ahora» y un push a cada persona activa del equipo.

## What it must respect
Regla 7 (cada cuenta solo toca lo suyo), regla 13 (contraste AA y toque de 44 px), regla 14 (respuesta bajo 400 ms), el silencio general de avisos de cada persona, y el estándar de celular. La migración solo agrega un campo con valor 0; no borra ni cambia filas.

## How it proves it
Vitest para el cálculo de días, el reclamo atómico del aviso y el reloj; Playwright en 360, 375, 390, 1024, 1366 y 1440 px; migración probada en una base limpia y `prisma migrate diff` sin diferencias.

## Behaviour
Día 4 = quedan 2 días; día 5 = queda 1 (mismo conteo que la pastilla). Un campo `pruebaAvisoDia` (0, 4 o 5) en la cuenta anota el último aviso enviado; se reclama con un cambio condicionado, así dos procesos nunca avisan dos veces. Un reloj cada 15 minutos avisa de 8:00 a 19:59 hora de Bogotá. Una fecha nueva de corte reinicia el campo. El push llega solo a quien activó avisos; el aviso dentro de la app no depende de eso.

## Acceptance criteria
- **C1.** Given una cuenta nueva, When se crea, Then vence a los 5 días.
- **C2.** Given una cuenta en prueba, When se abre cualquier pantalla, Then se ve «Te quedan N días», o «Prueba vencida» al llegar a cero.
- **C3.** Given el día 4 o el día 5, When el reloj corre dos veces o en dos procesos, Then el equipo recibe un solo push por día.
- **C4.** Given una persona con el silencio general encendido, When toca el aviso, Then no recibe el push.
- **C5.** Given una cuenta de pago o de otra empresa, When el reloj corre, Then no recibe aviso de prueba.
- **C6.** Given un celular de 375 px, When se abre cualquier pantalla, Then la pastilla cabe, se lee entera, mide 44 px de alto y no hay desplazamiento lateral.

## Points to clarify
Ninguno abierto. Falta confirmar con Juan Pablo el tope de IA del plan «Demo».
