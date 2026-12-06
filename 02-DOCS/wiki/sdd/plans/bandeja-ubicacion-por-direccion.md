---
type: plan
title: Plan — Enviar ubicación por dirección y ciudad
description: CÓMO buscar una dirección con Google Maps desde el servidor y rehacer el diálogo en dos caminos.
tags: [sdd, plan, bandeja, ubicacion, google-maps]
timestamp: 2026-12-06T02:00:00Z
topic: sdd
slug: bandeja-ubicacion-por-direccion
status: approved-autopilot
---

# Plan — Ubicación por dirección y ciudad

Spec: [bandeja-ubicacion-por-direccion](../specs/bandeja-ubicacion-por-direccion.md), aprobada por la persona responsable el 2026-12-06.

## 0. Global constraints
- La llave vive solo en `GOOGLE_MAPS_API_KEY` (servidor). Nunca en el navegador, en un mensaje de error, en un log ni en el repositorio. La dirección de la petición a Google lleva la llave: **no se registra nunca**.
- A Google viaja solo `dirección, ciudad`, con `components=country:CO`, `language=es`, `region=co`. Espera máxima 8 s.
- Hasta 3 coincidencias. Una es «exacta» solo si `location_type` es `ROOFTOP` o `RANGE_INTERPOLATED` y no es `partial_match`.
- Límite: 30 búsquedas por minuto por cuenta (ventana deslizante, en memoria de la instancia).
- Roles que buscan: OWNER, ADMIN, MANAGER, ADVISOR (los que pueden escribir). Los lugares guardados mantienen sus reglas (guardan/borran OWNER, ADMIN, MANAGER).
- Mensajes de error en español claro. Commits con gitmoji, sin firma de IA. Base de PR: `desarrollo`.

## 1. Architecture
- Servidor: `geocoding.ts` (función pura que arma la consulta y entiende la respuesta, con `fetch` inyectable) y `GeocodingService` (llave, límite por cuenta, traducción de errores). Ruta `POST /places/search` en `InboxResourcesController`.
- Pantalla: `EnviarUbicacion` pasa a dos pestañas: «Lugares guardados» y «Lugar nuevo». El envío sigue siendo el `LOCATION` existente.
- Decisión principal: buscar en el **servidor**, no en el navegador, para que la llave no salga nunca y se pueda limitar el gasto por cuenta.

## 2. Contracts
- `POST /places/search { address: string(3..200), city: string(2..80) }` → `200 [{ address: string, latitude, longitude, exact: boolean }]` (vacío si no hay resultados); `429` límite; `503` sin llave o Google no disponible.
- `buscarDirecciones({ address, city }, { apiKey, fetchFn, signal }) → Candidato[]` o lanza `GeocodingError`.

## 3. Testing
| Criterio | Nivel | Qué prueba |
| --- | --- | --- |
| AC2, AC3, AC4, AC5 | unitaria de `geocoding.ts` con `fetch` simulado | consulta armada, hasta 3, exacta/aproximada, sin resultados, estados de error de Google, coordenadas inválidas descartadas, la llave no aparece en errores |
| AC6, AC9 | servicio | sin llave → 503; el 31.º del minuto → 429 sin llamar a Google; cuentas independientes |
| roles | controlador | metadatos de roles y esquema |
| AC1, AC2, AC3, AC4, AC5, AC6, AC7, AC8 | Playwright con servidor simulado | dos pestañas, buscar, elegir, aviso de zona, enviar, guardar solo con permiso |
| AC10 | prueba de la página | `/privacidad` nombra al proveedor de mapas |
| real | manual con llave | 3 direcciones de Bogotá y Medellín (pendiente de la llave de la persona responsable) |

## 4. Sequencing y riesgos
Servidor (T001–T003) → pantalla (T004–T006) → privacidad y cierre (T007). Riesgo mayor: gasto o fuga de la llave → llave solo en servidor, límite por cuenta, errores sin URL. Riesgo menor: precisión → vista previa y aviso de zona.

## Tasks
| ID | [P] | Tarea | Done-check | Depende | Trace | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Pruebas de `geocoding.ts` y del servicio (rojas) | `vitest geocoding` falla | — | AC2-6,9 | 2 |
| T002 |  | `geocoding.ts`, servicio, variable de entorno | pruebas de T001 en verde | T001 | AC2-6,9 | 2 |
| T003 |  | Ruta con roles y esquema | pruebas del controlador en verde | T002 | AC9 | 2 |
| T004 |  | Pruebas de pantalla (rojas) | `enviar-ubicacion.spec.ts` y `enviar-lugares.spec.ts` reescritos fallan | T003 | AC1-8 | 1 |
| T005 |  | Diálogo en dos pestañas | pruebas de T004 en verde; tsc y eslint | T004 | AC1-8 | 1 |
| T006 |  | Quitar lo que sobra (coordenadas pegadas) y sus pruebas | sin código muerto; todo en verde | T005 | AC1 | 1 |
| T007 |  | `/privacidad` y cierre | prueba de privacidad; PR base `desarrollo` | T006 | AC10 | 2 |

**T002 — Interfaces**
- Produces: `buscarDirecciones`, `GeocodingError`, `GeocodingService.search(address, city): Promise<Candidato[]>`; `Candidato = { address: string; latitude: number; longitude: number; exact: boolean }`.
