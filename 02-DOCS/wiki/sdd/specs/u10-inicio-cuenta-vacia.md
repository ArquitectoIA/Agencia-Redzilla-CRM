---
type: spec
title: Spec — Inicio de la cuenta vacía (U10)
description: QUÉ y POR QUÉ de que una cuenta incompleta entre directo al Resumen, con los «Primeros pasos» arriba de todo y en la primera vista del celular.
tags: [sdd, spec, inicio, onboarding, m4, ingreso]
timestamp: 2026-12-18T21:00:00Z
topic: sdd
slug: u10-inicio-cuenta-vacia
status: approved
branch: fix/u10-inicio-cuenta-vacia
---

# Spec — Inicio de la cuenta vacía (U10)

> Slug: `u10-inicio-cuenta-vacia` · Status: approved (la persona responsable la aprobó en el chat el 2026-12-18) · Created: 2026-12-18
> Inherits: [constitution](../constitution.md) · Módulo M4 de `02-DOCS/wiki/producto/etapa-01-prd.md`, arreglo U10 de `etapa-01-tareas.md`. Depende de C2 (ya fusionada).

## Problem & why
La lista «Primeros pasos» (C2) existe, pero quien entra a una cuenta nueva llega a la Bandeja y no la ve. Si abre el Resumen, el saludo grande y sus cuatro botones ocupan casi toda la primera vista del celular y la lista queda abajo. En celular el Resumen ni siquiera está en la barra: se abre desde «Perfil» o «Más».

## Cost of not building it
Las cuentas nuevas siguen sin ver su guía y no configuran su WhatsApp ni su equipo durante la prueba de 5 días (A2). No se pierde información: es costo de activación.

## The cheapest alternative
Dejar todo como está y poner un aviso en la Bandeja que lleve al Resumen. Se descarta: agrega un elemento nuevo a la pantalla más usada y no resuelve el celular. Cambiar el destino de entrada cuesta pocas líneas y no agrega pantallas.

## Goals
- Quien configura una cuenta incompleta entra directo al Resumen, no a la Bandeja.
- Los «Primeros pasos» van arriba de todo el Resumen.
- En celular, mientras haya lista, el saludo se achica y la lista ocupa la primera vista.
- La lista no aparece de golpe empujando la pantalla mientras carga.

## Non-goals / out of scope
- Qué cuentas ven la lista y cómo se marca cada paso: ya lo decide el servidor (C2); no cambia.
- Cambios de servidor, endpoints o base de datos: no hay.
- La barra inferior del celular («Más», tarea aparte), la bienvenida (C1) y el tour (C4).
- La entrada por invitación del equipo y el panel de empresas: siguen a la Bandeja y a Empresas como hoy.
- La contraseña nueva tras recuperarla (`clave/nueva`): sigue a la Bandeja.
- Ocultar las cifras y las gráficas del Resumen en una cuenta vacía: quedan debajo, como hoy.

## Users & context
Propietario y administrador de una cuenta nueva o incompleta, en celular (375 px) y computador (1366 px). Asesores, observadores y cuentas completas no cambian.

## What the user can do
- Entrar a su cuenta (correo, Google, cuenta recién creada o abrir la raíz `/`) y ver de inmediato los primeros pasos.
- Ir a cada paso con su botón, sin desplazarse en el celular.

## What result they get
- Cuenta incompleta: aterriza en `/inicio` con la tarjeta «Primeros pasos» como primer bloque; en celular el saludo queda de una línea y sin botones grandes.
- Cuenta completa, asesor, observador o servidor que no contesta: aterriza en la Bandeja, como hoy.

## What it must respect
- La decisión de entrar al Resumen la toma el servidor (`GET /ayuda/primeros-pasos`, campo `visible`); la web no la deduce.
- La pregunta se hace con la sesión ya guardada y la cuenta activa. Si el servidor tarda más de 1,5 s o falla, se entra a la Bandeja: ningún ingreso se bloquea ni falla por esta pregunta.
- No cambia quién puede entrar ni a qué cuenta: solo la ruta de destino. Quien no tiene cuenta activa sigue sin poder entrar, y el equipo de la plataforma sigue yendo a Empresas.
- Cada cuenta ve solo lo suyo (regla 7): no hay endpoint nuevo; se reutiliza el de C2, que ya prueba que otra cuenta recibe 403.
- Una cuenta recién creada (correo, Google o Facebook) también pregunta al servidor: nace incompleta, así que entra a `/inicio`; quien ya tenía cuenta y entra por Facebook sigue la regla común (cuenta completa o asesor, a la Bandeja).
- Mientras la lista carga se pinta una reserva del mismo tamaño; para el asesor no se pide la lista ni se pinta reserva, y si la consulta falla la reserva se quita de inmediato (sin reintentos). Sin sesión de cuenta activa tampoco hay reserva. Quien tiene la lista oculta (cuenta completa) ve un breve ajuste al llegar la respuesta en una carga en frío; es un costo aceptado.
- La raíz `/` no espera más de 5 s a restaurar la sesión.
- Celular: botones de al menos 44 px, nada se desplaza de lado, textos que bajan de línea, nada tapa la barra inferior, contraste AA y respuesta en menos de 400 ms (reglas 13 y 14).
- `barras-por-defecto.spec.ts` y `primeros-pasos.spec.ts` siguen pasando.
- Riesgo: nivel 2 en `rsc risk` por tocar archivos de ingreso (`auth`); necesita aprobación humana.

## How it proves it
Playwright a 375 y 1366 px (`inicio-cuenta-vacia.spec.ts`): lista antes del saludo; saludo achicado y primer paso dentro de la primera vista en celular; botones de 44 px; reserva que ocupa el mismo lugar que la lista; la raíz va a `/inicio` con pasos pendientes y a la Bandeja con la cuenta completa o con el servidor caído; el asesor entra a la Bandeja y no pide la lista; ingreso real por correo termina en `/inicio`. Se actualizan a propósito `registro`, `ingreso-google` e `ingreso-facebook` (cuenta nueva termina en `/inicio`). Pasan los archivos vecinos de ingreso, bienvenida, ayuda y barras. `pnpm lint` y `pnpm build` del frontend limpios. Sin cambios de servidor, no hay Vitest nuevo.

## Behaviour
- Tras el ingreso por correo o por Google, con la sesión ya guardada, se pregunta por los primeros pasos y se entra a `/inicio` si faltan, o a la Bandeja si no. En el ingreso por correo la pregunta corre mientras suenan las animaciones.
- La raíz `/` hace lo mismo: restaura la sesión, pregunta y redirige; sin sesión, la Bandeja pide ingresar como antes.
- Al terminar el registro (correo, Google o Facebook) se aplica la misma regla: la cuenta nueva sale incompleta y entra a `/inicio`.
- En el Resumen, la tarjeta va primero; con lista visible o aún cargando, el saludo se achica solo en pantallas menores a 768 px.

## Acceptance criteria
1. Given un propietario de cuenta incompleta, When ingresa con correo o con Google, Then termina en `/inicio` con «Primeros pasos» visible.
2. Given una cuenta recién creada por correo, Google o Facebook, When termina el registro, Then entra a `/inicio`.
3. Given que abre `/` con la cuenta incompleta, Then va a `/inicio`; con la cuenta completa, a la Bandeja.
4. Given que el servidor no contesta, tarda más de 1,5 s o falla al preguntar, When ingresa (correo, Google o raíz), Then entra a la Bandeja y el ingreso no falla.
5. Given un asesor, When ingresa o abre su Resumen, Then entra a la Bandeja y no ve ni pide la lista.
6. Given 375 px, When se abre el Resumen con la lista, Then el saludo no muestra párrafo ni botones y el primer paso con su botón (≥ 44 px) se ve sin bajar.
7. Given 1366 px, When se abre el Resumen con la lista, Then la lista está arriba del saludo y el saludo conserva sus botones.
8. Given que la lista está cargando, When llega la respuesta, Then ocupa el mismo lugar que la reserva y el resto de la pantalla no se mueve.
9. Given 375 px y 1366 px, Then no hay desplazamiento horizontal.
10. Given una cuenta sin sesión de plataforma ni cuentas activas, When ingresa, Then no entra, como hoy.

## Points to clarify
- Ninguno abierto. Decisión de la persona responsable (2026-12-18): una cuenta incompleta entra directo al Resumen, solo propietario y administrador.
