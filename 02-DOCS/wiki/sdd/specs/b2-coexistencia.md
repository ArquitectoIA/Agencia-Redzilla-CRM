---
type: spec
title: Spec — B2 · Coexistencia real
description: QUÉ y POR QUÉ de conservar la app WhatsApp Business del teléfono: sus mensajes y su historial aparecen en la bandeja y los enviados desde el teléfono pausan la IA.
tags: [sdd, spec, canales, whatsapp, b2, m5, coexistencia]
timestamp: 2026-12-19T12:00:00Z
topic: sdd
slug: b2-coexistencia
status: approved (la persona responsable aprobó la spec, la migración y las tres propuestas el 2026-12-19)
branch: feat/b2-coexistencia
---

# Spec — B2 · Coexistencia real

> Slug: `b2-coexistencia` · Status: borrador · Created: 2026-12-19
> Inherits: [constitution v1.2.0](../constitution.md) · Depende de [B1](b1-conexion-guiada.md)
> Toca webhooks y probablemente una migración (regla 5): **necesita aprobación humana antes de fusionar.**

## Problem & why
Hoy la coexistencia es solo una marca en el canal. Un vendedor que sigue contestando desde la app WhatsApp Business de su teléfono no se ve en Redzy: sus respuestas no aparecen, la conversación parece sin atender, el reloj de atención sigue corriendo y la IA puede contestarle al cliente encima de lo que la persona ya dijo (módulo M5).

## Cost of not building it
El cliente del plan Básico, que no quiere soltar su teléfono, ve una bandeja incompleta y una IA que pisa a las personas. Es justo lo que promete el módulo M5.

## The cheapest alternative
Pedir al cliente que conteste solo desde Redzy. Rompe la promesa de «conservar la app del teléfono» y la regla 12 ya permite la coexistencia oficial.

## Goals
- Un mensaje enviado desde la app del teléfono aparece en su chat de la bandeja, marcado «desde el teléfono».
- Ese mensaje pausa la IA en ese chat, apaga el reloj de atención y los sin leer.
- Al conectar, se trae el historial que Meta entrega de los últimos 180 días, para que los chats no empiecen vacíos.

## Non-goals / out of scope
- Sincronizar la libreta de contactos del teléfono (`smb_app_state_sync`): solo se importan las personas que aparecen en el historial o en un mensaje.
- Baileys, WhatsApp Web o cualquier vía no oficial (regla 12).
- Fotos y videos del historial más viejos de 14 días: Meta solo entrega un marcador sin contenido; se muestra «archivo no disponible».
- Cambiar la versión del asistente de Meta (hallazgo en «Pendiente»).

## Users & context
Vendedores y dueños que contestan desde el teléfono y miran la bandeja en celular o computador. Administran la conexión el propietario y el administrador.

## What the user can do
Contestar desde el teléfono como siempre y verlo en Redzy. Ver, en Ajustes → Canales, cómo va el traslado del historial («Trayendo tu historial… 40 %», «Listo», «No se compartió»).

## What result they get
- Mensaje del teléfono: burbuja de salida con la marca «Desde el teléfono» (icono + texto, legible a 375 px).
- La IA queda pausada en ese chat, con una nota «⏸️ Redzy se pausó porque respondieron desde el teléfono».
- Chats con su historia, en orden real de fecha, sin avisos ni sonidos.

## What it must respect
- El mensaje del teléfono es saliente: el contacto es el destinatario. No abre la ventana de 24 horas, no cuenta como «mensaje recibido» y no dispara flujos ni avisos.
- No se duplica nada que Redzy ya envió, en cualquier orden de llegada (regla 11, identificador de Meta).
- El historial nunca activa la IA, flujos, avisos, sonidos ni sin leer.
- Cada cuenta ve solo lo suyo (regla 7); todo aviso se verifica por firma (regla 9); tokens cifrados (regla 10).
- Se identifica a la persona por BSUID y teléfono cuando existan; el teléfono puede faltar (regla 8).
- Solo API oficial; el historial y el eco respetan los topes del plan (A5) sin romper la bandeja.

## How it proves it
Vitest del adaptador (eco, historial, edición, borrado, avisos sin teléfono), del guardado, de la pausa y de la no duplicación en ambos órdenes; e2e del backend con la prueba de que otra cuenta no entra; Playwright a 375 y 1366 px con la marca; una prueba única contra el Meta real antes de anunciarlo.

## Behaviour
- Aviso `smb_message_echoes`: se guarda como mensaje saliente de la persona «del teléfono». Texto y archivos se guardan; una edición cambia el texto del mensaje original; un borrado marca el original como retirado.
- Pausa: si la IA atendía el chat, pasa a pausada, salvo en modo entrenamiento (igual que cuando responde una persona en Redzy). No exige sesión ni asigna el chat a nadie.
- Historial: justo después de conectar (Meta da 24 horas, y solo una vez), Redzy pide el historial. Los lotes llegan fuera de orden y repetidos; se guardan con la fecha original, sin duplicar. Si el negocio no lo comparte (error 2593109), se avisa y la conexión sigue.
- Los mensajes se importan aunque la conversación no exista aún: se crea la persona y el chat en silencio.

## Decisiones de diseño (propuestas)
- **Migración pequeña (necesita su aprobación):** en `Message`, dos marcas: `fromPhone` (enviado desde el teléfono) e `imported` (vino del historial). El estado del traslado vive en los ajustes del canal. Alternativa sin migración: guardar la marca dentro de los datos extra del mensaje; es más frágil y no se puede filtrar bien.
- El eco y el historial van por la misma cola de entrada (un trabajo por identificador de Meta), así el reenvío de Meta no duplica.
- Sin endpoint nuevo si el estado del historial viaja en la respuesta que ya da el canal; si se agrega uno, trae su prueba de otra cuenta.

## Acceptance criteria
- AC1: un mensaje enviado desde el teléfono aparece en su chat de la bandeja, saliente, marcado «Desde el teléfono».
- AC2: ese mensaje pausa la IA en ese chat (salvo modo entrenamiento), apaga `awaitingSince`, `slaDueAt` y los sin leer, y deja la nota.
- AC3: no abre la ventana de 24 h, no dispara «mensaje recibido» ni flujos.
- AC4: un mensaje que Redzy envió no se duplica, llegue el aviso antes o después de que Redzy lo guarde; un reenvío de Meta tampoco.
- AC5: el historial entra con su fecha original, sin duplicar, sin IA, sin avisos y sin sin leer; el estado se ve en Ajustes.
- AC6: si el negocio no comparte el historial, se avisa claro y nada se rompe.
- AC7: un aviso de otra cuenta o sin firma válida no entra; cada cuenta ve solo sus mensajes.
- AC8: cumple el estándar de celular a 375 y 1366 px (marca legible, contraste AA, sin desplazamiento lateral).
- AC9 (pendiente): probado una vez contra el Meta real.

## Points to clarify
1. En modo entrenamiento, ¿un mensaje del teléfono tampoco pausa la IA (como hoy con las personas) o sí? Propuesta: igual que hoy.
2. Si el historial trae más personas de las que permite el plan (A5), ¿se importan solo hasta el tope o se rechaza todo el historial? Propuesta: hasta el tope, y se avisa cuántas quedaron fuera.
3. ¿Los borrados y ediciones del teléfono se reflejan (propuesto) o se ignoran?

## Pendiente (fuera del código)
- Edwin: confirmar que la app de Meta quedó suscrita a `history`, `smb_message_echoes` y `smb_app_state_sync`, y que el permiso de coexistencia está pedido en el trámite.
- El teléfono debe tener WhatsApp Business 2.24.17 o superior.
- Meta retiró el asistente v2/v3 el 15-oct-2026 (hoy corre como v4; v5 trae la coexistencia por defecto). B1 manda `sessionInfoVersion: 3`: revisar en la prueba con Meta real.
