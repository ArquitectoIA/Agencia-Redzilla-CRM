---
type: spec
title: Spec — Lugares guardados para enviar ubicaciones
description: QUÉ y POR QUÉ de guardar lugares con nombre («Oficina», «Sucursal») para toda la cuenta y enviarlos como ubicación con un toque desde la Bandeja.
tags: [sdd, spec, bandeja, ubicacion]
timestamp: 2026-12-05T21:30:00Z
topic: sdd
slug: bandeja-lugares-guardados
status: approved
branch: feat/bandeja-lugares-guardados
---

# Spec — Lugares guardados para enviar ubicaciones

> Slug: `bandeja-lugares-guardados` · Status: approved (la persona responsable la aprobó en el chat el 2026-12-05) · Created: 2026-12-05
> Inherits: [constitution](../constitution.md) · Continúa «Enviar una ubicación» (PR 134, ya fusionada), que dejó los lugares guardados como siguiente tanda.

## Problem & why
Hoy, para mandar la oficina hay que pegar sus coordenadas, y el nombre y la dirección, cada vez. Los lugares que el equipo manda a diario (oficina, sucursales, puntos de entrega) son siempre los mismos. Quien atiende pierde tiempo y puede equivocarse al pegar.

## Cost of not building it
Cada envío de un lugar habitual cuesta pegar coordenadas, nombre y dirección (decenas de segundos) y deja abierta la posibilidad de mandar un punto equivocado a un cliente. No se pierde información ni se bloquea nada: es costo de tiempo y de errores pequeños.

## The cheapest alternative
Crear una respuesta rápida (`/oficina`) con el enlace de Google Maps, que ya existe y no necesita tabla nueva. WhatsApp muestra el enlace con vista previa. No sirve del todo porque llega como texto, no como ubicación de WhatsApp (con su mapa y su botón para abrir la ruta), y el nombre y la dirección no viajan como datos. Se acepta el costo de una tabla nueva por eso; si la persona responsable considera suficiente el enlace, esta spec no se construye.

## Goals
- Guardar un lugar con nombre una sola vez y mandarlo después con un toque.
- Los lugares son de toda la cuenta: el equipo entero manda el mismo «Oficina».
- Guardar desde donde ya se escriben las coordenadas, sin una pantalla de administración aparte.

## Non-goals / out of scope
- Pantalla de gestión en Ajustes, renombrar o reordenar: para cambiar un lugar se borra y se vuelve a guardar.
- Buscador de direcciones o mapa dentro del CRM; las coordenadas se siguen pegando o tomando de la ubicación actual.
- Lugares personales por usuario.
- Ubicación en vivo, reenviar ubicaciones, canales distintos de WhatsApp.
- Importar lugares desde archivos o desde Google Maps.

## Users & context
Asesores, gerentes y administradores que atienden la Bandeja, en computador y celular. Ven y mandan los lugares todos los que pueden escribir en un chat; crean y borran solo dueño, administrador y gerente (la misma regla de las respuestas rápidas).

## What the user can do
- Cualquier persona que puede enviar mensajes en un chat: ver los lugares guardados dentro de «Enviar ubicación» y mandar uno con un toque.
- Dueño, administrador y gerente: además, guardar el lugar que tienen en el diálogo («Guardar este lugar») con su nombre y borrar un lugar guardado.
- Un observador, o quien no tiene permiso de escribir en ese chat, no manda ubicaciones (misma regla que el envío actual).

## What result they get
Dentro del diálogo «Enviar ubicación» aparece, arriba, la lista de lugares guardados: tocar uno lo prepara con sus coordenadas, nombre y dirección y se confirma con «Enviar ubicación». Quien puede guardar ve «Guardar este lugar» cuando las coordenadas son válidas y hay un nombre, y un icono de borrar en cada lugar. El mensaje enviado se ve igual que el de la PR 134. Referencia que aprueba la persona responsable: la pantalla del diálogo en la PR (abierta con dos lugares guardados), no un parecido por descripción.

## What it must respect
- Se manda por el mismo camino que ya existe: mismas reglas de ventana de 24 h, canal disponible, permiso de escribir y no duplicar un envío repetido. Los lugares guardados no cambian esas reglas.
- Se guardan solo lugares con coordenadas válidas (latitud −90 a 90, longitud −180 a 180) y nombre limpio.
- Cada cuenta ve solo sus lugares; ninguno se mezcla entre cuentas, y se borran si la cuenta se elimina.
- Nombre único dentro de la cuenta y tope de lugares por cuenta (ver «Points to clarify»).
- Cambio de base de datos: una tabla nueva y su migración, sin tocar datos existentes. Es nivel 2 en `rsc risk`: pide revisión humana (REVIEW.md) y esta especificación aprobada antes del push.

## How it proves it
Pruebas del servidor: crear, listar, nombre repetido, tope, coordenadas fuera del mapa, aislamiento entre cuentas, y que un asesor no pueda crear ni borrar. Pruebas de pantalla con el servidor simulado: aparece la lista, tocar un lugar llena el diálogo, «Guardar este lugar» solo para quien puede, borrar. Prueba con el servidor real: crear, listar, ver que otra cuenta no lo ve, borrar. La migración se compara con el esquema (`prisma migrate diff`, resultado vacío). La evidencia queda en el documento de la PR.

## Behaviour
- Principal: en el diálogo, la persona toca «Oficina»; los campos se llenan; envía; en el chat aparece la ubicación con su nombre y dirección.
- Guardar: quien puede escribe coordenadas (o usa la ubicación actual), pone el nombre del lugar y toca «Guardar este lugar»; aparece en la lista para todo el equipo.
- Borde: un nombre repetido avisa y no guarda; pasar el tope avisa que hay que borrar alguno; coordenadas que no se entienden no dejan guardar; una lista vacía lo explica en una frase.
- Error: si no se puede guardar o borrar (sin permiso, servidor caído) se explica y el diálogo queda abierto.

## Acceptance criteria
1. Given una cuenta con el lugar «Oficina» guardado, When un asesor abre «Enviar ubicación», Then ve «Oficina» en la lista, y al tocarlo los campos de coordenadas, nombre y dirección quedan llenos.
2. Given un lugar tocado y el chat con ventana abierta, When toca «Enviar ubicación», Then se manda una ubicación con esas coordenadas, nombre y dirección, igual que una escrita a mano.
3. Given un gerente con coordenadas válidas y un nombre, When toca «Guardar este lugar», Then el lugar aparece para toda la cuenta y no para otra.
4. Given un asesor, When abre el diálogo, Then no ve «Guardar este lugar» ni borrar, y el servidor rechaza crear o borrar si lo intenta.
5. Given un nombre ya usado en la cuenta, When se intenta guardar de nuevo, Then se avisa y no se crea otro.
6. Given coordenadas fuera del mapa o que no se entienden, When se intenta guardar, Then no se guarda y se explica.
7. Given dos cuentas con lugares distintos, When una lista los suyos, Then no aparecen los de la otra.
8. Given un lugar guardado, When un gerente lo borra, Then deja de aparecer para todos y los mensajes ya enviados con él no cambian.

## Points to clarify
- **suposición tomada** — el nombre del lugar guardado es también el nombre que se manda en el mensaje (la dirección es opcional y se manda si existe). *Base:* así funciona hoy «Nombre del lugar» en el diálogo. *Riesgo:* si se quiere un nombre interno distinto del que ve el cliente, hay que separarlos.
- **suposición tomada** — tope de 30 lugares por cuenta y nombre de hasta 60 caracteres. *Base:* parecido al tope de 20 vistas guardadas por persona; un negocio con más de 30 sitios fijos es raro. *Riesgo:* una cuenta con muchas sucursales tendría que pedir un tope mayor.
- **suposición tomada** — quien puede crear y borrar es dueño, administrador y gerente, igual que las respuestas rápidas. *Base:* decisión de la persona responsable al elegir «de toda la cuenta». *Riesgo:* si los asesores también deben guardar lugares, se amplía el permiso.
- **decisión diferida** — pantalla de gestión en Ajustes (editar, renombrar, reordenar). Fuera de este ciclo a propósito.
- **área no formulable** — guardar un lugar a partir de una ubicación que manda un cliente («guardar este lugar» desde el chat). Se ve útil, aún no está claro cómo se presentaría en la burbuja.
