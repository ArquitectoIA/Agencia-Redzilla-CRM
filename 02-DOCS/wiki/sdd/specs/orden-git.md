---
type: spec
title: Spec — Orden de git y configuración compartida del proyecto
description: QUÉ y POR QUÉ de subir la configuración del proyecto a desarrollo, sacar de git un archivo generado y dejar visible la regla de ramas.
tags: [sdd, spec, git]
timestamp: 2026-12-02T16:20:00Z
topic: sdd
slug: orden-git
status: clarified
branch: chore/orden-git
---

# Spec — Orden de git y configuración compartida

> Slug: `orden-git` · Status: clarified · Created: 2026-12-02
> Inherits: [constitution](../constitution.md)

## Problem & why
La configuración del proyecto existe solo en un computador, un archivo generado por el compilador está en git y aparece siempre como modificado, y la regla de ramas solo se encuentra en la constitución. Antes de conectar Meta conviene que el repositorio esté limpio: dos PR anteriores acabaron en `main` por error.

## Cost of not building it
Quien clone el proyecto no recibe las protecciones ni la regla de ramas, y los cambios reales se mezclan con ruido del compilador.

## The cheapest alternative
Subir solo la sección de ramas en el README. Resuelve la visibilidad de la regla, pero deja la configuración fuera de git y el archivo generado dentro.

## Goals
- La configuración compartida del proyecto está en `desarrollo`.
- La regla de ramas se lee en el README y en `CLAUDE.md`.
- Compilar no deja archivos modificados.

## Non-goals / out of scope
- Cambiar código de la aplicación o la conexión con Meta.
- Tocar `main` o la protección de ramas en GitHub.
- Subir permisos automáticos del asistente.

## Users & context
La persona responsable (no técnica) y cualquiera que clone el repositorio.

## What the user can do
- Clonar el repositorio y recibir la misma configuración de protecciones.
- Leer en el README de qué rama salir y a cuál volver.

## What result they get
Tras compilar el backend, `git status` no muestra ningún `tsbuildinfo`. El README tiene la sección «Flujo de ramas».

## What it must respect
- Constitución 5: rama desde `desarrollo`, PR hacia `desarrollo`; cambios de nivel 2 con aprobación humana.
- Constitución 6: sin firma de IA.
- Constitución 10: ningún secreto en git.
- `.claude/settings.json` se sube sin `permissions.allow`; las preguntas antes de forzar un push se conservan.

## How it proves it
- `pnpm lint`, `pnpm test` y `pnpm build` en `backend/` terminan bien.
- `git ls-files "*.tsbuildinfo"` no devuelve nada y `git status` tras compilar no lo muestra.
- Búsqueda de patrones de llaves y tokens sobre las líneas añadidas, sin coincidencias.
- `.claude/settings.json` y `.rsc.json` se leen como JSON válido; el primero no tiene `permissions.allow`.

**Lo que esta spec no demuestra:** no se prueba un clon nuevo en otro computador.

## Behaviour
- Principal: quien clona recibe `.rsc.json` y los enganches; si no ha construido las protecciones, se le avisa sin bloquear.
- Borde: una carpeta con copias sin seguimiento de estos archivos, o con cambios locales en `.gitignore` o en el `tsbuildinfo`, debe respaldarlos y retirarlos antes de actualizar a `desarrollo`. Los permisos personales van en `.claude/settings.local.json`.
- Borde: reconstruir las protecciones en un clon (`rsc sync`) no añade permisos automáticos a `.claude/settings.json`.
- Error: si falla un enganche, el asistente sigue funcionando.

## Acceptance criteria
- Given la rama, When se compila el backend, Then `git status` no muestra `tsbuildinfo`.
- Given el repositorio, When se abre el README, Then dice que las ramas salen de `desarrollo` y que la PR nunca va a `main`.
- Given `.claude/settings.json` subido, When se lee, Then no concede permisos automáticos.
- Given los archivos añadidos, When se buscan secretos, Then no hay ninguno.

## Points to clarify
- **resuelto** — Los permisos automáticos de commit y push no se comparten (decisión de la persona, 2026-12-02).
- **suposición tomada** — `origin/HEAD` local se queda en `main` para que la guarda de ramas la siga protegiendo. *Riesgo:* las herramientas calculan el riesgo comparando con `main`.

- **decisión diferida** — En un clon nuevo `origin/HEAD` es `desarrollo`, así que la guarda local no vigila `main`. La solución propuesta es proteger `main` en GitHub; lo hace la persona responsable.
- **decisión diferida** — En Windows, `rsc sync` puede dejar archivos marcados como modificados solo por el fin de línea (no hay `.gitattributes` en la raíz).

## Revisions
- 2026-12-02 — Primera versión.
- 2026-12-02 — Revisión de 3 lentes: se quita `gitPermissions` de `.rsc.json` (reconstruir devolvía los permisos automáticos), se amplían las exclusiones de archivos secretos y se aclaran el README y la actualización de carpetas existentes.
