---
type: progress
title: Avance — Enviar ubicación escribiendo dirección y ciudad
description: Registro por tarea del ciclo ASDD de «Enviar ubicación» con dos caminos y búsqueda de dirección en Google Maps.
tags: [sdd, progress, bandeja, ubicacion, google-maps]
timestamp: 2026-12-06T04:00:00Z
topic: sdd
slug: bandeja-ubicacion-por-direccion
---

# Avance — bandeja-ubicacion-por-direccion

Spec: [specs/bandeja-ubicacion-por-direccion.md](../specs/bandeja-ubicacion-por-direccion.md) · Plan: [plans/bandeja-ubicacion-por-direccion.md](../plans/bandeja-ubicacion-por-direccion.md)

## T001–T002 — 2026-12-06
- status: complete
- red: 22 de 25 pruebas fallaron contra los esqueletos (`geocoding.spec.ts`, `geocoding.service.spec.ts`)
- green: 25 de 25; suite completa del servidor 1839 verdes
- files: `backend/src/modules/inbox/geocoding.ts`, `geocoding.service.ts`, `config/env.ts`, `.env.example`

## T003 — 2026-12-06
- status: complete
- red: 5 de 5 fallaron (la ruta y el esquema no existían); green: suite completa 1844
- files: `inbox.controller.ts` (`POST /places/search`, roles OWNER/ADMIN/MANAGER/ADVISOR), `inbox.module.ts`, `inbox.controller.busqueda.spec.ts`

## T004–T006 — 2026-12-06
- status: complete
- red: las pruebas de pantalla se escribieron antes que el diálogo, pero **no se corrieron contra el diálogo viejo**: no se vio el rojo de este paso.
- green: 23 de 23 en escritorio-1440; 46 de 46 en movil-360 y escritorio-1024; reglas puras 5 de 5
- código quitado: `interpretarCoordenadas`, `motivoDeFalloDeGps`, `textoDeCoordenadas` y sus pruebas (el GPS y las coordenadas pegadas ya no existen)
- files: `enviar-ubicacion.tsx` (dos pestañas), `lib/ubicacion.ts`, `use-inbox.ts`, `inbox.service.ts`, `types.ts`, `e2e/enviar-ubicacion.spec.ts`, `e2e/enviar-lugares.spec.ts`, `e2e/ubicacion-reglas.spec.ts`

## T007 — 2026-12-06
- status: complete
- red→green: `e2e/privacidad-mapas.spec.ts` falló sin el texto y pasó con él
- files: `frontend/src/app/privacidad/page.tsx`

## No verificado
- Búsqueda con la llave real de Google: no existe todavía. Pendiente de la persona responsable crear la llave (Geocoding API) y cargarla como `GOOGLE_MAPS_API_KEY` en Dokploy; luego probar 3 direcciones de Bogotá y Medellín.
- tsc del servidor: los errores restantes son de `broadcasts/*.spec.ts` y vienen de `desarrollo`.

## Decision queue
- [review-after] Q1 — se quitó «Usar mi ubicación actual» (GPS) del diálogo; la spec aprobada no lo mencionaba, spec §Non-goals, T005
- [blocking] Q2 — comprobación manual con la llave real de Google (3 direcciones), spec §How it proves it, T002

## Revisión ronda 1 (panel de 3) — 2026-12-06
- Aceptados y corregidos con prueba primero: Enter en «Nombre» relanzaba la búsqueda (rojo visto, corregido separando el formulario); editar dirección o ciudad con una búsqueda en vuelo dejaba pasar el resultado viejo (rojo visto); `GOOGLE_MAPS_API_KEY` faltaba en `docker-compose.prod.yml` y `deploy/.env.production.example` (la función habría quedado apagada en producción); pruebas más fuertes (esperar el POST, limitador que no cuenta rechazos —mutante probado—, guardar una zona aproximada, reinicio al reabrir); frase de privacidad corregida porque el campo es texto libre.
- No corregidos, por decisión: límite en memoria por instancia y sin tope diario (documentado en el código; conviene una cuota diaria en la consola de Google); doble toque en «Guardar» (el 409 ya lo explica); ciudad de la coincidencia no verificada (se revisa con la llave real).

## Revisión ronda 2 (panel de 3) — 2026-12-06
- Sin bloqueantes. Aceptado: la prueba de «respuesta vieja» comprobaba solo la ciudad y usaba una espera fija; ahora cubre ciudad y dirección, confirma que la petición salió y espera la respuesta real (mutante en «Dirección» probado: la prueba falla).
- Anotado para la persona responsable: restringir la llave de Google también por IP del servidor (además de por API).
