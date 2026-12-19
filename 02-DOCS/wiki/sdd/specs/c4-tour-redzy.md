---
type: spec
title: Spec — Tour de bienvenida con Redzy (C4)
description: QUÉ y POR QUÉ del recorrido corto en el que Redzy señala Bandeja, Contactos, Embudo, Redzy y Ayuda; opcional, saltable, repetible desde Ayuda y que recuerda si la persona ya lo hizo.
tags: [sdd, spec, bienvenida, tour, redzy]
timestamp: 2026-12-19T15:00:00Z
topic: sdd
slug: c4-tour-redzy
status: approved
branch: feat/c4-tour-redzy
---

# Spec — Tour de bienvenida con Redzy (C4)

> Slug: `c4-tour-redzy` · Status: approved (la persona responsable la aprobó en el chat el 2026-12-19) · Created: 2026-12-19
> Inherits: [constitution](../constitution.md) · Tarea C4 de `etapa-01-tareas.md`, módulo M4 del PRD. Depende de C1 (bienvenida, ya fusionada).

## Problem & why
Un cliente nuevo cae en una app con muchas pantallas y no sabe por dónde empezar. La bienvenida (C1) ya ofrece «Hacer el tour», pero el botón está oculto porque el tour no existe.

## Cost of not building it
Los clientes nuevos se pierden entre pantallas en su primer minuto y el botón de la bienvenida sigue oculto. No se pierde información; se pierde activación.

## The cheapest alternative
Un video corto en «Aprende». Existe, pero no señala nada en la pantalla de la persona. Se construye el tour porque guía sobre la app real, en computador y en celular.

## Goals
- Recorrido de 5 pasos: Bandeja, Contactos, Embudo, Redzy y Ayuda, con una frase corta de Redzy por zona.
- «Saltar» siempre visible; opcional, nunca arranca solo.
- «Repetir tour» dentro de la sección Ayuda; la app recuerda si la persona ya lo hizo.

## Non-goals / out of scope
- Abrir el panel de Redzy dentro del tour (decidido: solo se le señala).
- Pasos de configuración o de primeros pasos (eso es C2).
- Tours distintos por pantalla o por cargo; solo se omiten las zonas que el cargo no ve.

## Users & context
Quien recibe la bienvenida (dueño y administrador la ven con tour) y cualquier persona desde Ayuda. En computador y en celular.

## What the user can do
- Hacer el tour desde la bienvenida o desde «Repetir tour» en Ayuda.
- Avanzar, volver, saltar (botón, Escape o deslizar hacia abajo en celular) y, en celular, deslizar de lado para avanzar o volver.

## What result they get
Una tarjeta de Redzy con el paso y su frase, y la zona iluminada: la barra lateral y la de arriba en computador; la barra de abajo en celular (el Embudo se señala en «Perfil», donde vive). Ayuda dice si ya hizo el tour.

## What it must respect
- Cambio de base de datos: una columna nueva y opcional `User.tourVistoAt`, sin tocar datos existentes. Nivel 2 en `rsc risk`.
- Es de la persona, no de la cuenta: el endpoint `POST /ayuda/tour/visto` solo toca la fila de quien lo pide; otra cuenta no entra.
- Estándar de celular: 375 px sin desplazamiento lateral, botones de 44 px o más, respuesta en menos de 400 ms, contraste AA, nada tapa la barra inferior.
- Lo que cada persona ve depende de su cargo: una zona que no existe para ese cargo se omite.

## How it proves it
Vitest (servicio y e2e del endpoint: sin sesión 401, solo toca a quien lo pide, `/auth/me` lo informa) y Playwright en los seis anchos, con 375 y 1366 revisados: pasos, anclajes por pantalla, «Saltar», Escape, deslizar, cargos, 44 px, 400 ms. Evidencia y capturas en `02-DOCS/wiki/ftd/c4-tour-redzy.md`.

## Decisions already made by the responsible person
- El paso de Redzy solo señala el botón, no abre el asistente.
- Migración `User.tourVistoAt` aprobada.

## Behaviour
- Redzy muestra los pasos en orden; solo cuenta los que existen en la pantalla de esa persona (por cargo y por ancho). Con ninguno, el tour no arranca.
- Terminar, saltar, Escape o deslizar hacia abajo cierran el tour y anotan «hecho» una sola vez; repetirlo no cambia la fecha.
- Mientras dura el tour, tocar fuera de la tarjeta no abre nada ni lo cierra. Dentro de un chat en celular no hay barra de abajo: el tour no inventa pasos.

## Acceptance criteria
- [x] «Hacer el tour» aparece en la bienvenida del dueño y administrador y arranca el tour; el asesor invitado no lo ve.
- [x] El tour recorre Bandeja, Contactos, Embudo, Redzy y Ayuda (5 pasos) y cada zona queda iluminada en la barra que se ve.
- [x] «Saltar» es visible en todos los pasos y mide 44 px o más.
- [x] «Repetir tour» está en Ayuda y dice si ya se hizo.
- [x] `POST /ayuda/tour/visto` sin sesión da 401 y solo cambia la fila de quien lo pide.
- [x] A 375 px y a 1366 px no hay desplazamiento lateral y el paso cambia en menos de 400 ms.

## Points to clarify
Ninguno abierto: las dos decisiones (Redzy solo se señala; migración aprobada) ya las tomó la persona responsable.
