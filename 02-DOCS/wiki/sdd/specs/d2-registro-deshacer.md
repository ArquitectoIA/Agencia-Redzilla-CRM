---
type: spec
title: Spec — D2 Registro y deshacer de Redzy
description: QUÉ y POR QUÉ de anotar cada acción de Redzy con quién la aprobó y poder deshacer las reversibles.
tags: [sdd, spec, redzy]
timestamp: 2026-12-18T09:00:00Z
topic: sdd
slug: d2-registro-deshacer
status: clarified
branch: feat/d2-registro-deshacer
---

# Spec — D2 Registro y deshacer de Redzy

> Slug: `d2-registro-deshacer` · Status: clarified · Created: 2026-12-18
> Inherits: [constitution](../constitution.md) · Ficha D2 (`etapa-01-tareas.md`), módulo M9 (`etapa-01-prd.md`).
> Las decisiones de quién deshace, el plazo y la migración las aprobó la persona responsable en el chat el 2026-12-17.

## Problem & why

Redzy ya ejecuta acciones por la persona (etiquetar, mover de etapa, programar un mensaje, crear un seguimiento), pero solo deja una línea suelta en la auditoría: no guarda a quiénes tocó ni cómo estaban. Nada se puede deshacer y nadie ve en un solo lugar lo que Redzy hizo.

## Cost of not building it

Un error de Redzy en lote (mil contactos mal etiquetados, oportunidades movidas con su motivo de pérdida borrado) no tiene vuelta atrás, y la confianza en un asistente que actúa solo se pierde. G2 (auditoría) y G1 (informes) no tienen un registro limpio de qué hizo Redzy y quién lo aprobó.

## The cheapest alternative

Dejar la línea de auditoría tal cual y pedir deshacer a mano. No sirve: en lote nadie sabe a quiénes tocó, y mover borra datos que hay que restituir.

## Goals

- Cada acción de Redzy queda anotada con fecha, qué hizo, a cuántos afectó y quién la aprobó, en una sola tabla (`RedzyAction`) que leen la lista, G2 y G1.
- Las acciones reversibles (etiquetas, etapas, seguimientos, mensajes programados) tienen botón «Deshacer»; lo que no se puede recoger se avisa antes del «sí».
- En celular el «Deshacer» sale como aviso inferior unos segundos y queda en la lista.

## Non-goals / out of scope

Pantalla de auditoría (G2), informes (G1), borradores de difusión (Redzy aún no los crea), deshacer lo que un flujo ya envió o un mensaje que ya salió.

## Users & context

Quien usa Redzy en una cuenta: dueño, administrador, gerente y asesor. Se usa en escritorio y en celular.

## What the user can do

Ver «Lo que hizo Redzy» en el panel y deshacer lo suyo; el dueño o el administrador deshace lo de cualquiera, hasta 7 días después.

## What result they get

Lo deshecho vuelve a su estado anterior y la lista lo marca con quién y cuándo; si algo ya cambió, se avisa («volvieron 2 de 3»).

## What it must respect

Reglas de la constitución: cada cuenta ve solo lo suyo (otra cuenta no entra), roles, deshacer no pisa cambios hechos después por una persona, estándar de celular (375 y 1366 px, 44 px táctiles, nada se corta).

## How it proves it

Pruebas HTTP del servidor (permisos, otra cuenta, no doble deshacer, no pisar), pruebas de unidad y Playwright en 6 anchos.

## Behaviour

Al ejecutar, Redzy anota antes quiénes quedan afectados y su estado previo. «Deshacer» reclama la acción de forma atómica, devuelve solo lo que sigue como Redzy lo dejó y, si nada se pudo devolver, la deja como estaba.

## Acceptance criteria

- Toda acción ejecutada queda en `RedzyAction` con quién la aprobó.
- Etiquetas, etapas (con motivo de pérdida y fecha de cierre), seguimientos y programaciones se deshacen; las demás cuentas reciben 404.
- Un mensaje que ya salió responde 409 sin tocar nada y la vista previa lo avisa antes.
- Pasados 7 días la acción queda sin botón.
- Migración `20270104090000_d2_registro_de_redzy` aplica en base limpia.

## Points to clarify

Ninguno abierto: quién deshace y el plazo ya los decidió la persona responsable. Queda confirmar con G2 y G1 que los campos de `RedzyAction` les alcanzan.
