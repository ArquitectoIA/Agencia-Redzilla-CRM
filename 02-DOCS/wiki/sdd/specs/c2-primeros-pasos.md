---
type: spec
title: Spec — Primeros pasos en el Resumen (C2)
description: QUÉ y POR QUÉ de la lista «Primeros pasos» del Resumen para cuentas nuevas: cinco pasos que se marcan solos, barra de avance y desaparición al completarse.
tags: [sdd, spec, inicio, onboarding, m4]
timestamp: 2026-12-18T19:00:00Z
topic: sdd
slug: c2-primeros-pasos
status: approved
branch: feat/c2-primeros-pasos
---

# Spec — Primeros pasos en el Resumen (C2)

> Slug: `c2-primeros-pasos` · Status: approved (la persona responsable aprobó el alcance, la respuesta sobre «conocer a Redzy» y la migración en el chat el 2026-12-18) · Created: 2026-12-18
> Inherits: [constitution](../constitution.md) · Módulo M4 de `02-DOCS/wiki/producto/etapa-01-prd.md`, tarea C2 de `etapa-01-tareas.md`.

## Problem & why
Una cuenta nueva abre un Resumen lleno de cifras en cero y no sabe por dónde empezar. Sin una guía corta, muchas no conectan su WhatsApp ni invitan al equipo, y no llegan a ver el valor del producto.

## Cost of not building it
Cuentas nuevas que se quedan sin configurar y abandonan en la prueba de 5 días (A2). No se pierde información: es costo de activación.

## The cheapest alternative
Un texto fijo en el Resumen con enlaces, sin marcar nada. No sirve: no sabe qué ya se hizo, no desaparece y se vuelve ruido para quien ya configuró. Se acepta el costo de dos columnas nuevas para que la lista sea honesta.

## Goals
- Una lista de cinco pasos arriba del Resumen: conectar WhatsApp, revisar la IA, invitar al equipo, enviar el primer mensaje y conocer a Redzy.
- Cada paso se marca solo al cumplirse; barra de avance; la lista desaparece al completarse.
- En celular, un paso por fila con su botón y el avance a la vista sin desplazarse.

## Non-goals / out of scope
- El tour de Redzy (C4) y la ventana de bienvenida (C1, ya hecha).
- Ocultar la lista a mano o volver a mostrarla una vez completada.
- Mostrar la lista a cuentas que ya existen.

## Users & context
Propietario y administrador de una cuenta nueva, en computador y celular.

## What the user can do
- Ver el avance y ir a cada paso con su botón. No hay nada que marcar a mano.
- Un asesor o un observador invitado no ve pasos de configuración.

## What result they get
Tarjeta «Primeros pasos» con «N de 5», barra de avance y cinco filas; los pasos hechos se tachan y dicen «Hecho»; con los cinco hechos, la tarjeta ya no sale.

## What it must respect
- Los números de práctica (simulados) no cuentan como WhatsApp conectado.
- «Primer mensaje» cuenta solo mensajes de una persona (`senderType USER`), nunca notas.
- «Equipo» cuenta otra persona activa o una invitación vigente que no sea del propietario.
- Mientras no exista el tour (C4), «conocer a Redzy» se cumple al abrir la pantalla de IA, igual que «revisar la IA».
- Las cuentas actuales no ven la lista: el interruptor nace apagado y solo se enciende al crear una cuenta.
- Cada cuenta ve y cumple solo lo suyo (regla 7): una cuenta ajena recibe 403 y no cambia nada.
- Celular: botones de al menos 44 px, nada se desplaza de lado, texto que baja de línea, contraste AA (reglas 13 y 14).
- Cambio de base de datos: tres columnas en `Account` en dos migraciones aprobadas (`primerosPasosActivos` y `iaRevisadaAt` con valor por defecto; `primerosPasosCompletadosAt` opcional). Nivel 2 en `rsc risk`.

## How it proves it
Vitest: estado de la lista según cada paso, cuenta antigua, asesor, asesor que abre la IA, consulta por cuenta; las tres consultas de datos (práctica no cuenta, notas no cuentan, invitación vigente). Prueba de punta a punta con la base real: sin sesión 401, otra cuenta 403 y sin cambios, asesor sin lista, cuenta antigua sin lista. Playwright a 375 y 1366 px: cinco pasos, avance, botones de 44 px, sin desplazamiento de lado, marca sola, desaparece, aviso de la IA una sola vez. La migración se prueba en una base limpia y con `prisma migrate diff` sin diferencias.

## Behaviour
- Una cuenta nueva (registro propio o creada desde el panel) nace con el interruptor encendido; el servidor calcula el estado de la lista al pedirla y la web la vuelve a pedir al volver a la pantalla.
- Pasos calculados: WhatsApp real conectado, equipo (otra persona o invitación vigente), primer mensaje de una persona. Paso por abrir la IA: se anota la fecha en la cuenta la primera vez que propietario o administrador abre la pantalla de IA; cumple «revisar la IA» y «conocer a Redzy».
- Con los cinco cumplidos, la respuesta marca la lista como no visible y el servidor anota la fecha de completada; desde entonces la lista no vuelve a salir aunque un paso deje de cumplirse.

## Acceptance criteria
1. Given una cuenta nueva, When su propietario abre el Resumen, Then ve «0 de 5» y los cinco pasos pendientes.
2. Given un canal de WhatsApp de práctica, When se calcula la lista, Then «conectar WhatsApp» sigue pendiente; con un canal real conectado, queda hecho.
3. Given una invitación vigente o una segunda persona activa, When se calcula la lista, Then «invitar al equipo» queda hecho.
4. Given solo una nota interna, When se calcula la lista, Then «primer mensaje» sigue pendiente; con un mensaje de una persona, queda hecho.
5. Given el propietario que abre la pantalla de IA, When vuelve al Resumen, Then «revisar la IA» y «conocer a Redzy» están hechos y el aviso se mandó una sola vez.
6. Given los cinco pasos hechos, When abre el Resumen, Then la lista ya no se muestra, y si después un paso deja de cumplirse (p. ej. se desconecta el WhatsApp) sigue sin mostrarse.
7. Given una cuenta que ya existía, When abre el Resumen, Then no ve la lista.
8. Given un asesor o un observador, When abre el Resumen o la pantalla de IA, Then no ve la lista y no cumple ningún paso.
9. Given otra cuenta, When pide o cumple los pasos de esta, Then recibe 403 y nada cambia.
10. Given 375 px y 1366 px de ancho, When se ve la lista, Then cada botón mide al menos 44 px, nada se desplaza de lado y la barra de avance se ve sin bajar.

## Points to clarify
- Con C4, «conocer a Redzy» pasará a cumplirse al terminar o saltar el tour, con su propio campo (anotado en `decisions.md`).
