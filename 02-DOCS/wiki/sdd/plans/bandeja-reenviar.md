---
type: plan
title: Plan — Reenviar mensajes en la Bandeja
description: Cómo se construye el reenvío de uno o varios mensajes a uno o varios chats, con aviso por chat.
tags: [sdd, plan, bandeja, reenviar]
timestamp: 2026-12-05T16:00:00Z
topic: sdd
slug: bandeja-reenviar
status: draft
branch: feat/bandeja-reenviar
---

# Plan — Reenviar mensajes en la Bandeja

> Spec: [../specs/bandeja-reenviar.md](../specs/bandeja-reenviar.md) · Constitution: [../constitution.md](../constitution.md) · Status: borrador
> Last updated: 2026-12-05

## 0. Global Constraints
- **Pila:** NestJS 12, Prisma 7, PostgreSQL en `backend/`; Next.js 16, React 19, Tailwind 4, TanStack Query en `frontend/`. Sin librerías nuevas ni migración (constitución 1).
- **Pruebas:** todo comportamiento nuevo trae su prueba (Vitest en `backend/`, Playwright en `frontend/`); antes del PR pasan lint, tests y build de los dos lados (constitución 2).
- **Validación y estilo:** entradas con zod, imports relativos del backend terminan en `.js`, textos en español, commits con gitmoji (constitución 3).
- **Cuentas:** toda consulta filtra por `accountId`; el reenvío no cruza cuentas y trae prueba de ello (constitución 7).
- **Autoría:** sin firma ni pie de IA; PR con base `desarrollo` (constitución 6, CLAUDE.md).
- **Topes:** máximo 20 mensajes y 5 chats por reenvío (suposición tomada, ver spec).
- **Sin cambios** en `deliver`, en el adaptador de WhatsApp ni en las reglas de ventana: el reenvío reutiliza el envío normal.

## 1. Context & constraints
- `deliver` ya envía por el canal y guarda el mensaje (texto o archivo); `sendFromLibrary` y `sendSticker` ya reenvían un archivo guardado con las reglas de observador, canal, ventana de 24 h y repetición por `clientId`. El reenvío sigue ese mismo patrón.
- Lo que envió el equipo tiene su archivo en el disco de la cuenta (`storageRef`). Lo que mandó el cliente solo tiene `providerMediaId`: el archivo se pide a WhatsApp en el momento (`getMedia`). Para reenviarlo hay que pedirlo y guardarlo, y eso cuenta para el espacio de la cuenta.
- `clientId` es único por cuenta, chat y valor: sirve para que un doble clic no duplique.
- No hay dónde guardar una marca de «reenviado» sin migración, pero `payload` del mensaje es JSON y ya lleva `kind: 'sticker'`, `replyTo`, `buttons`: se le agrega `forwarded: true`.
- El menú de cada mensaje (`MenuDeMensaje`) y el modo de selección en el chat son del frontend; no existe selección múltiple de mensajes hoy (la barra de lote es de chats).

## 2. Architecture
```
 Persona ─► menú del mensaje «Reenviar» ─► modo selección (chat-panel) ─► diálogo de destinos ─► POST /conversations/:id/forward
                                                                                                        │
 InboxController (zod) ─► InboxService.forwardMessages ─► por cada chat (en paralelo) ─► por cada mensaje (en orden) ─► deliver()
                                                                                                        │
                                                          resultado por chat: enviados / no enviado + motivo ◄───┘
```

## 3. Contratos
- **Entrada:** `POST /conversations/:id/forward` con `{ messageIds: string[1..20], destinationIds: string[1..5], clientId: string }`. `:id` es el chat de origen.
- **Salida:** `{ results: [{ conversationId, sent: number, failed: [{ messageId, reason }], blocked?: { code, message } }] }`. `blocked` aparece cuando el chat entero no se pudo (ventana cerrada, bloqueado, canal desconectado, sin permiso).
- **Reglas:** el observador recibe 403; el origen no puede estar entre los destinos; ids repetidos se ignoran; mensajes que no son reenviables (nota, plantilla, fallido, sin contenido) devuelven 422 antes de enviar nada.
- **Orden:** los mensajes salen en el orden en que se crearon, no en el orden de selección.
- **Repetición:** el `clientId` de cada envío se deriva de `clientId`, destino y mensaje, así dos peticiones iguales no duplican.
- **Marca:** el mensaje enviado lleva `payload.forwarded = true` (se une a `kind: 'sticker'` si es sticker).
- **Archivos:** si el original tiene `storageRef`, se reusa el mismo archivo del disco sin ocupar espacio nuevo; si solo tiene `providerMediaId`, se pide a WhatsApp una vez, se guarda y se reusa para todos los destinos.

## 4. Pantalla
- «Reenviar» en el menú del mensaje; al elegirlo, el chat entra en modo selección: casilla en cada mensaje reenviable, barra superior con «N seleccionados», «Cancelar» y «Reenviar».
- Diálogo de destinos con buscador y casillas; tope de 5; el chat de origen no aparece. Un chat fuera de sus 24 h se puede marcar: el aviso aparece en el resumen.
- Resumen final por chat: «Enviado (N mensajes)» o «No se envió: motivo».
- En el chat de destino, un «Reenviado» pequeño y discreto en la burbuja, solo para el equipo.

## 5. Riesgos
- **Tiempo de la petición:** 5 chats × 20 mensajes con archivos grandes puede tardar. Se mitiga con chats en paralelo y mensajes en orden; si en la prueba real tarda demasiado se baja el tope. *Riesgo abierto.*
- **Espacio de la cuenta:** reenviar archivos del cliente consume espacio; si no cabe, ese mensaje sale como «no disponible» con el motivo y el resto sigue.
- **Rechazo de WhatsApp en un mensaje:** no frena los demás; se guarda como mensaje fallido en el chat de destino, como cualquier envío.

## 6. Pruebas
- Servidor (Vitest): orden, varios destinos, ventana cerrada con otro abierto, tipos permitidos y excluidos, observador, origen entre destinos, repetición con el mismo `clientId`, archivo propio sin ocupar espacio, archivo del cliente pedido una sola vez, otra cuenta sin acceso.
- Pantalla (Playwright, cinco tamaños): entrar al modo, marcar y desmarcar, elegir destinos, resumen, observador sin la opción, «Reenviado» visible.
- Prueba real con el número de pruebas de Meta: texto, imagen y audio a otro chat; queda anotado lo que se probó.

## Tareas
| # | Tarea | Criterio que cubre | Riesgo | Terminado cuando | Depende de |
|---|---|---|---|---|---|
| T1 | Servicio `forwardMessages`: validaciones, orden, tipos, ventana, observador, repetición | orden, destinos, ventana, tipos, observador, repetición | 1 | pruebas del servicio en rojo antes y en verde después | — |
| T2 | Archivos: reusar `storageRef`; pedir a WhatsApp y guardar los del cliente una sola vez; marca `forwarded` en el payload | imagen/audio/documento/video/sticker; marca | 1 | pruebas de archivos propios y del cliente | T1 |
| T3 | Endpoint `POST :id/forward` con zod y prueba de otra cuenta | observador, origen entre destinos, otra cuenta | 1 | pruebas del controlador | T1 |
| T4 | Utilidades de pantalla (`esReenviable`, topes) y llamada a la API | tipos excluidos | 0 | prueba pura en Playwright | T3 |
| T5 | Modo selección y menú «Reenviar»; barra superior | entrar, marcar, salir sin enviar | 1 | prueba de pantalla, 5 tamaños | T4 |
| T6 | Diálogo de destinos con buscador y resumen por chat | buscar, origen oculto, resumen | 1 | prueba de pantalla, 5 tamaños | T5 |
| T7 | «Reenviado» en la burbuja | marca interna | 0 | prueba de pantalla | T2, T5 |
| T8 | Prueba real con Meta y cierre (verify + review) | todos | 1 | evidencia anotada en el documento | T1–T7 |

## Avance (2026-12-05)
- T1 a T3 hechas: servidor con 15 pruebas del servicio (fallaban todas antes), reglas y topes con 7 pruebas, endpoint con prueba del controlador. Servidor completo: 1299 pruebas, tipos y linter limpios.
- T4 a T7 hechas: reglas de pantalla (10 pruebas puras), modo selección, diálogo de destinos con buscador y tope, resumen por chat y «Reenviado». 9 pruebas de pantalla en los 5 tamaños. La vieja «sin menú con la ventana cerrada» cambió a propósito: ahora hay menú con solo «Reenviar».
- T8 pendiente: prueba real con Meta (texto, imagen y audio a otro chat) y cierre.
- Nota: una vez falló «quitar la cita» en 1024 px dentro de la corrida larga y pasó 3 de 3 sola (borradores compartidos de la base de pruebas, ya conocido).

## Ajustes tras usarlo (2026-12-05)
- La barra «Reenviar» pasó abajo, en el lugar del campo de escribir (como WhatsApp), más grande y roja: arriba la tapaba la flecha de la ficha. El campo queda oculto, no desmontado, y lo escrito vuelve al cancelar.
- Al pasar el mouse sobre un mensaje salen, además del menú de siempre, una carita (reaccionar) y una flecha (reenviar). En pantallas táctiles no salen.
- ~~Un video o audio de más de 16 MB se reenvía como archivo (documento).~~ **No funcionó** (prueba real, 2026-12-05): Meta mide el tope al subir por el tipo del archivo (`video/mp4` = 16 MB) y mp4 no está entre sus tipos de documento. Sustituido por la compresión: ver [[bandeja-reenviar-comprimir-video]].
- `devIndicators: false` en el frontend: el circulito «N» de Next (solo en desarrollo) tapaba «Cancelar» en el móvil.
