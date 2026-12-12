---
type: spec
title: Spec — La IA aprende de verdad: lecciones aprobadas, memoria de la cuenta y botón «Corregir»
description: QUÉ y POR QUÉ de convertir las correcciones del equipo en lecciones que una persona aprueba con un clic y que la IA de atención usa en sus respuestas, con una mejora que se puede medir.
tags: [sdd, spec, ia, arm, aprendizaje]
timestamp: 2026-12-12T16:00:00Z
topic: sdd
slug: ia-aprende-de-verdad
status: aprobada en autopilot, no punto por punto (la persona responsable pidió «empieza, sigue, no me preguntes tanto» el 2026-12-12 y definió esta entrega como la segunda de «que la IA aprenda de verdad»); la revisan después
branch: feat/ia-aprende-de-verdad
---

# Spec — La IA aprende de verdad

> Slug: `ia-aprende-de-verdad` · Status: aprobada en autopilot (2026-12-12) · Created: 2026-12-12
> Inherits: [constitution](../constitution.md) · Visión **ARM** (IA operativa bajo supervisión humana; las cuentas se venden, todo lo de IA es **por cuenta**).
> Se apoya en: [ia-entrenamiento](ia-entrenamiento.md) (registro de sugerencias y acierto), [ia-proveedores-en-cadena](ia-proveedores-en-cadena.md) y [agente-ia-roles-y-orden](agente-ia-roles-y-orden.md) (la IA de **trabajo interno** ya existe y aún no hace nada con lo que lee).

## Problem & why

Hoy la IA ya guarda cada respuesta que propone y lo que la persona hizo con ella (la envió igual, la editó, no la usó) y muestra un porcentaje de acierto. Pero **no aprende nada de eso**: si el equipo corrige diez veces el mismo error («no prometas descuentos», «tutea al cliente»), la IA lo repite la vez once. La única forma de arreglarlo es que alguien lea las correcciones y reescriba a mano las instrucciones del agente.

Lo que se quiere es cerrar el ciclo: la IA de **trabajo interno** lee las correcciones, **propone lecciones** en palabras simples, una persona las **aprueba con un clic**, y la IA que atiende al cliente las **usa** desde ese momento. Además, la persona puede decirle a la IA «así no» con un botón **«Corregir»** y ver si el acierto realmente mejora.

## Cost of not building it

- Las correcciones del equipo se pierden: se paga dos veces el mismo trabajo (la IA propone mal y la persona corrige igual) en cada conversación.
- El acierto se queda estancado y no hay forma de saber qué cambio ayudó o estorbó.
- La IA de trabajo interno, que ya cuesta una cadena de proveedores, sigue sin devolver nada visible: el papel «aprende» existe en pantalla pero no en la práctica.

## The cheapest alternative

Que una persona lea el registro de sugerencias de vez en cuando y edite a mano las instrucciones y la base de conocimiento del agente (ya se puede). Funciona, pero depende de que alguien tenga tiempo y vea el patrón; no escala con las cuentas que se venden y no deja medido qué cambió el acierto.

## Goals

- La IA de trabajo interno **propone lecciones** a partir de las correcciones reales de la cuenta (sugerencias editadas, no usadas o corregidas con «Corregir»).
- Una persona **aprueba, edita o descarta** cada lección con un clic; solo las aprobadas se usan.
- La IA de **atención al cliente usa las lecciones aprobadas** de su cuenta al proponer o responder, y solo las de su cuenta.
- El botón **«Corregir»** en la respuesta propuesta: la persona dice en una frase qué estuvo mal, la IA regenera la propuesta y esa corrección puede volverse una lección propuesta.
- Un **indicador de mejora**: el acierto antes y después de empezar a usar lecciones, y cuántas lecciones hay activas.
- Todo **por cuenta**, con un tope de lecciones y de tamaño para no inflar el costo ni el texto que recibe el modelo.

## Non-goals / out of scope

- Que la IA **apruebe o active lecciones sola** o modifique sus propias instrucciones: no. Siempre una persona.
- **Reentrenar o ajustar un modelo** (fine-tuning): la IA aprende recibiendo lecciones como contexto, no reentrenándose.
- Aprender **de una cuenta para otra** o compartir lecciones entre cuentas: nunca; cada cuenta tiene su memoria.
- Aprender de las **conversaciones completas** sin corrección humana, o de imágenes, audios y documentos: esta entrega solo usa las correcciones sobre respuestas propuestas.
- Medir calidad más allá del texto (tono, datos correctos, promesas): se mide con el acierto que ya existe.
- Etiquetas, embudos e informes por IA, y la interfaz de borrador estilo WhatsApp con Descartar/Editar/Enviar a todo pantalla: entregas aparte (solo se añade el botón «Corregir» al panel que ya existe).
- Cambiar los proveedores o la cadena de modelos: no se toca.

## Users & context

Dueño y administración revisan y aprueban lecciones y ven la mejora. La gerencia ve las lecciones y la mejora. Las personas asesoras, en el chat, usan «Corregir» sobre la propuesta del chat que atienden. Quien solo mira, ve sin cambiar nada.

## What the user can do

- **Dueño y administración** pueden ver las lecciones propuestas, **aprobarlas, editarlas o descartarlas**, y **desactivar** una lección ya aprobada que ya no sirva.
- **Gerencia** puede ver las lecciones y la mejora, sin aprobar ni cambiar.
- **Asesoras y asesores**, en un chat con una respuesta propuesta, pueden pulsar **«Corregir»**, escribir en una frase qué estuvo mal y recibir una propuesta nueva en el mismo cuadro; pueden marcar que esa corrección sea sugerida como lección (la aprobación sigue siendo de dueño o administración).
- Quien solo mira no corrige ni aprueba nada.

## What result they get

- En la pestaña **«Trabajo interno y aprendizaje»** del agente: una tarjeta **«Lecciones»** con tres grupos: *Por aprobar* (cada una con el texto, de qué correcciones salió y los botones Aprobar, Editar, Descartar), *Activas* (con botón Desactivar) y un contador del tope. **Referencia:** la propuesta de la conversación del 2026-12-12 («lecciones que apruebas con un clic») sobre las tarjetas que ya tiene esa pestaña; sin captura aprobada (queda como `review-after`).
- En el panel de la respuesta propuesta del chat, un botón **«Corregir»** junto a los que ya existen; al usarlo la propuesta se reemplaza por una nueva que tiene en cuenta lo que dijo la persona.
- En la tarjeta de entrenamiento, junto al acierto, una línea con la **mejora**: «Antes de las lecciones: X %. Con lecciones: Y %.» (o «todavía no hay datos suficientes»).
- Con las lecciones apagadas o sin ninguna aprobada, la IA responde exactamente como hoy.

## What it must respect

- **Nada de lo aprendido se usa sin aprobación humana.** Una lección *por aprobar* no influye en ninguna respuesta.
- **Aislamiento por cuenta** (regla 7 de la constitución): lecciones, correcciones y mejora son de la cuenta; una cuenta ajena recibe 404.
- **Privacidad:** el texto de una lección se redacta en general («tutea al cliente»), no copia datos personales de un cliente. La IA de trabajo interno recibe solo lo mínimo de la corrección, y la aprobación humana es el filtro final.
- El tope mensual de gasto y el registro de uso que ya existen valen también para proponer lecciones y para «Corregir».
- Los proveedores de cada papel funcionan como hoy (el trabajo interno cae a la cadena de atención si no tiene la suya). La regla de «sin llave propia solo modelos gratuitos» no se toca.
- El modo entrenamiento, el modo activo (`autoReply`) y el registro de sugerencias no cambian; «Corregir» no envía nada al cliente por sí sola.
- Un módulo no toca las tablas de otro (regla 4); lo que cruza módulos va por el bus de eventos que ya existe.

## How it proves it

- Un criterio de aceptación, una prueba automática. Las del backend usan el proveedor simulado y el reloj simulado; las del navegador simulan la IA.
- Pruebas de aislamiento entre cuentas y de permisos (observador, asesor, gerencia, administración) contra la base de pruebas.
- Una prueba que demuestra el efecto: con una lección aprobada, el texto que recibe el modelo de atención la contiene; sin aprobar o desactivada, **no**.
- Prueba en el navegador aislado (puertos aparte) en escritorio y móvil, con capturas de la tarjeta «Lecciones» y del botón «Corregir».
- Lo que no se puede probar sin un modelo real (que las lecciones propuestas sean buenas y que el acierto suba de verdad) se dice **«no probado con un modelo real»**.

## Behaviour

- **Proponer lecciones.** Un trabajo periódico, o a petición de dueño o administración, toma las correcciones recientes de la cuenta (sugerencias editadas con parecido bajo, no usadas y correcciones hechas con «Corregir») y pide a la IA de **trabajo interno** que las resuma en lecciones cortas y generales. Cada lección queda *por aprobar*, con las correcciones de las que salió. Si ya existe una lección igual o muy parecida, no se duplica.
- **Aprobar.** Dueño o administración aprueban (la lección pasa a *activa*), editan el texto antes de aprobar, o descartan (no vuelve a proponerse la misma). Se puede desactivar una activa en cualquier momento.
- **Usar.** Al proponer o responder, la IA de atención recibe como contexto las lecciones *activas* de la cuenta, hasta un tope de cantidad y de tamaño total; si hay más, entran las más recientes aprobadas.
- **Corregir.** La persona escribe qué estuvo mal; la IA genera una propuesta nueva teniendo en cuenta esa frase y la anterior queda como «reemplazada» en el registro. Si la persona marca «sugerir como lección», esa frase pasa a la bandeja *por aprobar*.
- **Mejora.** Se compara el acierto de las sugerencias resueltas **antes de la primera lección activa** con el de las resueltas **después**; solo se muestra cuando hay un mínimo de resueltas en cada lado.
- **Errores.** Si la IA no está disponible o se acabó el tope de gasto, no se proponen lecciones y «Corregir» avisa que no pudo; nada se pierde y el chat sigue como hoy.

## Acceptance criteria

- **AC1.** Given correcciones de una cuenta, When corre la propuesta de lecciones, Then quedan lecciones *por aprobar* de esa cuenta con las correcciones de origen, y no se duplica una lección igual a otra existente o descartada.
- **AC2.** Given una lección *por aprobar*, When la IA de atención responde o propone, Then el contexto que recibe el modelo **no** la contiene.
- **AC3.** Given una lección aprobada, When la IA de atención responde o propone, Then el contexto que recibe el modelo la contiene; y cuando se desactiva, deja de contenerla.
- **AC4.** Given más lecciones activas que el tope, When se arma el contexto, Then entran solo las más recientes y el tamaño total no pasa el límite.
- **AC5.** Given dueño o administración, When aprueban, editan o descartan una lección, Then el estado y el texto cambian y se guarda quién y cuándo; gerencia puede verlas pero recibe 403 al cambiarlas; el observador no ve ni cambia.
- **AC6.** Given una respuesta propuesta pendiente, When una persona asesora usa «Corregir» con una frase, Then se genera una propuesta nueva que reemplaza a la anterior, **no se envía nada al cliente** y el registro conserva la anterior como «reemplazada».
- **AC7.** Given «Corregir» con «sugerir como lección» marcado, When se envía, Then la frase queda como lección *por aprobar*; sin marcar, no.
- **AC8.** Given lecciones y sugerencias resueltas antes y después de la primera lección activa, When se abre la tarjeta de entrenamiento, Then se ve el acierto de cada lado y, si no hay mínimo de datos, se dice «todavía no hay datos suficientes».
- **AC9.** Given otra cuenta, When intenta ver, aprobar o usar lecciones de la primera, Then recibe 404 y sus propias lecciones nunca entran al contexto de la primera.
- **AC10.** Given la IA sin servicio o sin presupuesto, When se pide proponer lecciones o «Corregir», Then no se crea nada, se avisa con un mensaje claro y el chat no cambia.

## Points to clarify

- **suposición tomada** — La IA de **atención** recibe las lecciones como **contexto adicional** en cada llamada (no se reentrena ni se reescriben las instrucciones del agente). *Base:* es lo único que no exige un modelo propio y es reversible al instante. *Riesgo:* con muchas lecciones el contexto crece y cuesta más; por eso el tope.
- **suposición tomada** — Tope inicial: **20 lecciones activas** y **2 000 caracteres** en total. *Base:* suficiente para reglas de estilo y de negocio sin inflar el costo. *Riesgo:* si el negocio necesita más, se sube el tope.
- **suposición tomada** — Correcciones que cuentan para proponer lecciones: sugerencias «editadas» con parecido **menor de 80 %**, «no usadas» y las hechas con «Corregir». *Base:* es el mismo umbral de acierto de [ia-entrenamiento](ia-entrenamiento.md). *Riesgo:* si genera demasiado ruido, se sube el umbral.
- **suposición tomada** — La propuesta de lecciones corre **a petición de dueño o administración** (botón) y además **una vez al día** si hay correcciones nuevas. *Base:* equilibrio entre costo y frescura. *Riesgo:* el costo diario por cuenta; cuenta contra el tope mensual.
- **suposición tomada** — «Mejora» exige **al menos 20 resueltas de cada lado**; antes se dice que faltan datos. *Base:* menos que eso no dice nada. *Riesgo:* en cuentas con poco tráfico tarda en aparecer.
- **suposición tomada** — Solo **dueño y administración** aprueban lecciones; **asesoras** solo corrigen y sugieren. *Base:* una lección cambia cómo habla la IA con todos los clientes; es decisión de quien lleva el negocio.
- **suposición tomada** — La IA de trabajo interno recibe, para proponer, el texto propuesto, el texto final del asesor y la frase de «Corregir», sin nombre, teléfono ni identificadores del cliente. *Base:* la lección es general; no hace falta el dato personal. *Riesgo:* un texto de asesor con un dato personal podría colarse; la persona que aprueba lo ve antes.
- **decisión diferida** — Cuánto tiempo se guardan las lecciones descartadas y las correcciones de origen; se define con la política de datos del producto.
- **decisión diferida** — Lecciones distintas por canal o por asesor y plantillas de lecciones para cuentas nuevas.
- **decisión diferida** — La interfaz de borrador a pantalla completa estilo WhatsApp (Descartar / Corregir / Editar / Enviar), con la referencia del video de TikTok.
- **área no formulable** — Cómo detectar que una lección **contradice** a otra o a las instrucciones del agente: se sabrá cuando haya lecciones reales; por ahora lo ve la persona que aprueba.
- **suposición tomada** — La privacidad de los proveedores gratuitos (los mensajes pueden usarse para mejorar su producto) ya fue decidida por la persona en entregas anteriores; las lecciones se redactan en general precisamente para exponer menos datos.

## Clarifications

- 2026-12-12 · Ritmo → **«Empieza, sigue, no me preguntes tanto»**: las preguntas quedan como **suposiciones tomadas** arriba y como entradas `review-after` en la cola de decisiones; nada espera una respuesta.
- 2026-12-12 · Rama → **nueva**, con base `desarrollo`.
- 2026-12-12 · Alcance → la persona separó dos entregas: la 1 (pestañas, dos papeles, proveedores por papel) ya está fusionada; ésta es la **entrega 2**: «que la IA aprenda de verdad» (memoria de la cuenta, lecciones con un clic, mejora medible, botón «Corregir»).
- Objeción registrada: inyectar lecciones en el contexto puede **empeorar** las respuestas o filtrar datos si una lección es mala; por eso nada se usa sin aprobación humana, hay tope de tamaño y se puede desactivar en un clic.

## Revisions

(sin cambios todavía)
