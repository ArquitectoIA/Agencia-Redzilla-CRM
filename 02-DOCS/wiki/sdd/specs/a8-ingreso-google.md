---
type: spec
title: Spec — A8 · Ingresar con Google
description: QUÉ y POR QUÉ de crear la cuenta o entrar con la cuenta de Google en dos toques, sin escribir contraseña.
tags: [sdd, spec, autenticacion, google]
timestamp: 2026-12-17T12:00:00Z
topic: sdd
slug: a8-ingreso-google
status: clarified
branch: feat/a8-ingreso-google
---

# Spec — A8 · Ingresar con Google

> Ficha: `producto/etapa-01-tareas.md` (A8) · Módulo M1 de `producto/etapa-01-prd.md`.
> La persona responsable confirmó el 2026-12-17: al crear la cuenta con Google se pide el nombre del negocio en un paso corto («lo recomendado y luego se pueda cambiar el nombre»; el cambio ya existe en Ajustes) y la migración queda aprobada.

## Problem & why
El botón «Google» del ingreso solo dice «muy pronto». Quien llega desde el celular tiene que inventarse otra contraseña para empezar.

## Cost of not building it
Más abandono al crear la cuenta, sobre todo en celular. A9 (Facebook) reusaría la misma base.

## The cheapest alternative
Dejar solo correo y contraseña. No cumple el plan de la etapa 01 ni el caso de uso «entrar con mi cuenta de Google».

## Goals
- Crear la cuenta o entrar con Google en dos toques.
- Si el correo ya tiene cuenta en Redzy, entrar a esa; nunca crear otra.
- Que quien entró con Google pueda ponerse una contraseña después, si quiere.

## Non-goals / out of scope
- Ingreso con Facebook (A9) y con Apple.
- Cambiar el correo de una cuenta ni desvincular Google.
- Rediseñar la página de ingreso (solo se suma lo mínimo, con el mismo estilo).

## Users & context
Dueños de negocio, muchos desde el celular, que ya tienen una cuenta de Google en el teléfono.

## What the user can do
Tocar «Continuar con Google» en el ingreso o en el registro, elegir su cuenta en Google, escribir el nombre de su negocio la primera vez, y ponerse una contraseña desde «Perfil» cuando quiera.

## What result they get
Dentro de su cuenta (nueva, en prueba de 5 días, o la que ya tenía), sin escribir contraseña ni confirmar el correo.

## What it must respect
Constitución 3, 5, 7, 9, 10, 13 y 14. Cada cuenta ve solo sus datos. El estándar de celular. Autenticación y migración: aprobación humana antes de fusionar.

## How it proves it
Vitest (unidad y e2e contra base propia, con un Google falso) y Playwright a 375 px y 1366 px con un Google falso que levanta la propia prueba. El selector de cuentas del teléfono es de Google y no se prueba en automático.

## Behaviour
- El botón abre `GET /auth/google/start`, que guarda `state`, `nonce` y PKCE en una cookie `httpOnly` de 10 minutos y manda a Google con el selector de cuentas.
- La vuelta (`GET /auth/google/callback`) exige el mismo `state` y el mismo `nonce`, valida emisor, destinatario y vencimiento del token y que el correo esté verificado por Google; termina siempre en una pantalla fija de Redzy, nunca en una dirección recibida.
- Se reconoce a la persona por el identificador estable de Google; la primera vez, por el correo en minúsculas y solo si Google lo da por verificado. Si ese correo ya está unido a otra cuenta de Google, no entra.
- Persona nueva: se guarda lo que dijo Google (15 minutos, un solo uso) y se pide el nombre del negocio, ya escrito con el nombre de la persona. Al enviarlo se crea la cuenta verificada, sin correo de confirmación y sin contraseña, con la persona como dueña.
- Un registro pendiente por correo y contraseña con ese mismo correo se descarta: gana quien lo demostró con Google.
- Quien no tiene contraseña puede crearla con el enlace por correo de «Crear contraseña nueva» (desde «Perfil»); así una sesión robada no puede fijarla.
- Quien entra sin ninguna cuenta activa ya no cae en el panel de empresas: se le avisa.
- Sin `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` el botón avisa que no está disponible. En producción el servidor de Google de pruebas se ignora.

## Acceptance criteria
- Given una persona sin cuenta, When toca Google y escribe el nombre del negocio, Then queda dentro de su cuenta nueva, verificada, sin contraseña y sin correo de confirmación.
- Given un correo que ya tiene cuenta (con otras mayúsculas), When entra con Google, Then entra a esa cuenta y no se crea otra.
- Given un correo que Google no da por verificado, When vuelve a Redzy, Then no entra ni se une a ninguna cuenta.
- Given un `state` o un `nonce` que no es el suyo, When vuelve a Redzy, Then no entra.
- Given cualquier dirección o parámetro de retorno, When vuelve a Redzy, Then termina en una pantalla de Redzy.
- Given un enlace del nombre del negocio usado, vencido o inventado, When se usa, Then se rechaza; dos peticiones a la vez crean una sola cuenta.
- Given una cuenta creada con Google, When otra cuenta intenta leerla, Then recibe 403 (y a la inversa).
- Given quien entró con Google, When pide crear contraseña, Then recibe un enlace por correo y después entra con las dos formas.
- Given 375 px y 1366 px, When se usa el recorrido, Then nada se desplaza de lado, los botones táctiles miden al menos 44 px y el botón principal queda a la vista.

## Points to clarify
- **suposición tomada** — la identidad se valida por sus datos y no por su firma, porque llega directo de Google por una conexión segura (OpenID Connect Core 3.1.3.7). *Riesgo:* ninguno si el canal es seguro.
- **suposición tomada** — una cuenta de Google de un dominio de trabajo entra con el correo que ese dominio le dio por verificado. *Riesgo:* el habitual del ingreso con Google.
- **decisión diferida** — desvincular Google o cambiar el correo (fuera de la etapa 01).
- **decisión diferida** — pasar la aplicación de Google de «Pruebas» a «En producción» antes de abrirla al público (la persona responsable, junto con el cliente OAuth).
