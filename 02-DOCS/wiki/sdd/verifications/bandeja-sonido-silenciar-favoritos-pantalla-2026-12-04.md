---
type: verification
title: Verification — bandeja-sonido-silenciar-favoritos (PR B, pantalla y tono) — 2026-12-04
description: Veredicto con evidencia de la parte de pantalla y tono (silenciar, favoritos, interruptor general).
tags: [sdd, verification, bandeja, sonido, favoritos]
timestamp: 2026-12-04T17:30:00Z
topic: sdd
slug: bandeja-sonido-silenciar-favoritos
source_state: feat/bandeja-sonido-pantalla sobre 5233375 (PR 86 ya fusionado), cambios sin confirmar
---

# Verificación — PR B (pantalla y tono)

Alcance: tareas T006–T011 del plan. La parte del servidor (PR A) ya está en `desarrollo` (PR 86).

## Controles

| Control | Resultado | Evidencia |
| --- | --- | --- |
| Tipos | ✅ | `tsc --noEmit` sin errores |
| Lint | ✅ | `eslint` sin errores en `src/features/inbox`, `src/features/shell` y la prueba nueva (1 aviso viejo de `<img>`) |
| Build | ✅ | `next build` termina bien |
| Pruebas nuevas | ✅ | `e2e/silenciar-favoritos.spec.ts`: 15 pruebas en cada ancho (1440, 1366, 1024, 390 y 360): todas pasan (tras ajustar la prueba del chat en celular y reunir favorito y sonido en un botón del encabezado) |
| Pruebas ya existentes relacionadas | ⚠️ | 75 de 77 pasan en 1440. Falla «tampoco con la ficha abierta en pantallas anchas» (`ficha-y-menu`): **ya fallaba antes de este cambio** (con el código de `desarrollo` sobra 70 px, ahora 40 px) |
| Seguridad | No ejecutado como auditoría aparte | El observador no ve las opciones (prueba «Observador»); el servidor ya rechaza con 403 (PR A) |

## Qué se probó de cada criterio

- Silenciar de a uno (8 h / 1 semana / siempre), icono, «Activar sonido», se conserva al recargar: pruebas «Silenciar un chat».
- Interruptor general «Silenciar todo / Activar todo» y su persistencia: «Interruptor general».
- Favoritos: estrella en la fila y el chat, «Favoritos» en Listas con filtro en la dirección: «Favoritos».
- Fallo del servidor: avisa y no deja la estrella: «si el servidor falla…».
- Observador: sin opciones: «Observador».
- Tono: audio del navegador falso que cuenta las notas y un mensaje entregado por el canal en vivo. Suena una vez; la ráfaga no repite; el silencio general, el chat silenciado y el chat abierto no suenan; al activar vuelve a sonar.
- Decisión del tono sin navegador (`debeSonar`): 4 pruebas.

## Revisión

Un revisor independiente (riesgo bajo, una ronda): sin errores de lógica. Hallazgo aceptado y corregido: el color ámbar de la estrella, la campana y el interruptor no daba contraste suficiente en modo claro; ahora usa un ámbar más oscuro (`#b45309`) en claro. Observaciones aceptadas sin cambio: un «Silenciar todo» hecho en otro aparato tarda hasta 30 s en notarse aquí (y 15 s el silencio de un chat); un tono perdido por falta de primer toque igual cuenta para el tope de 2 s / 5 s.

## No cubierto

- **El sonido real en un altavoz** no se puede automatizar: hay que oírlo (revisión manual de la persona).
- Fallo del servidor al silenciar (solo se probó el de favoritos; ambos usan el mismo manejo de error).

## Cambio de diseño no pedido, a la vista

El encabezado del chat ya no tenía sitio: «Archivar» muestra solo el icono por debajo de 1536 px (como «Ficha», «Etiquetas» y «Asignar»), y favorito y sonido comparten un solo botón.

## Revertir

Revertir el PR. No hay migración nueva en esta parte.
