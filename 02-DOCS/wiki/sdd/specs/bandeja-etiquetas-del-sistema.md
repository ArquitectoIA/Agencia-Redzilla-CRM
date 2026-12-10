---
type: spec
title: Spec — Etiquetas del sistema en la Bandeja
description: QUÉ y POR QUÉ de un grupo de etiquetas «del sistema» (en español, puestas por la IA), con su propia sección en la columna de filtros, filtro de varias a la vez y un lugar para cambiarles nombre y color.
tags: [sdd, spec]
timestamp: 2026-12-10T12:00:00Z
topic: sdd
slug: bandeja-etiquetas-del-sistema
status: clarified
branch: feat/bandeja-etiquetas-del-sistema
---

# Spec — Etiquetas del sistema en la Bandeja

## Problem & why
Hoy todas las etiquetas son iguales: las crea el equipo a mano, y la IA solo puede usar las que alguien ya creó. La persona responsable quiere un grupo de etiquetas **del sistema**, con nombres en español que la IA irá poniendo sola a los chats (por ejemplo, que un cliente quiere comprar o está reclamando), y poder **filtrar la bandeja por ellas** desde la columna de la izquierda, dejando claro que no son etiquetas normales.

## Cost of not building it
Cada equipo tendría que inventar y crear a mano las etiquetas que la IA va a usar, con nombres distintos en cada cuenta. Sin una sección propia, no se distingue lo que puso el sistema de lo que puso una persona, y no hay manera de filtrar rápido «los que quieren comprar» o «los reclamos».

## The cheapest alternative
Crear esas cinco etiquetas como etiquetas normales y pedirle al equipo que las use. Funciona con lo que ya hay, pero no queda claro cuáles son del sistema, cualquiera puede borrarlas (y se pierde lo que la IA marcó) y no tienen sección propia en la columna.

## Goals
- Existe un primer grupo de cinco etiquetas del sistema, en español, creadas solas en cada cuenta.
- La columna de filtros tiene una sección propia, «Etiquetas del sistema», que se distingue a simple vista de las etiquetas normales.
- Se pueden elegir varias a la vez; salen los chats que tengan **cualquiera** de las marcadas (igual que las normales).
- Hay un lugar para cambiarles nombre y color, sin poder borrarlas.
- El equipo puede ponerlas y quitarlas a mano en un chat, además de la IA.

## Non-goals / out of scope
- Que la IA decida **cuándo** poner cada etiqueta (reglas o instrucciones nuevas para el agente): se hace aparte. Esta entrega no cambia las instrucciones del agente.
- Contadores nuevos: las del sistema muestran cuántos chats tienen igual que las normales, porque reutilizan el mismo dato (no es trabajo nuevo).
- Crear etiquetas del sistema nuevas desde la pantalla (las cinco vienen de fábrica).
- Que una etiqueta pueda estar en las dos secciones a la vez.

## Users & context
Gerente y asesores que trabajan la Bandeja. El gerente cambia nombres y colores; todos filtran y las ponen o quitan a mano.

## What the user can do
- Ver en la columna izquierda la sección «Etiquetas del sistema» y marcar una o varias para filtrar la bandeja.
- En un chat, ponerle o quitarle una etiqueta del sistema, igual que una normal.
- En «Administrar etiquetas», cambiar el nombre y el color de una del sistema y restaurar el nombre de fábrica. Quien puede administrar etiquetas hoy, puede esto.

## What result they get
Una sección con un título claro y un distintivo (icono de «sistema/IA»), con las cinco etiquetas y su color, debajo de Reparto y arriba de Etiquetas. Al marcar varias, la lista se reduce a los chats que tengan alguna. Referencia: la columna actual de filtros (captura aprobada por la persona) con la sección nueva añadida; se aprueba una captura antes de cerrar.

Cinco etiquetas de fábrica: **Quiere comprar** (verde), **Pide precio** (ámbar), **Tiene una duda** (azul), **Reclamo o queja** (rojo), **Urgente** (naranja).

## What it must respect
- El filtro actual por etiquetas (varias a la vez, «cualquiera», dirección `etiqueta=` con ids separadas por coma, máximo 20, vistas guardadas) sigue funcionando igual.
- «Favoritos» y las etiquetas normales no cambian; el desplegable «Etiquetas» sigue mostrando solo las normales.
- El nombre de una etiqueta no puede repetirse dentro de la cuenta (regla actual).
- Lo que la IA ya marcó con etiquetas del catálogo no se pierde.
- Columna fija desde 1280 px y desplegable por debajo; menú oscuro en iconos en la Bandeja.

## How it proves it
Pruebas de servidor (que las cinco existan en cada cuenta nueva y en las existentes, que no se puedan borrar, que renombrar respete el nombre único y que se pueda restaurar) y pruebas de pantalla en 1366, 1024 y celular 360 (sección visible y distinta, marcar varias, filtrar, quitar el filtro, ponerla y quitarla en un chat, editar nombre y color). Captura revisada por la persona. Por llevar un cambio de base de datos, pasa por el panel de revisión de nivel 2 y por aprobación humana.

## Behaviour
Una etiqueta del sistema es una etiqueta de la cuenta marcada como «del sistema», con una clave interna estable que permite restaurar su nombre de fábrica. Se crea sola en cada cuenta (nueva y existente). No se puede borrar. El resto del comportamiento (ponerla a un chat, filtrar con varias) es el de las etiquetas normales.

## Acceptance criteria
- Given una cuenta (nueva o ya existente), When se abre la Bandeja a 1366 px, Then la columna izquierda muestra «Etiquetas del sistema» con las cinco, cada una con su color, separada de «Etiquetas».
- Given dos etiquetas del sistema marcadas, When se aplica el filtro, Then salen los chats que tengan al menos una y la dirección guarda las dos.
- Given una del sistema y una normal marcadas a la vez, When se aplica, Then salen los chats con cualquiera de las dos.
- Given una etiqueta del sistema, When se intenta borrar, Then no se puede y el sistema lo dice con un mensaje claro.
- Given «Administrar etiquetas», When se cambia nombre o color de una del sistema, Then se ve el cambio en la columna y en los chats; con «Restaurar» vuelve el nombre de fábrica.
- Given un nombre ya usado por otra etiqueta, When se renombra una del sistema a ese nombre, Then se rechaza.
- Given un chat, When se le pone o quita una del sistema a mano, Then queda guardado y el filtro lo respeta.
- Given un menú de «Etiquetas» (desplegable), When se abre, Then no lista las del sistema.

## Points to clarify
- **suposición tomada** — la IA ya puede ponerlas sola porque lee el catálogo de etiquetas de la cuenta; no se cambia su instrucción en este ciclo. *Base:* el agente recibe hoy los nombres del catálogo. *Riesgo:* empezaría a usarlas antes de lo previsto; se confirma con la persona.
- **suposición tomada** — «Quien puede administrar etiquetas hoy» es quien puede editar las del sistema. *Base:* es la regla que ya existe. *Riesgo:* si se quiere solo al gerente, cambia el criterio.
- **suposición tomada** — se llaman las cinco como arriba, con esos colores. *Base:* elección de la persona de un grupo corto; nombres propuestos por el asistente. *Riesgo:* nombres a ajustar (se pueden cambiar desde la pantalla).
- **decisión diferida** — reglas para que la IA decida cuándo ponerlas.
- **área no formulable** — más etiquetas del sistema (por canal, por etapa) cuando se vea qué usa la IA.
