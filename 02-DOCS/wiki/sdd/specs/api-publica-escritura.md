---
type: spec
title: Spec — API pública, PR 3 (primera escritura con idempotencia y etiquetas)
description: QUÉ y POR QUÉ del tercer corte de la API pública — crear personas desde un sistema externo sin duplicar, con llave de idempotencia, y leer las etiquetas.
tags: [sdd, spec, public-api]
timestamp: 2026-12-02T18:30:00Z
topic: sdd
slug: api-publica-escritura
status: draft
branch: feat/api-publica-escritura
---

# Spec — API pública, PR 3: `POST /v1/people`, idempotencia y `GET /v1/tags`

> Slug: `api-publica-escritura` · Status: draft (pendiente de revisión humana) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md) · Continúa [api-publica-llaves](api-publica-llaves.md) y [api-publica-limites](api-publica-limites.md)
> Requisitos de origen: `docs/PRD.md` API-1 y API-3 («idempotencia en cada escritura»); sección de confiabilidad («idempotencia en cada escritura»).

## Problem & why

La API pública es solo de lectura. Un ERP, un formulario externo o un automatizador que quiere **registrar un cliente** en la plataforma hoy no puede, y tendría que entrar a mano.

Y cuando se pueda escribir aparece el problema clásico: una petición que se cae por la red y se reintenta puede crear **dos veces** la misma persona. En un CRM eso ensucia la atribución, el embudo y los informes, que es justo lo que el proyecto mide.

## Cost of not building it

- Las integraciones de entrada (ERP, formularios, importadores) siguen sin camino y los clientes lo hacen a mano o con usuarios compartidos.
- Si se abre la escritura sin idempotencia, cada reintento de red es un posible duplicado.

## The cheapest alternative

Aceptar escrituras sin llave de idempotencia y confiar en que `resolvePerson` no duplique por teléfono o correo. Cubre el caso de la misma persona repetida, pero no protege contra otras escrituras que vengan después (pedidos, cobros, difusiones) donde repetir **sí** duplica, y deja a cada integrador sin forma de saber si su petición ya se aplicó. El mecanismo conviene construirlo ahora, con la primera ruta, para que las siguientes lo hereden.

## Goals

- Un sistema externo con una llave de API con permiso de escritura crea personas en su cuenta.
- Repetir la misma petición no duplica nada y devuelve la misma respuesta.
- Un integrador puede reintentar sin miedo tras un error de red.
- Las etiquetas de la cuenta se pueden leer, para clasificar lo que se escribe.

## Non-goals / out of scope

- `PUT`, `PATCH` y `DELETE`; asignar etiquetas o notas por la API.
- Oportunidades, conversaciones, productos, cotizaciones, pedidos, cobros, difusiones e informes (siguientes PR).
- OpenAPI pública y OAuth para terceros (PR 4).
- Pantalla en el frontend para elegir los permisos de una llave (hoy se eligen al crearla por la API).
- Escrituras por lotes.

## Users & context

- **Desarrollador del tercero** (ERP, automatizador, formulario): crea personas y reintenta ante fallos de red.
- **Propietario o administrador:** crea llaves con el permiso de escritura solo para quien lo necesita.

## Decisiones de diseño

- **Permisos nuevos:** `people:write` y `tags:read`. Escribir **no** da leer: una llave con solo `people:write` puede crear pero no consultar personas. Se otorgan por separado.
- **La persona creada por API no tiene dueño.** La creación manual de la plataforma asigna la persona al usuario que la crea; una llave de API no es un usuario, así que se usa un método propio del servicio de identidad que no asigna dueño, para no guardar un identificador falso (`apikey:…`) como dueño.
- **Misma regla de identidad que el resto de la plataforma:** el teléfono se normaliza y, si el teléfono o el correo ya pertenecen a una persona de la cuenta, **no se duplica**: se devuelve esa persona.
- **Idempotencia obligatoria en toda escritura**, con la cabecera `Idempotency-Key` (el PRD pide «llave de idempotencia en cada escritura»). Se guarda por llave de API, no por cuenta, para que una integración no pueda chocar con otra ni leer su respuesta.
- **Una petición fallida libera la llave de idempotencia**, de modo que reintentar con la misma llave vuelve a ejecutar. Solo se guardan respuestas exitosas.
- **Huella de la petición:** método, ruta (como patrón) y cuerpo con las claves ordenadas, con SHA-256. Así `{"a":1,"b":2}` y `{"b":2,"a":1}` cuentan como la misma petición.
- **Vigencia de 24 horas.** Una petición «en curso» de más de 2 minutos se considera abandonada (el proceso pudo caerse a mitad) y la puede retomar otra petición con la misma llave.

## Acceptance criteria

**Crear personas**
- **D1.** `POST /v1/people` (permiso `people:write`) con `{ name, phone?, email? }`, donde al menos uno de `phone` o `email` es obligatorio, crea la persona en la cuenta de la llave y la devuelve con el mismo contrato público de `GET /v1/people/:id`. Responde **201**.
- **D2.** Si el teléfono (ya normalizado) o el correo pertenecen a una persona de la cuenta, **no se duplica**: se devuelve esa persona con **200**.
- **D3.** La persona creada queda **sin dueño**; nunca se guarda el identificador de la llave como dueño.
- **D4.** Una llave con solo `people:read` recibe **403** en `POST`. Una llave con solo `people:write` puede crear pero recibe 403 al leer.
- **D5.** La persona se crea siempre en la cuenta de la llave y otra cuenta no la ve (prueba de acceso cruzado).
- **D6.** Un cuerpo inválido (nombre vacío, correo mal formado, ni teléfono ni correo, teléfono inválido) responde **400** sin crear nada.
- **D7.** Crear una persona publica el mismo evento `contact.created` que cualquier otra creación, para que los webhooks salientes la reflejen.

**Idempotencia**
- **D8.** Toda escritura exige la cabecera `Idempotency-Key` de 8 a 64 caracteres entre letras, números, `-`, `_`, `.` y `:`. Si falta o tiene otro formato: **400** con un mensaje claro, sin ejecutar nada.
- **D9.** Repetir la misma petición (misma llave, mismo cuerpo) devuelve **el mismo estado y el mismo cuerpo** sin volver a ejecutar, con la cabecera `Idempotent-Replayed: true`. No se crea otra persona ni se publica otro evento.
- **D10.** Usar la misma llave con un cuerpo distinto responde **422** y no ejecuta nada.
- **D11.** Dos peticiones simultáneas con la misma llave: una se ejecuta y la otra recibe **409** con `Retry-After`. Nunca se ejecutan las dos.
- **D12.** Si la petición falla (4xx o 5xx), la llave de idempotencia se libera: reintentar con la misma llave vuelve a ejecutar.
- **D13.** La llave de idempotencia es **por llave de API**: otra llave de API puede usar la misma cadena sin chocar y sin ver la respuesta de la primera.
- **D14.** Una llave de idempotencia dura 24 horas; pasado ese tiempo se puede reutilizar. Una petición en curso de más de 2 minutos se considera abandonada y se puede retomar.
- **D15.** Un trabajo diario borra las llaves de idempotencia vencidas.
- **D16.** El límite de uso y el registro de llamadas cuentan las escrituras igual que las lecturas. Una respuesta repetida desde el registro (D9) también cuenta como llamada.

**Etiquetas**
- **D17.** `GET /v1/tags` (permiso `tags:read`) lista las etiquetas de la cuenta con `id`, `name`, `color` y `category`; otra cuenta no ve las ajenas.

**No regresión**
- **D18.** Las pruebas de los PR 1 y 2 siguen en verde (se actualizan solo las que dependían de que `people:write` fuera un permiso inválido). `GET /v1/people` responde igual.
- **D19.** Las rutas de lectura **no** exigen `Idempotency-Key`.

## Datos

Una tabla nueva, **`ApiIdempotencyKey`** (migración aditiva, nivel 2): `id`, `accountId`, `apiKeyId` (con borrado en cascada), `key`, `requestHash`, `state` (`IN_PROGRESS` o `COMPLETED`), `responseStatus`, `responseBody` (JSON), `expiresAt`, `createdAt`. Único por `(apiKeyId, key)`; índice por `expiresAt` para el borrado. Toda consulta filtra por `accountId` y `apiKeyId`.

El esquema de Prisma y la migración son rutas siempre humanas (`REVIEW.md`). También se toca `IdentityService` (un método nuevo, sin cambiar los existentes).

## Riesgos y preguntas abiertas

- **Revisión humana obligatoria:** migración, esquema y escritura en el módulo de identidad.
- **Q1.** ¿Idempotencia obligatoria (400 si falta) u opcional? Propuesta: **obligatoria**, como pide el PRD; un integrador que olvide la cabecera se entera en la primera prueba, no con un duplicado en producción.
- **Q2.** ¿Vigencia de 24 horas? Propuesta: sí, es el estándar de la industria y acota el tamaño de la tabla.
- **Q3.** ¿Se guarda el cuerpo de la respuesta (datos de la persona) durante 24 horas para poder repetirla? Propuesta: sí, es lo que permite repetir la misma respuesta; son los mismos datos que la API ya devuelve a esa llave, con borrado automático. Si se prefiere no guardarlos, la alternativa es volver a leer la persona al repetir, a costa de que la respuesta pueda cambiar entre intentos.
- **Q4.** El estado del `POST` repetido: se devuelve el estado original (201). Un integrador no puede distinguir «creada ahora» de «repetida» salvo por la cabecera `Idempotent-Replayed`. Propuesta: está bien.

## Pruebas previstas

- **Unitarias (Vitest):** la huella de la petición (orden de claves, método, ruta, cuerpos distintos); el servicio de idempotencia con una base simulada (primera vez, repetición, cuerpo distinto, en curso, abandonada, vencida, liberar al fallar, aislamiento por llave); el interceptor (cabecera obligatoria y su formato, repetición, 422, 409, liberar al fallar, lecturas sin cabecera); el método nuevo de identidad (sin dueño, no duplica); los permisos nuevos.
- **HTTP sin base de datos:** extender `public-people.controller.spec.ts` para `POST`, la repetición y el aislamiento.
- **E2E (base de demo y Redis reales):** crear, repetir, cuerpo distinto, peticiones simultáneas (una sola persona creada), fallo que libera la llave, aislamiento entre dos cuentas y entre dos llaves, persona sin dueño, evento publicado, y etiquetas.
