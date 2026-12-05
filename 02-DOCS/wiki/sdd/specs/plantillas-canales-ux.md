---
type: spec
title: Spec — Plantillas y canales más fáciles de usar
description: QUÉ y POR QUÉ de ordenar las pantallas de plantillas (Bandeja y Ajustes) y de canales, sin cambiar lo que hacen.
tags: [sdd, spec, ux, plantillas, canales, bandeja]
timestamp: 2026-12-04T21:00:00Z
topic: sdd
slug: plantillas-canales-ux
status: clarified
branch: feat/ux-plantillas-ajustes
---

# Spec — Plantillas y canales más fáciles de usar

> Slug: `plantillas-canales-ux` · Status: clarified (aprobada por la persona responsable el 2026-12-04, con el plan) · Created: 2026-12-04
> Inherits: [constitution](../constitution.md) · Continúa: [plantillas-meta](plantillas-meta.md), [plantillas-gestion](plantillas-gestion.md)

## Problem & why
Las plantillas y los canales funcionan, pero cuestan de usar. En la Bandeja, elegir una plantilla es una lista sin buscador con nombres técnicos (`seguimiento_general`, `en_US`, `Dato {{1}}`); el botón de enviar se apaga sin decir qué falta; el aviso de las 24 h no explica nada. En Ajustes, Canales junta lista, formulario y plantillas en una pantalla, con textos en inglés y sin avisos de carga, vacío ni error.

## Cost of not building it
Con cuentas reales (decenas de plantillas) el asesor pierde tiempo buscando y se equivoca de plantilla; quien administra no entiende qué pide cada campo ni por qué un canal no funciona.

## The cheapest alternative
Cambiar solo los textos. Quita el inglés, pero no resuelve buscar, saber qué falta ni el móvil.

## Goals
- Encontrar y enviar una plantilla es rápido y se entiende sin saber de Meta.
- Canales y plantillas en Ajustes se leen con claridad y avisan de lo que pasa.

## Non-goals / out of scope
- Pestaña propia de Plantillas en Ajustes (decidido: se queda dentro de Canales).
- Aspecto tipo WhatsApp de la vista previa; plantillas recientes o favoritas; panel lateral en móvil.
- Borrar un canal; cualquier cambio del servidor o de la API.
- Rediseño general de la Bandeja (`bandeja-arm`).
- Cambiar qué plantillas se ofrecen o qué datos son obligatorios.

## Users & context
Asesores, que envían plantillas desde un chat, muchas veces en el celular. Propietario o administrador, que conecta canales y gestiona plantillas en Ajustes.

## What the user can do
- **Bandeja (entrega 1).** Buscar una plantilla por nombre o por su texto y filtrarla por tipo; ver su nombre en palabras normales; saber qué dato falta para enviar; ver los datos sin llenar resaltados en la vista previa; leer por qué la ventana de 24 h está cerrada y qué hacer.
- **Canales (entrega 2).** Volver a la misma pestaña al recargar; conectar un canal desde una ventana con sus campos explicados; cambiarle el nombre; confirmar antes de desactivarlo.
- **Plantillas en Ajustes (entrega 3).** Buscar y filtrar por estado; crear o editar viendo la vista previa al lado; ver cada error junto a su campo; ser avisado antes de perder cambios.

## What result they get
- Referencia aprobada: el plan del 2026-12-04, que la persona responsable aprobó, y las capturas de cada pantalla (escritorio y 360 px) que se adjuntan a cada PR para su visto bueno.
- Mismas funciones que hoy: lo que se envía al servidor no cambia.

## What it must respect
- Constitución 3 (español), 4 (una función no toca las entrañas de otra), 13 (contraste, táctil, móvil) y 14 (respuesta en menos de 400 ms).
- Los criterios A y B ya aprobados de `plantillas-meta` y `plantillas-gestion` siguen cumpliéndose.
- Solo cambia la pantalla: ni servidor ni contrato de la API.
- El estilo visual y los componentes actuales se conservan (`components/ui`); no se añaden librerías.
- Presupuesto de revisión: unas 400 líneas y 12 archivos por PR; tres PR con base `desarrollo`.

## How it proves it
- Pruebas de navegador con Playwright, escritas antes del cambio, en los cinco anchos (1440, 1366, 1024, 390 y 360): un caso por criterio.
- `pnpm lint`, `pnpm build` y `pnpm test:e2e` limpios en `frontend/`.
- Capturas de cada pantalla en escritorio y a 360 px, en la PR.
- La evidencia queda en `02-DOCS/wiki/sdd/progress/plantillas-canales-ux.md`.

## Behaviour
- **Buscar plantilla.** Sin distinguir mayúsculas ni tildes; cada palabra escrita debe estar en el nombre (el normal o el de Meta) o en el texto. Lo buscado se conserva al volver de llenar los datos.
- **Filtro por tipo.** Solo aparece si hay plantillas de promoción y de otro tipo.
- **Nombre legible.** Sale del nombre de Meta: guiones bajos como espacios y mayúscula inicial. El de Meta sigue visible en pequeño.
- **Datos.** Siguen siendo todos obligatorios y el primero del cuerpo sigue viniendo con el nombre del contacto. Cambia solo cómo se llaman («Dato 1»).
- **Qué falta.** Lista los datos vacíos y, si la plantilla lo pide, el archivo. Desaparece cuando todo está completo.
- **Envío.** Mientras se envía no se puede cambiar de plantilla. Si falla, el motivo queda en la ventana (además del aviso emergente que ya existía) y nada de lo escrito se pierde.
- **Ventana de 24 h.** El aviso aparece cuando el servidor dice que está cerrada o cuando la hora de cierre se cumple con el chat abierto. La nota interna sigue disponible.
- **Enlace a Ajustes.** `/ajustes?tab=canales` abre la pestaña Canales; un valor desconocido abre la primera.
- **Pestaña de Ajustes.** Al cambiar de pestaña la dirección se actualiza sin recargar la página.
- **Conectar un canal.** Los avisos de cada campo salen después del primer intento. Un número de prueba solo pide el nombre; el chat web, tipo y nombre. Lo que se escribió en campos que ya no aplican no se envía. Al cerrar la ventana no se conserva nada, tampoco el token.
- **Estado del canal.** «Conectado», «Desconectado» o «Con error»; los números del simulador llevan además «De prueba».
- **Activar y desactivar.** Desactivar pide confirmación; activar va directo. Si falla, se dice y la ventana de confirmación sigue abierta. Quien no es propietario ni administrador ve el interruptor apagado y no ve los botones de conectar ni de editar.
- **Cambiar el nombre.** En cualquier canal. La cuenta de mensajes y el token solo se editan en números reales de WhatsApp.
- **Lista de plantillas.** El buscador y el filtro por estado (Todas, Aprobadas, En revisión, Rechazadas) se combinan; el contador dice cuántas se ven. Con un filtro puesto siempre hay un botón «Quitar filtros». Las pausadas o desactivadas se ven en «Todas».
- **Fila.** Nombre en palabras normales, dos etiquetas (estado y categoría) y una línea con el nombre de Meta, el idioma y, si lleva archivo, cómo se envía. El motivo de un rechazo sigue a la vista. La explicación del archivo, lo que Redzy aún no maneja y los números que la usan se leen al abrir la fila.
- **Formulario.** Lo que se envía al servidor no cambia. La vista previa usa el mismo componente que la Bandeja. Los avisos por campo salen después del primer intento; el resumen «Qué falta» se conserva.
- **Cambios sin guardar.** Hay cambios cuando lo escrito difiere de lo que había al abrir o se eligió un archivo. Mientras se guarda no se puede cerrar.

## Acceptance criteria

### Entrega 1 — Bandeja
- **C1** El selector tiene un buscador con el foco puesto al abrir; filtra por nombre legible, nombre técnico y texto del mensaje.
- **C2** Si hay plantillas de utilidad y de promoción, un filtro deja ver solo unas u otras.
- **C3** Si nada coincide, se dice con qué texto no hubo resultados y hay un botón para limpiar la búsqueda.
- **C4** Cada fila muestra el nombre en palabras normales («Seguimiento general»), el nombre técnico en pequeño, el idioma por su nombre y la categoría.
- **C5** Los datos se llaman «Dato 1», «Encabezado · dato 1»; en la vista previa, el que falta se ve resaltado con ese mismo nombre.
- **C6** Con el botón de enviar apagado, un texto dice qué falta («Falta: Dato 2»).
- **C7** Al elegir una plantilla el foco va al primer dato vacío; al volver, al buscador.
- **C8** Al enviar bien aparece «Plantilla enviada»; si falla, el motivo queda dentro de la ventana y lo escrito se conserva.
- **C9** A 360 px el botón «Enviar plantilla» está siempre a la vista, sin desplazamiento horizontal.
- **C10** Si la lista no carga, hay un botón «Reintentar»; si no hay plantillas, propietario y administrador ven un enlace a Ajustes → Canales.
- **C11** Con la ventana cerrada, el aviso explica por qué, qué se puede hacer y cuándo vuelve a abrirse.
- **C12** Cuando el plazo de 24 h se cumple con el chat abierto, el aviso aparece sin recargar.
- **C13** En el chat, la plantilla enviada muestra su nombre en palabras normales.

### Entrega 2 — Canales
- **C20** La pestaña de Ajustes queda en la dirección (`/ajustes?tab=canales`) y sobrevive a recargar.
- **C21** «Conectar un canal» se abre en una ventana; valida el nombre (mínimo 2 letras) y los campos obligatorios, y muestra en ella el error del servidor.
- **C22** La lista de canales tiene estado de carga, de vacío (con acción) y de error (con reintentar).
- **C23** Un canal con error se muestra «Con error», no «Desconectado».
- **C24** Desactivar un canal pide confirmación y avisa al terminar.
- **C25** Se puede cambiar el nombre de un canal.
- **C26** No quedan textos en inglés ni rutas técnicas a la vista (pasan a «Datos técnicos», plegado).
- **C27** Automatizaciones enlaza a Ajustes → Canales.

### Entrega 3 — Plantillas en Ajustes
- **C30** La lista tiene buscador y filtro por estado, con contador.
- **C31** Cada fila muestra como mucho dos etiquetas; el resto va en la zona desplegada.
- **C32** Carga, error (con reintentar) y resultado de actualizar (que se puede cerrar) tienen su aviso.
- **C33** El formulario muestra la vista previa al lado en escritorio y a un toque en móvil, con el mismo componente que la Bandeja.
- **C34** Cada error aparece junto a su campo y el foco va al primero; el resumen «Qué falta» se conserva.
- **C35** Cerrar con cambios sin guardar pide confirmación.

## Points to clarify
Ninguno abierto. Decidido el 2026-12-04: rediseño ordenado, Plantillas dentro de Canales, rama nueva por entrega.

## Revisions
- 2026-12-04 — creada y aprobada con el plan.
- 2026-12-04 — entrega 3: se detalla el comportamiento de Plantillas en Ajustes.
- 2026-12-04 — entrega 2: se detalla el comportamiento de Canales; C25 vale para cualquier canal (antes los números de prueba y el chat web no se podían editar).
