---
type: spec
title: Spec — Plantillas de Meta, parte 1 (traer y enviar)
description: QUÉ y POR QUÉ de usar en Redzy las plantillas de WhatsApp aprobadas por Meta.
tags: [sdd, spec, whatsapp, plantillas]
timestamp: 2026-12-02T21:30:00Z
topic: sdd
slug: plantillas-meta
status: clarified
branch: feat/plantillas-meta
---

# Spec — Plantillas de Meta, parte 1 (traer y enviar)

> Slug: `plantillas-meta` · Status: clarified (aprobada por la persona responsable el 2026-12-03, en autopiloto) · Created: 2026-12-02
> Inherits: [constitution](../constitution.md) · Requisito: CRM-10 e CAN-2 de `docs/PRD.md`

## Problem & why
Pasadas 24 horas desde el último mensaje del cliente, WhatsApp solo deja escribirle con una plantilla aprobada por Meta. Redzy ofrece plantillas de ejemplo que no existen en Meta, rellena a ciegas un solo hueco con el nombre y no usa el idioma de cada una. Con un número real no se puede retomar una conversación.

## Cost of not building it
Cada cliente que no responde en 24 horas queda inalcanzable desde Redzy; quien atiende tendría que salir de la plataforma y el CRM pierde la conversación.

## The cheapest alternative
Escribir a mano en la base de datos las plantillas creadas en Meta. Se desactualiza, no la puede hacer la persona responsable y no resuelve los huecos.

## Goals
- Las plantillas aprobadas de cada cuenta de WhatsApp conectada se pueden traer a Redzy.
- Quien atiende ve el mensaje completo, llena sus huecos y lo envía.

## Non-goals / out of scope
- **Parte 2 (spec propia, después de probar esta):** crear plantillas desde Redzy con texto, pie y botones (respuesta rápida, enlace, llamada); editarlas y borrarlas en Meta; permiso para crearlas, que el propietario o administrador habilita a asesores. Todos los asesores pueden enviar las aprobadas.
- Plantillas con imagen, video o documento; de autenticación; de catálogo, carrusel u ofertas.
- Lista de bajas («baja» / «stop») y envíos masivos.
- Actualización automática periódica.
- Rediseño de la Bandeja (`bandeja-arm`): aquí solo cambia lo necesario para plantillas.
- Pantalla para cambiar el token o el WABA de un canal.

## Users & context
Propietario o administrador, que trae las plantillas. Asesores, que las envían desde una conversación.

## What the user can do
- Propietario o administrador: en Ajustes, pulsar «Actualizar plantillas» y ver la lista con nombre, idioma, categoría, estado y texto.
- Cualquier usuario que pueda escribir (no el observador): desde una conversación de WhatsApp, elegir una plantilla aprobada, ver la vista previa, llenar los huecos y enviarla; con la ventana de 24 h cerrada o abierta.

## What result they get
- La lista refleja lo que hay en Meta en ese momento e indica a qué cuenta de WhatsApp pertenece cada plantilla.
- La vista previa muestra encabezado de texto, cuerpo, pie y nombres de los botones, y cambia al escribir.
- El mensaje enviado queda en el chat con el texto final que recibe el cliente, con sus estados de envío.
- Referencia aprobable: la persona responsable aprueba esta descripción; la comprobación final es enviar `hello_world` desde Redzy y recibirlo en su celular.

## What it must respect
- Cada empresa ve y envía solo sus plantillas (constitución 7).
- Una conversación solo ofrece las plantillas de la cuenta de WhatsApp de su número.
- El token nunca aparece en pantalla, respuestas ni registros (constitución 10).
- Texto libre fuera de la ventana sigue rechazado.
- Los canales simulados siguen funcionando con las plantillas de ejemplo.
- La API pública `/v1` no cambia.
- Textos en español, usable en celular (constitución 3 y 13).

## How it proves it
- Pruebas automáticas del servidor con un Meta falso, incluidas aislamiento entre empresas, permisos y errores.
- Prueba automática de la interfaz con Playwright (`pnpm test:e2e`, ya en `desarrollo`) del recorrido elegir → llenar → enviar (constitución 2).
- Prueba real desde el número de prueba de Meta: «Actualizar plantillas», envío de `hello_world` y de una plantilla con al menos un hueco, creada a mano en Meta y aprobada; ambas llegan al celular registrado con el texto que muestra el chat.
- La evidencia queda en `02-DOCS/wiki/sdd/progress/plantillas-meta.md`.

## Behaviour
- Principal: actualizar → las aprobadas aparecen → elegir en la conversación → llenar → enviar.
- Admitida: sin encabezado o con encabezado de texto (con o sin hueco), cuerpo, pie opcional y botones de respuesta rápida, enlace fijo o llamada. Todo lo demás es «aún no disponible»: se lista en Ajustes con el motivo y no se ofrece en la conversación.
- Actualizar recorre todas las cuentas de WhatsApp de la empresa, cada una por separado: la que falla conserva su lista y muestra su motivo.
- Huecos: se admiten numerados y con nombre. El primer hueco que aparece al leer el cuerpo viene lleno con el primer nombre del contacto y se puede cambiar; si no hay nombre, queda vacío. Un hueco repetido se pide una sola vez. No se envía con huecos vacíos.
- Las de categoría marketing llevan la etiqueta «Promoción» en Ajustes y en el selector.
- No aprobadas (pendiente, rechazada, pausada, desactivada): se ven en Ajustes con su estado; no se ofrecen para enviar.
- Una plantilla que ya no está en Meta deja de ofrecerse tras actualizar; los mensajes antiguos conservan su texto.
- Error al actualizar: se conserva la lista anterior y se explica el fallo en español (sin WABA, sin permiso, Meta no responde).
- Error al enviar: el mensaje queda marcado como fallido con la razón, como hoy.
- Automatizaciones «Enviar plantilla»: envían solo si la plantilla pertenece a la cuenta de WhatsApp del número de la conversación, está aprobada y admitida, y no tiene huecos o tiene uno solo y el contacto tiene nombre. En cualquier otro caso (incluidas las de ejemplo en un canal real) no llaman a Meta y el motivo queda en el historial de ejecuciones de la automatización.

## Acceptance criteria
- A1. Given un canal real con WABA, When un administrador actualiza, Then ve las plantillas que Meta devuelve, con nombre, idioma, categoría y estado, también si Meta las entrega en varias páginas.
- A2. Given un asesor u observador, When intenta actualizar, Then se rechaza.
- A3. Given dos empresas, When una lista o envía, Then nunca ve ni usa plantillas de la otra.
- A4. Given dos números con cuentas de WhatsApp distintas, When se abre una conversación, Then solo se ofrecen las de su cuenta.
- A5. Given una plantilla aprobada con huecos, When el asesor la elige, Then ve la vista previa, el primer hueco del cuerpo trae el nombre y «Enviar» sigue inactivo mientras falte alguno.
- A6. Given los huecos llenos, When envía, Then Meta recibe la plantilla con su idioma y cada valor en su hueco, y el chat muestra el texto final.
- A7. Given una plantilla sin huecos, When se envía, Then sale sin pedir datos.
- A8. Given una plantilla no aprobada, no admitida o con valores faltantes, When se pide enviarla por cualquier vía, Then el servidor la rechaza y no llama a Meta.
- A9. Given una conversación con la ventana abierta, When el asesor quiere usar una plantilla, Then puede.
- A10. Given que Meta falla al actualizar, When el administrador actualiza, Then la lista anterior sigue y ve el motivo.
- A11. Given una plantilla borrada en Meta, When se actualiza, Then deja de ofrecerse.
- A12. Given un canal real, When se abre el selector, Then no aparecen las plantillas de ejemplo que no existen en Meta.
- A13. Given un canal simulado, When la ventana está cerrada, Then se puede enviar una plantilla de ejemplo.
- A14. Given una automatización cuya plantilla tiene dos o más huecos, es de otra cuenta, no está aprobada o admitida, o necesita un nombre que el contacto no tiene, When se ejecuta, Then no llama a Meta y queda el motivo.
- A15. Given un observador, When abre una conversación, Then no puede enviar plantillas.
- A16. Given una pantalla de 360 px de ancho, When se elige, llena y envía una plantilla, Then no hay desplazamiento horizontal y «Enviar» se puede pulsar.
- A17. Given una plantilla no admitida, When se actualiza, Then aparece en Ajustes como «aún no disponible» con su motivo y no se ofrece en la conversación.
- A18. Given una automatización con una plantilla de su cuenta, aprobada, admitida, sin huecos o con uno solo y contacto con nombre, When se ejecuta, Then se envía.
- A19. Given varias cuentas y una que falla, When se actualiza, Then las demás se actualizan y la fallida conserva su lista y muestra el motivo.
- A20. Given que Meta rechaza el envío, Then el mensaje queda fallido con la razón.
- A21. Given la ventana cerrada, When se envía texto libre, Then se rechaza.
- A22. Given un mensaje enviado con una plantilla luego borrada, When se actualiza, Then conserva su texto.
- A23. Given una plantilla de marketing, Then en Ajustes y en el selector lleva la etiqueta «Promoción».
- A24. Given un contacto sin nombre, When el asesor elige una plantilla con huecos, Then el primero queda vacío y «Enviar» sigue inactivo.

## Points to clarify
- **suposición tomada** — Las plantillas también se pueden enviar con la ventana abierta. *Base:* Meta lo permite y así se puede probar sin esperar 24 h. *Riesgo:* si se quiere solo con ventana cerrada, cae A9 y la prueba real espera un día.
- **suposición tomada** — Actualizar es de propietario y administrador. *Base:* los canales ya son de ese rol. *Riesgo:* un asesor no puede refrescar.
- **suposición tomada** — El primer hueco del cuerpo se prellena con el nombre. *Base:* comportamiento actual. *Riesgo:* en plantillas donde el primero es otra cosa, el asesor lo corrige en la vista previa.
- **suposición tomada** — El WABA y el token se cargan al conectar el canal; si faltan o no sirven, solo se informa. *Base:* no hay pantalla para cambiarlos y está fuera de alcance. *Riesgo:* para corregirlos haría falta la API o crear esa pantalla.
- **suposición tomada** — La cuenta de prueba de Meta permite crear y aprobar una plantilla propia. *Base:* es una cuenta de WhatsApp normal en el administrador; no está comprobado. *Riesgo:* los huecos quedarían probados solo con el Meta falso.
- **suposición tomada** — Las promociones (categoría marketing) se marcan como tales, sin control de bajas todavía. *Base:* decisión de dejar las bajas para después. *Riesgo:* antes de clientes reales o envíos masivos hace falta la lista de bajas.
- **suposición tomada** — Se construye sobre la Bandeja que hoy está en `desarrollo`, y el rediseño `bandeja-arm` (en curso en otra sesión) deberá conservar este recorrido. *Base:* sus primeras entregas ya están integradas y no cambian el selector de plantillas. *Riesgo:* choques al unir si ambos tocan la misma pantalla a la vez.

## Revisions
- 2026-12-02 — Revisión independiente: se cierran la definición de plantilla admitida, las automatizaciones, la actualización con varias cuentas, el prellenado y la prueba real; se añaden A17–A24.
- 2026-12-02 — Primera versión, tras tres rondas de preguntas. El alcance completo (con crear, editar, borrar, botones y permisos) se dividió en dos partes por decisión de la persona responsable.
