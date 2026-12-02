---
type: spec
title: Spec — API pública, PR 5 (documentación OpenAPI de /v1)
description: QUÉ y POR QUÉ del quinto corte de la API pública — contrato OpenAPI 3.1 de las rutas /v1, con página interactiva y archivo JSON, publicado también en producción.
tags: [sdd, spec, public-api]
timestamp: 2026-12-02T21:30:00Z
topic: sdd
slug: api-publica-openapi
status: clarified
branch: feat/api-publica-openapi
---

# Spec — API pública, PR 5: documentación OpenAPI de `/v1`

> Slug: `api-publica-openapi` · Status: clarified (decisiones de publicación y formato resueltas por la persona responsable el 2026-12-02; el código sigue pendiente de revisión humana) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md) · Continúa [api-publica-llaves](api-publica-llaves.md), [api-publica-limites](api-publica-limites.md), [api-publica-escritura](api-publica-escritura.md) y [api-publica-lectura](api-publica-lectura.md)
> Requisitos de origen: `docs/PRD.md` API-3 («documentación OpenAPI»); `backend/src/modules/public-api/README.md` («OpenAPI pública»).

## Problem & why

La API pública ya tiene llaves, límites, registro, idempotencia y cinco recursos, pero su contrato solo está en el README del módulo y en el código. Un integrador (el equipo del ERP de un cliente) no puede ver qué rutas hay, qué permiso pide cada una, qué devuelve ni cómo se usa la idempotencia sin leer el repositorio. Tampoco puede generar un cliente en su lenguaje.

Hoy Swagger está apagado en producción a propósito («sería un mapa gratuito de rutas para cualquiera»), lo cual protege la API **interna**; pero esa misma regla deja a la API **pública** sin documentación.

## Cost of not building it

- Cada integración requiere acompañamiento manual del equipo, y el contrato se explica de boca en boca y se desactualiza.
- Sin un archivo OpenAPI no se pueden generar clientes ni validar integraciones de forma automática.

## The cheapest alternative

Mantener un documento OpenAPI escrito a mano y entregarlo por correo. Se desactualiza en el primer cambio, y no hay forma de comprobar que coincide con lo que la API hace de verdad.

## Goals

- Un integrador abre una página y ve cada ruta de `/v1`, su permiso, sus parámetros, sus respuestas y sus errores, y puede probar llamadas con su llave.
- Un archivo `openapi.json` para generar clientes.
- La documentación **no puede desactualizarse sin que una prueba lo note**: coincide con las rutas, los permisos, los esquemas de entrada y los contratos de salida reales.

## Non-goals / out of scope

- Documentar la API **interna** (la que usa la interfaz) ni las rutas de administración de llaves (`/api-keys`), que usan sesión de persona y no llave. La documentación interna `/api/docs` sigue apagada en producción.
- OAuth para aplicaciones de terceros.
- Entorno de pruebas (sandbox) con datos de ejemplo: requiere cuentas de prueba y se decide aparte.
- Clientes generados (SDK) y guías largas: la documentación describe el contrato, no enseña a integrar.
- Traducción al inglés: los textos están en español, como el resto del producto.

## Users & context

- **Desarrollador del tercero** (ERP, tablero): lee el contrato y prueba llamadas.
- **Propietario o administrador:** puede apagar la publicación con un interruptor.

## Decisiones de diseño

- **Publicada también en producción, solo `/v1`** (decisión de la persona responsable). Expone únicamente las rutas de la API pública, que ya exigen llave, y ninguna ruta interna. Un interruptor `PUBLIC_API_DOCS` la apaga (por defecto, encendida).
- **Página interactiva y archivo JSON** (decisión de la persona responsable): Swagger UI en `/api/v1/docs` y el documento en `/api/v1/openapi.json`. Swagger UI ya viene en el proyecto; no hay dependencias nuevas.
- **El documento se construye desde el código, no se escribe aparte:** los parámetros de consulta y el cuerpo de `POST` salen de los mismos esquemas de zod que validan las peticiones. Los contratos de salida y los enums se escriben una vez en el documento y se **comprueban por prueba** contra las funciones `toPublic*` y contra los enums de Prisma.
- **Las rutas y los permisos se comprueban contra los controladores reales:** una prueba recorre los metadatos de Nest y exige que el documento tenga exactamente las mismas rutas y métodos, el mismo permiso por operación y la cabecera `Idempotency-Key` justo en las escrituras.
- **Sin validador externo:** una prueba propia comprueba la estructura (versión, referencias que resuelven, respuestas por operación) para no añadir una dependencia nueva (regla 1).
- **Fuera de las protecciones de las rutas de negocio:** la página y el JSON no pasan por el guard de sesión ni por el límite de uso; son contenido público estático. No incluyen ningún dato de cuentas.

## Acceptance criteria

**Contenido**
- **F1.** El documento es OpenAPI **3.1.0**, con título, versión, descripción en español (llave, formato `rzk_…`, permisos, idempotencia, límites y paginación por cursor) y el servidor `/api`.
- **F2.** Documenta **todas** las rutas de `/v1` y solo esas: `GET /v1/people`, `GET /v1/people/{id}`, `POST /v1/people`, `GET /v1/tags`, `GET /v1/opportunities`, `GET /v1/opportunities/{id}`, `GET /v1/conversations`, `GET /v1/conversations/{id}` y `GET /v1/conversations/{id}/messages`.
- **F3.** Cada operación indica su permiso (`x-required-scope`) y exige el esquema de seguridad de llave (`Authorization: Bearer rzk_…`).
- **F4.** Los parámetros de consulta (nombre, tipo, mínimo y máximo, valores permitidos) salen de los mismos esquemas de zod que validan las peticiones, y el cuerpo de `POST /v1/people` también.
- **F5.** `POST /v1/people` declara la cabecera `Idempotency-Key` como obligatoria; ninguna lectura la declara.
- **F6.** Cada operación documenta sus respuestas de éxito y sus errores posibles: 401, 403 y 429 en todas; 400 donde hay parámetros o cuerpo; 404 donde hay `{id}`; y en `POST`, 409 y 422.
- **F7.** Las respuestas de éxito documentan las cabeceras `X-RateLimit-Limit`, `X-RateLimit-Remaining` y `X-RateLimit-Reset`; el 429 documenta `Retry-After`; las respuestas de `POST`, `Idempotent-Replayed`.
- **F8.** Los esquemas de respuesta (persona, etiqueta, oportunidad, conversación, mensaje y las páginas) tienen **exactamente** las propiedades de lo que devuelven las funciones `toPublic*`; los enums coinciden con los de la base; y las claves de la atribución coinciden con la lista cerrada de la API.
- **F9.** No documenta ninguna ruta interna ni de administración de llaves, y no contiene datos de ninguna cuenta.

**Publicación**
- **F10.** `GET /api/v1/openapi.json` devuelve el documento como JSON, y `GET /api/v1/docs` la página interactiva, ambos **sin autenticación**, con la llave opcional para probar llamadas desde la página.
- **F11.** Con `PUBLIC_API_DOCS=false` ninguna de las dos rutas existe (404).
- **F12.** En producción siguen apagadas la documentación interna `/api/docs` y cualquier otra que no sea la de `/v1`.
- **F13.** El interruptor llega al contenedor desde el compose de producción y está en la plantilla de variables.

**Salvaguardas**
- **F14.** Una prueba falla si se añade, quita o cambia de método una ruta de `/v1`, o se cambia su permiso, sin actualizar el documento.
- **F15.** Una prueba falla si cambian las propiedades de un contrato de salida o un enum sin actualizar el documento.
- **F16.** El resto de la API no cambia: las rutas y las respuestas de `/v1` son las mismas (los esquemas de zod se exportan, no se modifican).

## Datos

Sin tablas ni migraciones. Una variable de entorno nueva, `PUBLIC_API_DOCS`.

## Riesgos y preguntas abiertas

Resueltas por la persona responsable el 2026-12-02, **como se recomendó**:
- **Publicar en producción solo `/v1`:** sí.
- **Formato:** página interactiva y archivo JSON.

Abiertas, sin bloquear:
- **Q1.** «Entorno de pruebas» (PRD API-3): este corte no incluye un sandbox con datos de ejemplo. Propuesta: tratarlo como un corte aparte, porque requiere cuentas de prueba y una decisión sobre sus datos.
- **Q2.** Swagger UI sirve su propio JavaScript desde la API; no hay recursos externos. Si se añadiera una política de seguridad de contenido (CSP) más adelante, habría que permitirlo para esa ruta.

## Pruebas previstas

- **Unitarias (Vitest):** estructura del documento (versión, referencias, respuestas por operación); cobertura exacta de rutas y métodos contra los metadatos de Nest; permiso por operación; cabecera de idempotencia solo en escrituras; propiedades de los esquemas contra las funciones `toPublic*`; enums contra Prisma; parámetros contra los esquemas de zod; que no haya rutas internas; la variable de entorno.
- **HTTP:** el JSON y la página se sirven sin autenticación, con el interruptor apagado dan 404, y no se sirve la documentación interna.
- **E2E (aplicación real):** contra la aplicación completa con su guard de sesión global, la documentación sigue siendo pública y no contiene rutas internas.
