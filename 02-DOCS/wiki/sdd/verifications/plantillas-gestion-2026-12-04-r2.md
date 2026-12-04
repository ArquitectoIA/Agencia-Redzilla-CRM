---
type: verification
title: Verification — plantillas-gestion — 2026-12-04 (r2)
description: Veredicto de cierre tras el ajuste «archivo por envío, archivo fijo opcional y vista previa en Ajustes».
tags: [sdd, verification, whatsapp, plantillas]
timestamp: 2026-12-04T16:15:00Z
topic: sdd
slug: plantillas-gestion
source_state: c4498f3 (clean)
---

# Verificación — plantillas-gestion — 2026-12-04 (r2)

Rama `feat/plantillas-gestion`, al día con `origin/desarrollo` (`bc7a946`). Sustituye a la [primera verificación](plantillas-gestion-2026-12-04.md), hecha antes del ajuste B27–B33. Todas las cifras son de corridas hechas después del último cambio de código (`c4498f3`).

## Controles
- Servidor, pruebas unitarias (`pnpm test`): 83 archivos, 926 pruebas, todas pasan.
- Servidor, extremo a extremo con base real y Meta fingido (`pnpm test:e2e`): 13 archivos, 161 pruebas, todas pasan. Incluye aplicar todas las migraciones sobre una base nueva.
- Servidor: `tsc --noEmit` limpio, `pnpm lint` sin errores (avisos que ya estaban), `pnpm build` correcto.
- Pantallas: `tsc --noEmit` limpio, `eslint` sin errores (2 avisos que ya estaban), `pnpm build` correcto.
- Navegador (Playwright, 1366 y 360 px): `plantillas-gestion`, `plantillas` y `recordatorio`: 78 de 78.
- Migración `20261204160000_plantillas_gestion`: sin cambios desde la primera verificación. **Pendiente de aprobación humana** (constitución, regla 5).

## Criterios de aceptación
B1–B26: como en la primera verificación, salvo B13 (ahora la plantilla sin archivo fijo se ofrece y pide el archivo). Los nuevos:

| Criterio | Evidencia |
|---|---|
| B13 y B27 archivo en cada envío | unitarias `templates.service.gestion` (se comprueba, se sube, no se guarda; rechazo antes de WhatsApp; fallo de WhatsApp explicado); e2e «B13 y B27 a B30»; navegador B27 |
| B28 otro archivo solo en ese envío | unitaria «lo reemplaza solo esta vez»; e2e; navegador B28 |
| B29–B30 poner y quitar el archivo fijo | unitarias `template-admin` (auditoría, otra empresa); e2e; navegador «B29 y B30» (confirmación y aviso de uso) |
| B31 elegir si queda fijo al crear o editar | unitarias `template-admin` (con `fixedFile` en auditoría); e2e B31; navegador «B8, B9 y B31» |
| B32 vista previa en Ajustes | navegador B32 |
| B33 automatizaciones y recordatorios | unitarias `inbox.service.templates`, `reminders.service`; e2e (envío del sistema rechazado); navegador B33 (el recordatorio no la ofrece) |

## Revisión de 3 lentes (segunda ronda, sobre `012a93e`)
Sin bloqueos. Aplicado en `8238055`: Automatizaciones y Recordatorios ya no ofrecen plantillas que piden archivo; quitar un archivo fijo pide confirmar y avisa cuántos envíos automáticos la usan (también el formulario al pasar a «elegir en cada envío»); los nombres de archivo pierden los caracteres invisibles o que voltean el texto; la vista previa de una imagen recién elegida ya no depende de una dirección que React podía invalidar; pruebas añadidas (fallo de WhatsApp con archivo por envío, auditoría de la edición).

## Tercera ronda (solo las correcciones, sobre `8238055`)
Sin bloqueos en ninguna lente. Aplicado en `c4498f3`: la vista previa de una imagen recién elegida ya no se queda «cargando» si el archivo no se puede leer; los nombres de archivo conservan los caracteres que unen letras o emojis y pierden además el guion invisible, la marca árabe y los saltos de línea raros; prueba de quitar un archivo fijo que nadie usa.

## Hallazgos descartados
- «El aviso del formulario al pasar a "elegir en cada envío" sale aunque nadie use la plantilla»: es un aviso general a propósito; el aviso con cifras exactas está en «Quitar archivo fijo». Sin prueba de navegador propia.
- «Una automatización guardada con una plantilla que luego pide archivo muestra el selector vacío»: el servidor no la envía y dice por qué (e2e B33); queda en la cola de decisiones.
- «Editar con archivo nuevo y sin fijarlo necesita prueba de extremo a extremo»: lo cubre la unitaria `template-admin` «con archivo nuevo y «elegir en cada envío», no lo guarda»; el camino HTTP es el mismo que el de B31.

## Capas no ejecutadas
- **SUSTITUIDA** — Meta real: todo se probó contra un Meta fingido. No detecta diferencias con la respuesta real (subida del archivo en cada envío, muestra con token de usuario del sistema). Se cubre con la prueba real tras desplegar.
- **SUSTITUIDA** — navegador: 2 de 5 anchos (1366 y 360) y los archivos relacionados, no toda la batería.
- **HERRAMIENTA-AUSENTE** — el filtro de plantillas en el constructor de automatizaciones no tiene prueba de navegador (no existe batería de automatizaciones). El servidor sí rechaza ese envío (e2e).
- **NO-APLICA** — cobertura con umbral: el proyecto no la tiene configurada.

## Plan de vuelta atrás
Revertir el commit de unión de la PR. La migración solo añade (una columna en `Membership`, dos en `MessageTemplate`, la tabla `TemplateMedia`): el código anterior funciona con ella puesta. Las plantillas creadas en Meta siguen en Meta.

## Veredicto: PASA. Falta la aprobación humana de la migración y la prueba real con Meta tras desplegar.
