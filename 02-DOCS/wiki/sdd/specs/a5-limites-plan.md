---
type: spec
title: Spec — A5 · Límites del plan
description: QUÉ y POR QUÉ de los topes del plan Básico (números, personas y contactos activos), sus barras de uso en Suscripción y el aviso al 80 %.
tags: [sdd, spec, billing, plan-limits]
timestamp: 2026-12-16T15:00:00Z
topic: sdd
slug: a5-limites-plan
status: approved (la persona responsable confirmó topes, «contacto activo», regla del mensaje entrante y la migración el 2026-12-16)
branch: feat/a5-limites-plan
---

# Spec — A5 · Límites del plan

> Slug: `a5-limites-plan` · Inherits: [constitution](../constitution.md) · Ficha: `etapa-01-tareas.md` (A5) · Detalle y pendientes: [decisions.md](../decisions.md) (2026-12-16) y [ficha FTD](../../ftd/a5-limites-plan.md).

## Problem & why

Hoy solo el tope diario de IA se aplica. Una cuenta del plan Básico puede conectar más números, invitar más personas y crear contactos sin límite, y la pantalla «Suscripción» no muestra cuánto se usa. El plan se vende con 1 número, 3 personas y 5.000 contactos activos: sin tope no hay nada que ampliar ni cobrar.

## Cost of not building it

El plan Básico no se diferencia de uno mayor, el equipo no tiene base para vender más capacidad y el cliente se entera del límite solo cuando algo falla.

## The cheapest alternative

Solo mostrar las barras sin impedir nada. Descartada: la tarea exige que el sistema impida pasar los topes.

## Goals

Que el plan Básico tenga topes reales, visibles y avisados, sin quitarle nada a nadie.

## Users & context

El propietario y los administradores de una cuenta del plan Básico (en celular o en computador) y el equipo de Redzilla, que edita los topes desde el administrador (A6).

## What the user can do

- Ver en «Suscripción» cuánto usa de números, personas y contactos activos.
- Recibir un aviso al llegar al 80 % de cada límite.
- Al llegar al tope, leer qué se alcanzó y cómo seguir (escribir a asistencia).

## What result they get

El sistema no deja agregar más allá del tope en números (1), personas (3, contando invitaciones pendientes) y contactos activos (5.000: no fusionados, con alta o conversación en los últimos 90 días).

## What it must respect

Un mensaje que llega siempre crea su contacto; las cuentas que ya superan un tope no pierden nada; los canales de prueba no cuentan; reconectar el número existente no se impide; cada cuenta ve y cuenta solo lo suyo (regla 7); los topes salen de la tabla `PlanLimit` que edita A6.

## How it proves it

Vitest (servicio, números, personas, contactos, aviso), prueba de punta a punta contra la base (uso, topes y aislamiento entre cuentas) y Playwright en 375 y 1366 px.

## Behaviour

Antes de crear, el servicio cuenta el uso y compara con el tope del plan. Si cabe, deja pasar y revisa si se llegó al 80 % (un aviso por límite, reiniciado cuando el uso baja). Si no cabe, responde 403 con código `PLAN_LIMIT`. El mensaje entrante nunca pasa por esa revisión.

## Non-goals / out of scope

- La pantalla del administrador para editar topes y precio (A6, Edwin).
- Mostrar el mensaje de tope dentro del asistente de conexión de WhatsApp (B1).
- Cambiar el tope diario de IA (sigue en `PlanAiCap`).
- Quitar o archivar nada de una cuenta que ya pasó un tope.

## Acceptance criteria

1. Con el tope lleno, invitar, reactivar a alguien, conectar un número de WhatsApp, crear un contacto a mano, importar o crear por `POST v1/people` responde 403 con `code: PLAN_LIMIT` y un mensaje que dice qué se alcanzó y cómo seguir.
2. Un mensaje entrante crea su contacto aunque la cuenta esté en el tope de contactos.
3. Una importación que no cabe se rechaza entera y dice cuántos caben.
4. `GET billing/limits` entrega el uso de la cuenta activa y ninguna otra.
5. Al llegar al 80 % se avisa una sola vez por límite a propietario y administradores; el aviso se reinicia cuando el uso baja.
6. «Suscripción» muestra tres barras apiladas legibles a 375 px, sin desplazarse de lado, con botón de asistencia de al menos 44 px.

## Assumptions

- «Cómo seguir» hoy es escribir a asistencia (no hay otro plan para comprar).
- El tope se revisa antes de crear, sin bloqueo entre altas simultáneas: puede pasarse por una o dos unidades.

## Points to clarify

Ninguno que bloquee: los pendientes están en `decisions.md`.
