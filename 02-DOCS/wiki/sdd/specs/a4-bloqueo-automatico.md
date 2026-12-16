---
type: spec
title: Spec — A4 · Bloqueo automático por falta de pago
description: QUÉ y POR QUÉ de que una cuenta vencida se bloquee sola en el servidor y vuelva sola al pagar.
tags: [sdd, spec, cobro, acceso]
timestamp: 2026-12-16T18:00:00Z
topic: sdd
slug: a4-bloqueo-automatico
status: clarified
branch: feat/a4-bloqueo-automatico
---

# Spec — A4 · Bloqueo automático por falta de pago

> Slug: `a4-bloqueo-automatico` · Inherits: [constitution](../constitution.md) · Origen: ficha A4 y módulo M3 de la etapa 01.
> Se escribió con el código ya hecho, porque el nivel de riesgo 2 (acceso y pagos) se conoció al medir el cambio. Las decisiones que tomó la persona responsable en el chat el 2026-12-16 están anotadas en `decisions.md`. Esta spec aún espera su revisión antes de fusionar.

## Problem & why
Hoy el «suspendido» solo se calcula en el navegador, con 3 días de gracia en planes de pago. El servidor no mira la fecha de vencimiento: con la cuenta vencida, la IA, los flujos, las secuencias, las difusiones y los recordatorios siguen funcionando y gastando. Poner `status = SUSPENDED` no sirve: cierra también pagar y desconectar.

## Cost of not building it
Cuentas que no pagan siguen usando IA y envíos a costa de la plataforma, y el equipo tiene que bloquearlas a mano una por una.

## The cheapest alternative
Dejar el bloqueo solo en el navegador. No alcanza: cualquiera con la sesión abierta, un flujo programado o la API pública seguiría usando todo.

## Goals
- Al vencer sin pago la cuenta queda bloqueada el mismo día, sin intervención del equipo.
- Bloqueada, solo se puede pagar, desconectar el WhatsApp y escribir a asistencia.
- La IA, los flujos, las secuencias, las difusiones, los recordatorios y la API pública se detienen en el servidor.
- Al pagar, la cuenta vuelve sola y todo queda como estaba.

## Non-goals / out of scope
- Borrar datos o mensajes de cuentas bloqueadas, o decidir cuánto tiempo se guardan (por decidir en el PRD).
- Cambiar el cobro (A3), los precios o los planes.
- Un proceso que marque cuentas como bloqueadas: se calcula por fecha.
- Cancelar las difusiones programadas cuya hora pasó durante el bloqueo.

## Users & context
Dueño, administrador y equipo de una cuenta que no pagó, en celular o computador. Administrador de la plataforma, que nunca queda bloqueado. Equipo de Redzy, que no debe intervenir.

## What the user can do
Con la cuenta bloqueada: ver su cuenta y la suscripción, pagar, ver sus canales y, si es dueño o administrador, desconectar el WhatsApp; también escribir a asistencia por WhatsApp. Todo lo demás responde «cuenta bloqueada».

## What result they get
Una sola pantalla con Redzy que explica en una frase qué pasó y qué se recupera al pagar, con «Pagar» como botón principal. Al pagar, la bandeja vuelve sin que el equipo haga nada.

## What it must respect
- Regla 7: cada cuenta se bloquea sola; otra cuenta no entra ni puede desconectar su canal. Regla 5: toca acceso y pagos, necesita aprobación humana.
- Los mensajes que llegan a una cuenta bloqueada **se guardan** (decisión de la persona responsable); los datos no se borran.
- Sin fecha de vencimiento, la cuenta nunca se bloquea. El administrador de plataforma nunca se bloquea.
- Estándar de celular: la pantalla cabe en una vista a 375 px, botones de 44 px, contraste AA y respuesta en menos de 400 ms (reglas 13 y 14).

## How it proves it
Vitest para la regla, el guardia, los canales y cada freno; una prueba de punta a punta contra la base de pruebas (bloqueo, permitidos, aislamiento y reactivación al pagar); Playwright de la pantalla a 375 y 1366 px.

## Behaviour
La cuenta está bloqueada cuando `planVenceEl` es igual o anterior a ahora. Se calcula al momento en un solo archivo del servidor; al pagar, A3 deja una fecha nueva y la cuenta vuelve sola. Con la cuenta bloqueada, `PATCH channels/:id` solo admite pasar el canal a desconectado.

## Acceptance criteria
- **C1.** Given una cuenta con la fecha vencida, When entra a cualquier ruta salvo cuenta, suscripción, pagar y canales, Then el servidor responde 403 con código `CUENTA_BLOQUEADA`.
- **C2.** Given una cuenta bloqueada, When el dueño pide desconectar el WhatsApp, Then se desconecta; When intenta cambiar otra cosa del canal, Then se rechaza.
- **C3.** Given una cuenta bloqueada, When llega un mensaje, Then se guarda y la IA, los flujos y las secuencias no responden.
- **C4.** Given una cuenta bloqueada, When vence una difusión, un recordatorio o un paso de flujo, Then no sale ningún envío y quedan pendientes.
- **C5.** Given una cuenta bloqueada, When paga, Then vuelve sola y todo está como estaba.
- **C6.** Given otra cuenta, When intenta ver o desconectar los canales de la bloqueada, Then no entra.
- **C7.** Given un celular de 375 px, When se abre una cuenta bloqueada, Then la pantalla cabe sin desplazarse y «Pagar» es el botón principal.

## Points to clarify
- Cuánto tiempo se guardan los datos de una cuenta bloqueada: por decidir en el PRD, sin borrado automático.
- Si una difusión programada vencida durante el bloqueo debe cancelarse al pagar en vez de salir tarde.
