---
type: spec
title: Spec — Plantillas de Meta, parte 1 (traer y enviar)
description: QUÉ y POR QUÉ de usar en Redzy las plantillas de WhatsApp aprobadas por Meta.
tags: [sdd, spec, whatsapp, plantillas]
timestamp: 2026-12-02T21:30:00Z
topic: sdd
slug: plantillas-meta
status: draft
branch: feat/plantillas-meta
---

# Spec — Plantillas de Meta, parte 1 (traer y enviar)

> Slug: `plantillas-meta` · Status: draft (pendiente de aprobación) · Created: 2026-12-02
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
- La lista refleja lo que hay en Meta en ese momento.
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
- Prueba automática de la interfaz con Playwright del recorrido elegir → llenar → enviar (constitución 2; hoy no hay herramienta, ver puntos).
- Prueba real: «Actualizar plantillas» con la cuenta de prueba y envío de `hello_world` al celular registrado.
- La evidencia queda en `02-DOCS/wiki/sdd/progress/plantillas-meta.md`.

## Behaviour
- Principal: actualizar → las aprobadas aparecen → elegir en la conversación → llenar → enviar.
- Huecos: se admiten numerados y con nombre. El primer hueco del cuerpo viene lleno con el primer nombre del contacto y se puede cambiar. No se envía con huecos vacíos.
- No admitidas: se listan como «aún no disponible» con el motivo y no se pueden enviar.
- No aprobadas (pendiente, rechazada, pausada, desactivada): se ven en Ajustes con su estado; no se ofrecen para enviar.
- Una plantilla que ya no está en Meta deja de ofrecerse tras actualizar; los mensajes antiguos conservan su texto.
- Error al actualizar: se conserva la lista anterior y se explica el fallo en español (sin WABA, sin permiso, Meta no responde).
- Error al enviar: el mensaje queda marcado como fallido con la razón, como hoy.
- Automatizaciones «Enviar plantilla»: solo envían plantillas aprobadas y admitidas, sin huecos o con un único hueco que se llena con el nombre. En cualquier otro caso no envían nada y registran el motivo.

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
- A14. Given una automatización con una plantilla de dos o más huecos, When se ejecuta, Then no envía y queda el motivo.
- A15. Given un observador, When abre una conversación, Then no puede enviar plantillas.
- A16. Given un celular, When se elige y llena una plantilla, Then se usa sin desplazamiento horizontal.

## Points to clarify
- **suposición tomada** — Las plantillas también se pueden enviar con la ventana abierta. *Base:* Meta lo permite y así se puede probar sin esperar 24 h. *Riesgo:* si se quiere solo con ventana cerrada, cae A9 y la prueba real espera un día.
- **suposición tomada** — Actualizar es de propietario y administrador. *Base:* los canales ya son de ese rol. *Riesgo:* un asesor no puede refrescar.
- **suposición tomada** — El primer hueco del cuerpo se prellena con el nombre. *Base:* comportamiento actual. *Riesgo:* en plantillas donde el primero es otra cosa, el asesor lo corrige en la vista previa.
- **suposición tomada** — La herramienta de pruebas de interfaz (Playwright) se monta en esta entrega si todavía no existe. *Base:* constitución 2; era la tarea T020 de la Entrega A. *Riesgo:* más trabajo; posible choque si otra sesión la monta a la vez.
- **suposición tomada** — Las promociones (categoría marketing) se marcan como tales, sin control de bajas todavía. *Base:* decisión de dejar las bajas para después. *Riesgo:* antes de clientes reales o envíos masivos hace falta la lista de bajas.
- **área no formulable** — Convivencia con el rediseño `bandeja-arm`, que está en borrador.

## Revisions
- 2026-12-02 — Primera versión, tras tres rondas de preguntas. El alcance completo (con crear, editar, borrar, botones y permisos) se dividió en dos partes por decisión de la persona responsable.
