---
type: spec
title: Spec — API pública, PR 1 (llaves de API y lectura de personas en /v1)
description: QUÉ y POR QUÉ del primer corte de la API pública — llaves por cuenta con permisos y el primer recurso de lectura, personas.
tags: [sdd, spec, public-api]
timestamp: 2026-12-02T12:00:00Z
topic: sdd
slug: api-publica-llaves
status: draft
branch: feat/api-publica
---

# Spec — API pública, PR 1: llaves de API y `GET /v1/people`

> Slug: `api-publica-llaves` · Status: draft (pendiente de revisión humana) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md)
> Requisitos de origen: `docs/PRD.md` API-1 y API-3; `docs/roadmap.md` fase 1, punto 6; `backend/src/modules/public-api/README.md`.

## Problem & why

Hoy la plataforma solo se puede usar con una sesión de persona (JWT + `X-Account-Id`). Un sistema externo, como el ERP de una cuenta (Siigo o Alegra), una hoja de cálculo o un automatizador, no puede leer datos sin que alguien le preste su usuario y contraseña. Eso es inseguro (una credencial de persona con acceso total) y poco práctico (la sesión vence).

Los webhooks salientes firmados ya existen (API-2), así que la plataforma avisa de lo que pasa, pero el tercero no puede preguntar por una persona ni conciliar datos.

## Cost of not building it

- La integración con el ERP (API-4, fase 2) y cualquier cliente que quiera conectar su sistema se quedan sin camino.
- Los clientes acabarán compartiendo credenciales de usuarios reales, sin límite de permisos ni forma de revocarlas sin cambiar la contraseña de una persona.

## The cheapest alternative

Dejar que el tercero use un usuario normal con rol de observador. Funciona para una prueba, pero la sesión caduca, no se puede revocar sin afectar a la persona, no queda registro de qué hizo la integración y la llave de acceso no tiene alcance acotado. No sirve como producto.

## Goals

- Una cuenta puede crear, listar y revocar **llaves de API** con permisos por recurso.
- Un tercero con una llave válida lee **personas** de su cuenta, y solo de su cuenta, por una ruta versionada (`/v1`).
- La llave completa se muestra **una sola vez**, al crearla.
- Una llave revocada, vencida, mal escrita o de una cuenta suspendida no da acceso.
- Todo queda listo para que los PR siguientes añadan idempotencia, límites, registro de llamadas y más recursos sin rehacer esta base.

## Non-goals / out of scope (van en PR posteriores)

- Idempotencia de escrituras, límites de uso por llave y registro de cada llamada (PR 2).
- Más recursos: oportunidades, conversaciones, etiquetas, productos, cotizaciones, pedidos, cobros, difusiones e informes (PR 3).
- Escrituras. Este corte es **solo lectura**.
- OAuth para aplicaciones de terceros y OpenAPI pública con entorno de pruebas (PR 4).
- Pantalla en el frontend para administrar llaves. En este PR se administran por la API.
- Webhooks salientes: ya existen y no se tocan.

## Users & context

- **Propietario o administrador de la cuenta:** crea y revoca llaves.
- **Desarrollador del tercero** (ERP, automatizador): usa la llave desde un servidor.

## Decisiones de diseño

- **Formato de la llave:** `rzk_<prefijo>_<secreto>`. El prefijo es público y sirve para buscarla y para que la persona reconozca cuál es; el secreto son 32 bytes aleatorios en base64url.
- **Almacenamiento:** se guarda solo el prefijo y el **SHA-256 del secreto**. Al ser un secreto aleatorio de alta entropía no hace falta un hash lento de contraseñas. La comparación es en tiempo constante (`CryptoService.safeEqual`). El secreto en claro no se guarda ni se registra nunca (regla 10).
- **Autenticación en `/v1`:** las rutas son `@Public()` para el guard JWT global y llevan su propio `ApiKeyGuard` con `Authorization: Bearer rzk_…`. El guard llena `TenantContext` con la cuenta de la llave y el rol `VIEWER` (solo lectura, visión de equipo), de modo que los servicios existentes filtran por `accountId` sin cambios.
- **Administración de llaves:** rutas bajo `/api-keys`, con sesión normal y rol OWNER o ADMIN. No se administran llaves con otra llave.
- **Respuesta estable:** `/v1` devuelve un formato propio y acotado, no el modelo interno. No se exponen resumen de IA, puntaje ni precalificación.

## Acceptance criteria

**Llaves**
- **B1.** `POST /api-keys` (OWNER/ADMIN) con `{ name, scopes, expiresAt? }` crea una llave y devuelve la llave completa una sola vez junto con su id y prefijo.
- **B2.** `GET /api-keys` lista las llaves de la cuenta con id, nombre, prefijo, permisos, último uso, vencimiento y si está revocada. Nunca devuelve el secreto ni su hash.
- **B3.** `DELETE /api-keys/:id` revoca la llave; desde ese momento no autentica. Revocar dos veces no falla.
- **B4.** Solo OWNER y ADMIN administran llaves; los demás roles reciben 403.
- **B5.** Una cuenta no puede listar ni revocar llaves de otra (404).
- **B6.** Una cuenta tiene como máximo 25 llaves activas; la creación número 26 se rechaza con un mensaje claro.
- **B7.** Los permisos válidos en este corte son solo `people:read`; cualquier otro valor se rechaza al crear.
- **B8.** Crear y revocar una llave deja un registro de auditoría con quién lo hizo, sin el secreto.

**Acceso a `/v1`**
- **B9.** Sin `Authorization`, con una llave mal formada o desconocida: 401, con el mismo mensaje en los tres casos.
- **B10.** Con una llave revocada o vencida: 401.
- **B11.** Con una llave válida pero sin el permiso del recurso: 403.
- **B12.** Si la cuenta de la llave está suspendida: 403.
- **B13.** Un token de sesión (JWT) no sirve en `/v1`, y una llave de API no sirve en las demás rutas de la plataforma.
- **B14.** El último uso de la llave se actualiza como máximo una vez por minuto, para no escribir en cada petición.

**Personas**
- **B15.** `GET /v1/people` devuelve las personas de **la cuenta de la llave**, con paginación por cursor (`take` entre 1 y 100) y búsqueda opcional por texto.
- **B16.** `GET /v1/people/:id` devuelve una persona de esa cuenta; si no existe o es de otra cuenta, 404.
- **B17.** Cada persona incluye `id`, `name`, `city`, `language`, `customFields`, identificadores vigentes (`type`, `value`), etiquetas, `createdAt` y `updatedAt`. No incluye identificadores retirados, notas, resumen de IA, puntaje ni precalificación.
- **B18.** Las personas fusionadas en otra no aparecen en la lista.

**Seguridad y no regresión**
- **B19.** Una llave de la cuenta A nunca devuelve datos de la cuenta B, ni en lista ni por id (prueba de acceso cruzado, regla 7).
- **B20.** Ningún registro, respuesta de error ni auditoría contiene el secreto de una llave ni su hash.
- **B21.** Las rutas existentes siguen funcionando igual: las pruebas actuales (unitarias y e2e) siguen en verde.

## Datos

Una tabla nueva, **`ApiKey`** (migración aditiva, nivel 2): `id`, `accountId`, `name`, `prefix` (único), `keyHash`, `scopes` (lista de texto), `createdById`, `lastUsedAt`, `expiresAt`, `revokedAt`, `createdAt`. Índice por `accountId`. Toda consulta filtra por `accountId`.

## Riesgos y preguntas abiertas

- **Revisión humana obligatoria:** toca autenticación, cifrado y esquema (`REVIEW.md`, rutas siempre humanas). El PR no se fusiona sin una persona.
- **Q1.** ¿Formato de llave `rzk_<prefijo>_<secreto>` o prefijo por entorno (`rzk_live_`, `rzk_test_`) desde ya? Conviene decidirlo ahora porque cambiarlo después invalida las llaves emitidas. Propuesta: sin entorno en este corte.
- **Q2.** ¿Las llaves vencen por defecto o solo si se indica `expiresAt`? Propuesta: opcional.
- **Q3.** El límite global de 300 peticiones por minuto por IP (`ThrottlerGuard`) ya cubre `/v1` mientras llega el límite por llave del PR 2. Confirmar que es suficiente como interino.

## Pruebas previstas

- **Unitarias (Vitest, junto al código):** generación y lectura del formato de llave, comparación en tiempo constante, y el guard con un doble de la base (válida, revocada, vencida, sin permiso, cuenta suspendida, mal formada).
- **E2E (base de demostración):** crear, listar y revocar; acceso cruzado entre dos cuentas; que un JWT no sirva en `/v1` y una llave no sirva fuera de él; que el secreto no aparece en las respuestas.
