---
type: verification
title: Verification — plantillas-gestion — 2026-12-04
description: Veredicto de cierre de crear, editar y borrar plantillas con archivo y permiso por persona.
tags: [sdd, verification, whatsapp, plantillas]
timestamp: 2026-12-04T15:15:00Z
topic: sdd
slug: plantillas-gestion
source_state: d30e878 (clean)
---

# Verificación — plantillas-gestion — 2026-12-04

Rama `feat/plantillas-gestion`, ya unida con `origin/desarrollo` (`bc7a946`, PR 82). Todas las cifras son de corridas hechas después del último cambio de código.

## Controles
- Servidor, pruebas unitarias (`pnpm test`): 83 archivos, 912 pruebas, todas pasan.
- Servidor, extremo a extremo con base real y Meta fingido (`pnpm test:e2e`): 13 archivos, 160 pruebas, todas pasan. Incluye aplicar todas las migraciones sobre una base nueva.
- Servidor: `tsc --noEmit` limpio, `pnpm lint` sin errores (2 avisos que ya estaban), `pnpm build` correcto.
- Pantallas: `tsc --noEmit` limpio, `pnpm lint` sin errores (2 avisos que ya estaban), `pnpm build` correcto.
- Navegador (Playwright, 1366 y 360 px): `plantillas-gestion`, `plantillas` y `documentos`: 56 de 56. Antes de las correcciones de la revisión: `plantillas-gestion`, `plantillas`, `canales`, `imagenes-y-stickers` y `humo`: 72 de 72.
- Migración `20261204160000_plantillas_gestion`: se aplica sobre base nueva después de `20261203235000_saved_views`. **Pendiente de aprobación humana** (constitución, regla 5).

## Criterios de aceptación
| Criterio | Evidencia |
|---|---|
| B1–B3 permiso | unitarias `templates.service.gestion`, `users.service.plantillas`; e2e B1, B2, B3; navegador B2 |
| B4 aislamiento entre empresas | e2e B4 (todas las rutas); unitarias con `accountId` en cada consulta |
| B5–B7 crear y reglas | unitarias `template-draft`, `template-admin`; e2e B5, B7; navegador «B5 a B7 y B24» |
| B8–B9 archivo | unitarias `template-draft` (tipo real, tope exacto); e2e B8 y B9; navegador «B8 y B9» |
| B10, B16, B19 rechazos de Meta | unitarias; e2e B7/B10, B14/B16, B17/B19; navegador B10 |
| B11 enviar con imagen | e2e B11; navegador B11 |
| B12 video o documento en el chat | unitaria `template-structure` (nombre del documento); navegador B12 |
| B13 falta el archivo | e2e B13; unitaria «copia de otro tipo»; navegador B13 |
| B14–B15 editar | unitarias; e2e B14, B15; navegador «B14 y B15» |
| B17–B18 borrar | unitarias; e2e B17; navegador «B17, B18 y B24» |
| B20 motivo de rechazo | unitaria de actualización; navegador B20 |
| B21 dos cuentas de WhatsApp | e2e B21 |
| B22 solo simulados | unitaria `channelOf`; navegador B22 |
| B23 auditoría | e2e B23 |
| B24 360 px | navegador en `movil-360` (formulario, edición, borrado, selector) |
| B25 automatizaciones y recordatorios | e2e B25 (envío del sistema con el archivo) |
| B26 token | unitaria `whatsapp-template-api`; e2e B10; unitaria «fallo interno no se muestra» |

## Revisión de 3 lentes
Sin bloqueos en ninguna. Corregido en `d30e878`: texto repetido en plantillas con PDF; copia guardada de un tipo distinto al del encabezado; aviso claro si Meta acepta una edición y Redzy no la guarda; un fallo interno ya no se muestra a la persona ni deja contenido en los registros; `accountId` también en la edición; el motivo de rechazo conocido no se borra al actualizar; tope de archivo fijado en el valor exacto. Mutantes: 34 de 35 detectados; el que sobrevivía (tope exacto) ya tiene prueba.

## Hallazgos descartados
- «La lista de cuentas de WhatsApp la ve cualquier rol»: los nombres de los números ya se ven en la lista de plantillas (`templates.service.ts`, `list`); no añade información.
- «El PDF se sirve en línea»: solo se guardan JPG, PNG, MP4 y PDF comprobados por contenido, con `nosniff` y CSP `default-src 'none'` (`templates.controller.ts`).
- «Un MOV pasa por MP4»: Meta lo rechaza al crear y el motivo se muestra; no deja nada guardado (e2e B10).
- «El adjunto del chat caduca a los 30 días»: mismo comportamiento que los adjuntos recibidos; queda anotado como mejora.

## Capas no ejecutadas
- **SUSTITUIDA** — Meta real: todas las llamadas a Meta se probaron contra un Meta fingido. No detecta diferencias con la respuesta real (subida de muestra con token de usuario del sistema, límites exactos). Se cubre con la prueba real tras desplegar.
- **SUSTITUIDA** — navegador: se corrieron 2 de 5 anchos (1366 y 360) y los archivos relacionados, no toda la batería.
- **NO-APLICA** — cobertura con umbral: el proyecto no la tiene configurada.

## Plan de vuelta atrás
Revertir el commit de unión de la PR. La migración solo añade (una columna en `Membership`, dos en `MessageTemplate`, la tabla `TemplateMedia`): el código anterior funciona con ella puesta. Las plantillas creadas en Meta siguen en Meta.

## Veredicto: PASA. Falta la aprobación humana de la migración y la prueba real con Meta tras desplegar.
