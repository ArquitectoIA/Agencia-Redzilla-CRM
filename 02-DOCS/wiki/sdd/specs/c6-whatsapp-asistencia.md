---
type: spec
title: Spec — C6 · WhatsApp de asistencia
description: QUÉ y POR QUÉ del botón de ayuda fijo que abre el WhatsApp del equipo de Redzy.
tags: [sdd, spec, soporte]
timestamp: 2026-12-13T21:00:00Z
topic: sdd
slug: c6-whatsapp-asistencia
status: approved
approved: 2026-12-14 (persona responsable, en el chat)
branch: feat/c6-whatsapp-asistencia
---

# Spec — C6 · WhatsApp de asistencia

> Slug: `c6-whatsapp-asistencia` · Status: draft (pendiente de que la apruebe la persona responsable) · Created: 2026-12-13
> Inherits: [constitution](../constitution.md) · Origen: ficha C6 y módulo M13 de la etapa 01.
> Se escribió con el código ya hecho: el nivel de riesgo 2 se conoció al medir el cambio. El contenido sale de la ficha.

## Problem & why
El plan Básico se vende sin intervención del equipo. Quien se traba conectando su número o pagando no tiene a quién escribir desde dentro de la app.

## Cost of not building it
Pruebas abandonadas sin que el equipo se entere, y cuentas bloqueadas sin camino visible para pedir ayuda.

## The cheapest alternative
Dejar el enlace «Soporte» del menú de perfil. No alcanza: hay que saber que está ahí y el mensaje no dice de qué cuenta es.

## Goals
- Un botón de ayuda siempre visible abre el WhatsApp del equipo de Redzy.
- El equipo sabe de qué cuenta le escriben.

## Non-goals / out of scope
Cambiar el número o guardar el enlace del grupo desde el administrador (A7). Videos de capacitación (C5). Crear el grupo de WhatsApp.

## Users & context
Cualquier persona con sesión en una cuenta, en celular o computador, también en prueba o bloqueada.

## Qué podrá hacer el usuario
Tocar «Ayuda» desde cualquier pantalla y escribir por WhatsApp; pedir ayuda desde «Conectar un canal».

## Qué resultado obtiene
WhatsApp abre el chat del equipo con «Hola, necesito ayuda con Redzilla CRM. Mi cuenta es «…».» En prueba lee «Al pagar tendrás un grupo de soporte dedicado»; después del pago ve el enlace al grupo o «Tu grupo estará listo pronto».

## Qué debe respetar
No tapar la barra inferior, la barra de escribir ni los avisos. Estándar de celular (375 px, áreas de 44 px). No cambia permisos ni el ingreso. Sin cambios de servidor ni de base de datos.

## Cómo lo demuestra
`frontend/e2e/ayuda-whatsapp.spec.ts` en todos los anchos, capturas a 375 y 1366 px en el PR y el número presente en lo compilado.

## Behaviour
- El botón está en todas las pantallas con sesión, incluida Suscripción con la cuenta bloqueada.
- El número sale de `NEXT_PUBLIC_SOPORTE_WHATSAPP` al compilar; sin él, WhatsApp pide elegir el contacto.
- El botón de la pantalla de ingreso usa el mismo número.

## Acceptance criteria
- [ ] Dada una cuenta con sesión, cuando abre cualquier pantalla, entonces ve «Ayuda» y su enlace lleva el nombre de la cuenta.
- [ ] Dada una cuenta bloqueada, cuando entra, entonces ve «Ayuda» en Suscripción.
- [ ] Dada una conversación abierta, cuando la barra de escribir crece, entonces el botón no la cruza.
- [ ] Dada la ventana «Conectar un canal», cuando se abre, entonces trae su enlace de ayuda.
- [ ] Dada una cuenta en prueba, cuando abre «Ayuda», entonces lee el aviso del grupo y no ve enlace de grupo.
- [ ] Dada una cuenta que pagó, cuando abre «Ayuda», entonces ve el enlace del grupo si existe, o «Tu grupo estará listo pronto».

## Points to clarify
- **suposición tomada** — el botón abre un cuadrito con «Escribir por WhatsApp» en vez de saltar directo. *Base:* el texto del grupo necesita dónde verse; se avisó a la persona antes de programar.
- **suposición tomada** — «pagó» significa que la cuenta no está en el plan de prueba. *Base:* es el dato que hoy existe.
- **decisión diferida** — de dónde llega el enlace del grupo (A7).
