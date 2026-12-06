---
type: spec
title: Spec — Stickers de 512×512 y notas de voz vacías
description: QUÉ y POR QUÉ de avisar a tiempo cuando un sticker no mide 512×512 o una nota de voz no trae audio, en vez de dejar que WhatsApp los rechace.
tags: [sdd, spec]
timestamp: 2026-12-05T22:00:00Z
topic: sdd
slug: bandeja-sticker-512-nota-de-voz-vacia
status: clarified
branch: fix/sticker-512-nota-de-voz-vacia
---

# Spec — Stickers de 512×512 y notas de voz vacías

## Problem & why
Dos envíos fallan «a veces» con el error 131053 de Meta («Media upload error»), y el mensaje sale en rojo en el chat sin decir qué hacer:
1. **Sticker:** «has incorrect dimensions, expected 512×512». El CRM solo revisaba que fuera WebP y que pesara poco. Un sticker de 165×165 se aceptaba al subirlo y fallaba al enviarlo.
2. **Nota de voz:** «Media file scrutiny failed». Medido con ffmpeg real: una grabación sin audio (micrófono mudo, corte al empezar) se convierte en un OGG válido de 0,014 s y ffmpeg lo da por bueno; WhatsApp lo rechaza. Esta causa es la explicación más probable, no está confirmada con el audio que falló.

## Cost of not building it
Cada vez, el equipo pierde un mensaje al cliente sin entender por qué; el sticker defectuoso queda guardado en la cuenta y vuelve a fallar. Con clientes esperando, es una respuesta que no salió.

## The cheapest alternative
Solo explicar en la pantalla de stickers que deben medir 512×512. Ayuda a quien lo lee, pero no evita el fallo con stickers ya guardados ni con notas de voz vacías, que es lo que más duele.

## Goals
- Un sticker que no mide 512×512 no se sube, y si ya estaba guardado no se manda: se dice cuánto mide y cuánto debe medir.
- Una nota de voz sin audio no se manda: se dice que quedó vacía.
- La pantalla de stickers explica el tamaño.

## Non-goals / out of scope
- Redimensionar el sticker por la persona (convertir 165×165 a 512×512).
- Cambiar otros tipos de archivo o el límite de duración máximo de la nota de voz.
- Confirmar con certeza la causa del audio que falló (necesita el archivo real).
- Cambiar el tipo MIME con el que se sube el audio (no se pudo comprobar con Meta).

## Users & context
Asesores y gerentes que suben stickers a la cuenta y mandan notas de voz desde la bandeja.

## What the user can do
Subir un sticker WebP, mandar un sticker guardado y grabar y mandar una nota de voz.

## What result they get
Sticker de otro tamaño: al subirlo, aviso «Este sticker mide 165×165 y WhatsApp pide exactamente 512×512…». Si ya estaba guardado, el mismo aviso al intentar mandarlo, sin gastar el envío. Nota de voz sin audio: aviso «La grabación quedó vacía o muy corta…» y no se envía. Un sticker de 512×512 y una nota de voz normal salen igual que antes.

## What it must respect
Los topes de peso de sticker (100 KB quieto, 500 KB animado) y que solo se acepta WebP. Los stickers viejos cuyo tamaño no se pueda leer no deben quedar bloqueados al mandarlos (se deja pasar; al subir sí se exige). La ventana de 24 h, la cuota y el reenvío idempotente no cambian. La nota de voz que dura menos de medio segundo ya no llega a Meta.

## How it proves it
Pruebas del lector de tamaño (los tres formatos de WebP, límites 512×511, tamaños raros) y del servicio (un sticker de 165×165 no se manda; de 512×512 sí), y del convertidor (grabación vacía rechazada, límite de 0,5 s, OGG truncado). Comprobado con archivos reales hechos por ffmpeg: el lector de tamaño acierta en WebP con pérdida, sin pérdida y animado a 512 y 165 px; la duración medida coincide con `ffprobe` en cuatro OGG reales (1,514 s, 0,214 s, 0,0335 s, 0,014 s). Pendiente: la persona prueba con Meta real y, si el audio vuelve a fallar, reproduce la burbuja fallida para confirmar la causa.

## Behaviour
Al subir un sticker, el servidor lee el tamaño de su cabecera y rechaza lo que no sea 512×512. Al mandar uno guardado, vuelve a comprobarlo si puede leerlo. Al convertir una nota de voz, mide el audio resultante y rechaza menos de 0,5 s. La ayuda de la pantalla de stickers dice que deben medir 512×512.

## Acceptance criteria
- Given un WebP de 165×165, When se sube como sticker, Then se rechaza con un aviso que dice 165×165 y 512×512.
- Given un sticker guardado de 165×165, When se manda, Then no se entrega a Meta y se avisa.
- Given un sticker de 512×512 (con pérdida, sin pérdida o animado), When se sube o se manda, Then pasa.
- Given una grabación que ffmpeg convierte en menos de 0,5 s de audio, When se manda como nota de voz, Then no se envía y el aviso dice que quedó vacía o muy corta.
- Given una grabación de 0,5 s o más, When se manda, Then sale como antes.
- Given la pantalla de stickers, When se abre, Then dice que miden exactamente 512×512.

## Points to clarify
- **suposición tomada** — la causa del audio es la grabación vacía. *Base:* ffmpeg real produce OGG válidos de 0,014 s sin error y Meta rechaza archivos así. *Riesgo:* si el audio que falló sí tenía voz, la causa es otra y este cambio no la arregla.
- **suposición tomada** — 0,5 s es un mínimo razonable. *Base:* WhatsApp mismo descarta grabaciones de menos de 1 s; el frontend exige 1 s. *Riesgo:* un «ok» dicho muy rápido se pediría repetir.
- **decisión diferida** — redimensionar el sticker automáticamente al subirlo.
