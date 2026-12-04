---
type: spec
title: Spec — Sonido de mensaje nuevo, silenciar y favoritos en la Bandeja
description: QUÉ y POR QUÉ de que suene un tono al llegar un mensaje, de silenciar todo o un chat a la vez (tono y push), y de marcar chats como favoritos con filtro en Listas.
tags: [sdd, spec, bandeja, sonido, silenciar, favoritos]
timestamp: 2026-12-04T00:30:00Z
topic: sdd
slug: bandeja-sonido-silenciar-favoritos
status: clarified
branch: feat/bandeja-sonido-silenciar-favoritos
---

# Spec — Sonido de mensaje nuevo, silenciar y favoritos en la Bandeja

> Slug: `bandeja-sonido-silenciar-favoritos` · Status: aprobada · Created: 2026-12-04
> Inherits: [constitution v1.1.0](../constitution.md) · Respeta: [avisos-configurables](avisos-configurables.md), [bandeja-arm](bandeja-arm.md)
> Aprobada por la persona responsable el 2026-12-04 («Aprobada, al plan»), con las propuestas de las preguntas abiertas incluidas.

## Problem & why
Quien atiende en la Bandeja con la pestaña abierta solo se entera de un mensaje nuevo si mira la pantalla: hoy no suena nada dentro de la aplicación. En WhatsApp el tono avisa sin mirar, y cuando el volumen de chats sube, la persona necesita poder callar uno que no le interesa (o todos un rato) sin perder el número de pendientes, y marcar los chats que le importan para volver a ellos rápido.

## Cost of not building it
El asesor pierde mensajes en horas de mucho movimiento porque no los ve, o desactiva por completo los avisos del sistema porque no puede callar un solo chat ruidoso, y entonces deja de enterarse de todos. Los chats importantes se pierden en la lista porque solo existe «Fijar», que no es una lista aparte.

## The cheapest alternative
Dejar solo el aviso en pantalla y los push que ya existen. No cubre al asesor que tiene la pestaña abierta en segundo plano ni le deja callar un chat. Otra salida barata sería usar Fijar como favorito: mezcla dos cosas distintas (orden en la lista y «los que me importan») y no se puede filtrar.

## Goals
- Suena un tono corto al llegar un mensaje de un contacto, sin tener que mirar la pantalla.
- La persona silencia un chat concreto (8 horas, 1 semana o siempre) y lo reactiva cuando quiera.
- Un interruptor general silencia todos los chats a la vez y los reactiva a la vez.
- Un chat silenciado no suena ni envía push, pero sigue en la lista con su número de no leídos.
- La persona marca chats como favoritos y los filtra desde el botón Listas, con su contador.
- Todo esto es de cada persona: lo que yo silencio o marco no cambia lo que ve otro asesor.

## Non-goals / out of scope
- Elegir un tono distinto por tipo de aviso o por chat («sonidos por tipo» ya se descartó en `avisos-configurables`).
- Horario de silencio automático (por horas del día).
- Silenciar por etiqueta o por lista.
- Compartir favoritos o silencios con el equipo.
- Cambiar los avisos push de asignación, respuesta vencida o contacto nuevo cuando no tocan un chat silenciado (siguen como están).
- Subir un tono propio o elegir entre varios tonos.
- La pantalla «Administrar listas» (siguiente paso del plan, aparte).

## Users & context
Asesores, gerentes, administradores y dueño que atienden la Bandeja en computador (pestaña abierta, a veces en segundo plano) o en celular. Cada uno tiene sus propias preferencias.

## What the user can do
Cualquier persona con sesión y acceso a la Bandeja puede, sobre sus propios chats visibles:
- **Silenciar un chat** desde el menú de su fila o desde el chat, eligiendo 8 horas, 1 semana o siempre; y **activar su sonido** cuando está silenciado.
- **Silenciar todo y activar todo** con un interruptor general al alcance en la Bandeja.
- **Marcar o quitar favorito** en un chat con una estrella, desde la fila o el chat.
- **Ver solo los favoritos** eligiendo «Favoritos» en el botón Listas.
Una persona de solo lectura no puede cambiar nada de esto. Nadie ve ni cambia los silencios o favoritos de otra persona.

## What result they get
- Llega un mensaje de un contacto a un chat no silenciado, que la persona no tiene abierto y con el interruptor general activo: suena el tono una vez.
- Un chat silenciado muestra un ícono de silencio en su fila, mantiene su número de no leídos, y no suena ni envía push.
- El interruptor general muestra claramente si está silenciado todo o activo.
- Un chat favorito muestra una estrella en su fila; «Favoritos» aparece en Listas con cuántos hay.
- **Referencia visual:** pendiente de que la persona responsable apruebe un boceto o captura (ver «Points to clarify»).

## What it must respect
- Los avisos push existentes y sus preferencias por persona (apagado / solo mis chats / todos) siguen funcionando; esta spec solo añade el silencio por encima de ellos (`avisos-configurables`).
- Un mismo hecho no genera dos avisos (decisión de `avisos-configurables`): el tono no debe duplicar el aviso en pantalla de manera molesta.
- El estado personal por chat (leído, fijado, archivado, borrador) es de cada persona (`bandeja-arm`, D6); favorito y silencio siguen el mismo patrón.
- El contador de no leídos y el número sobre el ícono de la app no cambian por silenciar un chat.
- «Fijar» sigue existiendo y es distinto de favorito.
- Cada empresa ve solo lo suyo (constitución 7): los silencios y favoritos de una cuenta no se ven desde otra, y el endpoint nuevo lo prueba.
- Textos de la interfaz en español; contraste AA y áreas táctiles amplias (constitución 3 y 13).
- La respuesta a una acción se percibe en menos de 400 ms (constitución 14).

## How it proves it
Una prueba automática por criterio, con evidencia que queda en el registro de verificación: Vitest en el servidor (quién puede silenciar y marcar, que otra cuenta u otra persona no ve nada, que el silencio caduca, que el push respeta el silencio y el interruptor) y Playwright en la interfaz (el menú, el ícono, el filtro Favoritos, el interruptor, y que un mensaje nuevo dispara el tono, comprobado observando que el navegador intenta reproducirlo). Además una comprobación manual del sonido real en un navegador, que no se puede probar por completo con automatización.

## Behaviour
- **Main path (sonido):** llega un mensaje de un contacto → si el chat no está silenciado, el interruptor general está activo, la persona no tiene ese chat abierto y la pestaña lo permite → suena el tono una vez.
- **Main path (silenciar):** la persona elige «Silenciar» en un chat y una duración → el chat deja de sonar y de enviar push a esa persona hasta que caduque o lo active; la fila muestra el ícono.
- **Main path (interruptor general):** «Silenciar todo» apaga tono y push de todos los chats de esa persona; «Activar todo» los devuelve a como estaban (los silencios por chat se conservan).
- **Main path (favoritos):** la estrella marca o quita; «Favoritos» en Listas filtra y muestra su contador.
- **Edge cases:** un silencio de 8 horas o 1 semana vuelve a sonar solo al vencer; varios mensajes seguidos del mismo chat no producen una ráfaga de tonos (como máximo uno cada pocos segundos); si el navegador no permite reproducir sonido todavía (la persona no ha tocado la página), el mensaje llega igual pero sin tono; un chat archivado o fijado conserva su silencio y su favorito.
- **Error paths:** si falla guardar un silencio o un favorito, la persona ve un aviso claro y la fila vuelve a su estado anterior; sin permiso (solo lectura) las opciones no aparecen.

## Acceptance criteria
- **C1.** Given un chat no silenciado y el interruptor general activo, When llega un mensaje de un contacto a un chat que la persona no tiene abierto, Then suena el tono una vez.
- **C2.** Given la persona tiene ese chat abierto en pantalla, When llega un mensaje de ese contacto, Then no suena el tono.
- **C3.** Given un chat silenciado, When llega un mensaje, Then no suena el tono y no se envía push a esa persona por ese chat, y la fila conserva su número de no leídos.
- **C4.** Given un chat silenciado por 8 horas, When pasan las 8 horas, Then vuelve a sonar sin acción de la persona; silenciado «siempre» no caduca.
- **C5.** Given la persona activa «Silenciar todo», When llega un mensaje a cualquier chat, Then no suena ni se envía push; When activa «Activar todo», Then los chats sin silencio propio vuelven a sonar y los que tenían silencio propio siguen silenciados.
- **C6.** Given la persona silencia un chat, When otro asesor ve la Bandeja, Then ese chat suena para el otro asesor con normalidad.
- **C7.** Given una persona de otra cuenta o sin acceso, When intenta leer o cambiar un silencio o un favorito ajeno, Then se rechaza y no cambia nada.
- **C8.** Given una persona de solo lectura, When abre el menú de un chat, Then no aparecen silenciar ni favorito.
- **C9.** Given un chat, When la persona toca la estrella, Then queda marcado favorito, la fila muestra la estrella y «Favoritos» en Listas cuenta uno más; When la toca otra vez, Then se quita.
- **C10.** Given hay favoritos, When la persona elige «Favoritos» en Listas, Then la lista muestra solo esos chats y la elección se puede limpiar con «Todas».
- **C11.** Given llegan varios mensajes seguidos del mismo chat, When ocurre en pocos segundos, Then suena un solo tono, no una ráfaga.
- **C12.** Given el navegador aún no permite reproducir sonido, When llega un mensaje, Then el mensaje se muestra normal y no hay error visible.
- **C13.** Given silenciar o marcar falla al guardar, When ocurre, Then la persona ve un aviso en español y la fila queda como antes.
- **C14.** Given un silencio o favorito guardado, When la persona recarga o entra desde otro equipo, Then lo mismo sigue ahí.

## Points to clarify
- **suposición tomada** — (era pregunta; aprobada la propuesta) Tope de un tono cada 5 s por chat y cada 2 s en general. *Base:* aprobación de la spec. *Riesgo:* ajustar si se siente lento o pesado. Antes: ¿Cuánto es «pocos segundos» entre tonos del mismo chat (se propone 5 s) y entre tonos de cualquier chat (se propone 2 s)? Cambia C11.
- **suposición tomada** — (era pregunta; aprobada la propuesta) El tono suena en cualquier pantalla de la app. *Base:* aprobación de la spec. *Riesgo:* bajo. Antes: ¿El tono suena también si la pestaña está abierta pero la persona está en otra pantalla de Redzy (contactos, ajustes)? Se propone que sí, en cualquier pantalla de la app.
- **suposición tomada** — (era pregunta; propuesta del plan) El interruptor general va en el encabezado de la Bandeja, y se aprueba el boceto en la revisión con la persona antes de fusionar. *Base:* es donde se ven los chats. *Riesgo:* cambiar de sitio es barato. Antes: ¿Dónde vive el interruptor general: en el encabezado de la Bandeja o en el menú de usuario? Y la referencia visual que debe aprobar la persona responsable.
- **suposición tomada** — El tono es uno solo, corto y propio de la app, sin elegir otro. *Base:* se descartaron «sonidos por tipo» en `avisos-configurables`. *Riesgo:* si piden elegir tono, es otra spec.
- **suposición tomada** — Cada persona tiene sus silencios y favoritos (no del equipo). *Base:* el estado personal por chat ya es por persona (D6). *Riesgo:* si quieren silencios de equipo cambia el modelo y la visibilidad.
- **suposición tomada** — «Silenciar todo» conserva los silencios por chat y al activar todo vuelven a como estaban. *Base:* es lo menos sorprendente. *Riesgo:* si esperan que «activar todo» borre todos los silencios, C5 cambia.
- **suposición tomada** — Los push de asignación, respuesta vencida y contacto nuevo sobre un chat silenciado se silencian también (el silencio es del chat, no del tipo de aviso). *Base:* la decisión de que un chat silenciado no avise por ningún lado. *Riesgo:* una asignación importante puede pasar inadvertida; el interruptor general tiene el mismo efecto.
- **suposición tomada** — Si el chat está abierto pero la pestaña está en segundo plano (la persona no lo está mirando), sí suena el tono; solo se calla cuando el chat está abierto y la pestaña visible. *Base:* quien no mira necesita el aviso. *Riesgo:* bajo; cambia C2.
- **suposición tomada** — El tono es independiente del aviso emergente que ya existe en pantalla: pueden coincidir. *Base:* son canales distintos y el aviso no suena hoy. *Riesgo:* bajo.
- **decisión diferida** — Silenciar por etiqueta o lista, y horario de silencio automático. Fuera de este ciclo.
- **área no formulable** — Qué pasa con el tono cuando varias pestañas de la misma persona están abiertas a la vez (¿suena en todas?). Sospecho que hay una pregunta y todavía no sé enunciarla bien.

## Revisions
- 2026-12-04 — Aprobada («Aprobada, al plan»). Las tres preguntas abiertas pasan a suposiciones con las propuestas de la spec.
- 2026-12-04 — Primera versión. Tres decisiones tomadas con la persona responsable: chat silenciado sin tono ni push; interruptor general sobre tono y push de todos los chats; favoritos con estrella y filtro en Listas.
