---
type: analysis
title: Análisis de consistencia — whatsapp-entrega-a
description: Lectura cruzada de constitución, spec, plan y tareas antes de implementar la Entrega A del canal WhatsApp.
tags: [sdd, analysis]
timestamp: 2026-12-01T23:30:00Z
topic: sdd
slug: whatsapp-entrega-a
---

# Análisis de consistencia — whatsapp-entrega-a

Documentos leídos: [constitución v1.0.0](../constitution.md), [spec](../specs/whatsapp-entrega-a.md), [plan y tareas](../plans/whatsapp-entrega-a.md).

**GATE: BLOCKED** — 1 CRÍTICO, 0 ALTOS, 4 MEDIOS, 3 BAJOS.

El bloqueo afecta solo a las tareas de interfaz (T016 y T017). Las tareas del backend (T001 a T015 y T018) no dependen de la decisión pendiente.

## Mapa de cobertura

| Criterio | Qué pide (corto) | Sección del plan | Tareas | Estado |
| --- | --- | --- | --- | --- |
| A1, A2, A3 | Firma válida pasa; mala o ausente se rechaza | §3 verifySignature | T001, T002 | cubierto |
| A4, A5 | Producción sin secreto no arranca; desarrollo con aviso | §0 Firma, §3 | T001, T002 | cubierto |
| A30 | Registro de seguridad y nada encolado | §3 | T001, T002 | cubierto |
| A6, A7 | Cambio de número y de usuario sin duplicar | §3 applyChange | T005, T006 | cubierto |
| A8, A9 | Número ya ajeno → sugerencia; reenvío igual | §3 | T005, T006 | cubierto |
| A10 | El asesor ve el archivo | §4 flujo 1 y 6 | T011, T016 | cubierto |
| A11 | Pie del archivo se conserva | §4 | T011 | AMBIGUO (el done-check no lo menciona) |
| A12 | Falla de descarga: aviso y 3 reintentos en 4 min | §3 MediaFetch | T011 | cubierto |
| A13, A14 | Otra cuenta y asesor sin acceso, denegados | §3 AttachmentsService | T012 | cubierto |
| A15, A16, A17, A18 | Enviar archivo, tipo y tamaño, ventana, observador | §4 flujo 4 | T013 | cubierto |
| A19, A20, A21, A22, A23 | Ubicación, reacción, reacción vacía, respuesta a botón, no soportado | §3 parseWebhook | T009, T010 | cubierto |
| A24, A25, A26, A28 | Enviar botones y lista, límites, ventana | §3 InteractiveRules | T014 | cubierto |
| A27 | El agente propone interactivos o cae a texto | §3 AgentTurn | T015 | cubierto |
| A29 | No regresión | §5 | T010, T019 | cubierto |
| A31 | Reenvío no duplica | §4 | T011 | cubierto |
| A32 | Aislamiento en cada endpoint nuevo | §5 | T012, T013, T014 | cubierto |
| (desvío) | Simulador que inyecta cada tipo | §6 | T018 | DESVÍO leve (se justifica por «Cómo lo demuestra») |

## Hallazgos

| # | Severidad | Tipo | Documento A | Documento B | Conflicto | Resolver en |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | CRÍTICO | Constitución | Constitución, regla 2: todo comportamiento nuevo trae prueba automática y se cita Vitest | Tareas T016 y T017: su comprobación es `lint`, `build` y capturas; `frontend/package.json` no tiene `test` ni Vitest | Las tareas de interfaz incumplen la regla 2 tal como está escrita. Y el frontend no tiene herramienta de pruebas para cumplirla | `constitution` (decisión humana) |
| 2 | MEDIO | Cobertura | Plan §4 y §6 | Tareas T010, T011, T016 | Ninguna tarea extiende la lectura de mensajes para devolver adjuntos, reacciones y datos de ubicación o botones. T016 los necesita | `tasks` |
| 3 | MEDIO | Ambigüedad (portador) | Tareas T013, T014, T016, T017 | Plan §3 | Faltan bloques de interfaces: forma de la subida (`POST` de adjunto), forma del envío con adjunto o interactivo, y forma del mensaje con adjunto, reacciones y datos. Un implementador aislado no podría adivinarlas | `tasks` |
| 4 | MEDIO | Constitución | Constitución, reglas 13 y 14 (contraste AA, móvil, menos de 400 ms) | Tareas T016 y T017 | Ninguna comprobación mide los 400 ms ni el contraste en las pantallas nuevas | `tasks` |
| 5 | MEDIO | Cobertura | Spec, «Error paths»: si Cloudinary no responde, el envío del asesor falla con mensaje claro | Tarea T013 | El done-check de T013 no prueba ese caso | `tasks` |
| 6 | BAJO | Ambigüedad | Spec A11 (el pie del archivo se muestra) | Tarea T011 | El done-check de T011 no nombra el pie | `tasks` |
| 7 | BAJO | Palabras | Previsión de revisión: «6 tareas con ⚑» | Tabla de tareas: 5 ⚑ (T001, T002, T004, T006, T012) | El conteo no coincide | `tasks` |
| 8 | BAJO | Dependencias | T014 depende de T009 (parser) | Plan §6 | Enviar botones no necesita el parser; la dependencia real es T004. Solo frena el orden | `tasks` |

## Proceso a tener en cuenta (no es hallazgo)

- `rsc risk` exige, para cambios de nivel 2, una spec con `branch: <nombre>` que pase la compuerta antes de publicar. La entrega va en 4 PR encadenadas. Al crear cada rama hay que enlazarla en la spec.
- La prueba real contra Cloudinary (T008) y todo lo de archivos en producción están bloqueados por Q3 (plan de Cloudinary con entrega privada).

## Enrutamiento recomendado

- **Hallazgo 1 → `constitution`.** Opciones para la persona responsable: (a) enmendar la regla 2 a v1.0.1 para decir que la interfaz se verifica con `lint`, `build` y capturas hasta que exista una herramienta de pruebas del frontend, y abrir una tarea aparte para montarla; o (b) añadir ahora una tarea que configure pruebas de componentes en el frontend. Mi recomendación: (a), porque (b) es una entrega por sí sola.
- **Hallazgos 2 a 8 → `tasks`.** Son ajustes de texto y de tareas; no cambian el diseño.
