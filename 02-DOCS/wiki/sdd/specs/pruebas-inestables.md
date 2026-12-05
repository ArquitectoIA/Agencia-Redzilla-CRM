---
type: spec
title: Spec — Pruebas del servidor fiables
description: QUÉ y POR QUÉ de poner al día las pruebas de preferencias de avisos y dar tiempo propio a las pruebas pesadas.
tags: [sdd, spec, pruebas]
timestamp: 2026-12-05T17:00:00Z
topic: sdd
slug: pruebas-inestables
status: clarified
branch: fix/pruebas-inestables
---

# Spec — Pruebas del servidor fiables

> Slug: `pruebas-inestables` · Estado: aprobada por la persona responsable el 2026-12-05 («Sí, apruebo») · Creada: 2026-12-05
> Hereda: [constitución](../constitution.md) · Bitácora: [pruebas-inestables](../../ftd/pruebas-inestables.md)

Esta spec se escribe **después** del trabajo: la guarda de publicación la exige para subir la rama.

## Problem & why
Las pruebas automáticas deben avisar solo cuando algo está roto. Dos pruebas de preferencias de avisos fallaban siempre porque no conocían el interruptor «Silenciar todos los avisos y sonidos». Algunas pruebas pesadas fallaban a ratos solo porque la máquina estaba cargada. Con fallos así, un fallo real pasa por «el de siempre».

## Cost of not building it
Cada cambio nuevo llega con dos fallos conocidos y, a veces, alguno más por lentitud. Hay que revisarlos a mano cada vez.

## The cheapest alternative
Repetir las pruebas hasta que pasen e ignorar los dos fallos conocidos. No sirve: esos dos no pasan nunca y la costumbre de ignorar esconde fallos nuevos.

## Goals
- Las pruebas de preferencias de avisos describen lo que la aplicación ofrece hoy.
- Una máquina cargada no hace fallar las pruebas pesadas conocidas.

## Non-goals / out of scope
- Cambiar la aplicación: ni pantallas, ni servidor, ni datos.
- Subir el tiempo límite de todas las pruebas.
- La prueba de la API pública que falla cuando la base local acumula más de 30 notas (va aparte).
- Cambiar la guarda de publicación o la rama con la que compara.
- Integrar la PR.

## Users & context
La persona responsable y quien programa en el proyecto, al comprobar un cambio antes de integrarlo en `desarrollo`.

## What the user can do
Quien programa puede correr las pruebas del servidor antes de abrir una PR y fiarse del resultado. Subir la rama y abrir la PR lo autorizó la persona responsable; integrarla, no.

## What result they get
Resultado de referencia: las pruebas unitarias terminan sin fallos y las de punta a punta, sobre una base recién sembrada, terminan sin fallos. El asesor ve cinco avisos y el gerente seis, con el silencio general apagado por defecto.

## What it must respect
- La comparación de avisos sigue siendo exacta: un aviso de más, de menos o con otro valor hace fallar la prueba.
- El silencio general viene apagado, como define la spec [bandeja-sonido-silenciar-favoritos](bandeja-sonido-silenciar-favoritos.md).
- Las pruebas pesadas conservan un límite: una que se quede colgada termina fallando.
- Constitución: la PR va con base `desarrollo`, commits con gitmoji y sin firma de IA.
- No se tocan los datos de la base local de demostración.

## How it proves it
Los comandos de pruebas unitarias, de punta a punta (un archivo tras otro), revisión de estilo y compilación del servidor. Sus totales quedan anotados en la bitácora y en la PR. Un segundo revisor lee el cambio antes de subirlo.

## Behaviour
- Caso normal: todas las pruebas pasan.
- Máquina cargada: cada prueba pesada dispone de entre 20 y 30 segundos en vez de 5.
- Error: si el catálogo de avisos cambia sin actualizar la prueba, la prueba falla.

## Acceptance criteria
- Dado un asesor sin preferencias guardadas, cuando pide sus avisos, entonces la prueba exige exactamente cinco, con el silencio general apagado.
- Dado un gerente sin preferencias guardadas, cuando pide sus avisos, entonces la prueba exige exactamente seis, con el silencio general apagado.
- Dadas la carga del envío de avisos en un proceso real, las dos comprobaciones de proxy que arrancan una aplicación y la generación de la documentación interna de la API, cuando se corren, entonces cada una tiene un límite propio de 20 o 30 segundos.
- Dada la rama al día con `desarrollo`, cuando se corren las pruebas unitarias y las de punta a punta sobre una base recién sembrada, entonces no hay fallos.
- Dado el cambio completo, cuando se revisa, entonces no modifica código de la aplicación.

## Points to clarify
- **suposición tomada** — 20 y 30 segundos bastan. *Base:* son entre cuatro y seis veces el límite anterior. *Riesgo:* en una máquina mucho más lenta habría que subirlos.
- **decisión diferida** — la prueba de la API pública sensible a muchas notas; hay una tarea propuesta aparte.
- **decisión diferida** — que la guarda compare con `desarrollo` y no con `main`.
