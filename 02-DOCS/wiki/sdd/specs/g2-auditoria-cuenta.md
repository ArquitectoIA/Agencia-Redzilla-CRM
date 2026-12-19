---
type: spec
title: Spec — G2 Auditoría de la cuenta
description: QUÉ y POR QUÉ de la pantalla «Auditoría» en Ajustes, con quién hizo qué (persona, IA, Redzy o automático), filtros y paginación.
tags: [sdd, spec, auditoria]
timestamp: 2026-12-19T10:00:00Z
topic: sdd
slug: g2-auditoria-cuenta
status: clarified
branch: feat/g2-auditoria-cuenta
---

# Spec — G2 Auditoría de la cuenta

> Slug: `g2-auditoria-cuenta` · Status: clarified · Created: 2026-12-19
> Inherits: [constitution](../constitution.md) · Ficha G2 (`etapa-01-tareas.md`), módulo M12 (`etapa-01-prd.md`).
> La migración de `AuditLog` (columnas `actorKind`, `sourceId` y su índice) la aprobó la persona responsable en el chat el 2026-12-19. D2 ya está en `desarrollo` (PR #315).

## Problem & why

El registro de quién cambió qué ya se guarda, pero solo se ve dentro de la ficha de cada contacto. El dueño no puede ver en un lugar quién hizo qué en su cuenta, ni distinguir si lo hizo una persona, la IA, Redzy o un flujo automático. Además hoy no se anota lo que etiqueta la IA ni lo que hace un flujo, y sin sesión el registro quedaba sin cuenta ni autor.

## Cost of not building it

Un malentendido con el equipo («¿quién movió esta venta?») o con lo automático no se puede aclarar, y la promesa de que todo lo que hacen la IA y Redzy queda a la vista no se cumple.

## The cheapest alternative

Seguir mirando ficha por ficha. No sirve: no hay lista de toda la cuenta ni forma de filtrar por persona, fecha o tipo.

## Goals

- Pantalla «Auditoría» en Ajustes, visible solo para dueño y administradores.
- Lista de quién hizo qué y cuándo, con quién actuó claro: persona, la IA, Redzy (con quién lo aprobó) o automático (con el flujo que lo originó).
- Filtros por persona, fecha, tipo de acción y quién lo hizo; páginas que cargan al bajar.
- Anotar lo que etiqueta la IA y lo que hacen los flujos (etiquetas, cambio de etapa).

## Non-goals / out of scope

Lo que el equipo de Redzy hace sobre cada cuenta (G3, queda marcado `PLATFORM` y no se muestra aquí); cambios de chat (`AssignmentLog`); otras acciones de la IA (respuestas, resúmenes); mostrar el contenido crudo del cambio.

## Users & context

Dueño y administradores de la cuenta, en escritorio y celular.

## What the user can do

Abrir Ajustes → Auditoría, filtrar por persona, fecha, tipo de acción y quién lo hizo, y abrir una acción para ver su detalle.

## What result they get

Una lista, lo más reciente primero, con fecha, quién, qué hizo y sobre qué; en celular, tarjetas con los filtros en una hoja inferior.

## What it must respect

Cada cuenta ve solo la suya (otra cuenta no entra); solo dueño y administradores; el registro no se edita ni se borra; el `diff` no sale en crudo (puede traer datos personales o ajustes completos); lo automático dice el flujo; estándar de celular (375 y 1366 px, 44 px táctiles, nada se corta ni se desplaza de lado).

## How it proves it

Pruebas de unidad (frases seguras, filtros, cursor, origen de IA y flujos), pruebas HTTP del servidor (rol, otra cuenta, paginación, sin `diff`) y Playwright en los 6 anchos.

## Behaviour

`GET /audit` devuelve páginas con cursor `(createdAt, id)` de la cuenta de la sesión, sin lo de la plataforma, con frases ya hechas. La IA y los flujos anotan con `logFor` y su origen; Redzy sale de su línea de `AuditLog` con quien aprobó.

## Acceptance criteria

- El dueño ve quién hizo qué y cuándo, sea una persona, la IA o Redzy, y lo filtra por persona, fecha y tipo de acción.
- Gerente, asesor y observador reciben 403; otra cuenta no ve ni filtra lo ajeno.
- Una etiqueta puesta por un flujo figura como automática con su flujo, no como IA.
- Ninguna respuesta trae el `diff` ni datos personales de una ficha.
- La migración `20270106090000_g2_auditoria_cuenta` aplica en base limpia y rellena lo antiguo.

## Points to clarify

Ninguno abierto.
