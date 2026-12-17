---
type: spec
title: Spec — A6 · Control de cuentas y pagos
description: QUÉ y POR QUÉ de que el equipo de Redzy vea el estado, los días y los pagos de cada cuenta, pueda extender la prueba, activar y suspender con motivo, y edite el precio y los límites de cada plan.
tags: [sdd, spec, admin, cobro, planes]
timestamp: 2026-12-17T21:00:00Z
topic: sdd
slug: a6-control-cuentas
status: draft
branch: feat/a6-control-cuentas
---

# Spec — A6 · Control de cuentas y pagos

> Slug: `a6-control-cuentas` · Status: draft (pendiente de aprobación de la persona responsable) · Created: 2026-12-17
> Inherits: [constitution](../constitution.md) · Ficha A6 de `etapa-01-tareas.md` y módulo M15 de `etapa-01-prd.md`. Depende de A3 (cobro con Bold), A4 (bloqueo por falta de pago) y A5 (límites del plan).
> Esta spec se escribió después de construir la primera parte, con lo que la persona responsable ya había decidido en el chat el 2026-12-17 (activar hasta una fecha; aprobación de la migración del precio). El seguimiento de la construcción está en `wiki/ftd/a6-control-cuentas.md`.

## Problem & why
«Empresas» solo deja cambiar plan, periodo y fecha, y activar o suspender con un interruptor: no se sabe en qué estado está cada cuenta, cuántos días le quedan ni qué pagó, y una suspensión no deja motivo ni autor. El estado se calculaba solo en la web. El precio del plan estaba escrito en el código, así que cambiarlo exigía publicar una versión.

## Cost of not building it
El equipo no puede acompañar a las cuentas por vencer ni resolver un pago dudoso sin entrar a la base. Sin motivo ni autor, no hay quién responda por una suspensión y la auditoría de Diego (G3) queda ciega. Cambiar un precio cuesta una publicación.

## The cheapest alternative
Mirar la base de datos a mano y suspender con el interruptor existente. No sirve: no deja motivo ni autor, no muestra pagos, y no se puede pedir a una persona no técnica.

## Goals
- Ver, por empresa, el estado (en prueba, activa, vencida, suspendida), los días que le quedan, la fecha de renovación y su historial de pagos de Bold.
- Extender la prueba, activar y suspender, anotando siempre el motivo, con autor y cuenta en la auditoría.
- Editar desde el mismo lugar el precio mensual y los límites de cada plan.

## Non-goals / out of scope
- El tope diario de IA: ya se edita en «IA de la plataforma» (`PlanAiCap`); aquí solo hay un enlace.
- Cobros a los contactos de los clientes (`PersonPayment`): no son pagos a Redzy.
- Reembolsos, cobros manuales o editar un pago de Bold.
- Crear planes nuevos con nombre propio: se editan Básico y Profesional (y cualquier plan que ya tenga fila).
- Poner autor y motivo en las rutas viejas `plan`, `plan-vence` y `plan-periodo` (queda anotado como pendiente).

## Users & context
El equipo de la plataforma (operadores), en computador y en celular. Nadie más: ninguna ruta nueva responde a quien no es operador.

## What the user can do
- Ver el estado de cada cuenta, sus días restantes, su fecha de renovación y sus pagos.
- **Extender la prueba** de una cuenta Demo sumando de 1 a 30 días.
- **Activar** una cuenta hasta la fecha que escriba (decisión de la persona responsable): queda activa y al día hasta ese día; una Demo pasa a Básico.
- **Suspender** una cuenta.
- Las tres piden un motivo (mínimo 5 letras).
- Editar precio mensual y topes (WhatsApp, personas, contactos activos) de un plan.

## What result they get
- Estados: **En prueba** (Demo con fecha por llegar), **Activa**, **Vencida** (llegó la fecha de renovación: es la cuenta bloqueada por falta de pago de A4, que puede entrar a pagar) y **Suspendida** (cortada a mano: cierra la app y la API pública). Suspendida manda sobre las demás.
- Cada acción deja en `AuditLog` quién la hizo (operador), sobre qué cuenta y con qué motivo.
- El precio guardado es el que cobra «Pagar» y el que se ve en «Suscripción» y en «Empresas».

## What it must respect
- Solo el operador: toda ruta nueva rechaza con 403 a quien no lo es (regla 7).
- Los pagos salen de `SubscriptionPayment` (A3) y los topes de `PlanLimit` (A5): no hay tablas nuevas; el tope de IA sigue en `PlanAiCap`.
- Suspender usa `SUSPENDED`; el bloqueo por falta de pago sigue siendo el de A4 (por fecha), para no quitarle a la cuenta la posibilidad de pagar.
- Cambio de base de datos aprobado el 2026-12-17: una columna `PlanLimit.monthlyPriceCop` (vacío = por definir). El Básico queda en 80.000, el valor que ya se cobraba: el cobro no cambia al migrar.
- Un plan sin precio definido no se cobra (se avisa), en vez de cobrar un valor inventado. La Demo no se edita y paga el precio del Básico.
- Celular (375 px) y computador (1366 px): cada empresa es una tarjeta con su estado y sus botones; ninguna tabla ancha; botones de 44 px; ventanas que suben desde abajo; textos que bajan de línea (reglas 13 y 14).

## How it proves it
Vitest del servidor: estado y días por cuenta, cada acción (días, fecha, motivo, 404, ya suspendida), historial de pagos, catálogo de planes y su precio, «Pagar» con el precio del plan, y que cada ruta de los tres controladores nuevos responde 403 a quien no es operador. Playwright a 375 y 1366 px: estado y días, las tres acciones, pagos, editor de planes, validaciones, 403 y 400 por API, sin desplazamiento de lado.

## Behaviour
- Principal: el operador abre «Empresas», ve cada cuenta con su estado, días y fecha; toca «Extender», «Activar» o «Suspender», escribe el motivo (y los días o la fecha) y confirma; el estado se actualiza y la acción queda en la auditoría con su nombre.
- Pagos: «Pagos» abre el historial de esa cuenta (valor, estado, periodo que cubre, referencia); sin pagos, lo dice en una frase.
- Planes: en el bloque «Planes» escribe el precio y los topes de un plan y guarda; las empresas de ese plan muestran el valor nuevo y «Pagar» cobra ese valor.
- Borde: sin motivo (o con menos de 5 letras) el botón queda apagado y el servidor responde 400; extender solo vale para una Demo no suspendida; activar pide una fecha posterior a hoy y a menos de 3 años; suspender una cuenta ya suspendida avisa; un precio vacío deja el plan por definir; la Demo no se edita.
- Error: una cuenta que no existe da 404; quien no es operador recibe 403 en toda ruta nueva; un plan sin precio no se cobra y se explica.

## Acceptance criteria
1. Given cuentas en prueba, activa, vencida y suspendida, When el operador abre «Empresas», Then cada una muestra su estado, los días que le quedan (un día a medias cuenta como uno; 0 si venció) y su fecha.
2. Given una Demo con 2 días, When el operador extiende 7 días con motivo, Then le quedan 9, sigue «En prueba» y la auditoría guarda operador, cuenta, días y motivo.
3. Given una cuenta vencida, When el operador la activa hasta una fecha futura con motivo, Then queda «Activa» hasta esa fecha (una Demo pasa a Básico) y la auditoría lo guarda.
4. Given una cuenta activa, When el operador la suspende con motivo, Then queda «Suspendida», la acción no se repite sobre una ya suspendida, y activarla de nuevo la deja al día.
5. Given cualquiera de las tres acciones sin motivo válido, When se envía, Then el servidor responde 400 y no cambia nada.
6. Given una cuenta con pagos de Bold, When el operador abre «Pagos», Then ve solo los de esa cuenta, el más reciente primero, con estado, valor y periodo.
7. Given el bloque «Planes», When el operador cambia el precio y los topes de Profesional y guarda, Then se guardan, «Empresas» muestra el valor nuevo y la auditoría trae el antes y el después.
8. Given un plan sin precio, When su cuenta toca «Pagar», Then no se crea ningún pago y se explica que el precio está por definir.
9. Given alguien que no es operador, When llama a cualquier ruta nueva (acciones, pagos, planes), Then recibe 403.
10. Given 375 px y 1366 px, When se abre «Empresas», Then no hay desplazamiento de lado, cada empresa es una tarjeta en celular, los botones miden al menos 44 px y ningún texto se corta.

## Points to clarify
- Precio del plan Profesional: sigue «por definir» hasta que el equipo lo escriba.
- Quién lee la auditoría (G3, Diego): acciones `account.suspended`, `account.trial_extended`, `account.activated` y `plan.updated`.
