---
type: spec
title: Spec — Difusiones por WhatsApp (versión 2, envío masivo sencillo)
description: QUÉ y POR QUÉ de las difusiones — elegir plantilla, llenar sus datos, elegir audiencia por filtros o archivo, enviar ahora o programar, y ver el informe. Sin horarios ni restricciones puestas por Redzy.
tags: [sdd, spec, whatsapp, difusiones]
timestamp: 2026-12-05T20:00:00Z
topic: sdd
slug: difusiones
status: draft
branch: docs/difusiones-v2
---

# Spec — Difusiones por WhatsApp (versión 2, envío masivo sencillo)

> Slug: `difusiones` · Status: draft (espera respuestas y aprobación de la persona responsable) · Created: 2026-12-04 · Reescrita: 2026-12-05
> Inherits: [constitution v1.1.0](../constitution.md) · Se apoya en: [plantillas-meta](plantillas-meta.md) y [plantillas-gestion](plantillas-gestion.md) · Requisitos: DIF-1 y DIF-6 (en parte) de `docs/PRD.md`
> Reemplaza a la versión 1 de esta misma spec (aprobada el 2026-12-04). El texto anterior queda en el historial de git; el motivo del cambio está en «Revisions».

## Problem & why

Hoy Redzy solo envía una plantilla de a una persona: el asesor desde un chat, una automatización o un recordatorio. Quien quiere avisar una promoción o una novedad a cien o a mil clientes no tiene cómo hacerlo desde Redzy.

La versión 1 de esta spec intentó resolverlo cuidando además la cuenta del cliente: horario legal, cupo de Meta, tandas medidas, pausas automáticas y bajas por palabra. Resultó demasiado grande: 37 tareas, y tras dos entregas todavía no se podía enviar una sola difusión. La persona responsable decidió el 2026-12-05 empezar por un envío masivo sencillo y completo, y dejar las protecciones para después.

## Cost of not building it

- El negocio no puede escribirle a muchos clientes a la vez desde Redzy. Lo hace con otra herramienta o desde el celular, y esos envíos quedan fuera de Redzy: sin historial, sin respuestas en la bandeja y sin informe.
- Las difusiones son parte de la fase 1 prometida del producto y es la función en la que está el foco ahora.
- Seguir con la versión 1 costaba unas 30 tareas más antes de ver el primer envío.

## The cheapest alternative

Enviar desde el administrador de WhatsApp de Meta. Funciona, pero las respuestas no quedan ligadas al envío, el equipo trabaja en dos sitios y no usa los contactos ni las etiquetas de Redzy. Dentro de Redzy, la alternativa es una automatización lanzada a mano chat por chat: sirve para diez personas, no para mil.

## Goals

- Una persona con permiso envía una plantilla a muchos contactos en pocos pasos: plantilla, datos, audiencia, enviar.
- Cada dato variable de la plantilla (texto, imagen, video o documento) tiene indicado de dónde sale.
- La audiencia se arma con filtros sobre los contactos de Redzy o cargando un archivo de Excel o CSV.
- El envío sale en el momento o en la fecha y hora que la persona elija, cualquiera que sea.
- Después se ve cómo le fue: a cuántos se envió, a cuántos les llegó, cuántos lo abrieron, cuántos fallaron y por qué, y cuántos respondieron.
- Redzy no decide por el cliente cuándo ni a quién enviar. Cada cliente es responsable de sus envíos masivos, y lo confirma antes de enviar.

## Non-goals / out of scope

Redzy **no** hace nada de esto en esta versión, por decisión de la persona responsable:

- Horario legal ni festivos. Se puede enviar y programar a cualquier hora de cualquier día.
- Cupo de Meta, reserva de cupo, envío por tandas medidas, pausa automática por fallos y reintentos automáticos.
- Días de descanso entre difusiones a una misma persona, y exclusión de quien tiene un chat atendido por un asesor.
- Baja automática por palabra («baja», «stop») y su mensaje de confirmación.
- Costo estimado y costo real.

Tampoco entran, y quedan como mejoras posibles:

- Grupos de filtros guardados con nombre.
- Envío de prueba a números del equipo.
- Pausar y reanudar una difusión en curso (sí se puede cancelar).
- Avisos push sobre el estado de una difusión.
- Descargar el informe en un archivo.
- Secuencias de varios mensajes, prueba A/B, ventas atribuidas a la difusión.
- Un archivo distinto por destinatario: la imagen, el video o el documento es el mismo para todos.
- Difusiones por Instagram, Messenger, correo o SMS, y desde la API pública.
- Crear o editar plantillas desde la difusión: eso se hace en Ajustes → Plantillas, como hoy.
- Recuperar o borrar un mensaje ya enviado. WhatsApp no lo permite.

## Users & context

- **Propietario y administrador:** siempre pueden crear y enviar difusiones, y dan o quitan el permiso a otros.
- **Gerente o asesor con permiso:** crea y envía difusiones. El asesor solo alcanza los contactos que ya puede ver.
- **Asesor sin permiso y observador:** no ven la sección. El asesor atiende las respuestas en la bandeja como cualquier chat.
- **Cliente final:** recibe el mensaje en su WhatsApp y puede responder.

Contexto: negocios que venden por WhatsApp. Hoy la cuenta de Meta del proyecto está en modo de pruebas (cinco destinatarios, negocio sin verificar).

## What the user can do

Con permiso de difusiones, un número de WhatsApp conectado y al menos una plantilla aprobada, la persona crea una difusión en cuatro pasos:

1. **Plantilla.** Le pone un nombre a la difusión, elige el número desde el que sale y una plantilla aprobada. Ve el mensaje tal como llegará.
2. **Datos de la plantilla.** Para cada hueco variable indica de dónde sale el dato:
   - un **dato del contacto** (por ejemplo, su nombre), con un texto de reserva para cuando al contacto le falte;
   - una **columna del archivo** cargado (por ejemplo, «saldo» o «fecha de cita»), con texto de reserva para las celdas vacías;
   - un **texto fijo**, igual para todos.
   Si la plantilla lleva imagen, video o documento y no tiene uno fijo, lo sube o lo elige de la biblioteca. Es el mismo para todos.
3. **Audiencia.** Elige a quién, de una de dos formas o sumando ambas, sin repetir personas:
   - **filtros** sobre los contactos de Redzy: etiquetas, etapa del embudo, responsable, número de WhatsApp por el que habló y fecha del último mensaje. Los filtros se cruzan: el contacto debe cumplirlos todos. Mientras filtra ve cuántos contactos van;
   - **archivo** de Excel (.xlsx) o CSV con una columna de teléfono y las demás columnas que quiera. Redzy muestra cuántas filas sirven y cuáles no, con el motivo.
4. **Revisar y enviar.** Ve un resumen: plantilla, a cuántos les llegará y cuántos quedan fuera y por qué. Marca la casilla «Confirmo que tengo permiso de estas personas para escribirles y que soy responsable de este envío». Luego elige **Enviar ahora** o **Programar** con fecha y hora.

Además puede:

- **Guardar como borrador** y seguir después.
- **Editar o cancelar** una difusión programada antes de su hora.
- **Cancelar** una difusión que se está enviando: lo que falta no sale; lo ya enviado no se deshace.
- **Ver la lista** de difusiones con su estado y **abrir el informe** de cada una.

## What result they get

- Una sección «Difusiones» en el menú, visible solo para quien tiene permiso, con la lista y el estado de cada una: borrador, programada, enviando, terminada o cancelada.
- El mensaje llega al WhatsApp de cada destinatario con sus datos ya puestos.
- En Redzy, el mensaje queda en el chat de cada persona con la marca «Difusión: nombre». Recibir la difusión no abre el chat, no lo marca como no leído y no lo asigna a nadie. Cuando el cliente responde, el chat entra a la bandeja como cualquier mensaje nuevo.
- Un **informe** por difusión, que se actualiza solo mientras se envía:
  - **destinatarios:** a cuántas personas iba;
  - **enviados:** los que Meta aceptó;
  - **entregados:** a los que les llegó;
  - **leídos:** los que lo abrieron;
  - **fallidos:** los que no salieron o no llegaron, con el motivo que da Meta;
  - **respondieron:** destinatarios que escribieron después de recibirla;
  - cada número con su porcentaje sobre el total, y cuántos faltan por enviar;
  - una **lista por destinatario** con el estado de cada uno, que se puede filtrar por estado (por ejemplo, ver solo los fallidos).
- Referencia visual: no hay boceto aprobado. Las pantallas siguen el estilo de «Automatizaciones» y de «Plantillas» en Ajustes. La persona responsable confirma las capturas al terminar.

## What it must respect

- **Cada empresa ve solo lo suyo** (regla 7): difusiones, archivos cargados e informes de una cuenta no se ven desde otra.
- **La llave de una persona es su `person_id`, no el teléfono** (regla 8): los números de un archivo pasan por la misma identificación que los demás contactos y no crean duplicados.
- **Solo la API oficial de WhatsApp** (regla 12) y solo plantillas aprobadas por Meta. Valen las reglas de las specs de plantillas: no se envían plantillas de autenticación ni las que Redzy no sabe enviar.
- **Nadie recibe dos veces la misma difusión**, aunque aparezca en los filtros y en el archivo, o el servidor se reinicie a mitad de envío.
- **Los límites son de Meta, no de Redzy.** Si Meta rechaza un mensaje (por cupo diario, por número inexistente o por otra razón), ese destinatario queda como fallido con su motivo. Redzy no lo evita ni lo reintenta solo.
- **El chat, las automatizaciones, los recordatorios y el envío de plantillas desde un chat** siguen funcionando igual, también mientras una difusión se está enviando.
- **Los secretos** no aparecen en pantallas ni registros (regla 10).
- **Queda registrado** quién creó, envió, programó o canceló cada difusión, y quién marcó la casilla de responsabilidad y cuándo.
- **Decisión de la persona responsable (2026-12-05):** Redzy no pone horarios ni restricciones a los envíos masivos. Esto cambia lo que piden DIF-2, DIF-3, DIF-4 y DIF-7 del PRD. Ver la objeción registrada en «Points to clarify».

## How it proves it

- Cada criterio de aceptación tiene su prueba automática: pruebas del servidor para las reglas (audiencia, datos variables, no duplicar, programar, cancelar, contadores, aislamiento por empresa) y pruebas de pantalla para el recorrido de crear, enviar y ver el informe.
- Los envíos se prueban contra un doble de Meta que simula enviado, entregado, leído y fallido. El reloj se controla en las pruebas para comprobar las programadas.
- Prueba real con Meta en el servidor de desarrollo: una difusión a los cinco números de prueba, una vez con una plantilla de texto con datos variables y otra con imagen, una vez por filtros y otra por archivo. Queda anotado quién vio cada resultado.
- Queda un archivo de verificación con fecha en `02-DOCS/wiki/sdd/verifications/`, con la salida de los comandos y las capturas de las pantallas.
- Con el número de prueba de Meta no se puede probar un envío grande de verdad. El comportamiento con cientos de destinatarios se prueba solo contra el doble y así queda escrito en la verificación.

## Behaviour

**Camino principal**
- La persona recorre los cuatro pasos y envía. La difusión pasa a «enviando» y los mensajes salen de corrido, sin pausas puestas por Redzy. Cuando no queda ninguno por enviar, pasa a «terminada».
- Una difusión programada sale sola a su hora. La hora se elige y se muestra en hora de Colombia.
- La audiencia se fija en el momento en que empieza el envío. En una programada, eso es a su hora: quien entró al filtro después de programarla sí la recibe; quien entra después de empezar, no.
- Los estados que informa Meta (entregado, leído, fallido) llegan después del envío, a veces minutos u horas después. El informe los va sumando.

**Quién queda fuera, y se muestra con su motivo en el resumen**
- no tiene teléfono ni identificador de WhatsApp;
- aparece repetido (recibe un solo mensaje);
- está marcado como baja o está bloqueado en Redzy (ver la pregunta abierta 1).

**Archivo**
- Tipos: .xlsx o .csv. La primera fila son los títulos de las columnas. La persona indica cuál columna es el teléfono y, si hay, cuál es el nombre.
- Las celdas se leen como texto, nunca como fórmulas.
- Filas sin teléfono, con teléfono que no es un número válido o repetidas no se cargan; se muestra cuántas y por qué. Las demás sí.
- Un teléfono que ya es contacto de Redzy no se duplica: se usa el contacto que existe.
- Un asesor que carga un archivo con el teléfono de un contacto que existe y que él no puede ver: esa fila se rechaza con un motivo general («no se pudo cargar»), sin decir que el contacto existe.

**Casos límite**
- Audiencia vacía: no deja enviar ni programar y explica por qué.
- Programar en una fecha y hora que ya pasó: no deja y lo dice.
- La plantilla deja de estar aprobada, o el número se desconecta, entre programar y la hora del envío: la difusión no sale. Queda cancelada con el motivo visible en la lista.
- La casilla de responsabilidad sin marcar: los botones de enviar y programar no funcionan.
- Un dato variable sin origen indicado: no deja pasar al paso siguiente.
- Un reinicio del servidor a mitad de envío no repite mensajes ni pierde los pendientes.
- Dos difusiones a la vez: las dos salen; ninguna espera a la otra.

**Errores**
- Un envío que Meta rechaza queda como fallido con un motivo entendible, sin datos internos. No se reintenta solo.
- Sin permiso, la sección no aparece y el servidor rechaza cualquier intento.

## Acceptance criteria

**Permiso y aislamiento**
- M1 — Dado un asesor sin permiso de difusiones, cuando abre Redzy, entonces no ve «Difusiones» y cualquier petición suya a difusiones se rechaza.
- M2 — Dado un propietario, cuando da el permiso a un asesor, entonces ese asesor ve la sección.
- M3 — Dada una difusión de la empresa A, cuando alguien de la empresa B pide verla, enviarla o ver su informe, entonces no la encuentra.
- M4 — Dado un asesor con permiso, cuando arma la audiencia por filtros, entonces solo entran contactos que él puede ver.

**Plantilla y datos**
- M5 — Dada una cuenta con plantillas aprobadas y no aprobadas, cuando se elige plantilla, entonces solo se ofrecen las aprobadas que Redzy sabe enviar.
- M6 — Dada una plantilla con dos huecos, cuando uno queda sin origen, entonces no se puede pasar al paso siguiente.
- M7 — Dado un hueco con origen «nombre del contacto» y reserva «cliente», cuando se envía a Ana y a un contacto sin nombre, entonces Ana recibe «Ana» y el otro recibe «cliente».
- M8 — Dado un hueco con origen la columna «saldo» del archivo, cuando se envía, entonces cada destinatario recibe el valor de su fila, y el de celda vacía recibe el texto de reserva.
- M9 — Dado un hueco con texto fijo, cuando se envía, entonces todos reciben ese texto.
- M10 — Dada una plantilla que pide imagen y no tiene una fija, cuando no se ha puesto imagen, entonces no se puede pasar al paso siguiente; con imagen puesta, todos reciben la misma.
- M11 — Dada una difusión que solo usa filtros, cuando se elige el origen de un hueco, entonces no se ofrece «columna del archivo».

**Audiencia**
- M12 — Dados 10 contactos con la etiqueta «vip», de los cuales 4 están en la etapa «Ganado», cuando se filtra por «vip» y «Ganado», entonces el conteo es 4.
- M13 — Dado un archivo con 3 filas buenas, 1 sin teléfono y 1 repetida, cuando se carga, entonces se aceptan 3 y se muestran 2 rechazadas con su motivo.
- M14 — Dado un archivo con una celda que empieza por «=», cuando se carga, entonces ese valor se trata como texto.
- M15 — Dado un archivo con un teléfono que ya es contacto, cuando se carga, entonces no se crea un contacto repetido.
- M16 — Dada una persona que entra por filtro y también por archivo, cuando se envía, entonces recibe un solo mensaje.
- M17 — Dado un archivo que no es .xlsx ni .csv, o que supera el tamaño o las filas permitidas, cuando se carga, entonces se rechaza con un mensaje claro y no se carga nada.
- M18 — Dado un asesor que carga un archivo con el teléfono de un contacto que no puede ver, cuando se procesa, entonces esa fila sale como «no se pudo cargar», igual que un teléfono inválido.

**Revisar, enviar y programar**
- M19 — Dada una audiencia de 100 con 5 sin teléfono, cuando se abre el resumen, entonces dice 95 destinatarios y 5 fuera, con el motivo.
- M20 — Dada la casilla de responsabilidad sin marcar, cuando se pulsa enviar o programar, entonces no pasa nada y se pide marcarla; al marcarla queda guardado quién y cuándo.
- M21 — Dada una audiencia vacía, cuando se intenta enviar o programar, entonces se rechaza con el motivo.
- M22 — Dada una difusión lista, cuando se pulsa «Enviar ahora» un domingo a las 11 de la noche, entonces sale.
- M23 — Dada una difusión programada para una fecha y hora futuras, cuando llega esa hora, entonces sale sola; antes de esa hora no sale ningún mensaje.
- M24 — Dada una fecha y hora pasadas, cuando se intenta programar, entonces se rechaza.
- M25 — Dada una difusión programada, cuando se cancela antes de su hora, entonces no sale ningún mensaje; cuando se edita, sale con los cambios.
- M26 — Dada una difusión programada cuya plantilla deja de estar aprobada antes de la hora, cuando llega la hora, entonces no sale y queda cancelada con el motivo.
- M27 — Dada una difusión enviándose con 100 pendientes, cuando se cancela, entonces los pendientes no salen y quedan como cancelados; los ya enviados no cambian.

**Envío**
- M28 — Dada una difusión a 300 personas, cuando termina, entonces cada persona tiene exactamente un mensaje y la difusión dice «terminada».
- M29 — Dado un reinicio del servidor a mitad de envío, cuando vuelve, entonces los pendientes salen y nadie recibe dos veces.
- M30 — Dado un mensaje que Meta rechaza, cuando se anota, entonces ese destinatario queda fallido con el motivo de Meta y los demás siguen saliendo.
- M31 — Dada una difusión enviándose, cuando un asesor envía un mensaje desde un chat, entonces ese mensaje sale sin esperar a que la difusión termine.

**Bandeja**
- M32 — Dado un destinatario, cuando recibe la difusión, entonces el mensaje aparece en su chat con la marca «Difusión: nombre», y el chat no cambia de estado, no suma no leídos y no cambia de responsable.
- M33 — Dado un destinatario que nunca había escrito, cuando recibe la difusión, entonces no aparece un chat nuevo en la bandeja; cuando responde, su chat entra a la bandeja con el mensaje de la difusión visible arriba.

**Informe**
- M34 — Dada una difusión a 10 personas donde Meta aceptó 9, entregó 8, 5 lo leyeron, 2 fallaron en total y 3 respondieron, cuando se abre el informe, entonces muestra 10, 9, 8, 5, 2 y 3, cada uno con su porcentaje.
- M35 — Dado el informe, cuando se filtra la lista por «fallidos», entonces salen solo esos, cada uno con su motivo.
- M36 — Dada una difusión enviándose, cuando el informe está abierto, entonces los números cambian sin recargar la página.
- M37 — Dado un asesor con permiso, cuando abre el informe, entonces ve los totales completos y, en la lista, solo los contactos que puede ver.

**No romper**
- M38 — Las pruebas existentes de chat, plantillas, automatizaciones y recordatorios siguen pasando.

## Points to clarify

- **pregunta abierta** — (1) ¿Un contacto que en Redzy está marcado como «baja» o «bloqueado» recibe difusiones? Hoy un bloqueado no recibe nada desde ningún lado de Redzy, y la marca de baja ya existe en la ficha. *Recomendación:* dejarlos fuera y mostrar cuántos son en el resumen. No es una restricción nueva: es respetar una marca que el propio cliente puso.
- **pregunta abierta** — (2) ¿Los números de un archivo que no existen en Redzy se crean como contactos? *Recomendación:* sí, con una etiqueta de esa carga y a nombre de quien subió el archivo. Sin contacto no hay chat donde guardar el mensaje ni dónde recibir la respuesta.
- **pregunta abierta** — (3) ¿Los datos variables pueden salir de columnas del archivo, además del contacto y del texto fijo? *Recomendación:* sí; es lo que hace útil cargar un archivo (saldo, fecha, código). Suma algo de trabajo.
- **pregunta abierta** — (4) ¿El aviso de responsabilidad es una casilla obligatoria en cada envío, con registro de quién la marcó, o solo un texto informativo? *Recomendación:* casilla obligatoria con registro; es la constancia de Redzilla si un cliente hace mal uso.
- **suposición tomada** — Objeción registrada y decisión mantenida: enviar sin horario, sin cupo y sin ritmo. *Base:* decisión de la persona responsable el 2026-12-05; cada cliente responde por sus envíos. *Riesgo:* (a) Meta sí aplica su cupo diario: con un número nuevo (250 personas al día), una difusión a 1 000 deja unos 750 fallidos, que se ven en el informe pero no se reenvían solos; (b) si muchos destinatarios bloquean o denuncian, Meta baja la calidad del número o lo suspende, y ese mismo número es el que atiende el chat; (c) la Ley 2300 de 2023 fija horarios para mensajes comerciales y la Ley 1581 de 2012 pide autorización: la responsabilidad queda en el cliente, y conviene que los términos de uso de Redzy lo digan.
- **suposición tomada** — Filtros de inicio: etiquetas, etapa del embudo, responsable, número por el que habló y fecha del último mensaje. *Base:* son los datos que Redzy ya tiene de cada contacto. *Riesgo:* si falta un filtro, se añade sin cambiar el diseño.
- **suposición tomada** — Topes técnicos del archivo: 5 MB y 5 000 filas. *Base:* protegen el servidor, no son una regla de negocio. *Riesgo:* si se quedan cortos, se suben.
- **suposición tomada** — El permiso de difusiones es persona por persona, el que ya está construido. *Base:* decisión del 2026-12-04, igual que plantillas.
- **suposición tomada** — «Respondieron» cuenta a quien escribe en los 7 días siguientes a recibir la difusión. *Base:* un plazo hace falta para que el número deje de moverse. *Riesgo:* respuestas más tardías no se cuentan.
- **suposición tomada** — Los clics en enlaces de la plantilla no se informan, porque Meta no los entrega. Pulsar un botón de respuesta rápida cuenta como respuesta.
- **suposición tomada** — Las horas se eligen y se muestran en hora de Colombia. *Riesgo:* un cliente en otro país debe hacer la cuenta.
- **suposición tomada** — Quien nunca escribió recibe la difusión en un chat que no aparece en la bandeja hasta que responda. *Base:* evita llenar la bandeja con miles de chats. Se confirma al ver las capturas.
- **decisión diferida** — Todo lo de «Non-goals»: horario, cupo, tandas, pausas, bajas por palabra, costo, grupos guardados, envío de prueba, pausar y reanudar, avisos push y descarga del informe.
- **decisión diferida** — Trámites de Meta de la persona responsable (verificar el negocio, modo real, número propio). No frenan la construcción; sí la prueba con más de cinco números.
- **área no formulable** — Qué hacer con lo ya construido de la versión 1 que esta versión no usa (horario legal, cupo, tandas, costo, festivos, tarifas, ajustes de descanso). Se decide en el plan: quitarlo o dejarlo apagado.

## Clarifications

(Vacío. Se llena con las respuestas de la persona responsable a las preguntas abiertas.)

## Fuentes

Documentación de Meta consultada el 2026-12-04: límites de mensajes (`developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits`). Ley 2300 de 2023 (`funcionpublica.gov.co/eva/gestornormativo/norma.php?i=213990`). Requerimiento de la persona responsable del 2026-12-05, dado en la conversación de trabajo.

## Revisions

- 2026-12-05 — **Versión 2. La persona responsable rechazó seguir con la versión 1** y también el primer recorte propuesto. Motivo, en sus palabras: «el tema de difusiones siento que no tenemos mucho y nos estamos enredando». Nuevo requerimiento: elegir plantilla y llenar sus datos indicando de dónde salen; audiencia por filtros o por archivo de Excel o CSV; enviar ahora o programar para una fecha y hora; sin horarios ni restricciones («cada cliente será responsable de sus masivos»), con una alerta que pida confirmar que tiene permiso de escribirle a esa gente; y un informe con el estado del envío. Se quitan de la spec: horario legal, festivos, cupo y reserva, tandas, pausa automática, reintento del 131049, días de descanso, exclusión de atendidos, bajas por palabra, costo estimado, envío de prueba, grupos guardados, pausar y reanudar, y avisos push. Los criterios D1 a D56 se reemplazan por M1 a M38.
- 2026-12-04 — Versión 1: escrita, revisada en tres rondas y aprobada por la persona responsable. Se construyeron sus entregas 1 y 2 (PR 109 y anteriores). Texto completo en el historial de git de este archivo.
