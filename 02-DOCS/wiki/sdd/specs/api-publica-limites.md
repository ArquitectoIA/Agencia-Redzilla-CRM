---
type: spec
title: Spec — API pública, PR 2 (límites de uso por llave y registro de llamadas)
description: QUÉ y POR QUÉ del segundo corte de la API pública — tope de peticiones por llave y bitácora consultable de cada llamada.
tags: [sdd, spec, public-api]
timestamp: 2026-12-02T17:30:00Z
topic: sdd
slug: api-publica-limites
status: draft
branch: feat/api-publica-limites
---

# Spec — API pública, PR 2: límites por llave y registro de llamadas

> Slug: `api-publica-limites` · Status: clarified (Q1–Q3 resueltas por la persona responsable el 2026-12-02; el código sigue pendiente de revisión humana) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md) · Continúa [api-publica-llaves](api-publica-llaves.md)
> Requisitos de origen: `docs/PRD.md` API-3 («registro de cada llamada», «límites de uso»).

## Problem & why

Desde el PR 1 un tercero puede leer personas con una llave. Hoy no hay forma de:

1. **Frenar a una integración que se desboca.** Un ciclo mal escrito del ERP puede disparar miles de peticiones por minuto contra la base de la cuenta. El único freno es el límite global de 300 por minuto por IP, que no distingue llaves ni cuentas y que varias llaves detrás de una misma IP se reparten.
2. **Saber qué hizo una integración.** Si una cuenta pregunta «¿quién consultó esto ayer?» o «¿por qué esta llave dejó de funcionar?», no hay registro de las llamadas, solo de crear y revocar llaves.

## Cost of not building it

- Una sola llave descontrolada degrada la API para toda la plataforma.
- Sin bitácora no se puede dar soporte a un cliente que integra su ERP, y el requisito API-3 del PRD queda a medias.

## The cheapest alternative

Subir o bajar el límite global por IP. No sirve: es por IP y no por llave, y sigue sin dejar rastro de lo que se llamó.

## Goals

- Cada llave tiene su propio tope de peticiones por minuto, y quien lo pasa recibe un 429 claro que dice cuándo reintentar.
- Cada respuesta le dice a la integración cuánto cupo le queda.
- Cada llamada autenticada queda registrada y el propietario o administrador de la cuenta la puede consultar.
- Ni el límite ni el registro pueden tumbar la API ni frenarla de forma perceptible.

## Non-goals / out of scope

- **Idempotencia de escrituras.** Se mueve al PR que añada la primera ruta de escritura: hoy `/v1` es solo lectura y no hay nada que repetir. Se anota en `decisions.md`.
- Topes distintos por llave o por plan: todas las llaves comparten el mismo tope configurable.
- Límites por recurso o por tamaño de respuesta, y cobro por uso.
- Pantalla en el frontend para ver el registro: se consulta por la API.
- Registrar el cuerpo de las peticiones, las cabeceras o las direcciones IP.
- Más recursos de `/v1` y OpenAPI (PR 3 y PR 4).

## Decisiones de diseño

- **Algoritmo:** ventana **deslizante** de 60 segundos por llave (decisión de la persona responsable, 2026-12-02). Cada petición aceptada se anota con su hora en un conjunto ordenado de Redis; se descartan las de hace más de 60 s y se acepta la nueva solo si quedan menos que el tope. Todo ocurre en un script de Redis, de modo que es atómico entre instancias de la API y usa un solo reloj (el de Redis). Garantiza que una llave nunca pasa del tope en **ningún** intervalo de 60 s, sin la ráfaga doble de las ventanas fijas.
- **Las rechazadas no se anotan:** seguir golpeando no extiende el bloqueo, y la memoria por llave queda acotada por el tope (a 120 por minuto, como máximo 120 entradas por llave que vencen solas a los 60 s). Con topes muy altos (hasta 100 000) cada llave activa puede guardar tantas entradas como su tope; es el costo de la exactitud.
- **Qué cuenta:** solo las peticiones que habrían sido atendidas: llave válida, cuenta activa y con el permiso del recurso. Las rechazadas por llave inválida, vencida, revocada o sin permiso no consumen cupo.
- **Si Redis falla:** la petición pasa (falla abierta) y queda un aviso en el registro del servidor. Es una decisión consciente: preferimos no tumbar la API de los clientes por un problema del contador. Los webhooks y la firma, que sí fallan cerrados, no cambian.
- **Registro:** se guarda al terminar la respuesta (`finish`), sin esperar a la base y sin tumbar nada si falla. Se guarda la **ruta como patrón** (`/v1/people/:id`), no la dirección con el identificador real, y nunca la cadena de consulta.
- **Retención:** 30 días; un trabajo diario borra lo anterior.
- **Tope por defecto:** 120 peticiones por minuto por llave, configurable con la variable `API_RATE_LIMIT_PER_MINUTE`.

## Acceptance criteria

**Límite de uso**
- **C1.** Una llave puede hacer hasta el tope configurado de peticiones en cualquier intervalo de 60 s; la siguiente recibe **429** con la cabecera `Retry-After` (segundos hasta que se libere un cupo) y un mensaje en español.
- **C2.** Toda respuesta atendida de `/v1` lleva `X-RateLimit-Limit`, `X-RateLimit-Remaining` y `X-RateLimit-Reset` (segundos hasta que sale de la ventana la petición más antigua, mínimo 1).
- **C3.** El contador es **por llave**: agotar una no afecta a otra llave de la misma cuenta ni de otra cuenta.
- **C4.** Una petición rechazada por llave inválida, revocada, vencida, sin permiso o de cuenta suspendida **no** consume cupo.
- **C5.** El cupo se libera **de a poco**: a medida que cada petición cumple 60 s sale de la ventana y se libera un cupo, sin reinicios de golpe. No hay ráfaga doble en el cambio de minuto.
- **C16.** Las peticiones rechazadas por el límite no se anotan: seguir golpeando no extiende el bloqueo.
- **C17.** Es atómico: peticiones simultáneas, aunque lleguen por distintas instancias, nunca aceptan más que el tope.
- **C6.** Si Redis no responde, la petición se atiende y se deja un aviso en el registro del servidor, sin incluir la llave.
- **C7.** El tope por defecto es 120 por minuto y se cambia con `API_RATE_LIMIT_PER_MINUTE` (entero entre 1 y 100 000; un valor inválido impide arrancar).

**Registro de llamadas**
- **C8.** Cada llamada a `/v1` con una llave que existe y no está revocada ni vencida deja un registro con cuenta, llave, método, ruta como patrón, estado HTTP, duración en milisegundos y fecha. También se registran las que terminan en 403 (cuenta suspendida o sin permiso), 404, 429 o error del servidor, que son las que más ayudan a dar soporte. Las rechazadas con 401 no se registran, porque no hay una cuenta cierta a la que atribuirlas.
- **C9.** El registro no incluye la llave, su secreto ni su hash, cabeceras, cuerpo, cadena de consulta ni dirección IP.
- **C10.** Registrar no retrasa la respuesta y un fallo al registrar no la tumba.
- **C11.** `GET /api/api-keys/:id/calls` (propietario y administrador) devuelve las llamadas más recientes de esa llave, de la más nueva a la más antigua, con paginación por cursor (`take` entre 1 y 100).
- **C12.** Consultar las llamadas de una llave de otra cuenta da 404; los demás roles reciben 403.
- **C13.** Los registros de más de 30 días se borran con un trabajo diario.

**No regresión**
- **C14.** Las pruebas del PR 1 siguen en verde y `/v1/people` responde igual salvo por las cabeceras nuevas.
- **C15.** Las rutas que no son `/v1` no consultan el contador ni escriben en el registro.

## Datos

Una tabla nueva, **`ApiCallLog`** (migración aditiva, nivel 2): `id`, `accountId`, `apiKeyId` (con borrado en cascada), `method`, `route`, `status`, `durationMs`, `createdAt`. Índices por `(apiKeyId, createdAt)` y por `createdAt` (para el borrado). Toda consulta filtra por `accountId`.

## Riesgos y preguntas abiertas

- **Revisión humana:** la migración y el esquema de Prisma son rutas siempre humanas (`REVIEW.md`).
- **Volumen:** una fila por llamada. A 120 por minuto por llave y 25 llaves por cuenta el máximo teórico es alto; con 30 días de retención es aceptable ahora, pero si una cuenta lo supera habrá que muestrear o agregar. Se revisa al ver uso real.
Resueltas por la persona responsable el 2026-12-02:
- **Q1.** Tope inicial de **120 por minuto**, ajustable con `API_RATE_LIMIT_PER_MINUTE` (ya llega al contenedor desde Dokploy).
- **Q2.** Si Redis cae, **se deja pasar** y queda un aviso en el registro del servidor.
- **Q3.** **Ventana deslizante** (no fija): se reescribió el limitador para cumplir C5, C16 y C17.

## Pruebas previstas

- **Unitarias (Vitest):** el limitador con un almacén simulado (cupo restante, segundos para reintentar, falla abierta; el algoritmo se prueba en Redis real, abajo); el guard (no consume en rechazos, cabeceras, orden de las comprobaciones); el registro (campos, ruta como patrón, sin datos sensibles, no tumba la respuesta); la validación de la variable de entorno.
- **HTTP sin base de datos:** extender `public-people.controller.spec.ts` para 429 y cabeceras.
- **E2E (base de demo y Redis reales):** llegar al tope, ver el 429, comprobar que otra llave sigue entrando, y consultar el registro con aislamiento entre cuentas.
- **E2E de la ventana deslizante (Redis real, `test/rate-limiter-redis.e2e-spec.ts`):** tope exacto, rechazadas que no se anotan, liberación gradual sin ráfaga doble, atomicidad con 60 peticiones simultáneas, conexión simultánea al arrancar, vencimiento de la llave de Redis y falla rápida con Redis inalcanzable.
