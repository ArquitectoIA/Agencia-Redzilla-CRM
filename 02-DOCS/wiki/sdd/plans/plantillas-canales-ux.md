---
type: plan
title: Plan — Plantillas y canales más fáciles de usar
description: Cómo se ordenan las pantallas de plantillas (Bandeja y Ajustes) y de canales, en tres entregas.
tags: [sdd, plan, ux, plantillas, canales, bandeja]
timestamp: 2026-12-04T21:00:00Z
topic: sdd
slug: plantillas-canales-ux
status: approved
branch: feat/ux-plantillas-bandeja
---

# Plan — plantillas-canales-ux

Spec: [plantillas-canales-ux](../specs/plantillas-canales-ux.md). Aprobado por la persona responsable el 2026-12-04.

## 0. Reglas globales
- Solo `frontend/`. Componentes → hooks → servicios. Textos en español.
- Cada criterio lleva su caso de Playwright escrito antes del cambio.
- Tres ramas desde `origin/desarrollo`, tres PR con base `desarrollo`: `feat/ux-plantillas-bandeja`, `feat/ux-canales`, `feat/ux-plantillas-ajustes`.

## 1. Contexto
El selector (`features/inbox/components/selector-plantillas.tsx`) y la vista previa (`vista-plantilla.tsx`) ya existen y se comparten con Ajustes. Las pruebas localizan por rol y nombre visible: cada texto que cambie se actualiza en la misma PR.

## 2. Arquitectura
- **Ayudas puras** en `features/inbox/lib/plantillas.ts`: `nombreLegible`, `nombreIdioma`, `filtrarPlantillas`, `faltantes` (qué datos faltan), `partes` (texto partido en trozos llenos y vacíos, para resaltar).
- **`Aviso`** en `components/ui/primitives.tsx`: mensaje en línea con tono y acción opcional. Sustituye el marcado de alerta repetido.
- **`Dialog`** (`components/ui/overlays.tsx`): el contenido se desplaza y el pie queda fijo, para que el botón principal esté siempre a la vista.
- **Selector**: paso de lista (buscador, filtro, estados) y paso de datos (dos columnas en escritorio; pie fijo con el botón).
- **Ventana de 24 h**: un gancho `useVentanaCerrada` que mira la hora de cierre y cambia solo al cumplirse.
- Entregas 2 y 3: ver la spec; reutilizan `Aviso`, `filtrarPlantillas` y `VistaPlantilla`.

## 3. Contratos
Ninguno cambia. Lo que el selector envía al servidor es idéntico.

## 4. Datos
Sin cambios.

## 5. Pruebas
- Nuevo `e2e/plantillas-selector-ux.spec.ts` (C1–C13), con la API de plantillas simulada en el navegador.
- Se actualizan `e2e/plantillas.spec.ts` y `e2e/plantillas-gestion.spec.ts` por las etiquetas «Dato 1».
- Entrega 2: `e2e/canales.spec.ts`. Entrega 3: `e2e/plantillas-gestion.spec.ts`.

## 6. Tareas

| Tarea | Qué | Criterios | Riesgo previsto | Comprobación | Depende |
|---|---|---|---|---|---|
| T1 | Ayudas puras, `Aviso` y pie fijo de `Dialog` | C4, C5, C9 | 1 | `pnpm lint` y `pnpm build` | — |
| T2 | Selector: buscador, filtro, filas y estados | C1–C4, C10 | 1 | Playwright `plantillas-selector-ux` | T1 |
| T3 | Selector: datos, lo que falta, foco, avisos y móvil | C5–C9 | 1 | Playwright `plantillas-selector-ux` y `plantillas` | T1 |
| T4 | Aviso de 24 h y nombre legible en el chat | C11–C13 | 1 | Playwright `plantillas-selector-ux` | T1 |
| T5 | Canales: pestaña en la dirección, ventana de conectar, estados, confirmación, renombrar, textos | C20–C27 | 1 | Playwright `canales` | T1 |
| T6 | Plantillas en Ajustes: lista con buscador y filtro | C30–C32 | 1 | Playwright `plantillas-gestion` | T1 |
| T7 | Plantillas en Ajustes: formulario en dos columnas, errores por campo, cambios sin guardar | C33–C35 | 1 | Playwright `plantillas-gestion` | T6 |

T1–T4 son la entrega 1; T5, la 2; T6–T7, la 3.

## 7. Riesgos
- **Etiquetas que usan las pruebas.** Se conservan «Plantillas», «Elegir plantilla», «Enviar plantilla», «Otra plantilla», «Vista previa»; cambian solo las de los datos.
- **El pie fijo de `Dialog` afecta a todas las ventanas.** Solo cambia dónde se desplaza el contenido; se comprueba con toda la batería de Playwright.
- **Presupuesto de revisión.** Si una entrega supera 400 líneas o 12 archivos, se parte.

## Análisis cruzado (antes de programar)
- Cada criterio C1–C13 tiene tarea (T1–T4) y caso de prueba; C20–C27 → T5; C30–C35 → T6–T7. Sin criterios huérfanos.
- No contradice `plantillas-meta` ni `plantillas-gestion`: los datos siguen siendo todos obligatorios y el primero del cuerpo sigue viniendo con el nombre.
- La decisión «Plantillas dentro de Canales» queda en `decisions.md`.
