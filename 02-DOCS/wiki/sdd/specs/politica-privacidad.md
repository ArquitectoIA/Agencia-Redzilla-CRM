---
type: spec
title: Spec — Política de privacidad pública
description: QUÉ y POR QUÉ de publicar una página de privacidad en Redzy para poder publicar la aplicación de Meta.
tags: [sdd, spec, meta, privacidad]
timestamp: 2026-12-02T20:30:00Z
topic: sdd
slug: politica-privacidad
status: clarified
branch: feat/politica-privacidad
---

# Spec — Política de privacidad pública

> Slug: `politica-privacidad` · Status: clarified (aprobada por la persona responsable el 2026-12-02) · Created: 2026-12-02
> Inherits: [constitution](../constitution.md)

## Problem & why
Meta solo entrega mensajes reales a una aplicación publicada, y para publicarla pide una dirección pública con la política de privacidad. Redzy no tiene esa página.

## Cost of not building it
No se pueden probar chats reales de entrada en Redzy.

## The cheapest alternative
Usar una política ya publicada en otro sitio de la empresa. La persona responsable eligió crearla dentro de Redzy.

## Goals
- Una página de privacidad visible sin iniciar sesión.

## Non-goals / out of scope
- Términos de servicio.
- Un botón o proceso automático para borrar datos.
- Cambiar cómo Redzy trata los datos.

## Users & context
Clientes que escriben a empresas que usan Redzy, usuarios de la plataforma y el equipo de revisión de Meta.

## What the user can do
- Abrir `https://redzy.agenciaredzilla.cloud/privacidad` sin cuenta, en computador o celular.
- Leer quién es el responsable y cómo pedir la eliminación de sus datos.

## What result they get
Una página en español con la razón social, NIT, dirección y correo entregados por la persona responsable, y la sección de eliminación de datos con enlace directo (`#eliminacion`).

## What it must respect
- Constitución 5: rama desde `desarrollo` y PR hacia `desarrollo`.
- Constitución 6: sin firma de IA.
- Constitución 10: ningún secreto en git.
- El texto no afirma nada que el sistema contradiga; solo publica los datos que la persona responsable entregó.

## How it proves it
- `pnpm lint`, `tsc --noEmit` y `pnpm build` en `frontend/` terminan bien y `/privacidad` sale como página estática.
- La página se abre en el navegador sin sesión, en ancho de escritorio y de celular.
- Un revisor independiente contrasta las afirmaciones con el código.

**Lo que esta spec no demuestra:** que el texto sea suficiente desde el punto de vista legal, ni que Meta lo acepte.

## Behaviour
- Principal: cualquiera abre la página sin iniciar sesión.
- Borde: en pantalla de celular se lee sin desplazamiento horizontal.
- Error: no depende del servidor de datos; si la API falla, la página sigue disponible.

## Acceptance criteria
- Given una persona sin sesión, When abre `/privacidad`, Then ve la política y no la pantalla de inicio de sesión.
- Given la página, When se busca cómo eliminar datos, Then hay una sección con el correo de contacto.
- Given la rama, When se compila el frontend, Then no hay errores.

## Points to clarify
- **suposición tomada** — País Colombia, por el NIT. Falta confirmar la ciudad.
- **decisión diferida** — Una solicitud de eliminación se atiende a mano; no hay herramienta para borrar a una persona y sus mensajes.
- **decisión diferida** — Revisión legal del texto.

## Revisions
- 2026-12-02 — Primera versión, escrita después de la página porque la protección de subida pide una spec: compara con `main`, que va por detrás de `desarrollo`.
