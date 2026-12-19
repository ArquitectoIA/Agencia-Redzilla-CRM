---
type: spec
title: Spec — G3 · Auditoría del administrador
description: QUÉ y POR QUÉ del registro de lo que el equipo de Redzy hace sobre cada cuenta y de la entrada con motivo.
tags: [sdd, spec, admin, auditoria, accesos]
timestamp: 2026-12-19T12:00:00Z
topic: sdd
slug: g3-auditoria-admin
status: draft
branch: feat/g3-auditoria-admin
---

# Spec — G3 · Auditoría del administrador

> Slug: `g3-auditoria-admin` · Inherits: [constitution](../constitution.md) · Origen: ficha G3 y módulo M15 de la etapa 01.
> Se escribió con el código ya hecho: el nivel de riesgo 2 (toca accesos) se conoció al medir el cambio. Las decisiones salen de lo que la persona responsable respondió en el chat el 2026-12-19 y quedaron en `decisions.md`.

## Problem & why
El equipo de Redzy actúa sobre las cuentas de los clientes (crear, suspender, activar, extender la prueba, cambiar plan, entrar a verlas, poner llaves de IA), pero parte de eso se anotaba sin autor, parte no se anotaba y «Entrar» no dejaba rastro. El PRD (M15) dice que el equipo no entra a una cuenta sin que quede registro.

## Cost of not building it
No se puede saber quién hizo qué sobre una cuenta ni por qué; un acceso del equipo a los datos de un cliente pasaría sin huella.

## The cheapest alternative
Pedir el motivo solo en la web. No alcanza: la API seguiría dejando entrar al operador sin anotar nada.

## Goals
- Toda acción del equipo sobre una cuenta queda con autor, cuenta y, cuando cambia su estado, motivo.
- Entrar a ver una cuenta ajena pide el motivo y el servidor lo exige.
- El equipo consulta el registro desde el panel, por empresa, por persona, por tipo de acción y por fecha.

## Non-goals / out of scope
- Que el dueño de la cuenta vea estas acciones: es del panel interno (decidido el 2026-12-19).
- Anotar el tope diario por plan y las llaves propias de cada cuenta (el módulo de IA no usa la auditoría).
- Una migración: no se agregan campos ni índices.

## Users & context
El equipo de Redzy (administradores de la plataforma) en computador y celular.

## What the user can do
Entrar a ver una empresa indicando el motivo (desde «Empresas» o desde el selector de la barra lateral) y consultar «Auditoría».

## What result they get
Una lista de tarjetas con qué se hizo, sobre qué empresa, quién y cuándo, y el motivo si lo hubo; las llaves de IA de la plataforma aparecen en la misma lista.

## What it must respect
Regla 7: cada endpoint nuevo prueba que otra cuenta (o quien no es del equipo) no entra. Regla 2: pruebas Vitest y Playwright (375 y 1366 px). El estándar de celular. La auditoría de la cuenta (G2) no debe mostrar estas acciones. No cambia el acceso de los miembros ni de las agencias.

## How it proves it
Vitest del servicio, del guard y de la consulta; e2e del backend contra base propia; Playwright de la pantalla y del diálogo en celular y computador.

## Behaviour
Las acciones del equipo se guardan con autor y sin `accountId`; la cuenta afectada va en `entityId`. El operador que no es miembro de una cuenta pasa solo si anotó un «entrar» suyo a esa cuenta en las últimas 8 horas; si no, recibe 403 `ENTRADA_SIN_MOTIVO`. La consulta aguanta lo ya guardado sin autor.

## Acceptance criteria
- **C1.** Given una acción del equipo, When se guarda, Then lleva autor y no `accountId`.
- **C2.** Given un operador sin entrada anotada, When pide los datos de una cuenta de la que no es miembro, Then recibe 403 `ENTRADA_SIN_MOTIVO`.
- **C3.** Given un motivo de menos de 5 letras, When intenta entrar, Then se rechaza.
- **C4.** Given quien no es del equipo, When consulta la auditoría o intenta entrar, Then recibe 403.
- **C5.** Given anotaciones viejas sin autor, When se consulta, Then aparecen con su cuenta.
- **C6.** Given un celular de 375 px, When se abre «Auditoría», Then se ve en tarjetas, sin desplazar de lado, con los filtros en una hoja inferior.

## Points to clarify
Ninguno abierto.
