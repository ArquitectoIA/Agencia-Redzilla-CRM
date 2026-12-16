---
type: spec
title: Spec — U2 · Precalificación con frases reales
description: QUÉ y POR QUÉ de que la ficha muestre solo frases que dijo el cliente, nunca texto interno del sistema.
tags: [sdd, spec, ia, contactos]
timestamp: 2026-12-14T20:00:00Z
topic: sdd
slug: u2-frases-precalificacion
status: draft
branch: fix/u2-frases-precalificacion
---

# Spec — U2 · Precalificación con frases reales

> Slug: `u2-frases-precalificacion` · Inherits: [constitution](../constitution.md) · Origen: ficha U2 y módulo M7 de la etapa 01.
> Se escribió con el código ya hecho: el nivel de riesgo 2 (hay una migración) se conoció al medir el cambio. El contenido sale de la ficha y de lo que la persona responsable respondió en el chat el 2026-12-14 (limpiar también las fichas ya guardadas). La persona responsable aún no ha revisado este documento.

## Problem & why
La ficha mostraba como frase del cliente el texto interno «[Contexto del CRM]…». Además, ninguna cita se comprobaba contra lo que el cliente escribió.

## Cost of not building it
El dueño y sus asesoras ven texto del sistema donde esperan las palabras del cliente, y dejan de confiar en la ficha.

## The cheapest alternative
Solo ocultar el texto en pantalla. No alcanza: seguiría guardado y se le reenviaría a la IA como precalificación conocida.

## Goals
- La ficha muestra solo frases que dijo el cliente.
- El texto interno nunca se muestra ni queda guardado.

## Non-goals / out of scope
- Cambiar proveedores o el prompt de la IA (tarea D4).
- Detectar citas viejas inventadas que no tengan texto interno.

## Users & context
Dueño y asesoras que leen la ficha en celular o computador.

## What the user can do
Abrir la ficha del contacto, desde la hoja o desde el chat, y leer la precalificación.

## What result they get
Cada dato con la frase del cliente que lo respalda, completa; sin frase real, el dato sin cita.

## What it must respect
Regla 7 (cada empresa ve solo sus datos), regla 2 (pruebas) y el estándar de celular. La migración no borra filas.

## How it proves it
Vitest para la validación y la IA de prueba, e2e de la migración en base de pruebas y Playwright de las dos fichas.

## Behaviour
La cita se compara con los mensajes entrantes sin distinguir tildes, mayúsculas ni comillas. Una cita vacía no pisa una buena de la misma respuesta; si la respuesta cambia, la cita vieja no se conserva.

## Acceptance criteria
- **C1.** Given una cita que el cliente no escribió, When la IA la devuelve, Then el dato se guarda sin cita.
- **C2.** Given una cita buena guardada y la misma respuesta, When llega una cita vacía, Then se conserva la buena.
- **C3.** Given texto interno ya guardado, When se aplica la migración, Then desaparece de citas, resúmenes y notas de paso a asesor, sin tocar lo que escribió el cliente.
- **C4.** Given un dato sin cita, When se abre la ficha, Then no salen comillas vacías.
- **C5.** Given un celular de 375 px, When se abre la ficha, Then la cita se lee completa.

## Points to clarify
Ninguno abierto.
