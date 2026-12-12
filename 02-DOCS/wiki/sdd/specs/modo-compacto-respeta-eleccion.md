---
type: spec
title: Spec — El Modo Compacto respeta lo que cada persona eligió al iniciar sesión
description: QUÉ y POR QUÉ de dejar de forzar el Modo Compacto en cada inicio de sesión.
tags: [sdd, spec, bandeja, modo-compacto, auth]
timestamp: 2026-12-12T12:00:00Z
topic: sdd
slug: modo-compacto-respeta-eleccion
status: approved
branch: fix/modo-compacto-respeta-eleccion
---

# Spec — El Modo Compacto respeta lo que cada persona eligió al iniciar sesión

> Slug: `modo-compacto-respeta-eleccion` · Inherits: [constitution](../constitution.md)
> La persona responsable lo pidió en el chat el 2026-12-12 («sí hacer eso») tras la PR 253.

## Problem & why
El formulario de inicio de sesión enciende el Modo Compacto cada vez que alguien entra. Quien lo apagó a propósito lo ve encendido otra vez en cada ingreso, lo que contradice que la plataforma recuerde lo que cada persona elige. Desde la PR 253 el Modo Compacto ya entra encendido de fábrica, así que ese forzado no aporta nada y solo pisa la elección.

## Cost of not building it
Cada ingreso deshace la elección de quien prefiere el menú abierto: tiene que volver a apagarlo todos los días. Es una molestia pequeña pero repetida, y deja a medias la regla de «lo que el cliente haga se recuerda».

## The cheapest alternative
Dejarlo como está y avisar a la gente de que lo apague otra vez al entrar. No sirve: es justo la molestia que se quiere quitar.

## Goals
- Iniciar sesión no cambia el Modo Compacto: queda como lo dejó la persona.
- Quien nunca lo tocó lo ve encendido (valor de fábrica).

## Non-goals / out of scope
- Tocar cualquier otra parte del inicio de sesión (credenciales, sesión, cuentas, redirección).
- Cambiar el valor de fábrica o el resto de lo que hace el Modo Compacto.

## Users & context
Cualquier persona del equipo que entra a la plataforma desde el navegador.

## What the user can do
Apagar el Modo Compacto, cerrar sesión, volver a entrar y encontrarlo apagado. Lo mismo si lo dejó encendido.

## What result they get
Tras iniciar sesión, el interruptor «Modo Compacto» de la barra superior y el menú lateral de la Bandeja están como los dejó. Referencia: el comportamiento descrito por la persona responsable en el chat.

## What it must respect
- El Modo Compacto de fábrica es encendido y se guarda por navegador (PR 253).
- El inicio de sesión debe seguir llevando a la Bandeja (o a empresas) igual que ahora.
- La decisión de la PR 253 de no tocar el inicio de sesión sin esta aprobación.

## How it proves it
Una prueba e2e: apagar el Modo Compacto, cerrar sesión, volver a entrar y comprobar que sigue apagado; con navegador limpio, entra encendido. Más tipado, lint y las pruebas de inicio de sesión existentes.

## Behaviour
Al terminar un inicio de sesión correcto con cuentas, el formulario ya no escribe el Modo Compacto. Solo guarda la sesión, precarga la sección y navega.

## Acceptance criteria
- **C1.** Given Modo Compacto apagado, When la persona cierra sesión y vuelve a entrar, Then sigue apagado.
- **C2.** Given un navegador sin elección guardada, When inicia sesión, Then el Modo Compacto está encendido.
- **C3.** Given un inicio de sesión correcto, When termina, Then la persona llega al mismo destino que antes.

## Points to clarify
- **suposición tomada** — el valor de fábrica encendido basta para quien nunca eligió. *Base:* la PR 253. *Riesgo:* ninguno visible.
