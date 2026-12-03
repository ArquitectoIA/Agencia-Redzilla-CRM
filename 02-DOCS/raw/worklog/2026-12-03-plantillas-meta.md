---
type: worklog
title: Plantillas reales de Meta, parte 1 (traer y enviar)
description: Redzy trae las plantillas aprobadas de la cuenta de WhatsApp y las envía con vista previa.
timestamp: 2026-12-03T17:00:00Z
topic: whatsapp
status: processed
sources: []
---

## What we did
- Servidor: lectura de plantillas de Meta, guardado por cuenta de WhatsApp y envío con sus datos.
- Pantallas: lista y «Actualizar plantillas» en Ajustes; selector con vista previa en la conversación.
- Revisión en tres lentes, correcciones y unión con `desarrollo` (PR 47–53).

## Why
Pasadas 24 h sin mensaje del cliente solo se le puede escribir con una plantilla aprobada por Meta.

## Outcome
Parcial: pruebas automáticas hechas; falta subir la rama, aprobar la migración, desplegar y probar con Meta.
Evidencia: `02-DOCS/wiki/sdd/verifications/plantillas-meta-2026-12-03-r2.md`.

## Open questions / next
- Parte 2: crear, editar y borrar plantillas desde Redzy, con permiso para asesores.
- Arreglar aparte las pruebas de navegador de fondos e historial.
- Montaje local: presencia necesita `NEXT_PUBLIC_SOCKET_URL` con el puerto de la API.
