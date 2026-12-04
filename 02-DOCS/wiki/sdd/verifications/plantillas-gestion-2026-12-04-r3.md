---
type: verification
title: Verification — plantillas-gestion — 2026-12-04 (r3, prueba real con Meta)
description: Prueba real de la gestión de plantillas contra Meta, en el servidor de desarrollo, tras desplegar la PR 83.
tags: [sdd, verification, whatsapp, plantillas, meta]
timestamp: 2026-12-04T19:00:00Z
topic: sdd
slug: plantillas-gestion
source_state: 2d5a2d2 (desplegado en el servidor de desarrollo)
---

# Verificación — plantillas-gestion — prueba real con Meta

Cierra la capa que las verificaciones [primera](plantillas-gestion-2026-12-04.md) y [segunda](plantillas-gestion-2026-12-04-r2.md) dejaron como «SUSTITUIDA — Meta real». Servidor `https://redzy.agenciaredzilla.cloud`, empresa Redzilla Demo, canal «WhatsApp Meta Pruebas» (número de prueba de Meta).

## Despliegue
- PR 83 fusionada en `desarrollo` (`2d5a2d2`); comprobado con `git merge-base --is-ancestor`.
- Antes de desplegar, `/api/templates/management` respondía 404; después, 401 (existe y pide sesión). `/api/health` 200.
- La migración `20261204160000_plantillas_gestion` quedó aprobada por la persona responsable al fusionar y se aplicó al arrancar.

## Qué se probó y quién lo vio
| Paso | Resultado | Evidencia |
|---|---|---|
| Pantalla de plantillas con permiso (Actualizar, Nueva, Ver, Editar, Borrar) | bien | vista en el navegador por el agente |
| Crear `prueba_plantilla_imagen` con dato, imagen y botón | Meta la recibió; quedó «En revisión» con archivo fijo | vista en el navegador por el agente |
| «Actualizar plantillas» | «3 plantillas al día»; luego «Aprobada» | vista en el navegador por el agente |
| Enviar con archivo fijo | llegó al celular | informado por la persona responsable |
| Quitar el archivo fijo y enviar eligiendo la imagen | funcionó | informado por la persona responsable |
| Editar y borrar | funcionó | informado por la persona responsable |
| Plantilla con video | funcionó | informado por la persona responsable |

## Observaciones
- Meta cambió la plantilla de Utilidad a Promoción al aprobarla. Lo decide Meta según el texto; Redzy muestra la categoría que Meta devuelve.

## No probado con Meta real
- Plantilla con documento (PDF).
- Automatización o recordatorio enviando una plantilla con archivo fijo.
- Aviso al quitar un archivo fijo que ya usa una automatización.

## Veredicto: PASA en el servidor de desarrollo. Producción (`main`) no tiene este cambio.
