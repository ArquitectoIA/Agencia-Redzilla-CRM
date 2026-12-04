---
type: progress
title: Avance — plantillas-gestion
description: Estado de las tareas y evidencia de plantillas de Meta, parte 2 (crear, editar, borrar, archivo y permiso).
tags: [sdd, progress, whatsapp, plantillas]
timestamp: 2026-12-04T19:00:00Z
topic: sdd
slug: plantillas-gestion
branch: feat/plantillas-gestion
---

# Avance — plantillas-gestion

| Tarea | Estado |
|---|---|
| T1–T5 servidor (permiso, crear, editar, borrar, archivo, envío) | hecho (`8ef37bb`) |
| T6 Ajustes: formulario, lista y permiso en Equipo | hecho |
| T7 conversación: vista previa y chat con archivo | hecho |
| Candado: no editar lo que Redzy no maneja | hecho (servidor y pantalla) |
| Unión con `desarrollo` (PR 82) | hecha (`1411b05`) |
| Revisión de 3 lentes | hecha, sin bloqueos; correcciones en `d30e878` |
| Ajuste B27–B33: archivo por envío, archivo fijo opcional, vista previa en Ajustes | hecho (`012a93e`) |
| Segunda y tercera revisión de 3 lentes | hechas, sin bloqueos; mejoras en `8238055` y `c4498f3` |
| Verificación de cierre | [2026-12-04 r2](../verifications/plantillas-gestion-2026-12-04-r2.md): pasa (la [primera](../verifications/plantillas-gestion-2026-12-04.md) es anterior al ajuste) |
| Aprobación humana de la migración | dada al fusionar la PR 83 (`2d5a2d2`); aplicada en el servidor de desarrollo |
| `META_APP_ID` en Dokploy (opcional, no es secreto) | pendiente; sin ella Redzy se lo pregunta a Meta |
| Prueba real con el número de Meta | [hecha](../verifications/plantillas-gestion-2026-12-04-r3.md): crear, aprobar, enviar con archivo fijo y eligiéndolo, editar, borrar, y video. Sin probar: PDF y envíos automáticos |

## Cola de decisiones
- El adjunto de una plantilla enviada se ve en el chat mientras WhatsApp lo conserva (unos 30 días). Se podría servir desde la copia de Redzy.
- Estado de la plantilla en tiempo real (aviso de Meta) sigue fuera: se ve con «Actualizar plantillas».
- Sincronización de conocimiento: varias páginas de `02-DOCS` chocan con `rsc/knowledge` y hay que juntarlas a mano.
- Una automatización guardada con una plantilla que después pasa a «elegir el archivo en cada envío» muestra el selector vacío en el constructor; el envío no sale y el servidor dice por qué. Falta un aviso en pantalla.
