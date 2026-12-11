---
type: review
title: Revisión — IA que aprende de las correcciones
timestamp: 2026-12-11T22:15:00Z
slug: ia-entrenamiento
---

# Revisión de ia-entrenamiento

Riesgo calculado por `rsc risk`: **nivel 2** (migración). Panel de tres revisores independientes (corrección, seguridad, pruebas), ronda 1 de 3, sobre `8957472`.

| Id | Lente | Gravedad | Hallazgo | Resultado |
| --- | --- | --- | --- | --- |
| SEC-1 | seguridad | should-fix | «Sugerir» no comprobaba que el asesor pudiera ver el chat y ahora además reemplazaba la propuesta pendiente de otro asesor | **Corregido** (`c853bbd`): `suggest()` pasa por `inbox.get`; prueba unitaria y e2e (404 y propuesta intacta) |
| T1 | pruebas | should-fix | Ninguna prueba disparaba los eventos reales `message.sent` / `message.received` | **Corregido** (`0559e0c`): e2e publica los eventos reales con mensajes reales |
| T2 | pruebas | should-fix | El cambio de modo por dueño/administración no tenía prueba positiva | **Corregido**: el dueño guarda y se lee; la gerencia recibe 403 |
| T3 | pruebas | should-fix | `create` solo se probaba con base simulada | **Corregido**: e2e contra la base real; **destapó** que 3 propuestas simultáneas fallaban con un solo reintento → ahora hasta 4 intentos |
| C1 | corrección | nit | Si el cliente escribe mientras la IA piensa, la propuesta puede quedar vieja (el hueco ya existía con el envío automático) | Límite conocido, no se arregla aquí |
| C2 | corrección | nit | Si falla el aviso en tiempo real, «Sugerir» responde error aunque la propuesta ya se guardó | Límite conocido |
| T4–T6 | pruebas | nit | Frontera 0.3 solo fijada por la constante; casos que pasarían igual; rama de texto vacío sin prueba | Aceptados como nits |

El revisor de corrección no encontró bloqueantes. Pendiente: la persona aprueba la fusión (nivel 2).
