---
type: spec
title: Spec — B1 · Conexión guiada de WhatsApp
description: QUÉ y POR QUÉ de conectar un número con el asistente oficial de Meta, sin pegar datos, dejando el número recibiendo mensajes.
tags: [sdd, spec, canales, whatsapp, b1, m5]
timestamp: 2026-12-17T14:00:00Z
topic: sdd
slug: b1-conexion-guiada
status: approved (la persona responsable aprobó la spec el 2026-12-17)
branch: feat/b1-conexion-guiada
---

# Spec — B1 · Conexión guiada de WhatsApp

> Slug: `b1-conexion-guiada` · Status: borrador · Created: 2026-12-17
> Inherits: [constitution v1.2.0](../constitution.md)
> **Escrita después de implementar**, porque toca tokens y webhooks (nivel de riesgo 2). La persona responsable decidió en el chat el 2026-12-17 quién paga los mensajes y que se admite la coexistencia; **esta spec queda pendiente de su aprobación.**

## Problem & why
Conectar un número pide pegar a mano el ID del número y un token de Meta, y el servidor guarda el token sin comprobarlo: se puede ver «Conectado» y no recibir mensajes. Una dueña sin conocimientos técnicos no puede hacerlo sola (módulo M5).

## Cost of not building it
Cada cuenta nueva necesita a una persona del equipo para conectar su número, y las conexiones «a medias» (guardadas pero sin recibir mensajes) pasan por conectadas.

## The cheapest alternative
Dejar el formulario manual y agregarle un video. Sigue pidiendo datos que el cliente no entiende y no deja el número suscrito ni registrado.

## Goals
- El cliente toca «Conectar WhatsApp», sigue el asistente oficial de Meta y ve «Conectado» con su número y su nombre, sin pegar nada.
- Un número «Conectado» recibe mensajes de verdad: la app queda suscrita a su cuenta de WhatsApp y el número queda registrado.
- Sirve para un número nuevo y para uno que ya usa la app de WhatsApp Business del teléfono (coexistencia oficial).

## Non-goals / out of scope
- Traer el historial y los mensajes enviados desde el teléfono (B2).
- El tope de 1 número (A5, ya existe) y mover el formulario técnico a «Avanzado» (U3).
- «Probar mi número», enlace de chat y código QR (B3).
- Desconectar de Meta y avisar cuando el token venza.

## Users & context
Propietario y administrador de una cuenta, en celular o computador, que conectan el número de su negocio. Cada cliente paga a Meta sus mensajes con su propio medio de pago.

## What the user can do
Abrir «Conectar WhatsApp» en Ajustes → Canales, seguir el asistente de Meta, retomarlo si lo cierra a la mitad, escribir a asistencia en cualquier momento y, si Meta no deja terminar en el celular, enviarse el enlace para hacerlo en un computador.

## What result they get
Un canal «Conectado» con su número (solo dígitos) y su nombre, que recibe mensajes. Si algo falla, ve el motivo y el botón de asistencia, y no queda nada guardado.

## What it must respect
Cada cuenta ve solo lo suyo y un número cabe en una sola cuenta (regla 7). El código y el token se cambian y se guardan en el servidor, cifrados; el secreto y el token nunca van al navegador ni a los registros (regla 10). Solo API oficial de WhatsApp (regla 12). Cualquier cosa que llegue del navegador se valida (regla 3). Funciona a 375 y 1366 px, con toques de 44 px y sin desplazamiento lateral (regla 13), y responde al instante (regla 14).

## How it proves it
Vitest del cliente de Meta, del guardado y del controlador; e2e del backend contra la base con la prueba de que otra cuenta y el asesor no entran; Playwright a 375 y 1366 px con un Meta de mentira; una prueba única contra el Meta real antes de anunciarlo.

## Behaviour
- `GET channels/whatsapp/guiada` (propietario y administrador): App ID, configuración y versión, todo público; sin ellos el botón queda apagado y se explica.
- `POST channels/whatsapp/guiada` (propietario y administrador): recibe el código de un solo uso y la cuenta/número que avisó Meta. Cambia el código por el token, comprueba que el número es de esa cuenta, lo registra con un PIN de Redzy (no en coexistencia) y suscribe la app a la cuenta; solo entonces guarda. Si falla un paso, no guarda y devuelve el motivo.
- Reconectar actualiza la misma fila y no pide cupo; un número de otra cuenta da 409 sin decir de cuál; dos conexiones simultáneas del mismo número: una gana, la otra recibe el mismo error.
- Guarda `displayIdentifier` solo con dígitos y `settings.mode` (`API` o `COEXISTENCE`, según diga Meta y nunca el navegador). Un número sin número visible no se da por conectado. El PIN es estable por número, así un reintento no choca con el ya puesto en Meta. Si ya se conoce el número, se mira de quién es y si hay cupo antes de registrar o suscribir.

## Decisiones de diseño
- Sin migración: usa `ChannelConnection` y su `credentials` cifradas (token, cuenta y PIN).
- El código se cambia por POST (secreto en el cuerpo, no en una dirección).
- La web pide la configuración a la API: no hay variables nuevas al compilar la web. `docker-compose.prod.yml` pasa `META_APP_ID` y `META_EMBEDDED_CONFIG_ID` a la API.
- Tutorial único (`TutorialConexion`), compartido con «Aprende».

## Acceptance criteria
- AC1: el cliente conecta su número con el asistente de Meta sin pegar ningún dato y ve «Conectado» con número y nombre.
- AC2: el número queda registrado y la app suscrita a su cuenta antes de guardar; si falla un paso, no se guarda nada.
- AC3: el token, el PIN y el secreto nunca salen del servidor ni se muestran; las credenciales quedan cifradas.
- AC4: reconectar actualiza la misma fila; un número de otra cuenta da error claro sin decir de cuál.
- AC5: solo propietario y administrador usan los endpoints; el asesor y quien no tiene sesión no entran.
- AC6: funciona con coexistencia y la deja marcada; el número visible queda solo con dígitos.
- AC7: cumple el estándar de celular a 375 y 1366 px, con el tutorial y la asistencia a la vista todo el proceso.
- AC8 (pendiente): probado una vez contra el Meta real.

## Points to clarify
- Probar con el Meta real (número nuevo y número en coexistencia) y confirmar que la configuración del asistente de Meta quedó con coexistencia habilitada.
- Meta retira las versiones 2 y 3 del asistente (octubre 2026): la hoja manda `sessionInfoVersion: 3`; si Meta la rechaza hay que subirla.
- Con varios números en una misma cuenta de WhatsApp y sin saber cuál, hoy se pide elegir con asistencia; falta decidir si se ofrece elegir en pantalla.
