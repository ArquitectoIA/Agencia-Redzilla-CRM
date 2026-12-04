---
type: spec
title: Spec — Vistas guardadas de la Bandeja
description: QUÉ y POR QUÉ de guardar con nombre una combinación de filtros de la Bandeja y volver a ella con un toque. Parte 3/3 de P2-4 del plan bandeja-arm.
tags: [sdd, spec, bandeja, vistas]
timestamp: 2026-12-03T23:30:00Z
topic: sdd
slug: bandeja-vistas-guardadas
status: draft
branch: feat/bandeja-vistas-guardadas
---

# Spec — Vistas guardadas de la Bandeja

> Slug: `bandeja-vistas-guardadas` · Status: draft, pendiente de lectura y aprobación de la persona responsable en la PR · Created: 2026-12-03
> Inherits: [constitution](../constitution.md) · Parte de [bandeja-arm](./bandeja-arm.md) (P2-4, partes 1 y 2 ya fusionadas: acciones en lote #74 y atajos #78)

## Problem & why
Quien atiende la Bandeja repite varias veces al día la misma combinación de filtros (por ejemplo «Vencidas», de una etiqueta, de un número de WhatsApp). Cada vez hay que elegir vista, canal, responsable y etiqueta a mano. El plan aprobado de la Bandeja (P2-4) incluye «vistas guardadas» para quitar esa repetición.

## Cost of not building it
Cada persona pierde unos segundos y varios toques cada vez que vuelve a una combinación habitual, y los filtros menos visibles (canal, etiqueta) terminan sin usarse. No se pierde información ni se bloquea trabajo: es un costo de comodidad.

## The cheapest alternative
Guardar las vistas solo en el navegador de cada persona, sin tabla nueva. No sirve del todo: no acompaña a la persona a otro dispositivo (el celular y el computador son los dos usos reales) y se pierde al limpiar el navegador. Se descarta por eso, aceptando el costo de una tabla nueva. Otra alternativa más barata, marcar la dirección como favorito del navegador, no funciona dentro de la app instalada ni en el celular.

## Goals
- Una persona guarda los filtros que está viendo con un nombre y los vuelve a poner con un toque.
- Las vistas la acompañan a cualquier dispositivo.
- Son personales y se pueden borrar.

## Non-goals / out of scope
- Compartir vistas con el equipo o fijarlas para todos: no se pidió, y cambia quién puede ver qué.
- Renombrar o reordenar vistas: se borra y se vuelve a guardar.
- Contadores de chats por vista guardada.
- Vistas por defecto de una cuenta.

## Users & context
Asesores, gerentes y observadores que usan la Bandeja a diario, en computador y celular. El observador también puede tener vistas: son preferencias personales, no cambian ningún dato de la cuenta.

## What the user can do
Cualquier persona con sesión en una cuenta puede: guardar los filtros actuales con un nombre, ver sus vistas guardadas, aplicar una y borrar las suyas. Nadie ve ni borra las de otra persona.

## What result they get
Un icono de marcador en la cabecera de la lista abre un panel con sus vistas; tocar una pone esos filtros en la lista y marca la que coincide con lo que se mira. Referencia para la persona que aprueba: la pantalla en la PR (se revisa con el panel abierto).

## What it must respect
- Los filtros siguen viviendo en la dirección de la Bandeja; aplicar una vista no cambia cómo se leen ni cómo se escriben.
- Lo que se guarda se limpia en el servidor: solo filtros conocidos de la Bandeja, nada ajeno ni demasiado largo.
- Las vistas son por persona y por cuenta, y se borran si la persona o la cuenta se eliminan.
- Tope de 20 vistas por persona; el nombre no se repite entre las de la misma persona.
- Cambio de base de datos: una tabla nueva y su migración, sin tocar datos existentes. Requiere revisión humana (REVIEW.md).

## How it proves it
Pruebas del servicio (10): limpieza de la consulta, aislamiento por persona, tope, nombre repetido, nombre vacío, borrar lo ajeno. Pruebas de pantalla (6) con el servidor simulado, y revisión en los 5 tamaños de pantalla. Prueba con el servidor real: crear, listar, que otro usuario no las vea ni las borre, y borrar. La migración se compara contra el esquema con `prisma migrate diff` (resultado vacío).

## Behaviour
- Principal: la persona pone filtros, escribe un nombre y guarda; la vista aparece en su panel y queda marcada como la actual.
- Aplicar: tocar una vista reemplaza todos los filtros por los guardados.
- Borde: guardar sin nombre no se puede; un nombre repetido avisa; pasar de 20 avisa que hay que borrar alguna.
- Error: borrar una vista ajena o inexistente responde «no encontrada» y no cambia nada.

## Acceptance criteria
- Given una persona con filtros puestos, When guarda con un nombre, Then el panel la lista y la marca como actual.
- Given una vista guardada, When la toca, Then los filtros de la lista pasan a ser los de la vista.
- Given dos personas de la misma cuenta, When una guarda una vista, Then la otra no la ve y no puede borrarla.
- Given una consulta con parámetros ajenos a la Bandeja, When se guarda, Then solo se conservan los filtros conocidos.
- Given 20 vistas guardadas, When intenta guardar otra, Then se rechaza con un aviso claro.
- Given una vista llamada «Urgentes», When guarda otra con el mismo nombre, Then se rechaza con un aviso de conflicto.

## Points to clarify
- **suposición tomada** — personales y no compartidas. *Base:* el plan pedía «vistas guardadas» sin hablar de compartir. *Riesgo:* si el equipo las quiere compartidas, cambia el modelo de permisos.
- **suposición tomada** — 20 vistas por persona alcanzan. *Base:* uso diario típico. *Riesgo:* bajo; el tope es una constante fácil de subir.
- **decisión diferida** — vistas compartidas por el equipo y renombrar.
- **área no formulable** — qué hacer cuando una vista guarda una etiqueta o un responsable que luego se borra: hoy simplemente no filtra por él.
