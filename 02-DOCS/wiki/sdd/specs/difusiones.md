---
type: spec
title: Spec — Difusiones por WhatsApp (primera versión)
description: QUÉ y POR QUÉ de las difusiones — un mismo mensaje con plantilla a muchos contactos, con público, exclusiones, bajas, horario legal, envío por tandas e informe.
tags: [sdd, spec, whatsapp, difusiones]
timestamp: 2026-12-04T22:00:00Z
topic: sdd
slug: difusiones
status: clarified
branch: feat/difusiones-cimientos
---

# Spec — Difusiones por WhatsApp (primera versión)

> Slug: `difusiones` · Status: clarified (aprobada por la persona responsable el 2026-12-04) · Created: 2026-12-04
> Inherits: [constitution v1.1.0](../constitution.md) · Se apoya en: [plantillas-meta](plantillas-meta.md) y [plantillas-gestion](plantillas-gestion.md) · Requisitos: DIF-1 a DIF-7 y CRM-10 de `docs/PRD.md`

## Problem & why

Hoy Redzy solo envía una plantilla de a una persona: el asesor desde un chat, una automatización cuando pasa algo, o un recordatorio en una fecha. Quien quiere avisar una promoción o una novedad a cien o a mil clientes no tiene cómo hacerlo desde Redzy. Tampoco existe una forma de que el cliente diga «no me escriban más» y el sistema lo respete solo.

## Cost of not building it

- El negocio no puede reactivar clientes fuera de la ventana de 24 horas más que uno por uno (casos CU-11 y CU-40 del PRD).
- Quien necesita difundir lo hace con otra herramienta o desde el celular. Esos envíos quedan fuera de Redzy: sin historial, sin respuestas en la bandeja y sin control de bajas ni de horario.
- Enviar a muchos sin control de ritmo, de bajas y de horario expone al negocio a multas (Ley 2300 de 2023 y Ley 1581 de 2012) y a que Meta baje la calidad del número o lo suspenda.
- Las difusiones son parte de la fase 1 prometida del producto.

## The cheapest alternative

Usar lo que ya existe: una automatización que se lanza a mano en cada conversación, o un recordatorio por chat. Sirve para diez personas, no para mil. No tiene ritmo, ni exclusiones, ni informe, y solo admite plantillas con un dato variable como mucho. La otra opción barata es enviar desde el administrador de WhatsApp de Meta: funciona, pero las respuestas no quedan ligadas a la difusión, no se respetan las bajas de Redzy y el equipo trabaja en dos sitios.

## Goals

- Una persona con permiso envía un mismo mensaje con plantilla a un grupo de contactos, ahora o en una fecha y hora.
- Nadie que pidió baja o está bloqueado recibe una difusión. Pedir baja es tan fácil como responder «baja» o «stop».
- Ningún mensaje de difusión sale fuera del horario legal de Colombia. La única excepción es el envío de prueba a números del propio equipo.
- El envío respeta el cupo y el ritmo de Meta, y se detiene solo si algo va mal.
- Quien envía sabe antes cuántas personas lo recibirán, cuántas quedan fuera y por qué, y cuánto costará aproximadamente.
- Después ve cuántos se enviaron, se entregaron, se leyeron, fallaron y respondieron.
- Las respuestas llegan a la bandeja como cualquier chat, y se ve de qué difusión vienen.

## Non-goals / out of scope

- Secuencias automáticas (varios mensajes con días de diferencia). La persona responsable eligió empezar por la difusión a muchos.
- Prueba A/B (parte de DIF-5).
- Costo real cobrado por Meta (parte de DIF-5). Esta versión solo da el costo estimado.
- Ventas atribuidas a la difusión (parte de DIF-6). Depende de la atribución, que aún no existe.
- El canal especial de Meta para promociones (DIF-8). Todo sale por el mismo canal oficial que ya usa Redzy.
- Segmentar por origen, anuncio, tienda, compras o puntaje (parte de DIF-1). Esos datos aún no existen en Redzy.
- Difusiones por Instagram, Messenger, correo o SMS.
- Crear o lanzar difusiones desde la API pública.
- Un archivo distinto por destinatario. La imagen, el video o el documento es el mismo para todos.
- Descargar el informe en un archivo.
- Pantallas para mantener la tabla de tarifas de Meta y el calendario de festivos. En esta versión los carga el equipo de Redzilla sin pantalla.
- Capturar la autorización de datos al primer contacto (requisito aparte del PRD).
- Cambios en automatizaciones y recordatorios. Siguen funcionando como hoy.
- Recuperar o borrar un mensaje ya enviado. WhatsApp no lo permite.

## Users & context

- **Propietario y administrador:** siempre pueden crear y enviar difusiones, y dan o quitan el permiso a otros.
- **Gerente o asesor con permiso:** crea y envía difusiones. El asesor solo puede dirigirlas a los contactos que ya puede ver.
- **Asesor sin permiso y observador:** no ven ni envían difusiones. El asesor atiende las respuestas en la bandeja como cualquier chat.
- **Cliente final:** recibe el mensaje en su WhatsApp, puede responder y puede pedir baja.

Contexto: negocios en Colombia que venden por WhatsApp. Hoy la cuenta de Meta del proyecto está en modo de pruebas (número de prueba, cinco destinatarios, negocio sin verificar).

## What the user can do

Con permiso de difusiones, y con un número de WhatsApp conectado y al menos una plantilla aprobada, la persona puede:

1. **Elegir el público** de tres formas. Los filtros se cruzan entre sí (el contacto debe cumplirlos todos). Las fuentes distintas se suman (filtros, más un grupo guardado, más un archivo), sin repetir personas:
   - con filtros sobre los contactos de Redzy: etiquetas, etapa del embudo, responsable, número de WhatsApp por el que habló y fecha del último mensaje (antes de una fecha, después de una fecha o entre dos fechas);
   - con un **grupo guardado**: los mismos filtros, con un nombre, para volver a usarlos. El grupo se recalcula cada vez que se usa;
   - con un **archivo de Excel (.xlsx) o CSV** de hasta 5 MB y 5 000 filas, con teléfonos (y nombre, si lo trae). Las celdas se toman siempre como texto, nunca como fórmulas. Cada cuenta puede hacer hasta 10 cargas al día. Los números nuevos se crean como contactos de Redzy con una etiqueta de esa carga y a nombre de quien los subió; los que ya existen no se duplican y reciben también la etiqueta de la carga. Para cargar hay que marcar la casilla «tengo autorización de estas personas para escribirles»; queda guardado quién la marcó y cuándo.
2. **Elegir la plantilla** aprobada y el número desde el que sale.
3. **Rellenar los datos variables**: cada hueco se llena con un dato del contacto (por ejemplo, su nombre) o con un texto fijo igual para todos. Para cada dato del contacto se escribe un texto de reserva, que se usa cuando al contacto le falta ese dato.
4. **Poner el archivo**, si la plantilla lleva imagen, video o documento y no tiene uno fijo. Se elige una vez y vale para toda la difusión.
5. **Ver el resumen antes de enviar**: cuántos lo recibirán, cuántos quedan fuera y por qué motivo, el costo estimado, la categoría que Meta le dio a la plantilla y cuántos días tomará según el cupo.
6. **Enviar una prueba** a números del propio equipo y verla en el celular: hasta 5 números por prueba y 20 pruebas al día por cuenta. La prueba sale a cualquier hora y gasta cupo de Meta. No se puede enviar a un número que sea de un contacto de baja o bloqueado. Queda registrado quién la envió y a qué número.
7. **Enviar ahora o programar** para un día y hora dentro del horario legal.
8. **Pausar, reanudar o cancelar** una difusión en curso. Cancelar detiene lo que falta; lo ya enviado no se deshace.
9. **Ver el informe** de cada difusión y la lista de difusiones con su estado.

Además, cualquier persona con acceso a un contacto puede marcarlo o desmarcarlo como «baja» en su ficha, como hoy. Quitar una baja se hace contacto por contacto, nunca en grupo, y queda registrado quién lo hizo y cuándo.

El propietario y el administrador fijan los ajustes de difusiones de la cuenta: los días de descanso entre difusiones a una misma persona y si se excluye a quien tiene una conversación atendida por un asesor.

Un asesor con permiso puede subir un archivo y usar los grupos guardados de la cuenta; al aplicarlos solo entran los contactos que él puede ver. Si su archivo trae el teléfono de un contacto que existe y él no puede ver, esa fila se rechaza con un motivo general («no se pudo cargar»), sin decir que el contacto existe.

## What result they get

- Una sección «Difusiones» en el menú, visible solo para quien tiene permiso, con la lista de difusiones y su estado: borrador, programada, enviando, en pausa, terminada o cancelada.
- Un resumen previo con números exactos: destinatarios, excluidos por cada motivo, costo estimado y días que tomará.
- En cada chat, el mensaje de la difusión aparece como un mensaje enviado, con una marca «Difusión: nombre». El chat no se abre, no se marca como no leído y no se asigna a nadie por el solo hecho de recibir la difusión.
- Cuando el cliente responde, el chat entra a la bandeja como cualquier mensaje nuevo, lo atiende el agente de IA o un asesor según las reglas de siempre, y se ve de qué difusión viene.
- Un informe por difusión, con estos contadores y la lista de destinatarios con el estado de cada uno:
  - **destinatarios:** personas a las que se intentó enviar;
  - **enviados:** mensajes que Meta aceptó;
  - **entregados** y **leídos:** según lo informa Meta;
  - **fallidos:** los que Meta rechazó al enviar o informó después como no entregados, con su motivo;
  - **respuestas:** destinatarios que escribieron en los 7 días siguientes a recibirla;
  - **bajas:** destinatarios que pidieron baja en esos mismos 7 días.
  Un mensaje de baja cuenta como baja, no como respuesta. Los totales los ve cualquiera con permiso; en la lista por destinatario cada quien ve solo los contactos que puede ver.
- Los avisos de una difusión (pausa automática por cualquier motivo, terminada) llegan a quien la creó como notificación dentro de Redzy.
- Referencia visual: no hay boceto aprobado todavía. Las pantallas siguen el estilo de «Automatizaciones» y de «Plantillas» en Ajustes. La persona responsable confirma las capturas al terminar (queda en la cola de decisiones como revisión posterior).

## What it must respect

- **Cada empresa ve solo lo suyo** (regla 7): difusiones, grupos guardados, cargas de Excel e informes de una cuenta no se ven desde otra.
- **La llave de una persona es su `person_id`, no el teléfono** (regla 8): los contactos cargados por Excel pasan por la misma identificación que los demás y no crean duplicados.
- **Solo la API oficial de WhatsApp** (regla 12) y solo plantillas aprobadas por Meta.
- **Bloqueados:** un contacto bloqueado no recibe nada, como hoy.
- **Bajas por empresa:** una baja pedida por mensaje vale solo en la empresa dueña del número que recibió ese mensaje.
- **Plantillas:** valen las mismas reglas de las specs de plantillas. No se envían plantillas de autenticación, con enlace variable ni las que Redzy no sabe enviar. A diferencia de las automatizaciones, una difusión sí admite varios datos variables y plantillas que piden archivo.
- **Horario legal** (DIF-3, Ley 2300 de 2023), para toda difusión, sea promoción o aviso de utilidad: lunes a viernes de 7:00 a. m. a 7:00 p. m., sábados de 8:00 a. m. a 3:00 p. m., nunca domingos ni festivos de Colombia. La hora de apertura está dentro; la de cierre, fuera: el último mensaje sale a las 6:59 p. m. (2:59 p. m. el sábado).
- **Límites de Meta** (DIF-4 y DIF-7): el cupo de personas distintas es del negocio completo, lo comparten todos sus números y se cuenta sobre las últimas 24 horas corridas. Las plantillas que salen del chat, de automatizaciones y de recordatorios gastan ese mismo cupo, así que las difusiones dejan libre una reserva del 10 % del cupo diario para ellas. Si Meta rechaza un envío porque esa persona ya recibió demasiadas promociones (código 131049), no se reintenta antes de 24 horas; el reintento respeta el horario legal y el cupo como cualquier otro envío.
- **Automatizaciones, recordatorios y el envío de plantillas desde el chat** siguen funcionando igual.
- **Los secretos** no aparecen en pantallas ni registros (regla 10).
- **Decisión de la persona responsable (2026-12-04):** recibe una difusión todo contacto con WhatsApp que no haya pedido baja ni esté bloqueado, incluidos los cargados por Excel. Ver la objeción registrada en «Points to clarify».

## How it proves it

- Cada criterio de aceptación tiene su prueba automática: pruebas del servidor para las reglas (exclusiones, horario, cupo, bajas, no duplicar, aislamiento por empresa) y pruebas de pantalla para el recorrido de crear, revisar, enviar y ver el informe.
- Los envíos se prueban contra un doble de Meta que simula entregado, leído, fallido y el código 131049. El reloj se controla en las pruebas para comprobar horario, festivos y la espera de 24 horas.
- Prueba real con Meta en el servidor de desarrollo: una difusión a los cinco números de prueba permitidos, con texto, con imagen y con una baja pedida por respuesta. Queda anotado quién vio cada resultado.
- Queda un archivo de verificación con fecha en `02-DOCS/wiki/sdd/verifications/` con la salida de los comandos y las capturas.
- Con el número de prueba de Meta (cinco destinatarios) no se pueden probar de verdad el cupo, las tandas ni las pausas: D25 a D29, D45, D46, D51 y D55 se prueban solo contra el doble de Meta. El doble se arma con respuestas reales de Meta guardadas como muestras. En el archivo de verificación esos criterios figuran como «probado con doble, no probado en real».

## Behaviour

**Camino principal**
- La persona crea la difusión, elige público, plantilla, datos y archivo. Redzy calcula el resumen. La persona envía una prueba, y luego envía o programa.
- Redzy envía por tandas. Empieza con una tanda de prueba de 50 mensajes y sigue con tandas de 200. Cada tanda se mide cuando todos sus mensajes tienen resultado, o a los 15 minutos de enviada. Si los fallos de una tanda no pasan el 10 %, sigue con la siguiente sin pedir nada más. Un rechazo por el límite de promociones por persona (131049) no cuenta como fallo para esa medida.
- La difusión sigue «enviando» mientras queden mensajes pendientes o reintentos por hacer; después pasa a «terminada» y su creador recibe el aviso.
- El público se fija al momento de empezar el envío: quien entra al grupo después no la recibe. En una difusión programada, el resumen se recalcula al empezar y el informe muestra los números finales.
- Una difusión programada empieza sola a su hora.
- Las exclusiones se revisan otra vez justo antes de cada mensaje: si alguien pidió baja mientras la difusión estaba en curso, ya no la recibe.

**Quién queda fuera, y se muestra con su motivo**
- pidió baja; está bloqueado; no tiene en Redzy ni teléfono ni identificador de WhatsApp (un teléfono válido basta para enviar); aparece repetido;
- un número que resulta no existir en WhatsApp no se puede saber antes: sale como fallido en el informe;
- tiene una conversación abierta que un asesor está atendiendo (la cuenta puede apagar esta exclusión);
- recibió otra difusión hace poco (7 días de inicio; cada cuenta lo cambia).

**Bajas**
- «Baja» y «stop» como mensaje completo marcan la baja siempre, en cualquier chat. «Parar», «cancelar» y «no más» solo cuentan si la persona recibió una difusión en los últimos 7 días; así un «cancelar» en una venta normal no la da de baja.
- Al marcarse la baja, el cliente recibe una confirmación corta y deja de recibir difusiones. Esa confirmación es la única respuesta a ese mensaje: el agente de IA no contesta además.
- Las bajas valen para toda difusión, sea promoción o aviso de utilidad.
- La baja se ve en su ficha con fecha. Una persona del equipo puede quitarla si el cliente lo pide, una por una y con registro.
- Una palabra de baja dentro de una frase más larga («no me den de baja el pedido») no cuenta.
- Al elegir una plantilla de promoción cuyo texto no dice cómo pedir la baja, Redzy lo avisa. No impide enviar.

**Horario y cupo**
- No se puede programar fuera del horario legal. Si una difusión en curso llega a la hora de cierre, se detiene y sigue sola en el siguiente horario permitido.
- Si el público supera el cupo diario de Meta, la difusión se reparte en varios días. El resumen lo dice antes de enviar.
- Dos difusiones a la vez comparten el mismo cupo; no lo superan entre las dos.

**Pausa automática**
- Redzy pausa la difusión y avisa a quien la creó cuando: los fallos de una tanda pasan el 10 % (la tanda de prueba es de 50 mensajes), Meta pausa o desactiva la plantilla, o el número se desconecta. La persona decide si reanuda o cancela.

**Casos límite**
- Público vacío tras las exclusiones: no deja enviar y explica por qué.
- La plantilla deja de estar aprobada entre programar y enviar: la difusión no sale, queda en pausa con el motivo.
- La misma persona aparece dos veces (en el Excel o por dos filtros): recibe un solo mensaje.
- Un reinicio del servidor a mitad de envío no repite mensajes ni pierde los pendientes. Si el reinicio cae justo después de que Meta aceptó un mensaje y antes de que Redzy lo anotara, ese destinatario queda «sin confirmar» y no se le reenvía.
- Al reanudar una difusión pausada por fallos, la medida empieza de nuevo con la tanda siguiente.
- Excel con filas malas: se cargan las buenas y se muestra cuántas se rechazaron y por qué (sin teléfono, teléfono inválido, repetida).

**Errores**
- Un envío que Meta rechaza queda como fallido con un motivo entendible, sin datos internos. Solo se reintenta el caso del límite de promociones por persona, y después de 24 horas, una sola vez.
- Sin permiso, la sección no aparece y el servidor rechaza cualquier intento.

## Acceptance criteria

**Permiso y aislamiento**
- D1 — Dado un asesor sin permiso de difusiones, cuando intenta ver, crear o enviar una, entonces se rechaza y la sección no aparece en su menú.
- D2 — Dado un propietario o administrador, cuando da el permiso a una persona en Equipo, entonces esa persona ve la sección y puede enviar.
- D3 — Dada una difusión, un grupo guardado o una carga de la cuenta A, cuando alguien de la cuenta B intenta leerlos o usarlos, entonces se rechaza.
- D4 — Dado un asesor con permiso, cuando arma un público, entonces solo entran contactos que él puede ver.

**Público**
- D5 — Dados filtros por etiqueta, etapa, responsable, número y fecha del último mensaje (antes de, después de o entre fechas), cuando se aplican, entonces el conteo coincide con los contactos que cumplen todos; un contacto cuyo último mensaje es del día límite entra.
- D6 — Dado un grupo guardado, cuando se usa días después, entonces incluye a quienes cumplen hoy los filtros.
- D7 — Dado un archivo con 3 filas buenas, 1 sin teléfono y 1 repetida, cuando se carga, entonces entran 3 contactos con la etiqueta de la carga y a nombre de quien la subió, se informan 2 rechazadas con su motivo y no se crea ningún duplicado de un contacto existente.
- D8 — Dado un archivo que supera las 5 000 filas o los 5 MB, que no es .xlsx ni .csv, o que es la carga número 11 del día en la cuenta, cuando se carga, entonces se rechaza entero con un mensaje claro.
- D49 — Dado un archivo con una celda de nombre que empieza por «=», cuando se carga y se muestra, entonces se ve como texto y nunca se calcula.
- D50 — Dado un asesor que carga un archivo con el teléfono de un contacto existente que él no puede ver, cuando termina la carga, entonces esa fila figura como rechazada con el motivo general «no se pudo cargar» y el contacto no cambia.
- D38 — Dado un archivo listo para cargar, cuando no se marca la casilla de autorización, entonces no se carga; cuando se marca, queda guardado quién la marcó y la fecha.
- D39 — Dado un público hecho con un filtro de etiqueta más un archivo, donde una persona está en los dos, cuando se cuenta, entonces el total es la suma de ambos sin repetir a esa persona.
- D40 — Dado un asesor con permiso que usa un grupo guardado por otra persona, cuando lo aplica, entonces solo entran los contactos que él puede ver; los que sube por archivo quedan a su nombre.

**Exclusiones y bajas**
- D9 — Dado un público con una persona de baja, una bloqueada, una sin teléfono ni identificador de WhatsApp y una con conversación abierta atendida por un asesor, cuando se ve el resumen, entonces las cuatro aparecen como excluidas, cada una con su motivo, y ninguna recibe el mensaje.
- D10 — Dada una cuenta con 7 días de descanso y una persona que recibió otra difusión hace 6 días (y otra que la recibió hace 8), cuando entra en un público nuevo, entonces la primera queda excluida con ese motivo y la segunda no.
- D11 — Dado un cliente que escribe exactamente «baja» o «STOP» en cualquier chat, cuando llega el mensaje, entonces queda marcado como baja con fecha solo en la empresa dueña del número que recibió el mensaje, recibe una confirmación y el agente de IA no responde a ese mensaje.
- D41 — Dado un cliente que escribe «cancelar» como mensaje completo, cuando recibió una difusión hace 3 días, entonces queda de baja; cuando no recibió ninguna en los últimos 7 días, entonces no.
- D42 — Dado un propietario o administrador, cuando cambia los días de descanso o apaga la exclusión de conversación atendida, entonces las difusiones siguientes usan el ajuste nuevo; un asesor con permiso no puede cambiarlo.
- D12 — Dado un cliente que escribe «no me den de baja el pedido», cuando llega el mensaje, entonces no queda marcado como baja.
- D13 — Dada una difusión en curso, cuando un destinatario pendiente pide baja, entonces no recibe el mensaje.
- D14 — Dada una persona de baja, cuando un miembro del equipo le quita la baja en su ficha, entonces vuelve a poder recibir difusiones y queda registrado quién la quitó y cuándo; no existe forma de quitar bajas a varios contactos a la vez.

**Plantilla, datos y archivo**
- D15 — Dada una plantilla con dos datos variables, uno ligado al nombre del contacto con texto de reserva «cliente» y otro con texto fijo, cuando se envía a un contacto sin nombre, entonces recibe «cliente» en el primero y el texto fijo en el segundo.
- D16 — Dada una plantilla que pide archivo y no tiene uno fijo, cuando no se ha elegido archivo, entonces no deja enviar ni programar; cuando se elige, todos los destinatarios reciben ese mismo archivo.
- D17 — Dada una plantilla no aprobada, de autenticación o que Redzy no sabe enviar, cuando se busca al crear la difusión, entonces no se puede elegir.
- D18 — Dada una plantilla de promoción sin instrucción de baja en su texto, cuando se elige, entonces se muestra un aviso y se puede continuar.

**Resumen, prueba y programación**
- D19 — Dado un público de 100 con 12 excluidos, cuando se ve el resumen, entonces muestra 88 destinatarios, los 12 por motivo, el costo estimado de 88 mensajes de la categoría actual de la plantilla y los días que tomará.
- D20 — Dado un país de destino sin tarifa cargada, cuando se ve el resumen, entonces el costo dice «sin tarifa» para esos destinatarios en vez de un número.
- D21 — Dada una difusión en borrador, cuando se envía una prueba a un número propio, entonces ese número recibe el mensaje aunque sea fuera del horario legal, la prueba no cuenta en el informe y queda registrado quién la envió y a qué número.
- D56 — Dada una prueba, cuando se dirige a 6 números, a un número de un contacto de baja o bloqueado, o es la prueba número 21 del día en la cuenta, entonces se rechaza con un mensaje claro.
- D43 — Dada una difusión programada para una hora permitida, cuando llega esa hora, entonces empieza sola, con el público recalculado en ese momento.
- D44 — Dada una difusión con plantilla de utilidad, cuando se programa fuera del horario legal o incluye a una persona de baja, entonces se rechaza el horario y esa persona queda excluida, igual que en una promoción.
- D22 — Dado un intento de programar para un domingo, un festivo, un sábado a las 3:00 p. m. o a las 7:59 a. m., o un martes a las 7:00 p. m. o a las 6:59 a. m., cuando se guarda, entonces se rechaza y se propone el siguiente horario permitido; un martes a las 7:00 a. m. o a las 6:59 p. m., y un sábado a las 8:00 a. m. o a las 2:59 p. m., se aceptan.
- D23 — Dado un público vacío tras las exclusiones, cuando se intenta enviar, entonces no deja y explica el motivo.

**Envío**
- D24 — Dada una difusión en curso un día hábil a las 7:00 p. m. (o un sábado a las 3:00 p. m.), cuando llega la hora de cierre, entonces deja de enviar y continúa sola a la hora de apertura del siguiente día permitido (un viernes continúa el sábado a las 8:00 a. m.; un sábado, el lunes a las 7:00 a. m., o el martes si el lunes es festivo).
- D25 — Dado un cupo diario de 250 y un público de 600, cuando se envía, entonces salen 225 en las primeras 24 horas (el cupo menos la reserva del 10 %), otros 225 en las 24 horas siguientes y los 150 restantes después, siempre dentro del horario legal.
- D45 — Dado un cupo de 250 y una difusión que ya envió sus 225 en las últimas 24 horas y tiene pendientes, cuando un asesor envía una plantilla desde un chat, entonces ese envío sale y la difusión no usa ninguno de los 25 de la reserva.
- D26 — Dadas dos difusiones a la vez, cuando ambas envían, entonces entre las dos no superan el cupo diario menos la reserva.
- D27 — Dada una tanda de prueba de 50 mensajes con 6 fallidos, cuando termina la tanda, entonces la difusión queda en pausa y quien la creó recibe una notificación dentro de Redzy; con 5 fallidos, sigue sola.
- D28 — Dado un envío rechazado por el límite de promociones por persona (131049), cuando falla, entonces no se reintenta antes de 24 horas, se reintenta una sola vez, dentro del horario legal y del cupo, y la difusión sigue «enviando» hasta ese reintento.
- D51 — Dada una difusión que pasó la tanda de prueba, cuando en una tanda posterior de 200 mensajes fallan 21, entonces queda en pausa y avisa; con 20, sigue. Los rechazos 131049 no cuentan como fallos en esa cuenta.
- D29 — Dada una plantilla que Meta pausa a mitad de difusión, cuando Redzy lo detecta, entonces la difusión queda en pausa con ese motivo y quien la creó recibe una notificación.
- D46 — Dado un número de WhatsApp que se desconecta a mitad de difusión, cuando Redzy lo detecta, entonces la difusión queda en pausa con ese motivo, no marca los pendientes como fallidos y quien la creó recibe una notificación.
- D30 — Dado un reinicio del servidor a mitad de envío, cuando vuelve, entonces ningún destinatario recibe el mensaje dos veces y los pendientes se envían.
- D55 — Dado un reinicio justo después de que Meta acepta un mensaje y antes de que Redzy lo anote, cuando el servidor vuelve, entonces ese destinatario queda «sin confirmar» y no se le envía de nuevo.
- D31 — Dada una difusión en curso, cuando se pausa, se reanuda o se cancela, entonces deja de enviar, sigue donde iba, o marca los pendientes como cancelados, según el caso.
- D32 — Dada una persona que aparece dos veces en el público, cuando se envía, entonces recibe un solo mensaje.
- D52 — Dada una difusión que ya empezó a enviar, cuando un contacto nuevo pasa a cumplir los filtros, entonces no la recibe.
- D53 — Dada una difusión programada cuya plantilla deja de estar aprobada antes de la hora, cuando llega la hora, entonces no se envía ningún mensaje, queda en pausa con ese motivo y quien la creó recibe una notificación.
- D54 — Dada una difusión, cuando se guarda sin enviar, se programa, empieza, se pausa, acaba o se cancela, entonces la lista la muestra como borrador, programada, enviando, en pausa, terminada o cancelada, y al terminar quien la creó recibe una notificación.

**Bandeja e informe**
- D33 — Dado un contacto que recibe una difusión, cuando se mira la bandeja, entonces su chat no cambió de estado, no cuenta como no leído y no cambió de responsable; dentro del chat se ve el mensaje con la marca de la difusión.
- D34 — Dado un cliente que responde a una difusión, cuando llega su mensaje, entonces entra a la bandeja con las reglas normales de atención y se ve de qué difusión viene.
- D35 — Dada una difusión con 10 destinatarios donde Meta rechaza 1 al enviar, informa 1 como no entregado, 8 entregados y 5 leídos, y en los 7 días siguientes 3 responden y otro distinto pide baja, cuando se abre el informe, entonces muestra 10 destinatarios, 9 enviados, 8 entregados, 5 leídos, 2 fallidos con motivo, 3 respuestas y 1 baja, y la lista por destinatario coincide.
- D48 — Dado un asesor con permiso que abre el informe de una difusión con contactos que no puede ver, cuando mira la lista por destinatario, entonces solo aparecen los contactos que él puede ver; los totales sí incluyen a todos.
- D47 — Dado un destinatario que escribe 8 días después de recibir la difusión, cuando se abre el informe, entonces no cuenta como respuesta.
- D36 — Dada cualquier difusión, cuando se crea, se envía, se pausa o se cancela, entonces queda registrado quién lo hizo y cuándo.

**No romper lo que hay**
- D37 — Dadas las automatizaciones, los recordatorios y el envío de plantillas desde el chat, cuando se entrega este cambio, entonces sus pruebas actuales siguen pasando.

## Points to clarify

- **suposición tomada** — Objeción registrada y decisión mantenida: enviar a «todos salvo bajas», incluidos números cargados por Excel que nunca escribieron, es la opción de más riesgo. *Base:* decisión de la persona responsable el 2026-12-04. *Riesgo:* la Ley 1581 de 2012 pide autorización de la persona para tratar sus datos, y Meta baja la calidad del número cuando muchos destinatarios bloquean o denuncian. Conviene que un abogado lo confirme antes de usarlo con clientes reales.
- **suposición tomada** — La tabla de tarifas de Meta para el costo estimado la carga el equipo de Redzilla, una vez para todas las empresas y sin pantalla en esta versión. *Base:* las tarifas son de Meta, iguales para todos. *Riesgo:* si no se actualiza, el estimado queda viejo.
- **suposición tomada** — Las difusiones dejan libre el 10 % del cupo diario para las plantillas del chat, automatizaciones y recordatorios. *Base:* todos gastan el mismo cupo de Meta. *Riesgo:* con un cupo de 250, si el equipo envía más de 25 plantillas a personas nuevas en un día, las siguientes fallan hasta el día siguiente.
- **suposición tomada** — «Respuesta» y «baja tras la difusión» cuentan durante 7 días desde que la persona la recibió. *Base:* es el plazo de ejemplo del PRD para la atribución. *Riesgo:* respuestas tardías no se cuentan.
- **suposición tomada** — «Parar», «cancelar» y «no más» solo marcan baja dentro de los 7 días siguientes a una difusión; «baja» y «stop», siempre. *Base:* evitar bajas por error en una venta normal. *Riesgo:* una baja escrita con esas palabras más tarde no se detecta sola.
- **suposición tomada** — La prueba sale a cualquier hora, con tope de 5 números por prueba y 20 pruebas al día, nunca a contactos de baja o bloqueados, y con registro. *Base:* es un envío al propio equipo; los topes evitan usarla como difusión encubierta. *Riesgo:* un número de cliente que no está de baja aún puede recibir una prueba fuera de horario; queda registrado quién la envió.
- **suposición tomada** — Tandas de 200 mensajes después de la de prueba; cada tanda se mide al tener todos los resultados o a los 15 minutos; el 131049 no cuenta como fallo. *Base:* ese rechazo es un límite de Meta por persona, no una señal de mala lista. *Riesgo:* si los resultados de Meta tardan más de 15 minutos, una tanda mala puede pasar sin pausar.
- **suposición tomada** — Archivo de hasta 5 MB, solo .xlsx o .csv, y 10 cargas al día por cuenta. *Base:* suficiente para 5 000 filas. *Riesgo:* si se queda corto, se ajusta sin cambiar el diseño.
- **suposición tomada** — Un mensaje aceptado por Meta que Redzy no alcanzó a anotar queda «sin confirmar» y no se reenvía. *Base:* es peor enviar dos veces que dejar uno en duda. *Riesgo:* algún destinatario en duda puede no haberlo recibido.
- **suposición tomada** — El permiso es persona por persona, como el de plantillas. *Base:* decisión del 2026-12-04 para plantillas. *Riesgo:* ninguno relevante.
- **suposición tomada** — Tope de 5 000 filas por archivo y tanda de prueba de 50 mensajes. *Base:* tamaño razonable para un primer uso. *Riesgo:* si se quedan cortos, se ajustan sin cambiar el diseño.
- **suposición tomada** — Las palabras de baja de inicio son «baja», «stop», «parar», «cancelar» y «no más», sin importar mayúsculas ni tildes, y solo si son el mensaje completo. *Base:* CRM-10. *Riesgo:* alguna baja escrita de otra forma no se detecta; el asesor la marca a mano.
- **suposición tomada** — El horario legal se mide con la hora de Colombia para todos los destinatarios. *Base:* los negocios y sus clientes están en Colombia. *Riesgo:* un destinatario en otro país recibe en su hora local distinta.
- **suposición tomada** — Los festivos de Colombia se cargan como un calendario que carga el equipo de Redzilla, sin pantalla en esta versión. *Base:* cambian cada año. *Riesgo:* si no se actualiza, un festivo nuevo no se bloquea.
- **suposición tomada** — El cupo diario se lee de Meta; si Meta no lo informa, Redzy usa 250, el cupo más bajo. *Base:* documentación de Meta (el cupo es por negocio, compartido entre números). *Riesgo:* envíos más lentos de lo necesario hasta que se lea el cupo real.
- **suposición tomada** — La categoría de la plantilla es la que Meta informa en ese momento; Meta puede cambiarla sola (pasó de Utilidad a Promoción en la prueba del 2026-12-04). *Riesgo:* el costo estimado cambia si Meta la recategoriza después.
- **decisión diferida** — Secuencias, prueba A/B, costo real, ventas atribuidas, canal de promociones de Meta, segmentos por anuncio o compras y descarga del informe.
- **decisión diferida** — Trámites de Meta que le tocan a la persona responsable antes de usar difusiones con clientes reales: verificar el negocio, pasar la aplicación a modo real y conectar un número propio. No frenan la construcción; sí frenan el uso real y la prueba con más de cinco números.
- **área no formulable** — Cómo debe usar el agente de IA el contexto de la difusión al responder (hoy ve el mensaje en el historial del chat). Se afina cuando haya respuestas reales.

## Clarifications

- 2026-12-04 — ¿Casilla de autorización obligatoria al subir un Excel? → Sí, guardada con nombre y fecha (D38). Por qué: deja constancia de quién respondió por la lista.
- 2026-12-04 — ¿Días de descanso entre difusiones a una misma persona? → 7 de inicio; cada cuenta lo cambia (D10, D42). Por qué: cuida la calidad del número. Queda por confirmar con el abogado el tope de contactos de la Ley 2300.
- 2026-12-04 — ¿Horario legal y bajas también para avisos de utilidad? → Sí, para toda difusión (D44). Por qué: es lo más seguro y Meta puede cambiar la categoría de una plantilla sin avisar.
- 2026-12-04 — ¿Con cuántos fallos se pausa sola? → Más del 10 % de una tanda (D27).
- Suposiciones: se mantienen todas las de «Points to clarify»; la persona responsable las aprobó junto con la spec. Decisiones diferidas y el área del agente de IA: sin cambios.

## Fuentes

Consultadas el 2026-12-04. Documentación de Meta: límites de mensajes (`developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits`), límite de promociones por persona y código 131049 (`…/templates/marketing-templates/per-user-limits`) y canal de promociones (`…/marketing-messages/overview`). Ley 2300 de 2023 (`funcionpublica.gov.co/eva/gestornormativo/norma.php?i=213990`). El horario exacto de lunes a viernes sale del PRD (DIF-3) y debe releerse en el texto de la ley durante el plan.

## Revisions

- 2026-12-04 — Mejoras del panel de tres lentes (corrección, seguridad, pruebas), incorporadas con el visto bueno de la persona responsable («Sí, incorpóralas»): límites y registro del envío de prueba, quitar bajas una por una y con registro, informe según lo que cada quien puede ver, reglas del archivo, bordes del horario, tandas y cupo precisos, y criterios D48 a D56.

- 2026-12-04 — Aprobada por la persona responsable («Sí, apruebo») con los cuatro valores recomendados.

- 2026-12-04 — Lectura independiente: 10 observaciones, todas incorporadas (hora de apertura del sábado, cómo se combinan las fuentes del público, reserva de cupo, definición de cada contador, alcance de las palabras de baja, criterios D38 a D47). Cuatro valores quedan escritos con la recomendación y esperan la confirmación de la persona responsable.

- 2026-12-04 — Primera versión. Respuestas de la persona responsable: empezar por la difusión a muchos; público con filtros, grupos guardados y carga de Excel; reciben todos salvo bajas y bloqueados; primera versión con lo esencial.
