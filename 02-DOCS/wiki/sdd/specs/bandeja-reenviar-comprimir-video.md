---
type: spec
title: Spec — Reenviar videos pesados comprimiéndolos
description: QUÉ y POR QUÉ de reenviar un video de más de 16 MB comprimiéndolo para que WhatsApp lo acepte.
tags: [sdd, spec]
timestamp: 2026-12-05T21:00:00Z
topic: sdd
slug: bandeja-reenviar-comprimir-video
status: clarified
branch: feat/reenviar-comprimir-video
---

# Spec — Reenviar videos pesados comprimiéndolos

Corrige [[bandeja-reenviar-ajustes]]: allí se supuso que un video pesado podía salir «como archivo». La prueba real mostró que no: WhatsApp (Meta) respondió «(#100) archivo demasiado grande». La persona responsable eligió comprimir.

## Problem & why
Un video que mandó un cliente y pesa más de 16 MB no se puede reenviar. Meta mide el tope al subir el archivo según su tipo: como video, máximo 16 MB. Un mp4 no está entre los tipos de documento que Meta admite, así que tampoco puede ir como archivo. El CRM ya deja ver videos de clientes hasta 100 MB, pero no pasarlos a otro chat.

## Cost of not building it
El equipo no puede reenviar los videos más grandes que le llegan (los más comunes, porque los teléfonos graban pesado). Tendrían que descargarlos y volver a subirlos, y aun así Meta los rechazaría por pasar de 16 MB.

## The cheapest alternative
Dejar de intentarlo y avisar «solo se reenvían videos de hasta 16 MB». No cuesta nada, pero deja sin resolver justo los videos que la persona quiere reenviar.

## Goals
- Un video de más de 16 MB y hasta 100 MB se reenvía comprimido: llega como video normal.
- La persona ve que se está comprimiendo y que puede tardar.
- Cuando no se puede, el aviso dice la razón en sencillo.

## Non-goals / out of scope
- Comprimir audios o imágenes que pasan de su tope: ahí se explica el tope y no sale.
- Videos de más de 100 MB.
- Guardar una versión comprimida «para después» o mostrarla distinto en el CRM.
- Comprimir lo que sube el equipo desde la bandeja (ahí ya se avisa del tope de 16 MB).

## Users & context
Asesores y gerentes que reenvían a otros chats un video que mandó un cliente, desde el computador.

## What the user can do
Elegir un video pesado (solo o con otros mensajes), pulsar «Reenviar», elegir chats y esperar a que salga.

## What result they get
El video llega al otro chat como un video normal, con la misma duración, más liviano (hasta 16 MB; la imagen puede verse con menos calidad) y con su texto de pie si lo tenía. Mientras tarda, la ventana dice «se comprime antes de salir y puede tardar un par de minutos. No cierres esta ventana». Si no se puede (video demasiado largo, dañado, servidor sin ffmpeg), ese mensaje no sale y se dice por qué; los demás salen. Referencia: el aviso de error real de Meta que mandó la persona.

## What it must respect
Las reglas de [[bandeja-reenviar]]: topes de 20 mensajes y 5 chats, ventana de 24 h, cuota de espacio de la cuenta, un reenvío repetido no duplica. El video viene de fuera: solo se leen archivos locales y se fuerza el lector de mp4. Los videos de hasta 16 MB salen sin tocarse. Un reenvío no pasa de 300 MB de archivos en total. Se comprime de a un video a la vez para no saturar el servidor, y como mucho hay dos compresiones (una en curso y una esperando): si llega otra, se pide intentar de nuevo en unos minutos. ffmpeg corre con pocos hilos y con la memoria limitada, porque el video lo manda un cliente.

## How it proves it
Pruebas del compresor (cuentas de la tasa, argumentos seguros, limpieza de archivos, errores en sencillo, uno a la vez) y del servicio (40 MB se comprime y sale como video; 16 MB no se toca; 100 MB se comprime; más no; se comprime una sola vez para varios chats; fallos). Prueba real con ffmpeg en un contenedor: un video de 31 MB con el índice al final queda en 14 MB; uno vertical de 96 MB y 5 minutos queda en 14,5 MB en 59 s con la misma duración; un archivo que no es video se rechaza con aviso. Prueba de pantalla del aviso «comprimiendo». Pendiente: la persona lo prueba con un video real y su Meta.

## Behaviour
Al reenviar un video de más de 16 MB, el servidor lo comprime una vez (aunque vaya a varios chats), guarda la copia comprimida, y la envía como video. La tasa de bits se calcula con la duración para que el resultado quede por debajo de 16 MB; la resolución baja si hace falta. La espera de la web hacia el servidor se alarga a 12 minutos para que no se corte a los 30 s.

## Acceptance criteria
- Given un video de 40 MB, When se reenvía, Then se comprime una vez y sale como video con la copia comprimida.
- Given un video de justo 16 MB, When se reenvía, Then sale sin comprimir.
- Given un video de más de 100 MB, When se reenvía, Then no sale y el aviso dice el máximo de 100 MB; los otros mensajes sí salen.
- Given un video que no se puede comprimir, When se reenvía, Then ese mensaje falla con un motivo en sencillo, sin detalles técnicos, y los demás salen.
- Given un envío en curso, When tarda, Then la ventana avisa que se comprime y que no hay que cerrarla.
- Given un video comprimido de verdad con ffmpeg, When se mide, Then pesa menos de 16 MB y conserva la duración.

## Points to clarify
- **suposición tomada** — Meta acepta el mp4 comprimido (H.264 + AAC) como video. *Base:* es el formato que Meta documenta para video. *Riesgo:* si lo rechaza, el motivo saldrá en el texto rojo del mensaje.
- **suposición tomada** — hasta ~1 minuto de espera para un video de 100 MB es aceptable. *Base:* medido en el contenedor (96 MB en 59 s); el servidor real puede ser más lento. *Riesgo:* servidores con poco procesador tardarían más; el tope es de 8 minutos.
- **decisión diferida** — comprimir en segundo plano y avisar al terminar, en vez de esperar con la ventana abierta.
