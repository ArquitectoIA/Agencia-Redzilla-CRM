---
type: spec
title: Spec — Contactos: campos personalizados, importar desde archivo y quién ve cada contacto
description: QUÉ y POR QUÉ de mover la importación de contactos a la sección Contactos, crear campos personalizados que alimentan las plantillas, y fijar quién ve cada contacto según su rol. Cambia la audiencia de difusiones a solo filtros.
tags: [sdd, spec, contactos, difusiones, campos-personalizados]
timestamp: 2026-12-07T15:00:00Z
topic: sdd
slug: contactos-campos-importar
status: approved
branch: feat/contactos-campos-importar
---

# Spec — Contactos: campos personalizados, importar desde archivo y quién ve cada contacto

Es la entrega 7 de difusiones v2. Corrige el rumbo de la entrega 5 (archivo como audiencia) por pedido de la persona responsable el 2026-12-07.

## Problem & why

La entrega 5 puso la subida de Excel o CSV dentro del asistente de difusiones. Al probarla en real, la persona responsable vio tres problemas:

1. **Importar contactos no es parte de enviar.** Quien quiere traer muchos contactos lo busca en Contactos, junto a «Nuevo contacto», no dentro de un envío.
2. **Los datos del archivo se pierden.** Hoy las columnas (saldo, ciudad, fecha de cita) viven solo dentro de esa carga y solo sirven para esa difusión. No quedan en el contacto.
3. **No está claro quién ve cada contacto.** Hoy un asesor no ve los contactos sin asignar en la lista ni en difusiones, pero sí puede abrir su ficha; y un asesor que sube el teléfono de un contacto ajeno recibe «no se pudo cargar», que no explica nada.

## Cost of not building it

- La persona responsable ya dijo que no hará más pruebas reales ni usará difusiones hasta que esto esté «como debe y donde debe». La función construida queda sin uso.
- Cada dato variable de un mensaje obligaría a subir de nuevo un archivo para cada envío.
- Los asesores siguen sin poder escribirles a los contactos que la empresa dejó para todos.

## The cheapest alternative

Dejar todo donde está y solo añadir un botón «Importar» en Contactos que abra la misma carga. Resuelve el punto 1 y nada más: los datos del archivo seguirían sin guardarse en el contacto (punto 2) y la visibilidad seguiría incoherente (punto 3). La persona responsable pidió expresamente los tres.

## Goals

- G1. Importar contactos se hace en Contactos y deja los datos guardados en cada contacto.
- G2. La empresa define sus propios campos de contacto y los usa como datos variables de una plantilla.
- G3. Una sola regla, igual en Contactos y en Difusiones, decide qué contactos puede ver y usar cada persona según su rol.
- G4. La audiencia de una difusión se elige solo con filtros.

## Non-goals / out of scope

- Aplicar la regla de visibilidad en **Bandeja, Embudo, Seguimientos e Informes**. La regla vale para todo el sistema (decisión 2026-12-07), pero esta entrega solo la construye en Contactos y Difusiones; el resto es una entrega posterior obligatoria.
- Campos de tipo lista de opciones, y filtrar la audiencia por el valor de un campo.
- Exportar contactos a un archivo.
- Deshacer una importación.
- Importar por correo electrónico: la columna obligatoria sigue siendo el teléfono.
- Compartir contactos o campos entre empresas. **Nunca se cruzan datos entre empresas.**
- Editar una difusión programada, borradores, y todo lo demás ya decidido en `difusiones.md`.

## Users & context

Los cinco roles de una empresa en Redzy: propietario, administrador, gerente, asesor y observador. «Jefes» en este documento = propietario, administrador y gerente.

Un contacto tiene, como hoy, un **responsable** (la persona a quien está asignado) o ninguno. Un contacto sin responsable se llama aquí **público**.

## What the user can do

**Campos personalizados (módulo nuevo, con su sección y pantallas)**
- Propietario, administrador, gerente y asesor crean campos de la empresa (por ejemplo «Saldo», «Ciudad de entrega»). Al crear uno se indica su **nombre**, el **tipo de dato** que guarda (texto, número, fecha o sí/no) y una **descripción**.
- Solo propietario, administrador y gerente renombran o eliminan un campo.
- Cualquiera menos el observador llena, cambia o borra el valor de un campo en un contacto que puede ver. Ningún campo es obligatorio: un campo puede tener valor en 5 contactos y en ningún otro.
- Todos los usuarios de la empresa ven la lista de campos y sus valores en los contactos que pueden ver.

**Importar contactos (en la sección Contactos)**
- Propietario, administrador, gerente y asesor suben un Excel (.xlsx) o CSV, con los mismos límites de hoy (5 MB, 5 000 filas).
- Eligen la columna del teléfono, la del nombre (opcional) y, para cada otra columna, si se ignora, se guarda en un campo personalizado existente o en uno nuevo que se crea ahí mismo (nombre, tipo y descripción).
- Eligen una etiqueta existente o crean una nueva para poner a todos los contactos de la importación. La etiqueta es opcional.
- Un jefe elige además a quién quedan asignados los contactos nuevos: a nadie (públicos) o a una persona. Los que importa un asesor quedan asignados a él.
- Al terminar ven cuántos se crearon, cuántos se actualizaron y, fila por fila, cuáles no entraron y por qué.

**Crear un contacto a mano**
- «Nuevo contacto» sigue igual, y un jefe puede elegir dejarlo sin asignar (público) o asignarlo a alguien. El de un asesor queda a su nombre.

**Difusiones**
- La audiencia se elige con filtros o «Todos los contactos». Ya no se sube un archivo ahí.
- Cada dato variable de la plantilla sale de: nombre de pila, nombre completo, **un campo personalizado** o un texto fijo. Con campo personalizado, el texto de reserva es obligatorio y se usa con quien no tenga ese campo.

## What result they get

**Quién ve y puede usar cada contacto (en Contactos y en Difusiones):**

| Contacto | Propietario, administrador, gerente | Asesor | Observador |
|---|---|---|---|
| Público (sin responsable) | Sí | Sí | Sí, solo ver |
| Asignado a mí | Sí | Sí | — |
| Asignado a otra persona | Sí | No | No |

- Los filtros de Contactos y de Difusiones trabajan sobre ese mismo conjunto: un jefe filtra sobre todos los contactos de la empresa; un asesor, sobre los públicos más los suyos.
- El observador no importa, no edita y no envía.
- Una difusión de un asesor puede llegar a contactos públicos y a los suyos. (Cambia la decisión anterior «solo sus contactos».)

**Resultado de cada fila al importar:**

| Caso | Qué pasa | Qué ve quien importa |
|---|---|---|
| Teléfono nuevo | Se crea el contacto con nombre, campos y etiqueta | «Creado» |
| Ya existe y lo puedo ver (público, mío, o soy jefe) | No cambia de nombre ni de responsable; se le guardan los campos indicados y la etiqueta | «Actualizado» |
| Ya existe y está asignado a otra persona (soy asesor) | No se toca | «Este contacto ya está registrado y asignado a otra persona» (sin decir a quién) |
| Teléfono vacío | No entra | «Sin teléfono» |
| Teléfono que no se entiende | No entra | «El teléfono no es válido» |
| Repetido dentro del archivo | Vale la primera fila | «Repetido en el archivo» |

Referencia aprobada para pantallas: todavía no hay. Antes de construir cada pantalla (campos personalizados, importar, paso Datos) la persona responsable aprueba un boceto.

## What it must respect

- **Aislamiento entre empresas** (constitución): ninguna consulta, campo, etiqueta o importación cruza empresas.
- Lo ya construido y probado se conserva: el lector de archivos y sus protecciones, las reglas de teléfonos (nunca se inventa un número), los límites de ritmo, la fila de espera 3 en total y 2 por empresa, el vencimiento de cargas sin confirmar a 24 h.
- Importar muchos contactos no dispara una automatización ni un aviso por cada uno (decisión 2026-12-06).
- Una difusión **programada** que ya use un archivo como audiencia o una columna como dato debe seguir saliendo bien o cancelarse con aviso claro; nunca salir mal en silencio.
- Las decisiones de `difusiones.md` que no se nombran aquí siguen vigentes.
- La API pública muestra hoy los campos libres del contacto: no debe romperse para los integradores.
- **Hueco que se cierra aquí:** hoy un asesor puede editar, etiquetar o reasignar un contacto de otro si conoce su identificador. Toda escritura sobre un contacto exige poder verlo; solo un jefe cambia el responsable.

## How it proves it

- Pruebas automáticas del servidor contra la base real para cada fila de las dos tablas de arriba, por rol, y para el aislamiento entre dos empresas.
- Pruebas de pantalla en los cinco anchos para campos personalizados, importar y el asistente de difusiones.
- Verificación escrita en `02-DOCS/wiki/sdd/verifications/` con cada criterio marcado y la **prueba real con Meta** que quedó pendiente de la entrega 6: un envío por filtros con un dato tomado de un campo personalizado, uno programado que dispare el reloj real, y la respuesta que reabre el chat. Queda anotado quién vio cada resultado.
- La suite completa de pantalla en los cinco anchos, sin fallos.

## Behaviour

**Campos personalizados**
- El nombre de un campo es único en la empresa (sin distinguir mayúsculas ni espacios sobrantes), máximo 60 caracteres. La descripción es opcional, máximo 200. Un valor de texto guarda hasta 1 000 caracteres.
- Tipos: texto, número, fecha y sí/no (booleano). El tipo se elige al crear y no se cambia después.
- **Un valor que no cumple el tipo nunca da error: queda vacío (nulo).** Al importar, el contacto entra igual, ese dato no se guarda, y al terminar se avisa cuántos valores de cada campo quedaron vacíos por no tener el tipo («2 valores de “Saldo” quedaron vacíos porque no eran números»). Solo se informa la cantidad por campo; buscar cuáles fueron en su archivo es tarea de quien importó.
- A mano, cada campo se llena con el control de su tipo (caja de número, selector de fecha, interruptor sí/no), así que no se puede escribir un valor inválido.
- Sí/no acepta al importar: sí, si, no, true, false, 1, 0, verdadero, falso, x (sin distinguir mayúsculas). Cualquier otra cosa queda vacía.
- En un mensaje, un número sale como está escrito, una fecha como día/mes/año y un sí/no como «Sí» o «No».
- En la pantalla de importar, para cada columna se muestra la lista de campos ya creados y la opción «Crear campo nuevo».
- La sección «Campos» tiene entrada propia en el menú lateral, en el mismo grupo donde están Difusiones y Bandeja.
- Tope de 50 campos por empresa.
- Eliminar un campo pide confirmación diciendo cuántos contactos lo tienen, y borra ese dato en todos. Si una difusión programada lo usa, no se puede eliminar hasta cancelarla.
- Una difusión programada busca a sus destinatarios a la hora del envío, no al programarla. Por eso una etiqueta, una etapa del embudo o un canal que use el filtro de una difusión programada no se puede eliminar: el sistema lo rechaza y nombra la difusión, que hay que cancelar primero. Quitarle la etiqueta a un contacto suelto sí se permite, y ese contacto deja de recibir. La pantalla de programar lo dice: «Se enviará a quienes cumplan el filtro en el momento del envío».
- Renombrar un campo no pierde los valores ni rompe las difusiones que lo usan.
- Un valor vacío equivale a «no lo tiene».

**Importar**
- Dos pasos, como hoy: leer el archivo (muestra, columnas propuestas) y confirmar. Nada se guarda en los contactos hasta confirmar.
- En un contacto existente, una celda vacía no borra el valor que ya tenía.
- El nombre de un contacto existente no se cambia.
- Un jefe que importa un contacto ya asignado a alguien le actualiza los campos y no le cambia el responsable.
- Repetir la misma importación no duplica contactos ni etiquetas.

**Difusiones**
- Desaparecen del asistente la carga de archivo y la opción «Columna del archivo».
- El valor de un campo personalizado se toma al momento de crear la difusión (ahora o programada), igual que hoy el nombre.

**Sin permiso**
- Un asesor que pide la ficha, o intenta editar, un contacto asignado a otro recibe «no encontrado», igual que si no existiera.

## Acceptance criteria

Campos personalizados
- C1 — Dado un propietario, cuando crea el campo «Saldo», entonces aparece en la lista de campos para todos los usuarios de su empresa y para nadie de otra empresa.
- C2 — Dado un asesor, cuando crea un campo con nombre, tipo y descripción, entonces queda creado; cuando intenta renombrar o eliminar uno, entonces se rechaza y la pantalla no le ofrece esas acciones. Un gerente sí puede las tres. Un observador, ninguna.
- C2b — Dado un campo de cada tipo (texto, número, fecha, sí/no), cuando se llena a mano en un contacto, entonces el control solo deja poner un valor de ese tipo y el valor queda guardado.
- C2c — Dada una importación con la columna «Saldo» dirigida a un campo de número y una celda «abc», entonces no hay error, ese contacto entra con ese campo vacío y el resumen dice que 1 valor de «Saldo» quedó vacío por no ser número.
- C2d — Dado el menú lateral, entonces «Campos» aparece junto a Difusiones para todos los roles; el observador entra y solo puede mirar.
- C3 — Dado el campo «Saldo» ya creado, cuando se crea « saldo », entonces se rechaza por repetido.
- C4 — Dado un contacto visible para un asesor, cuando le pone «Saldo = 100», entonces el valor queda guardado y otro contacto no lo tiene.
- C5 — Dado un campo con valor en 5 contactos, cuando el propietario lo elimina y confirma, entonces la confirmación dijo «5 contactos» y ninguno lo conserva.
- C6 — Dado un campo que usa una difusión programada, cuando se intenta eliminar, entonces se rechaza con un mensaje que nombra la difusión.
- C7 — Dado un observador, cuando abre un contacto público o la sección Campos, entonces ve todo y no puede crear, cambiar ni eliminar nada; el servidor rechaza cualquier intento de escritura suyo.

Quién ve qué
- C8 — Dado un asesor, cuando lista o filtra contactos, entonces recibe los públicos y los asignados a él, y ninguno asignado a otra persona.
- C9 — Dado un propietario, administrador o gerente, cuando lista contactos, entonces recibe todos los de su empresa.
- C10 — Dado un observador, cuando lista contactos, entonces recibe solo los públicos.
- C11 — Dado un asesor, cuando pide o intenta editar, etiquetar o anotar un contacto asignado a otra persona, entonces recibe «no encontrado» y nada cambia.
- C12 — Dado un asesor, cuando intenta cambiar el responsable de cualquier contacto, entonces se rechaza.
- C13 — Dadas dos empresas, cuando cualquier rol de una lista, filtra, importa o difunde, entonces nunca aparece ni se toca un contacto, campo o etiqueta de la otra.

Importar
- C14 — Dado un jefe que importa 5 teléfonos nuevos sin asignar, entonces se crean 5 contactos públicos que un asesor ve en su lista.
- C15 — Dado un jefe que importa asignando a una persona, entonces los nuevos quedan a su nombre y otro asesor no los ve.
- C16 — Dado un asesor que importa, entonces los nuevos quedan asignados a él y los jefes los ven.
- C17 — Dado un asesor que importa el teléfono de un contacto asignado a otra persona, entonces esa fila sale «ya está registrado y asignado a otra persona», no se nombra a quién y el contacto no cambia.
- C18 — Dado un contacto público existente y una importación con la columna «Saldo» dirigida al campo «Saldo», entonces el contacto queda con ese saldo, el mismo nombre y sigue público.
- C19 — Dada una celda vacía para un contacto que ya tenía ese campo, entonces conserva su valor.
- C20 — Dada una importación con una etiqueta nueva escrita por quien importa, entonces la etiqueta existe y la tienen todos los creados y actualizados.
- C21 — Dado un asesor que importa, cuando manda una columna a un campo nuevo indicando nombre, tipo y descripción, entonces el campo se crea y los contactos reciben el valor.
- C22 — Dada la misma importación confirmada dos veces, entonces no hay contactos ni etiquetas duplicados.
- C23 — Dado un observador, entonces la sección Contactos no le ofrece «Importar» ni «Nuevo contacto», y el servidor rechaza el intento.
- C24 — Dado un archivo con teléfono vacío, inválido y repetido, entonces cada fila sale con su motivo propio.

Difusiones
- C25 — Dado el asistente de difusiones, entonces el paso de audiencia no ofrece subir un archivo y el servidor rechaza crear una difusión nueva con archivo como audiencia.
- C26 — Dada una plantilla con un dato variable ligado al campo «Saldo» y reserva «tu saldo», entonces quien tiene saldo 100 recibe «100» y quien no lo tiene recibe «tu saldo».
- C27 — Dado un asesor con filtro por etiqueta, entonces la cuenta previa y los destinatarios incluyen contactos públicos y suyos con esa etiqueta, y ninguno de otra persona.
- C28 — Dado un jefe con el mismo filtro, entonces incluye a todos los de la empresa con esa etiqueta.
- C29 — Dada una difusión programada antes de este cambio con archivo como audiencia, entonces a su hora sale con los datos que tenía o queda cancelada con un motivo visible; nunca sale con datos vacíos.
- C31 — Dada una etiqueta que usa el filtro de una difusión programada, cuando se intenta eliminar, entonces se rechaza con un mensaje que nombra la difusión y la etiqueta sigue en sus contactos; tras cancelar la difusión, se puede eliminar.
- C32 — Dada una etapa del embudo o un canal que usa el filtro de una difusión programada, cuando se intenta eliminar, entonces se rechaza igual que en C31.
- C33 — Dada la pantalla de programar una difusión por filtros, entonces muestra el texto «Se enviará a quienes cumplan el filtro en el momento del envío».
- C34 — Dado un campo de tipo número y un valor escrito como texto, entonces se lee con formato colombiano: el punto separa miles y la coma decimales (`1.234` → 1234; `1.234.567` → 1234567; `1.234,50` → 1234,5; `12,5` → 12,5); un único punto que no va seguido de exactamente tres cifras se toma como decimal (`1.5` → 1,5); lo que no encaja (`1.2.3,4`, `1,234,567`) queda vacío.
- C35 — Dada una sugerencia de fusión entre dos contactos con distinto responsable (por ejemplo uno público y uno propio), cuando un asesor intenta aceptarla, entonces se rechaza y ninguno de los dos cambia; un jefe sí puede. Con el mismo responsable en ambos (los dos suyos o los dos públicos), el asesor puede aceptarla.
- C30 — Las pruebas existentes de chat, plantillas, automatizaciones, recordatorios y difusiones siguen pasando.

## Points to clarify

- **suposición tomada** — Un contacto asignado a mí que vuelvo a importar se actualiza igual que uno público.
- **decisión diferida** — Llevar la regla de visibilidad a Bandeja, Embudo, Seguimientos e Informes, y recortar ahí también al observador. Decidido que debe hacerse; va en una entrega posterior.
- **decisión diferida** — Campos de lista de opciones y filtrar la audiencia por el valor de un campo.
- **área no formulable** — Qué pasa con el responsable del contacto cuando se reasigna su chat (hoy cada reasignación de chat cambia el responsable del contacto, y con eso quién lo ve). Se aclara al llevar la regla a la Bandeja.

## Field notes

- 2026-12-07 — Pedido de la persona responsable tras el primer envío real: «no debe ir el tema o función de importar contactos [en difusiones], esa debe ir en la sección de contactos». Objeción planteada y superada: se pierde el dato por persona desde el archivo; respuesta: irá en campos personalizados.
- 2026-12-07 — Confirmado: «siempre usuarios de la misma empresa, los datos no deben cruzarse entre empresas». Campos personalizados como módulo con su sección y pantallas.
- 2026-12-07 — Se revierte a propósito M18 («no se pudo cargar» para no revelar): ahora se dice que el contacto ya está registrado y asignado a otra persona.
- Estado de partida (código en `bd67c15`): no existe modelo de campos; `Person.customFields` es un JSON libre sin pantalla; el asesor no ve contactos sin responsable en lista ni audiencia; el observador ve todo.
- 2026-12-07 — Respuestas de la persona responsable: (1) la regla de visibilidad vale para todo el sistema, pero esta entrega toca solo Contactos, Difusiones y plantillas; lo demás se escala después y debe hacerse; (2) observador: por ahora solo en Contactos; (3) todos crean campos, eliminan solo propietario, administrador o gerente; (4) un jefe elige si un contacto nuevo queda público o asignado; (5) importar no exige permiso especial; (6) un campo se crea con nombre, tipo de dato y descripción.
- 2026-12-07 — Más precisiones: tipos texto, número, fecha y booleano; el observador solo observa; un valor que no cumple el tipo queda nulo, sin error, y solo se informa cuántos; la sección de campos va en el menú lateral junto a Difusiones y Bandeja; en importar se ve la lista de campos creados y la opción de crear uno nuevo.
- 2026-12-07 — Spec aprobada por la persona responsable («se puede proceder»). No hay ninguna difusión programada con archivo, así que la opción de archivo se retira sin migrar nada.
- 2026-12-07 — La persona responsable preguntó qué pasa si se borra la etiqueta de una difusión programada. Hoy la difusión se quedaría sin destinatarios. Eligió «bloquear el borrado» frente a «congelar la lista» (C31–C33); el archivo no vuelve a Difusiones.
- 2026-12-07 — La persona responsable decidió: los números se leen con formato colombiano (C34) y un asesor solo fusiona contactos con el mismo responsable (C35). Ambas salieron de la revisión independiente de T1 y T2.
