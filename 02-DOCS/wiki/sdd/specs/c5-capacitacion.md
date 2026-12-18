---
type: spec
title: Spec — C5 · Capacitación y tutorial de conexión (parte adelantada)
description: QUÉ y POR QUÉ de la sección «Aprende» con videos por enlace, la marca de «visto» y el tutorial de conexión de WhatsApp.
tags: [sdd, spec, ayuda, capacitacion, c5, m13]
timestamp: 2026-12-16T20:00:00Z
topic: sdd
slug: c5-capacitacion
status: approved
branch: feat/c5-capacitacion
---

# Spec — C5 · Capacitación y tutorial de conexión (parte adelantada)

> Slug: `c5-capacitacion` · Status: aprobada · Created: 2026-12-16
> Inherits: [constitution v1.2.0](../constitution.md)
> **Escrita después de implementar**, porque la migración tiene nivel de riesgo 2. La persona responsable aprobó la tabla y la migración en el chat el 2026-12-16; **la aprobó en el chat el 2026-12-18**, ya con A7, B1 y C1 fusionados en `desarrollo`.

## Problem & why
El cliente se traba al conectar su número y al aprender la bandeja. Hoy «Ayuda» solo abre el WhatsApp del equipo; no hay videos ni tutorial (módulo M13).

## Cost of not building it
Más escritos al equipo de asistencia por dudas básicas y más cuentas de prueba que no conectan su número.

## The cheapest alternative
Un solo video suelto en el correo de bienvenida. No se puede ver por tema, ni marcar, ni encontrar después dentro de la app.

## Goals
- Una persona ve videos cortos por tema dentro de la app, sin salir de ella.
- Marca cada video como visto, y la marca queda guardada para ella en esa cuenta.
- Sin videos cargados, ve el tutorial paso a paso de conexión de WhatsApp.

## Non-goals / out of scope
- La lista de videos y su carga desde el administrador (A7): otra tarea y otra tabla. Ya está hecha y publica `GET /ayuda/videos`.
- La sección «Ayuda» (C1) y «Conectar WhatsApp» (B1): también ya están hechas. «Aprende» vive hoy en la página Ayuda (C1) y el mismo tutorial se muestra dentro de «Conectar WhatsApp» (B1).
- Subir archivos de video: los videos son enlaces.

## Users & context
Cualquier miembro de una cuenta: el cliente en prueba que se traba al conectar su número y la asesora nueva que quiere aprender la bandeja. Se usa en celular (hoja que sube desde abajo) y en computador.

## What the user can do
Abrir «Aprende» desde «Ayuda», ver un video por tema, marcarlo y desmarcarlo como visto, y leer el tutorial de conexión.

## What result they get
El video se reproduce dentro de la app a todo el ancho; la marca se ve al instante y sigue ahí al volver a entrar.

## What it must respect
Cada empresa y cada persona ve solo lo suyo (regla 7). Solo se incrustan enlaces https de YouTube y Vimeo. Funciona a 375 y 1366 px, con toques de 44 px y sin desplazamiento lateral (regla 13). La marca se ve en menos de 400 ms (regla 14).

## How it proves it
Vitest del servicio y e2e del backend con la prueba de que otra persona y otra cuenta no entran; Playwright a 375 y 1366 px con la lista de videos y los reproductores simulados; migración probada en una base limpia.

## Behaviour
Sin videos cargados en el administrador (A7), «Aprende» muestra el tutorial de cinco pasos. Con videos, los agrupa por tema; tocar uno lo abre debajo, con su botón «Marcar como visto». Abrir otro cierra el anterior. Un enlace que no es de YouTube ni Vimeo se ofrece abrir en otra pestaña.

## Decisiones de diseño
- Tabla `VideoVisto(accountId, userId, videoId)`, única por los tres. `videoId` es un texto sin llave a otra tabla, porque la lista de videos es de A7.
- Endpoints `GET /ayuda/videos-vistos`, `PUT` y `DELETE /ayuda/videos-vistos/:videoId`, abiertos a cualquier miembro, siempre de la persona y la cuenta activas.
- Contrato que publica A7: `GET /ayuda/videos` → `{ items: [{ id, titulo, tema, url }] }`. Si alguna vez responde 404, se toma como «aún no hay videos».
- Migración `20270101090000_c5_videos_vistos`, nombrada para quedar después de la última de `desarrollo`.

## Acceptance criteria
- **AC1.** Marcar un video lo guarda; marcarlo dos veces no lo duplica; desmarcarlo lo quita.
- **AC2.** Otra persona de la misma cuenta no ve ni borra mis marcas; otra cuenta tampoco; sin sesión la API responde 401.
- **AC3.** Un id de video con caracteres raros o de más de 64 se rechaza con 400.
- **AC4.** Solo se incrustan enlaces https de YouTube y Vimeo; cualquier otro se ofrece abrir en otra pestaña.
- **AC5.** Los videos salen agrupados por tema, con el avance «N de M vistos».
- **AC6.** El video ocupa todo el ancho útil de la ventana y se ve en 16:9, sin cambiar de página.
- **AC7.** La marca de visto aparece en menos de 400 ms y sigue después de recargar.
- **AC8.** Sin videos se muestra el tutorial de cinco pasos.
- **AC10.** Con la cuenta bloqueada por falta de pago (A4), los endpoints de «visto» siguen abiertos y «Aprende» se ve en la ventana «Ayuda»; el resto de la cuenta sigue cerrado. (Decidido por la persona responsable el 2026-12-16.) A7 ya marcó también `GET /ayuda/videos` con `@PermitidoBloqueada()`.
- **AC9.** A 375 y 1366 px nada se desplaza de lado y todo botón mide al menos 44 px en celular.

## Points to clarify
- Los textos de los cinco pasos del tutorial son un primer borrador; conviene revisarlos con el flujo real de B1 cuando haya clientes conectando.
