# PRD · Etapa 01 · Plan Básico de Redzy

Actualizado el 14 de diciembre de 2026. Versión visual, con las propuestas de pantalla: [etapa-01/prd.html](etapa-01/prd.html). Reparto del trabajo: [Tareas](etapa-01-tareas.md).

> Este archivo se genera desde `etapa-01/datos.mjs`. Para cambiarlo, editar ese archivo y correr `node 02-DOCS/wiki/producto/etapa-01/generar.mjs`.

El Básico cuesta 80.000 pesos al mes, se prueba gratis 5 días y se cobra solo cada mes con Bold. Incluye un número de WhatsApp y a Redzy trabajando desde el primer día: la IA atiende, Redzy hace las tareas y la persona aprueba.

## 1. El plan

| Límite | Plan Básico | Estado |
| --- | --- | --- |
| Números de WhatsApp | 1 | Definido |
| Personas del equipo | 3 | Por confirmar |
| Contactos activos al mes | 5.000 | Por confirmar |
| IA incluida | IA de arranque con tope diario; llave propia sin tope de Redzy | 400 al día |

## 2. El recorrido del cliente

1. **Registro.** Crea su cuenta con correo y contraseña y la verifica. Empiezan los 5 días. (M1)
2. **Bienvenida.** Redzy lo recibe y le ofrece un tour corto, una llamada gratis o explorar. (M4)
3. **Primeros pasos.** El inicio muestra una lista corta que se marca sola. (M4)
4. **Conexión de WhatsApp.** Sigue el asistente de Meta, con el tutorial a la vista y el WhatsApp de asistencia a un toque. (M5)
5. **IA lista.** La cuenta ya responde con la IA de arranque. Redzy ofrece conectar la IA propia en tres pasos. (M10)
6. **Primer chat atendido.** Ve a la IA responder, etiquetar y dejar nota. Corrige y la IA aprende. (M6)
7. **Primera tarea con Redzy.** Le pide algo al asistente, ve la vista previa y aprueba. (M9)
8. **Día 4 y día 5.** Un contador y un aviso le recuerdan el pago. Paga con Bold y el equipo le crea su grupo de soporte. (M2)
9. **Si no paga.** La cuenta se bloquea sola. Solo puede pagar, desconectar su WhatsApp o escribir a asistencia. (M3)

## 3. Comportamiento ARM

En Redzy cada cosa se puede hacer de tres formas: la IA la hace sola, Redzy la hace cuando se le pide, o la persona la hace a mano. La persona siempre puede ver, corregir y deshacer.

| Módulo | La IA lo hace sola | Redzy lo hace cuando se le pide | La persona aprueba |
| --- | --- | --- | --- |
| Bandeja | Responde, etiqueta, resume, se pausa y entrega al asesor con una nota | Asigna chats, aplica etiquetas a un grupo y programa mensajes | Todo mensaje que no sea respuesta del agente ya entrenado |
| Contactos | Precalifica con lo que el cliente dijo en el chat | Etiqueta por lotes, busca duplicados y arma listas | Los cambios en lote |
| Embudo | Señala las oportunidades estancadas | Mueve de etapa y redacta el mensaje para reactivar | El envío |
| Seguimientos | Por ahora nada | Los crea y los reprograma | Nada: se pueden deshacer |
| Difusiones | Por ahora nada | Arma audiencia y plantilla y deja el borrador | El envío, siempre |
| Flujos | Ejecuta los flujos encendidos | Arma un flujo desde una descripción y lo deja apagado | Encenderlo |
| Informes | Calcula las cifras | Resume el día y responde con las cifras del tablero | Nada: solo lee |
| Aprendizaje | Propone lecciones a partir de las correcciones | Convierte las preguntas sin respuesta en lecciones | Cada lección |

- Redzy es la mascota y el asistente: una sola cara, un solo nombre y un lugar fijo en la app.
- Redzy no crea funciones nuevas: ejecuta lo que la plataforma ya permite hacer a mano, con los permisos de quien se lo pide.
- Redzy propone, muestra lo que hará, la persona aprueba, queda en la auditoría y se puede deshacer.
- Nada que envíe mensajes a clientes sale sin un «sí» de la persona.
- La IA que atiende se suelta sola tras 30 respuestas revisadas y 90 % de acierto.
- Si la IA no está disponible, el chat queda para la persona con un aviso; nunca responde una IA de prueba.

## 4. Módulo por módulo

| Módulo | Estado | Tareas |
| --- | --- | --- |
| M1 · Registro y cuenta | Se construye | A1, A8, A9 |
| M2 · Prueba, suscripción y pago | Se construye | A2, A3, A5 |
| M3 · Cuenta bloqueada | Se construye | A4 |
| M4 · Bienvenida, tour y primeros pasos | Se construye | C1, C2, C4, U5, U10 |
| M5 · Conexión de WhatsApp | Se construye | B1, B2, B3, U3 |
| M6 · Bandeja de chats | Ya existe | U7 |
| M7 · Contactos, embudo y seguimientos | Ya existe |  |
| M8 · Plantillas, difusiones, flujos y secuencias | Existe y se amplía | E2, U12 |
| M9 · Redzy, el asistente | Se construye | D1, D2, U9 |
| M10 · IA de la cuenta | Existe y se amplía |  |
| M11 · Informes | Existe y se amplía | G1 |
| M12 · Auditoría | Se construye | G2 |
| M13 · Ayuda y soporte | Se construye | C5 |
| M14 · Ajustes y crecimiento | Existe y se amplía | E4 |
| M15 · Administrador | Existe y se amplía | A6, A7, G3, U8 |
| M16 · Celular | Existe y se amplía | F1 |

### M1 · Registro y cuenta

**Estado:** Se construye · **Tareas:** A1, A8, A9

**Objetivo.** Que cualquier negocio cree su cuenta solo, sin que el equipo de Redzy intervenga.

**Cómo está hoy.** Las cuentas las crea el superadmin a mano. La página de ingreso tiene correo, contraseña y «¿Olvidaste tu contraseña?», pero no tiene «Crear cuenta». Los botones de Google y Facebook ya se ven, pero todavía no están conectados: no hacen nada.

**Casos de uso**

- Como dueño con afán, quiero entrar con mi cuenta de Google o de Facebook, para no inventarme otra contraseña.
- Como dueña de una tienda, quiero crear mi cuenta yo misma un domingo por la noche, para empezar sin esperar a que alguien me atienda.
- Como persona que olvidó su contraseña, quiero recuperarla desde el celular, para no perder el acceso a mis chats.

**Qué ve el cliente**

- Página de ingreso con el botón «Crear cuenta».
- Botones «Continuar con Google» y «Continuar con Facebook», ya funcionando.
- Formulario corto: nombre del negocio, correo y contraseña.
- Pantalla «Revisa tu correo» con opción de reenviar.
- Pantalla para crear una contraseña nueva cuando la olvida.

**Paso a paso**

1. Abre la página de ingreso y toca «Crear cuenta».
2. Elige: con Google, con Facebook o con correo y contraseña.
3. Con correo: escribe el nombre del negocio, su correo y una contraseña.
4. Recibe un correo y toca el enlace de verificación.
5. Entra a su cuenta nueva, ya en prueba, y Redzy le da la bienvenida.

**Reglas**

- Un correo solo puede ser dueño de una cuenta nueva a la vez durante la prueba.
- Entrar con Google o con Facebook lleva a la cuenta que ya tenga ese correo; nunca crea una duplicada.
- El ingreso con Facebook usa la misma aplicación de Meta que la conexión de WhatsApp.
- Sin verificar el correo no se entra a la app.
- La persona que registra queda como dueña de la cuenta.
- Cada cuenta ve solo sus datos (regla 7 de la constitución).

**Casos especiales**

- Correo ya registrado: se le ofrece entrar o recuperar la contraseña.
- Niega el permiso en Google o en Facebook: vuelve al ingreso con un mensaje claro y puede intentar con correo.
- Facebook no entrega correo: Redzy lo pide antes de crear la cuenta.
- Enlace de verificación vencido: se puede pedir otro.
- Muchos intentos seguidos: se frena por un rato.

**Qué hacen la IA y Redzy**

- Redzy aparece en la pantalla de registro y en «Revisa tu correo» para acompañar, no para decorar.

**En celular**

- Formulario en una columna.
- Teclado de correo en el campo de correo.
- Botón principal visible sobre el teclado.

**Se da por terminado cuando**

- Una persona crea su cuenta, verifica el correo y entra, sin ayuda del equipo.
- Puede crear su cuenta o entrar con Google o con Facebook.
- Puede recuperar su contraseña de punta a punta.
- Otra cuenta no puede ver nada de la cuenta nueva.

### M2 · Prueba, suscripción y pago

**Estado:** Se construye · **Tareas:** A2, A3, A5

**Objetivo.** Que el cliente pruebe 5 días, vea cuánto le queda y pague 80.000 pesos al mes desde el celular, sin hablar con nadie.

**Cómo está hoy.** Existe una demo de 3 días y una pantalla de Suscripción que dice «Precio por definir»; el botón «Pagar» abre el WhatsApp de soporte.

![Pantalla actual: suscripcion](etapa-01/crm/suscripcion.jpg)

**Casos de uso**

- Como dueño, quiero ver cuántos días de prueba me quedan, para decidir a tiempo si pago.
- Como dueño, quiero pagar desde el celular y que se renueve solo, para no quedarme sin servicio por un olvido.

**Qué ve el cliente**

- Pastilla «Te quedan N días» en el encabezado.
- Pantalla «Suscripción»: plan, precio, fecha de renovación y uso de cada límite.
- Pago de Bold.
- Pantalla «Pago recibido» con el comprobante.

**Paso a paso**

1. La cuenta nace en prueba con 5 días.
2. El día 4 y el día 5 recibe un aviso dentro de la app y al celular.
3. Toca «Pagar», completa el pago en Bold y vuelve a Redzy.
4. Redzy confirma el pago solo y la cuenta queda activa por un mes.
5. Cada mes Bold cobra de nuevo; si falla, se avisa y se reintenta.

**Reglas**

- Precio del Básico: 80.000 pesos al mes.
- Prueba: 5 días desde el registro.
- Redzy no guarda datos de tarjetas: el pago ocurre en Bold.
- El aviso de pago de Bold se verifica antes de activar (regla 9).
- Límites del plan: 1 número y 400 respuestas de IA incluida al día; personas y contactos por confirmar.
- Aviso al llegar al 80 % de cada límite.

**Casos especiales**

- Paga antes de que termine la prueba: queda activa desde ese momento.
- El cobro mensual falla: aviso, reintento y, si no se resuelve, pasa a vencida.
- Cierra el pago a la mitad: la cuenta sigue como estaba y puede intentar de nuevo.
- Llega a un límite: mensaje claro de cuál y cómo seguir.

**Qué hacen la IA y Redzy**

- Redzy recuerda el vencimiento con un mensaje amable y un botón directo al pago.
- Tras el pago, Redzy celebra y avisa que el equipo creará el grupo de soporte.

**En celular**

- La pastilla de días lleva al pago con un toque.
- Todo el pago se completa en el celular.
- Barras de uso apiladas y legibles.

**Se da por terminado cuando**

- Toda cuenta nueva arranca con 5 días y muestra cuánto le queda.
- Un pago de 80.000 pesos activa la cuenta por un mes sin intervención del equipo.
- La renovación se cobra sola cada mes.
- El sistema impide pasar de los topes y avisa al 80 %.

### M3 · Cuenta bloqueada

**Estado:** Se construye · **Tareas:** A4

**Objetivo.** Que una cuenta vencida se bloquee sola y que al cliente le quede claro cómo volver.

**Cómo está hoy.** La suspensión la hace el superadmin a mano.

**Casos de uso**

- Como dueño con la cuenta vencida, quiero entender qué pasó y pagar en un toque, para volver a atender ese mismo día.
- Como dueño que ya no va a seguir, quiero desconectar mi WhatsApp, para usar mi número en otra parte.

**Qué ve el cliente**

- Una sola pantalla con Redzy y tres acciones: «Pagar», «Desconectar mi WhatsApp» y «Escribir a asistencia».

**Paso a paso**

1. La prueba o el mes terminan sin pago.
2. La cuenta pasa a bloqueada sola.
3. Al entrar, el cliente ve la pantalla de bloqueo.
4. Paga y la cuenta vuelve como estaba.

**Reglas**

- Bloqueada solo permite pagar, desconectar el WhatsApp y pedir asistencia.
- La IA, los flujos, las secuencias y las difusiones se detienen.
- Los datos no se borran al bloquear.
- El cliente siempre puede desconectar su número.

**Casos especiales**

- Paga estando bloqueada: se reactiva sola, sin esperar al equipo.
- Desconecta el WhatsApp: la cuenta sigue bloqueada y conserva sus datos.
- Por decidir: qué pasa con los mensajes que llegan mientras está bloqueada y cuánto tiempo se guardan los datos.

**Qué hacen la IA y Redzy**

- Redzy explica en una frase por qué está bloqueada y qué se recupera al pagar.

**En celular**

- La pantalla cabe en una vista sin desplazarse.
- «Pagar» es el botón principal.

**Se da por terminado cuando**

- Una cuenta vencida queda bloqueada el mismo día, sin intervención.
- Bloqueada, no envía ni responde nada.
- Al pagar, todo vuelve como estaba.

### M4 · Bienvenida, tour y primeros pasos

**Estado:** Se construye · **Tareas:** C1, C2, C4, U5, U10

**Objetivo.** Que el cliente nuevo sepa qué hacer en su primer minuto, guiado por Redzy.

**Cómo está hoy.** El inicio es un tablero con cifras; una cuenta nueva ya ve arriba la lista «Primeros pasos» (conectar WhatsApp, revisar la IA, invitar al equipo, primer mensaje y conocer a Redzy), que se marca sola y desaparece al completarse. El aviso de instalar la app es una franja arriba del contenido y no sale en el primer ingreso.

![Pantalla actual: inicio](etapa-01/crm/inicio.jpg)

**Casos de uso**

- Como cliente nuevo, quiero que alguien me muestre lo principal en dos minutos, para no perderme entre pantallas.
- Como cliente con afán, quiero saltarme el tour y ver solo lo que me falta configurar.

**Qué ve el cliente**

- Ventana de bienvenida con Redzy y tres opciones: tour, llamada gratis o explorar.
- Tour corto en el que Redzy señala Bandeja, Contactos, Embudo, Redzy y Ayuda.
- Lista «Primeros pasos» arriba del Resumen, con barra de avance.

**Paso a paso**

1. Primer ingreso: Redzy saluda por el nombre.
2. El cliente elige: hacer el tour, agendar la llamada gratis o explorar.
3. Si hace el tour, Redzy muestra lo principal en 5 a 7 pasos.
4. Queda en el Resumen con la lista de primeros pasos.
5. Cada paso se marca solo; al completarlos, la lista desaparece.

**Reglas**

- La bienvenida sale una vez y antes que el aviso de instalar la app.
- El tour es opcional: «Saltar» siempre visible.
- El tour y la bienvenida se pueden repetir desde Ayuda.
- Los primeros pasos son: conectar WhatsApp, revisar la IA, invitar al equipo, enviar el primer mensaje y conocer a Redzy.

**Casos especiales**

- Cierra la bienvenida sin elegir: se toma como «explorar».
- Un asesor invitado (no dueño) ve una bienvenida más corta, sin pasos de configuración.
- Cuenta ya configurada: no se muestran primeros pasos.

**Qué hacen la IA y Redzy**

- Redzy es quien da la bienvenida y conduce el tour.
- En cada primer paso ofrece hacerlo con el cliente.

**En celular**

- Bienvenida a pantalla completa con tres botones grandes.
- El tour señala la barra inferior (el Embudo, dentro de «Más») y se avanza con un toque.
- El aviso de instalar pasa a ser una franja.

**Se da por terminado cuando**

- En el primer ingreso aparece la bienvenida con las tres opciones.
- El tour se puede saltar y repetir.
- Cada primer paso se marca solo al cumplirse.

### M5 · Conexión de WhatsApp

**Estado:** Se construye · **Tareas:** B1, B2, B3, U3

**Objetivo.** Que el cliente conecte su número en minutos, sin pegar datos técnicos y sin perder la app de su teléfono.

**Cómo está hoy.** Conectar un canal pide a mano el ID del número, el ID de la cuenta y un token de Meta. La coexistencia es solo una marca: no trae los mensajes enviados desde el teléfono.

**Casos de uso**

- Como dueña sin conocimientos técnicos, quiero conectar mi WhatsApp siguiendo pasos claros, para no pedirle ayuda a un ingeniero.
- Como vendedor que contesta desde su teléfono, quiero seguir usando la app de WhatsApp Business y ver esos mensajes en Redzy.

**Qué ve el cliente**

- Pantalla «Conectar WhatsApp» con un botón grande, el tutorial paso a paso y el WhatsApp de asistencia.
- El asistente oficial de Meta.
- Estado «Conectado» con el número y el nombre.
- Botón «Probar mi número», enlace de chat y código QR.

**Paso a paso**

1. Toca «Conectar WhatsApp».
2. Sigue el asistente de Meta: inicia sesión, elige o crea su cuenta de WhatsApp y su número.
3. Vuelve a Redzy y ve «Conectado».
4. Prueba el número escribiéndole «hola».
5. Si algo falla, escribe al WhatsApp de asistencia y el equipo lo ayuda a conectar.

**Reglas**

- Solo se usa la API oficial de WhatsApp. Se permite la coexistencia oficial de Meta. Nunca Baileys ni WhatsApp Web (regla 12, v1.2.0).
- El Básico incluye 1 número.
- Los tokens se guardan cifrados y nunca se muestran (regla 10).
- Un mensaje enviado desde el teléfono pausa la IA en ese chat.
- La conexión guiada funciona con la aprobación de Meta ya obtenida.

**Casos especiales**

- El número ya está en otra plataforma: se explica cómo liberarlo.
- El cliente cierra el asistente de Meta a la mitad: puede retomar.
- Meta rechaza el número: se muestra el motivo y el botón de asistencia.
- Mientras Meta no apruebe a Redzy, la conexión se hace con el equipo por WhatsApp o en la llamada de bienvenida.

**Qué hacen la IA y Redzy**

- Redzy acompaña la pantalla con el tutorial y ofrece ayuda humana a un toque.

**En celular**

- Si Meta lo permite, todo el flujo en celular.
- Si no, aviso claro de que ese paso va en computador y opción de enviarse el enlace.
- El formulario técnico queda plegado en «Avanzado».

**Se da por terminado cuando**

- El cliente conecta su número sin pegar ningún dato.
- Un mensaje enviado desde el teléfono aparece en la bandeja y pausa la IA.
- Puede comprobar que su número recibe.

### M6 · Bandeja de chats

**Estado:** Ya existe · **Tareas:** U7

**Objetivo.** Atender todos los chats en un solo lugar, con la IA respondiendo y la persona supervisando.

**Cómo está hoy.** Completa: reparto a asesores, etiquetas (también puestas por la IA), filtros, vistas guardadas, notas, respuestas rápidas, adjuntos, reenviar, ubicación y mensajes programados. Con la ventana de 24 horas cerrada avisa y ofrece «Elegir plantilla»; a quien aún no ha escrito le muestra «Aún no te ha escrito» y le ofrece iniciar con una plantilla o con un flujo.

![Pantalla actual: bandeja](etapa-01/crm/bandeja.jpg)

**Casos de uso**

- Como asesora, quiero que la IA responda lo repetido y me pase solo lo importante, para atender más clientes.
- Como asesor, quiero saber por qué la IA me entregó un chat, para retomarlo sin releer todo.

**Qué ve el cliente**

- Lista de conversaciones con etiquetas y quién atiende.
- Chat con burbujas distintas para cliente, asesor e IA.
- Notas del sistema que explican por qué la IA se pausó o entregó el chat.
- Ficha lateral del contacto.

**Paso a paso**

1. Llega un mensaje.
2. La IA responde, etiqueta y resume.
3. Si no sabe o el cliente pide una persona, entrega el chat con una nota.
4. El asesor responde y corrige; la IA aprende de la corrección.

**Reglas**

- Fuera de la ventana de 24 horas solo se escribe con plantilla aprobada.
- Cuando una persona escribe en un chat, la IA se pausa en ese chat.
- La IA se llama Redzy en toda la app, salvo cuando la cuenta le puso un nombre propio a su agente.

**Casos especiales**

- El contacto aún no ha escrito: se ofrece iniciar con plantilla o flujo.
- La IA agotó su tope: el chat queda para la persona con un aviso.

**Qué hacen la IA y Redzy**

- La IA atiende sola.
- A Redzy asistente se le pide: asignar chats, etiquetar un grupo o programar mensajes.

**En celular**

- La bandeja en celular ya funciona bien y se conserva.
- Los botones para escribir primero (plantilla o flujo) van a todo el ancho, en el lugar de la caja de escribir.

**Se da por terminado cuando**

- El chat distingue «aún no te ha escrito» de «ventana cerrada».
- La IA tiene el mismo nombre en todas las pantallas: Redzy, o el que la cuenta le puso a su agente.

### M7 · Contactos, embudo y seguimientos

**Estado:** Ya existe · **Tareas:** 

**Objetivo.** Saber quién es cada cliente, en qué va su venta y qué se le prometió.

**Cómo está hoy.** Contactos con importación de CSV y Excel, Google Sheets como fuente y exportación. Varios embudos con etapas, oportunidades y motivos de pérdida. Seguimientos con fecha. La precalificación muestra un texto interno como si fuera frase del cliente.

![Pantalla actual: contactos](etapa-01/crm/contactos.jpg)

![Pantalla actual: embudo](etapa-01/crm/embudo.jpg)

**Casos de uso**

- Como dueño, quiero ver en qué va cada venta, para saber a quién escribirle hoy.
- Como asesora, quiero que la ficha me diga qué pidió el cliente con sus propias palabras.

**Qué ve el cliente**

- Lista de contactos con filtros y segmentos.
- Ficha con resumen escrito por la IA y precalificación.
- Embudo en columnas con tarjetas.
- Lista de seguimientos con fecha.

**Paso a paso**

1. El contacto entra por un chat o por importación.
2. La IA lo precalifica con lo que dijo.
3. La persona lo mueve de etapa o se lo pide a Redzy.
4. Se crea un seguimiento con fecha.

**Reglas**

- La llave de una persona es su identificador interno, nunca el teléfono (regla 8).
- La precalificación cita solo frases reales del cliente.

**Casos especiales**

- Contactos duplicados: Redzy los propone para unir, con confirmación.
- Sin frase real para un dato: el dato sale sin cita.

**Qué hacen la IA y Redzy**

- La IA precalifica y señala oportunidades estancadas.
- A Redzy se le pide: etiquetar por lotes, mover de etapa, crear o reprogramar seguimientos.

**En celular**

- La ficha muestra solo la etapa actual y el número de las demás.

**Se da por terminado cuando**

- La ficha nunca muestra texto interno del sistema.
- En celular las etapas no se montan.

### M8 · Plantillas, difusiones, flujos y secuencias

**Estado:** Existe y se amplía · **Tareas:** E2, U12

**Objetivo.** Enviar mensajes a muchos y automatizar lo repetido, sin saber de tecnología.

**Cómo está hoy.** Plantillas que se crean y sincronizan con Meta. Difusiones inmediatas o programadas con resultado por destinatario. Flujos con editor visual, disparadores, condiciones, esperas y 9 acciones. No hay secuencias ni preguntas con botones, y el editor de flujos no se puede usar en celular.

![Pantalla actual: flujos](etapa-01/crm/flujos.jpg)

![Pantalla actual: difusiones](etapa-01/crm/difusiones.jpg)

**Casos de uso**

- Como dueña, quiero avisar una promoción a todos mis clientes y ver cuántos respondieron.
- Como vendedor, quiero que a quien no respondió le llegue un recordatorio a los tres días, sin acordarme yo.

**Qué ve el cliente**

- Lista de plantillas con su estado en Meta.
- Asistente de nueva difusión en cuatro pasos y su resultado.
- Editor de flujos.
- Nuevo: secuencias como lista de pasos con esperas.

**Paso a paso**

1. Crea o elige una plantilla.
2. Arma la audiencia y programa la difusión.
3. Ve enviados, entregados, vistos, fallidos y cuántos respondieron.
4. Para seguir a quien no respondió, lo inscribe en una secuencia.

**Reglas**

- Una difusión nunca sale sin el «sí» de una persona.
- Una secuencia se detiene sola si el contacto responde.
- Fuera de la ventana de 24 horas se usan plantillas aprobadas.
- Un flujo armado por Redzy queda apagado hasta que la persona lo encienda.

**Casos especiales**

- Plantilla rechazada por Meta: se muestra el motivo.
- El contacto pidió no recibir más mensajes: sale de secuencias y difusiones.
- Pregunta sin respuesta dentro del tiempo límite: el flujo sigue por el camino de «no respondió».

**Qué hacen la IA y Redzy**

- La IA ejecuta los flujos encendidos.
- A Redzy se le pide: dejar una difusión en borrador o armar un flujo desde una descripción.

**En celular**

- El flujo y la secuencia se ven como lista vertical de pasos.
- Cada paso se edita en una hoja inferior.

**Se da por terminado cuando**

- Una secuencia con esperas por días se detiene si el contacto responde.
- Un flujo pregunta con botones y guarda la respuesta.
- Los flujos se pueden ver y ajustar en celular.

### M9 · Redzy, el asistente

**Estado:** Se construye · **Tareas:** D1, D2, U9

**Objetivo.** Que el cliente le pida a Redzy, en una frase, las tareas manuales de la plataforma, y Redzy las haga por él.

**Cómo está hoy.** La IA atiende chats, sugiere, resume, etiqueta y aprende. No ejecuta tareas del sistema por la persona. La mascota ya está en la app, pero solo como imagen.

![Pantalla actual: bandeja](etapa-01/crm/bandeja.jpg)

**Casos de uso**

- Como dueño, quiero decirle a Redzy «etiqueta como interesados a los que preguntaron por precio» y que lo haga, para no ir chat por chat.
- Como asesora, quiero pedirle a Redzy el resumen del día al llegar, para saber por dónde empezar.

**Qué ve el cliente**

- Botón de Redzy fijo en toda la app.
- Panel de conversación con Redzy.
- Vista previa de lo que va a hacer, con «Sí, hazlo» y «Cancelar».
- Lista «Lo que hizo Redzy» con «Deshacer».

**Paso a paso**

1. Toca a Redzy y escribe o dicta: «Etiqueta como interesados a los que preguntaron por precio esta semana».
2. Redzy muestra: 14 chats, la etiqueta y dos ejemplos.
3. El cliente toca «Sí, hazlo».
4. Redzy lo ejecuta y lo deja anotado.
5. Si se arrepiente, toca «Deshacer».

**Reglas**

- Redzy no crea funciones nuevas: ejecuta lo que la plataforma ya permite hacer a mano.
- Actúa con los permisos de quien se lo pide.
- Nada que envíe mensajes a clientes sale sin un «sí».
- Toda acción queda en la auditoría con quién la aprobó.
- Lo que no se puede deshacer lo avisa antes de ejecutar.
- Si no entiende, pregunta; no adivina.

**Casos especiales**

- Pide algo que la plataforma no hace: Redzy lo dice y sugiere lo más cercano.
- La tarea afecta a muchos contactos: muestra la cantidad y pide confirmación expresa.
- Sin IA disponible: el botón sigue, pero avisa que por ahora no puede ayudar.

**Qué hacen la IA y Redzy**

- Versión 1: crear y aplicar etiquetas a un grupo, mover contactos de etapa, programar un mensaje o un seguimiento, dejar una difusión en borrador, armar un flujo desde una descripción, resumir el día y sugerir la plantilla cuando la ventana está cerrada.

**En celular**

- Redzy tiene sitio fijo en la barra inferior.
- El panel sube desde abajo a pantalla completa.
- Acepta dictado por voz.
- «Deshacer» aparece como aviso inferior.

**Se da por terminado cuando**

- Se le pide una tarea por texto o por voz y la ejecuta tras el «sí».
- Cada acción queda anotada y las reversibles se deshacen.
- Nunca hace algo que la persona no pueda hacer a mano.

### M10 · IA de la cuenta

**Estado:** Existe y se amplía · **Tareas:** 

**Objetivo.** Que toda cuenta tenga IA real desde el primer minuto y que el cliente pueda conectar la suya sin ser técnico.

**Cómo está hoy.** Cada cuenta elige «IA incluida» o «Mi propia IA» y puede conectar hasta tres llaves con una guía de tres pasos. Si no configura nada usa la IA de la plataforma; cada plan tiene un tope diario (Básico: 400 respuestas) y, si no hay IA disponible, la app lo dice. La pantalla habla de tokens, modelos y dólares.

![Pantalla actual: agente-ia](etapa-01/crm/agente-ia.jpg)

**Casos de uso**

- Como cliente nuevo, quiero que la IA funcione desde el primer chat sin configurar nada.
- Como dueño que ya creció, quiero conectar mi propia IA gratis con una guía, para no depender del tope.

**Qué ve el cliente**

- Pantalla simple: «IA incluida» o «Mi propia IA».
- Guía de tres pasos para conectar una llave gratuita, con botón «Probar».
- Consumo en porcentaje del plan.
- Modo entrenamiento con porcentaje de acierto.
- Lista de preguntas sin respuesta.

**Paso a paso**

1. La cuenta nace con la IA de arranque, en modo entrenamiento.
2. El cliente revisa respuestas; cada corrección se vuelve lección.
3. Tras 30 respuestas revisadas y 90 % de acierto, la IA se suelta sola.
4. Si quiere más, Redzy lo guía para conectar su propia llave.

**Reglas**

- Decidido: IA de arranque de la plataforma con tope diario, más llave propia opcional.
- Una llave de plataforma sirve a todas las cuentas; no se genera una por cliente.
- Cada cuenta puede poner hasta tres llaves en cadena.
- Las llaves se guardan cifradas y nunca se muestran completas (regla 10).
- Las llaves gratuitas de Gemini y OpenRouter pueden usar las conversaciones para entrenar: el cliente lo ve y lo acepta.
- La IA de prueba nunca responde a un cliente real.

**Casos especiales**

- Se agota el tope diario: el chat pasa a la persona y se ofrece conectar la IA propia.
- La llave del cliente falla: responde la siguiente de la cadena o la de arranque.
- Por decidir: si más adelante la IA incluida pasa a llave de pago.

**Qué hacen la IA y Redzy**

- Redzy guía la conexión de la llave paso a paso.
- Convierte las preguntas sin respuesta en lecciones por aprobar.

**En celular**

- Un paso por pantalla en la guía.
- La llave se pega con un toque.
- «Avanzado» es una sección plegable.

**Se da por terminado cuando**

- Una cuenta nueva responde con IA real sin configurar nada.
- Un cliente no técnico conecta su llave con la guía.
- Ninguna cuenta de cliente usa la IA de prueba.

### M11 · Informes

**Estado:** Existe y se amplía · **Tareas:** G1

**Objetivo.** Que el dueño vea en un tablero lo básico y relevante de su negocio, incluido lo que la IA y Redzy hicieron por él.

**Cómo está hoy.** Ya responde: dónde se pierde la venta, qué fuente trae conversaciones, quién atiende bien, volumen diario y un bloque del agente de IA con costos en dólares. No muestra lo que hace Redzy.

![Pantalla actual: informes](etapa-01/crm/informes.jpg)

**Casos de uso**

- Como dueña, quiero ver en una pantalla cuánto vendí y cuántos chats atendió la IA, para saber si Redzy me está sirviendo.
- Como dueño, quiero saber en qué etapa se me caen las ventas.

**Qué ve el cliente**

- Tablero con cuatro cifras arriba: chats atendidos, ventas, tiempo de respuesta y resueltos por la IA.
- «¿Dónde se pierde la venta?» y «¿Quién atiende bien?».
- Bloque «Lo que hicieron la IA y Redzy».
- Selector de periodo: hoy, 7 días, 30 días.

**Paso a paso**

1. Abre Informes.
2. Elige el periodo.
3. Lee las cuatro cifras y baja al detalle que le interese.
4. Puede pedirle a Redzy que le resuma el día.

**Reglas**

- Solo lo básico y relevante: nada que no sirva para decidir.
- Los costos van en pesos o en porcentaje del plan, no en dólares ni en tokens.
- Un asesor ve solo lo suyo; el dueño ve todo.

**Casos especiales**

- Cuenta sin datos: el tablero explica qué aparecerá y cómo lograrlo.
- Periodo sin actividad: cifras en cero, sin errores.

**Qué hacen la IA y Redzy**

- La IA calcula las cifras.
- A Redzy se le pide el resumen del día.

**En celular**

- Tarjetas en una columna.
- Gráficas que caben en el ancho.
- Ninguna tabla ancha.

**Se da por terminado cuando**

- Un solo tablero muestra lo esencial y lo que hicieron la IA y Redzy.
- Los costos se leen en pesos o porcentaje.
- Se lee completo en celular.

### M12 · Auditoría

**Estado:** Se construye · **Tareas:** G2

**Objetivo.** Que el dueño pueda ver quién hizo qué y cuándo en su cuenta, sea una persona, la IA o Redzy.

**Cómo está hoy.** El registro de quién cambió qué ya se guarda por dentro, pero solo se ve dentro de la ficha de cada persona. No hay pantalla de auditoría.

**Casos de uso**

- Como dueño, quiero saber quién cambió una etiqueta o movió una venta, para aclarar un malentendido con el equipo.
- Como dueña, quiero ver todo lo que Redzy hizo por mí y quién lo aprobó.

**Qué ve el cliente**

- Pantalla «Auditoría» en Ajustes.
- Lista con fecha, quién, qué hizo y sobre qué.
- Filtros por persona, fecha y tipo de acción.

**Paso a paso**

1. El dueño abre Auditoría.
2. Filtra por persona o por fecha.
3. Abre una acción para ver el detalle.

**Reglas**

- Solo el dueño y los administradores de la cuenta ven la auditoría.
- El registro no se puede editar ni borrar.
- Las acciones de Redzy muestran quién las aprobó.
- Cada cuenta ve solo su auditoría.

**Casos especiales**

- Acción hecha por un flujo o por el reloj del sistema: se muestra como «automático» con el flujo que la originó.

**Qué hacen la IA y Redzy**

- Todo lo que hacen la IA y Redzy queda aquí.

**En celular**

- Lista de tarjetas.
- Filtros en una hoja inferior.
- Carga más al bajar.

**Se da por terminado cuando**

- El dueño ve y filtra quién hizo qué.
- Las acciones de la IA y de Redzy aparecen con quién las aprobó.

### M13 · Ayuda y soporte

**Estado:** Se construye · **Tareas:** C5

**Objetivo.** Que el cliente nunca quede solo: aprende con videos dentro de la app y tiene al equipo a un toque por WhatsApp.

**Cómo está hoy.** El botón «Ayuda» de las barras abre una ventana con el WhatsApp del equipo. Todavía no hay sección de Ayuda ni videos.

**Casos de uso**

- Como cliente en prueba, quiero escribirle a alguien por WhatsApp cuando me trabo conectando mi número.
- Como asesora nueva, quiero ver un video corto de cómo usar la bandeja.

**Qué ve el cliente**

- Botón «Ayuda» siempre a la vista, que lleva a la sección Ayuda.
- Sección «Aprende» con videos cortos por tema.
- Tutorial dentro de «Conectar WhatsApp».
- Botón «Escribir a asistencia» que abre el WhatsApp del equipo.
- Aviso: «Al pagar tendrás un grupo de soporte dedicado». Después del pago, el enlace al grupo.

**Paso a paso**

1. Durante la prueba: cualquier duda, toca ayuda y escribe al WhatsApp de asistencia.
2. El equipo lo ayuda a conectar y a lo que necesite.
3. Al pagar, el equipo crea su grupo de WhatsApp de soporte dedicado.
4. El enlace al grupo queda en su Ayuda.

**Reglas**

- El WhatsApp de asistencia está disponible desde la prueba y también con la cuenta bloqueada.
- El grupo de soporte dedicado es para cuentas que pagaron.
- El grupo lo crea el equipo de Redzy; el administrador le avisa cuándo.
- El número de asistencia y los videos se cambian desde el administrador, sin programar.

**Casos especiales**

- Aún no hay videos cargados: la sección muestra el tutorial de conexión y el botón de asistencia.
- El equipo aún no crea el grupo: la app dice «Tu grupo estará listo pronto» y mantiene el WhatsApp de asistencia.

**Qué hacen la IA y Redzy**

- Redzy presenta la ayuda y ofrece repetir el tour.

**En celular**

- «Ayuda» tiene su puesto en la barra inferior.
- Videos a todo el ancho, sin salir de la app.

**Se da por terminado cuando**

- El botón «Ayuda» está a la vista, también en pago y bloqueo.
- Hay videos por tema y tutorial de conexión.
- Tras pagar, el cliente ve el enlace a su grupo.

### M14 · Ajustes y crecimiento

**Estado:** Existe y se amplía · **Tareas:** E4

**Objetivo.** Dar al cliente lo mínimo para crecer: su equipo, su marca, su botón de WhatsApp y la puerta para conectar otras herramientas.

**Cómo está hoy.** Ajustes tiene cinco pestañas: cuenta y marca, equipo, canales, etiquetas y embudo. La API y los webhooks funcionan por dentro, pero no hay pantalla para crear llaves ni webhooks.

**Casos de uso**

- Como dueña, quiero un botón de WhatsApp en mi página web, para que me escriban desde ahí.
- Como dueño con otra herramienta, quiero conectar Redzy con ella sin pedirle nada al equipo.

**Qué ve el cliente**

- Pestañas de Ajustes ya existentes.
- Nueva pantalla «API y webhooks».
- Nuevo generador del botón de WhatsApp para la web, con código QR.

**Paso a paso**

1. Invita a su equipo por enlace.
2. Genera su botón de WhatsApp y lo pega en su sitio.
3. Si usa otra herramienta, crea una llave de API o un webhook.

**Reglas**

- Una llave de API se muestra una sola vez al crearla.
- Las llaves se guardan cifradas (regla 10).
- El Básico tiene un tope de personas, por confirmar.

**Casos especiales**

- Llave perdida: se revoca y se crea otra.
- Webhook que falla varias veces: se marca y se avisa.

**Qué hacen la IA y Redzy**

- Redzy puede explicar para qué sirve cada ajuste.

**En celular**

- Copiar con un toque.
- El QR se guarda en las fotos.

**Se da por terminado cuando**

- El cliente crea y revoca llaves y webhooks.
- Copia el código de su botón y descarga su QR.

### M15 · Administrador

**Estado:** Existe y se amplía · **Tareas:** A6, A7, G3, U8

**Objetivo.** Que el equipo de Redzy cree, vea y controle todas las cuentas desde un panel, sin tocar el servidor.

**Cómo está hoy.** Ya tiene «Empresas» (agencias, empresas, plan, periodo, renovación, suspender), «Consumo IA» e «IA de la plataforma» (llaves, tope diario por plan y qué cuentas usan cada vía). En celular no aparecen en el menú y la tabla se corta.

![Pantalla actual: empresas](etapa-01/crm/empresas.jpg)

**Casos de uso**

- Como equipo de Redzy, queremos ver qué cuentas están por vencer, para acompañarlas a tiempo.
- Como equipo de Redzy, queremos saber cuándo una cuenta pagó, para crearle su grupo de soporte ese mismo día.

**Qué ve el equipo**

- «Empresas»: estado, días restantes, pagos y acciones por cuenta.
- «Soporte»: pendientes de crear grupo, número de asistencia y videos.
- «IA de la plataforma»: llaves, topes y qué cuentas usan cada vía.
- «Auditoría»: lo que el equipo hizo sobre cada cuenta.

**Paso a paso**

1. Una cuenta se registra sola y aparece «en prueba».
2. Paga: pasa a «activa» y aparece el pendiente de crear su grupo de soporte.
3. El equipo crea el grupo y pega el enlace.
4. Si hace falta, extiende una prueba o suspende, anotando el motivo.

**Reglas**

- El equipo no entra a los chats de una cuenta sin que quede registro.
- Toda acción del equipo sobre una cuenta pide motivo cuando cambia su estado.
- El precio y los límites de cada plan se fijan aquí.
- Las llaves de IA nunca se muestran completas.

**Casos especiales**

- Pago confirmado por Bold pero cuenta no activada: se puede activar a mano y queda anotado.
- Cuenta de prueba interna del equipo: se marca para que no cuente como cliente.

**Qué hacen la IA y Redzy**

- El administrador es de uso interno; Redzy asistente no opera aquí en la etapa 01.

**En celular**

- «Empresas», «Consumo IA» e «IA de la plataforma» en el menú móvil.
- Cada empresa como tarjeta.

**Se da por terminado cuando**

- El equipo ve estado, días y pagos de cada cuenta.
- Puede extender, activar y suspender.
- Gestiona soporte, llaves de IA y auditoría sin tocar el servidor.

### M16 · Celular

**Estado:** Existe y se amplía · **Tareas:** F1

**Objetivo.** Que todo lo de la etapa se vea y se use bien en un celular, porque ahí es donde el cliente del Básico atiende y paga.

**Cómo está hoy.** Redzy ya tiene barra inferior, app instalable y avisos al teléfono. El editor de flujos se ve como lista de pasos y el administrador ya está en el menú. El recorrido del registro al pago está revisado a 375 px con una prueba automática (F1); falta probarlo en un celular de verdad.

**Casos de uso**

- Como asesora que trabaja desde el celular, quiero hacer todo con una mano, para atender mientras despacho.
- Como dueño, quiero pagar y revisar mis cifras desde el celular.

**Qué ve el cliente**

- Barra inferior: Bandeja, Contactos, Redzy, Ayuda y «Más». Resumen se abre desde «Más».
- Las mismas pantallas del computador, reacomodadas en una columna.

**Paso a paso**

1. Cada tarea de la etapa se prueba en celular antes de cerrarse.
2. Al final de la tanda 3 se hace la revisión completa del recorrido (F1).

**Reglas**

- Toda pantalla nueva cumple el estándar de celular de este documento.
- Lo que no se pueda hacer en celular lo dice con claridad.

**Casos especiales**

- Celular pequeño (320 px): nada se corta.
- Sin conexión: la app avisa y no pierde lo escrito.

**Qué hacen la IA y Redzy**

- Redzy tiene sitio fijo en la barra inferior.

**En celular**

- Es el módulo entero.

**Se da por terminado cuando**

- El recorrido del registro al pago se completa en un celular sin pantallas cortadas.

## 5. Redzy: seis poses nuevas

Generadas a partir de las imágenes oficiales de la mascota, con fondo transparente. Están en `etapa-01/redzy/`.

| Pose | Dónde se usa | Imagen |
| --- | --- | --- |
| Saluda | Bienvenida, registro y botón del asistente. | ![Redzy saluda](etapa-01/redzy/saluda.webp) |
| Guía | Tour: señala la zona de la que habla. | ![Redzy guia](etapa-01/redzy/guia.webp) |
| Enseña | Videos de capacitación y tutorial de conexión. | ![Redzy ensena](etapa-01/redzy/ensena.webp) |
| Atiende | Ayuda, WhatsApp de asistencia y cuenta bloqueada. | ![Redzy atiende](etapa-01/redzy/atiende.webp) |
| Trabaja | Asistente Redzy: tareas hechas y auditoría. | ![Redzy trabaja](etapa-01/redzy/trabaja.webp) |
| Celebra | Pago recibido, primeros pasos completos e IA suelta. | ![Redzy celebra](etapa-01/redzy/celebra.webp) |

## 6. Estándar de celular

- Se prueba a 375 px de ancho (celular) y a 1366 px (computador) antes de cerrar el PR.
- Nada se desplaza de lado: tablas anchas pasan a tarjetas o a una lista.
- Todo botón o enlace táctil mide al menos 44 px de alto.
- El botón principal queda visible aunque el teclado esté abierto.
- Los formularios van en una columna y cada campo abre el teclado correcto (correo, número, texto).
- Las ventanas emergentes en celular suben desde abajo y se cierran deslizando o con un botón claro.
- Nada tapa la barra inferior ni la barra de escribir del chat.
- Los textos no se cortan ni se montan; si no caben, bajan de línea.
- Contraste AA y respuesta visible en menos de 400 ms (reglas 13 y 14 de la constitución).
- Cada pantalla trae su prueba de Playwright en tamaño de celular además de la de escritorio.

## 7. Fuera de alcance

Nada de lo ya construido se borra: lo que queda fuera del Básico se oculta o se limita por plan.

- Messenger, Instagram, Telegram y chat web completo
- Varios números por cuenta
- Llamadas salientes, grabación y transcripción
- Equipos de agentes y roles a medida
- SMS masivo
- Zapier, Make, n8n, Shopify y WooCommerce
- Citas, catálogo y tienda
- Traducción de chats

## 8. Decisiones

**Ya decidido**

- Precio del Básico: 80.000 pesos al mes, con 5 días de prueba.
- Cobro mensual con el recurrente de Bold.
- La cuenta nueva arranca con la IA de arranque de Redzy y puede conectar su propia llave.
- Se permite la coexistencia oficial de Meta con la app del teléfono (regla 12, v1.2.0).
- Redzy, la mascota, es el asistente: hace lo que la plataforma ya permite, no funciones nuevas.
- Soporte: WhatsApp de asistencia desde la prueba y grupo dedicado al pagar.
- El ingreso con Google y con Facebook se conecta en esta etapa; todo lo de Meta lo lleva Edwin.
- Ayuda es una sección de la app; el botón «Ayuda» de las barras lleva a ella.
- El asistente se llama «Redzy»; «IA incluida» y «Mi propia IA» solo nombran el motor.
- La barra del celular es: Bandeja, Contactos, Redzy, Ayuda y «Más».
- El plan Básico tiene un tope de IA incluida de 400 respuestas al día.

**Pendiente**

- [ ] Límites finales del Básico: personas y contactos activos.
- [ ] Si más adelante la IA incluida pasa a llave de pago dentro de los 80.000 o se vende aparte.
- [ ] Si el asistente Redzy consume del mismo tope de IA que la atención de chats.
- [ ] Si la prueba pide datos de pago al inicio o solo al terminar.
- [ ] Si además del pago mensual hay pago anual con descuento.
- [ ] Qué pasa con los mensajes que llegan a una cuenta bloqueada y cuánto tiempo se guardan sus datos.
- [ ] Quién atiende la llamada gratis y el WhatsApp de asistencia, con qué número y en qué horario.
- [ ] Quién graba el video para Meta, los videos de capacitación y el tutorial de conexión.
- [ ] Si las seis poses nuevas de Redzy de este documento pasan tal cual a la app o las retoca quien lleva la marca.
- [ ] Fecha objetivo de la etapa 01, y si Camilo entra en el reparto.
