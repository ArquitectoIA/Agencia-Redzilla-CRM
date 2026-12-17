---
type: spec
title: Spec — C1 · Ventana de bienvenida y sección Ayuda
description: QUÉ y POR QUÉ de la bienvenida del primer ingreso y de la nueva sección «Ayuda».
tags: [sdd, spec, bienvenida, ayuda]
timestamp: 2026-12-17T14:00:00Z
topic: sdd
slug: c1-bienvenida
status: approved
approved: 2026-12-17 (persona responsable, en el chat)
branch: feat/c1-bienvenida
---

# Spec — C1 · Ventana de bienvenida y sección Ayuda

> Slug: `c1-bienvenida` · Origen: ficha C1 y módulo M4 de la etapa 01.
> Hereda: [constitution](../constitution.md). Se escribió con el código ya hecho: el nivel de riesgo 2 (migración y sesión) se conoció al medir el cambio. La persona responsable decidió en el chat los dos puntos abiertos.

## Problem & why
Quien abre una cuenta nueva no sabe por dónde empezar, y lo primero que ve en el celular es el aviso de instalar la app. Tampoco existe una sección «Ayuda»: el botón de las barras solo abre una ventana.

## Cost of not building it
Cuentas nuevas que abandonan en el primer minuto y un tour (C4) y unos primeros pasos (C2) sin puerta de entrada.

## The cheapest alternative
Dejar el aviso de instalar como primera pantalla. No alcanza: no saluda, no ofrece la llamada y no distingue a la persona nueva de la que ya conoce la app.

## Goals
- En el primer ingreso Redzy saluda por el nombre y ofrece el tour, la llamada gratis o explorar.
- Sale antes que el aviso de instalar la app.
- Existe la sección «Ayuda» y desde ella se reabre la bienvenida.

## Non-goals / out of scope
El tour (C4: «Hacer el tour» queda oculto hasta entonces), la lista de primeros pasos (C2), el aviso de instalar como franja (U5), el administrador de videos (A7).

## Users & context
Cualquier persona que entra por primera vez a una cuenta, en celular o computador. Quien ya existe al desplegar no la ve.

## Qué podrá hacer el usuario
Elegir «Agendar llamada gratis» (abre un calendario de Google Meet) o «Explorar por mi cuenta»; cerrar la ventana; abrir «Ayuda» desde las barras y desde ahí volver a ver la bienvenida.

## Qué resultado obtiene
Una ventana con Redzy y su nombre (hoja a pantalla completa en celular). Al cerrarla de cualquier forma no vuelve a salir. «Ayuda» muestra WhatsApp, el grupo de soporte, «Ver la bienvenida otra vez» y «Aprende».

## Qué debe respetar
- Sale una vez por persona, no por cuenta; la marca es de la persona y ningún endpoint toca la de otra (regla 7).
- No usa `lastLoginAt` para saber el primer ingreso.
- No tapa «Suscripción» ni la pantalla de la cuenta bloqueada, y no se da por vista ahí.
- El asesor invitado ve una versión más corta, sin llamada.
- Estándar de celular: 375 px, botones de 44 px o más, nada se desplaza de lado, contraste AA.
- Migración aprobada por la persona responsable; da por vista la bienvenida a quien ya existe.

## Cómo lo demuestra
`backend/src/modules/ayuda/bienvenida.service.spec.ts`, `backend/test/bienvenida.e2e-spec.ts` (otra persona no la toca, sin sesión se rechaza) y `frontend/e2e/bienvenida.spec.ts` en todos los anchos, con capturas a 375 y 1366 px en el PR.

## Behaviour
- `GET /auth/me` devuelve `bienvenidaVista`; `POST /ayuda/bienvenida/vista` marca solo la fila de quien llama y no mueve la primera fecha.
- La ventana sale antes que el aviso de instalar, que espera a que se cierre.
- El enlace de la llamada es `NEXT_PUBLIC_LLAMADA_URL` (https); sin él, el botón escribe por WhatsApp.
- «Ayuda» es la página `/ayuda`; sigue abierta con la cuenta bloqueada.

## Acceptance criteria
- [x] Dada una persona que entra por primera vez, cuando abre la app, entonces Redzy la saluda por el nombre con la llamada y explorar.
- [x] Dada la bienvenida abierta en un celular que no instaló la app, entonces el aviso de instalar espera a que se cierre.
- [x] Dada una persona que la cerró de cualquier forma, entonces no vuelve a salir y se anota una sola vez.
- [x] Dada otra persona de otra cuenta, entonces su marca no cambia; sin sesión, el endpoint responde 401.
- [x] Dada la cuenta bloqueada o la pantalla Suscripción, entonces no sale ni se da por vista.
- [x] Dado el botón «Ayuda» de cualquier barra, entonces lleva a `/ayuda`, desde donde se reabre la bienvenida.
- [x] Dada la pantalla a 375 px, entonces nada se desplaza de lado y los botones miden al menos 44 px.

## Points to clarify
- **decisión tomada** — «Agendar llamada gratis» abre un calendario de Google Meet. *Base:* la persona responsable, 2026-12-17.
- **decisión tomada** — una vez por persona. *Base:* la persona responsable, 2026-12-17.
- **decisión diferida** — el enlace real del calendario se define al desplegar (`NEXT_PUBLIC_LLAMADA_URL`).
