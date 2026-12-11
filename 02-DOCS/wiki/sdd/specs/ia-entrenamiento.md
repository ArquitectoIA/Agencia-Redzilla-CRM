---
type: spec
title: Spec — IA que aprende de las correcciones: registro de sugerencias y modo entrenamiento
description: QUÉ y POR QUÉ de guardar cada respuesta que la IA propone junto a lo que la persona hizo con ella, de un modo entrenamiento (la IA propone, la persona envía o corrige) y de un indicador de acierto para decidir cuándo dejarla responder sola.
tags: [sdd, spec, ia, arm, entrenamiento]
timestamp: 2026-12-11T20:30:00Z
topic: sdd
slug: ia-entrenamiento
status: aprobada en autopilot, no punto por punto (la persona responsable dijo «De corrido» y «estoy de acuerdo» con el orden propuesto el 2026-12-11); la revisan después
branch: feat/ia-entrenamiento
---

# Spec — IA que aprende de las correcciones (registro + modo entrenamiento)

> Slug: `ia-entrenamiento` · Status: aprobada en autopilot (2026-12-11) · Created: 2026-12-11
> Inherits: [constitution](../constitution.md) · Parte de la visión **ARM** (CRM con IA operativa bajo supervisión humana). Es el **paso 1 y 2** del orden que la persona aprobó; la «IA operativa revisora» y los módulos de etiquetas, embudos e informes son entregas posteriores. La cadena de proveedores de IA gratis (varios, con Nemotron) es otra entrega aparte.
> Fuente: el video de Andrea Eskailet sobre el «modo entrenamiento» de un chatbot multicanal (se leyó su descripción; el audio no se pudo oír) y las decisiones de la persona responsable del 2026-12-11.

## Problem & why

Hoy la IA de Redzy tiene dos modos y ninguno deja **aprender**: con «Responde solo» contesta a los clientes sin que nadie haya comprobado antes que lo hace bien; sin él, solo analiza y el asesor puede pedir una sugerencia con el botón «Sugerir». En los dos casos lo que la persona corrige se pierde: nadie sabe cuántas sugerencias se aceptan tal cual, cuántas se reescriben y cuántas se tiran, y por eso no hay manera de decidir con datos cuándo dejarla hablar sola.

Lo que se quiere es el camino del video: **entrenarla antes de soltarla**. La IA propone la respuesta, la persona la envía o la corrige, se guarda lo que pasó, se mide el acierto y, cuando es alto, la persona decide pasar a modo activo. Lo corregido es además la materia prima de la IA operativa que vendrá después.

## Cost of not building it

- Se activa «Responde solo» a ciegas: un error de la IA llega al cliente antes de que alguien lo vea.
- Lo que el equipo corrige a mano no se aprovecha: la IA repite los mismos errores y nadie lo mide.
- La IA operativa (etiquetas, embudos, informes) no tendría ejemplos reales de lo que el negocio considera bien o mal.

## The cheapest alternative

Seguir como está y pedirle al equipo que pruebe el botón «Sugerir» y avise a mano cuando algo salga mal. Da una impresión, no un número, y depende de la memoria de cada asesor. Un registro solo de «cuántas veces se pulsó Sugerir» tampoco dice si la respuesta sirvió.

## Goals

- Cada respuesta propuesta por la IA (la del botón «Sugerir» y la del modo entrenamiento) queda **guardada con su resultado**: enviada igual, enviada editada o no usada.
- Un **modo entrenamiento** por cuenta, en el que la IA no responde sola: deja su respuesta propuesta en el chat y una persona la envía, la corrige o la descarta.
- Un **indicador de acierto** en la página del agente de IA, con una recomendación de cuándo pasar a modo activo; el cambio lo hace siempre una persona.
- Que sea la base para que la IA operativa de la entrega siguiente lea estas correcciones.

## Non-goals / out of scope

- La **IA operativa revisora** (que lee las correcciones y propone cambios a las instrucciones): entrega posterior.
- Etiquetas, embudos e informes por IA: entregas posteriores.
- **Cambiar de modelo o de proveedor** (la cadena con varios modelos gratis y Nemotron): entrega aparte.
- Que la IA **pase sola** a modo activo, o que modifique sus propias instrucciones: no en esta entrega.
- Entrenar o ajustar el modelo (fine-tuning): la IA aprenderá recibiendo ejemplos, no reentrenándose.
- Entrenamiento por conversación, por canal o por asesor: es **por cuenta**.
- Cambiar cómo responde la IA hoy en modo activo (`autoReply`): no se toca.

## Users & context

Quien lleva el negocio (dueño, administración, gerencia) decide el modo y mira el acierto. Las personas asesoras, en el chat, aprueban o corrigen las respuestas propuestas. Quien solo mira ve el chat sin poder enviar. La IA atiende chats en estado «con la IA» (`BOT`); en el resto solo analiza.

## What the user can do

- Dueño y administración pueden **activar o desactivar el modo entrenamiento** de la cuenta, desde la página del agente de IA (la gerencia lo ve).
- Con el modo entrenamiento activo, cuando un cliente escribe en un chat que atiende la IA, la persona asesora ve en el cuadro de escribir una **respuesta propuesta** marcada como de la IA. Puede **enviarla tal cual**, **editarla y enviarla** o **descartarla** (escribir otra cosa o limpiar el cuadro).
- Con el botón «Sugerir» (que ya existe) pasa lo mismo: lo propuesto se guarda y se mide.
- Dueño, administración y gerencia ven en la página del agente cuántas propuestas se resolvieron, el porcentaje de acierto y una recomendación de si ya conviene pasar a modo activo. Cambiar a modo activo lo hacen ellos.
- Quien solo mira no activa nada ni envía.

## What result they get

- En el chat, la respuesta propuesta aparece en el cuadro de escribir con una etiqueta clara («Respuesta propuesta por la IA»); al enviarla o editarla, sale como un mensaje normal del asesor. **Referencia visual:** el cuadro de escribir actual y el botón «Sugerir» (captura que se muestra a la persona antes de cerrar la entrega).
- En la página del agente, una tarjeta «Entrenamiento» con el interruptor, el número de propuestas resueltas, el porcentaje de acierto y una frase de recomendación. **Referencia:** la página actual del agente, a la que se le suma la tarjeta; se muestra y se aprueba en pantalla antes de cerrar.
- Con el modo entrenamiento activo, el cliente **no recibe nada** hasta que una persona envíe; el chat aparece como pendiente de respuesta para el equipo, como cualquier chat esperando.
- Con el modo entrenamiento apagado, todo funciona exactamente como hoy.

## What it must respect

- **Un envío real a un cliente real nunca sale sin una persona** mientras el modo entrenamiento esté activo.
- El modo activo actual (`autoReply`) y sus reglas (agrupar mensajes, no responder si una persona tomó el chat, entregar a un asesor cuando la IA no puede o se acaba el tope de gasto) no se rompen.
- La IA solo propone en chats de la cuenta y respeta el tope mensual de gasto y el registro de uso que ya existen.
- Toda consulta filtra por cuenta; una cuenta no ve las propuestas de otra (regla 7 de la constitución). Los textos guardados son datos de la conversación: mismo cuidado que los mensajes.
- Un asesor que solo ve sus chats (por asignación) no ve propuestas de chats ajenos.
- Un módulo no toca las tablas de otro (regla 4); los eventos entre módulos van por el bus que ya existe.

## How it proves it

- Un criterio de aceptación, una prueba automática (backend y navegador). Las pruebas del backend usan el proveedor de IA simulado y el reloj simulado; las del navegador simulan la IA y no necesitan un proveedor real.
- Pruebas de aislamiento entre cuentas y de permisos (observador, asesor, gerencia) contra la base de pruebas.
- Prueba en el navegador aislado (puertos aparte) en escritorio y móvil, con capturas de la tarjeta de entrenamiento y del cuadro con la propuesta.
- Lo que no se puede probar sin proveedor real (la calidad de las respuestas de un modelo de verdad) se dice **«no probado con un modelo real»**.

## Behaviour

- **Registrar.** Cada vez que la IA propone un texto (botón «Sugerir» o modo entrenamiento) se guarda una *sugerencia*: conversación, texto propuesto, modelo, origen (botón o entrenamiento) y estado «pendiente».
- **Resolver.** Al enviar un mensaje de texto desde el cuadro del chat con una sugerencia pendiente asociada: si el texto enviado es el propuesto, la sugerencia queda «enviada igual»; si cambió, queda «editada» con el texto final y un porcentaje de parecido.
- **No usada.** Si llega otro mensaje del cliente antes de usar la propuesta, la anterior queda «reemplazada» y se genera una nueva (en modo entrenamiento); si la persona envía un texto sin relación con la propuesta o la descarta, queda «no usada».
- **Modo entrenamiento.** Con el modo activo, cuando el cliente escribe en un chat que atiende la IA, se agrupan sus mensajes seguidos (como hoy), la IA genera la respuesta propuesta y **no la envía**; queda como sugerencia pendiente que el chat muestra en el cuadro de escribir. La entrega a un asesor que ya existe sigue funcionando.
- **Acierto.** Se calcula sobre las últimas sugerencias resueltas: «enviada igual» y «editada» con parecido alto cuentan como acierto; «editada» con parecido bajo, «no usada» y «reemplazada» no. La recomendación aparece al tener suficientes resueltas con un acierto alto; es **solo una recomendación**.
- **Errores.** Si la IA no está disponible o se alcanzó el tope de gasto, en modo entrenamiento no hay propuesta y el chat sigue como hoy (la entrega a una persona que ya existe).

## Acceptance criteria

- **AC1.** Given una conversación de la cuenta, When la IA genera una propuesta (por el botón «Sugerir» o por el modo entrenamiento), Then queda guardada una sugerencia pendiente con la conversación, el texto, el modelo y el origen.
- **AC2.** Given una sugerencia pendiente, When la persona envía exactamente ese texto, Then la sugerencia queda «enviada igual» y apunta al mensaje enviado.
- **AC3.** Given una sugerencia pendiente, When la persona la edita y envía, Then queda «editada» con el texto final y el porcentaje de parecido, y el cliente recibe el texto editado.
- **AC4.** Given el modo entrenamiento activo y un chat que atiende la IA, When el cliente escribe, Then **no se envía ningún mensaje al cliente**, se genera una propuesta y el chat la muestra en el cuadro de escribir marcada como de la IA.
- **AC5.** Given el modo entrenamiento apagado, When el cliente escribe en un chat que atiende la IA, Then el comportamiento es el de hoy (responde sola si `autoReply` está activo; solo analiza si no).
- **AC6.** Given una propuesta pendiente, When el cliente escribe de nuevo antes de usarla, Then la anterior queda «reemplazada» y, en modo entrenamiento, se genera una nueva.
- **AC7.** Given una propuesta pendiente, When la persona envía otro texto distinto sin relación o la descarta, Then queda «no usada».
- **AC8.** Given sugerencias resueltas, When dueño, administración o gerencia abren la página del agente, Then ven cuántas se resolvieron, el porcentaje de acierto y la recomendación; y cambiar de modo **no** ocurre solo (solo dueño y administración pueden cambiarlo).
- **AC9.** Given otra cuenta u otro rol, When intentan ver o resolver sugerencias o cambiar el modo, Then una cuenta ajena no las ve (404), el observador no puede enviar ni cambiar el modo (403) y un asesor solo ve las de sus chats.
- **AC10.** Given el modo entrenamiento activo y la IA sin servicio o sin presupuesto, When el cliente escribe, Then no hay propuesta ni envío y el chat se entrega a una persona como hoy.

## Points to clarify

- **suposición tomada** — En modo entrenamiento **el cliente espera** hasta que una persona apruebe la respuesta: no hay envío automático de respaldo. *Base:* es la condición de «entrenar antes de soltar» del video; un envío sin persona rompe la garantía. *Riesgo:* si nadie atiende, el cliente no recibe respuesta; se mitiga porque el chat cuenta como pendiente de respuesta para el equipo y los plazos de atención que ya existen siguen corriendo. Recomendación de uso: activarlo en horario con el equipo presente.
- **suposición tomada** — «Acierto» = «enviada igual» o «editada» con **parecido de 80 % o más**; la recomendación de pasar a modo activo aparece con **al menos 30 resueltas y 90 % de acierto** sobre las últimas 50. *Base:* números sencillos y fáciles de explicar, sin estudio propio. *Riesgo:* pueden ser demasiado exigentes o laxos; se dejan como constantes del servidor para ajustarlas después con datos.
- **suposición tomada** — El modo entrenamiento es **por cuenta**, no por conversación ni canal. *Base:* el video lo plantea como un interruptor del agente; la configuración del agente ya es por cuenta. *Riesgo:* no se puede entrenar solo un canal.
- **suposición tomada** — Dueño y administración cambian el modo; dueño, administración y gerencia ven el acierto; las personas asesoras solo resuelven las propuestas de sus chats. *Base:* la configuración del agente ya tiene esa restricción (cambiar = dueño y administración).
- **decisión diferida** — Seguir proponiendo respuestas en chats que una persona ya tomó. Hoy, cuando una persona responde, la IA se pausa en ese chat (comportamiento que ya existe); por eso el entrenamiento mide **la primera respuesta de cada chat** y las sugerencias del botón. Tocar esa pausa es una entrega posterior.
- **suposición tomada** — La propuesta se muestra **en el cuadro de escribir** (la persona la ve, la edita y envía con el botón de siempre), no en una bandeja aparte. *Base:* es el camino más corto y reutiliza el botón «Sugerir». *Riesgo:* con muchos chats, no hay una vista única de «propuestas por aprobar»; las bandejas filtradas por «sin responder» cubren la espera.
- **decisión diferida** — Cuánto tiempo se guardan los textos de las sugerencias. Se define con la política de datos del producto.
- **decisión diferida** — La IA operativa que lee las correcciones y propone cambios a las instrucciones; la cadena con varios modelos gratis y Nemotron; etiquetas, embudos e informes por IA.
- **área no formulable** — Cómo se debe medir la calidad más allá del texto (tono, datos correctos, promesas): se sabrá con los primeros datos de uso reales.
- **suposición tomada** — La decisión de la persona de probar con modelos gratis de terceros queda por escrito: las conversaciones salen a esos servicios, y la página de pruebas de NVIDIA no aclara el uso de datos. Es su decisión informada para pruebas; antes de producción con clientes reales se revisa. *Base:* mensaje de la persona del 2026-12-11. *Riesgo:* privacidad de los clientes si se usa así en producción.

## Clarifications

- 2026-12-11 · Ritmo → **De corrido** (la persona lo eligió). Las preguntas que normalmente se harían una por una quedan como **suposiciones tomadas** arriba y como entradas `review-after` en la cola de decisiones del avance.
- 2026-12-11 · Rama → **nueva**, con base `desarrollo`.
- 2026-12-11 · Orden → la persona dijo «estoy de acuerdo» con: 1) registro de correcciones, 2) modo entrenamiento con indicador, 3) IA operativa revisora (después), 4) módulos operativos (después). Esta spec cubre 1 y 2.
- 2026-12-11 · Proveedores → entrega separada: la persona quiere varios proveedores gratis y Nemotron, con respaldos; no se mezcla con esta spec.
- Objeción registrada: usar servicios gratis de prueba con conversaciones de clientes reales tiene riesgo de privacidad y de cortes. La persona decidió seguir; ver la última suposición.

## Revisions

(sin cambios todavía)
