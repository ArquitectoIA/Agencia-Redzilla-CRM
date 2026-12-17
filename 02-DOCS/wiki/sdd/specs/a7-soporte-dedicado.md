---
type: spec
title: Spec — A7 · Soporte dedicado
description: QUÉ y POR QUÉ del grupo de soporte de WhatsApp por cuenta, el número de asistencia editable y los videos de capacitación, todo desde el administrador.
tags: [sdd, spec, soporte, administrador]
timestamp: 2026-12-17T12:00:00Z
topic: sdd
slug: a7-soporte-dedicado
status: approved (la persona responsable aprobó el plan y la migración de tres tablas el 2026-12-17)
branch: feat/a7-soporte-dedicado
---

# Spec — A7 · Soporte dedicado

> Slug: `a7-soporte-dedicado` · Inherits: [constitution](../constitution.md) · Ficha: `etapa-01-tareas.md` (A7) · Módulo M15 · Detalle y pendientes: [decisions.md](../decisions.md) (2026-12-17) y [ficha FTD](../../ftd/a7-soporte-dedicado.md).

## Problem & why

El plan de pago promete un grupo de soporte dedicado, pero nada avisa al equipo cuando una cuenta paga ni hay dónde guardar el enlace del grupo. La ventana «Ayuda» ya sabe mostrarlo y no recibe nada. El número de asistencia se fija al compilar y los videos de «Aprende» no tienen dónde cargarse.

## Cost of not building it

Se vende un soporte dedicado que se crea a mano y se olvida, y cada cambio de número o de video exige que alguien programe y publique.

## The cheapest alternative

Que el equipo lleve una lista aparte y pegue los enlaces en la base de datos. Descartada: no avisa, no la ve el cliente y no sirve desde el celular.

## Goals

Que al primer pago el equipo sepa que debe crear el grupo, lo cierre pegando un enlace, y que el cliente lo vea; y que número y videos se cambien sin programar.

## Users & context

El equipo de la plataforma (en celular y en computador) y las personas de cada cuenta que abren «Ayuda».

## What the user can do

- Equipo: ver los grupos pendientes, pegar el enlace y marcarlo como creado; cambiar el número de asistencia; agregar, editar, ordenar y borrar videos.
- Cliente: abrir su grupo de soporte y ver los videos desde «Ayuda».

## What result they get

El primer pago de una cuenta crea un solo pendiente y avisa al celular de cada administrador de plataforma. Al pegar el enlace, el pendiente se cierra y la cuenta lo recibe junto con sus datos. El número del panel llega al ingreso, Perfil, Pagar y Ayuda.

## What it must respect

Cada cuenta recibe solo su enlace (regla 7); las rutas del panel son solo del equipo de la plataforma; el enlace debe empezar por `https://chat.whatsapp.com/`; leer número, enlace y videos no exige cuenta activa y el número se lee sin sesión; el módulo no toca tablas de otro (regla 4); todo cambio del equipo queda en auditoría; estándar de celular (reglas 13 y 14).

## How it proves it

Vitest (servicio, esquemas, aviso), prueba de punta a punta contra la base (un pendiente por primer pago, acceso de otra cuenta rechazado, cuenta bloqueada) y Playwright en 375 y 1366 px.

## Behaviour

El evento `billing.payment_confirmed` con `primerPago` crea la fila pendiente (repetirla no hace nada) y, solo si es nueva, avisa por usuario a cada administrador de plataforma. Guardar el enlace pasa la fila a «creado».

## Non-goals / out of scope

- Crear otra sección «Ayuda» (es de C1; esta tarea no mueve el botón ni «Aprende»).
- Crear el grupo de WhatsApp automáticamente.
- Pendientes de cuentas que pagaron antes de A7.
- Subir archivos de video: solo enlaces.

## Acceptance criteria

1. El primer pago de una cuenta crea un solo pendiente; un segundo pago o un aviso repetido no crean otro.
2. El aviso llega a cada administrador de plataforma por usuario, sin filtrar por cuenta.
3. Un enlace que no empiece por `https://chat.whatsapp.com/` se rechaza; uno válido marca el grupo como creado y queda en auditoría.
4. Una cuenta recibe solo su enlace; otra cuenta o una persona sin permiso recibe 403 en las rutas del panel.
5. Número, enlace y videos se leen con la cuenta bloqueada; el número, también sin sesión.
6. La pantalla «Soporte» entra al menú del celular, no se desplaza de lado a 375 px y sus botones miden al menos 44 px.

## Assumptions

- Cada persona del equipo activa los avisos desde el celular y el servidor tiene las llaves de avisos.
- Los videos de YouTube y Vimeo se ven dentro de la app; otros se abren como enlace.

## Points to clarify

Ninguno que bloquee: los pendientes están en `decisions.md`.
