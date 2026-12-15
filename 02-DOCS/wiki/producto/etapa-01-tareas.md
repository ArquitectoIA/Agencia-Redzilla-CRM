# Tareas · Etapa 01 · Plan Básico de Redzy

Actualizado el 14 de diciembre de 2026. Versión visual, por persona: [etapa-01/tareas.html](etapa-01/tareas.html). Qué se construye y por qué: [PRD](etapa-01-prd.md).

> Este archivo se genera desde `etapa-01/datos.mjs`. Para cambiarlo, editar ese archivo y correr `node 02-DOCS/wiki/producto/etapa-01/generar.mjs`.

Son 33 tareas y 12 arreglos. Cada una es un PR hacia `desarrollo` y se da por hecha solo cuando cumple su criterio, probada en computador y en celular.

## Orden

| Tanda | Qué deja funcionando | Tareas |
| --- | --- | --- |
| 1. Poder cobrar | Registro, prueba, pago, bloqueo, conexión guiada, bienvenida, WhatsApp de asistencia e IA real. | A1, A2, A6, U2, A3, A4, D5, U1, B0, B1, U3, U4, C1, C2, C6 |
| 2. El diferencial | Ingreso con Google y Facebook, asistente Redzy, auditoría, tour, capacitación, soporte dedicado, IA propia del cliente, límites y coexistencia. | A8, A9, D1, D2, G2, D6, G3, A7, U8, A5, D3, U6, C5, B2, C4, U5, U7, U9, U10 |
| 3. Completar el plan | Secuencias, preguntas con botones, lecciones, informes y revisión completa en celular. | D4, G1, E1, E2, F1 |
| 4. Cierre | Lo que puede esperar sin frenar la venta. | E4, B3, E3, U12, C3, U11 |

- B0 se envía primero: la respuesta depende de Meta, y sin ella no se publican ni B1 ni A9.
- A3 necesita A1 y A2; A4 y A6 necesitan A3.
- C2 necesita B1 para marcar «conecta tu WhatsApp».
- D2 va junto con D1; G2 necesita D2.
- D5 queda lista antes de abrir el registro.
- C5 necesita B1 para el tutorial y A7 para cargar los videos.

## Quién lleva qué

| Persona | Frente | Tareas | Arreglos | Total |
| --- | --- | --- | --- | --- |
| Edwin | Cuentas e ingreso (correo, Google y Facebook), todo lo de Meta y la conexión de WhatsApp, control de cuentas y asistente Redzy | 9 | 2 | 11 |
| Juan Pablo | Cobro, bloqueo, límites, IA de cada cuenta y de la plataforma, informes y capacitación | 9 | 2 | 11 |
| Diego | Coexistencia, automatización, integraciones, auditoría y administrador en celular | 8 | 3 | 11 |
| Fabián | Bienvenida, tour, asistencia y soporte dedicado, primeros pasos y celular | 7 | 5 | 12 |

## Estándar de celular que cumple cada tarea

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

## Edwin

**Frente:** Cuentas e ingreso (correo, Google y Facebook), todo lo de Meta y la conexión de WhatsApp, control de cuentas y asistente Redzy

**Módulos que toca:** M1 Registro y cuenta · M2 Prueba, suscripción y pago · M5 Conexión de WhatsApp · M7 Contactos, embudo y seguimientos · M9 Redzy, el asistente · M15 Administrador

### Edwin · Tanda 1: Poder cobrar

#### A1 · Registro público

**Tarea** · Plataforma · Módulo M1 · Sin dependencias

**Qué se construye**

- Botón «Crear cuenta» en la página de ingreso.
- Formulario con nombre del negocio, correo y contraseña.
- Correo de verificación con enlace; sin verificar no se entra.
- «¿Olvidaste tu contraseña?» funcionando de punta a punta.
- Al verificar se crea la cuenta con su dueño y entra directo a la bienvenida.

**Se da por hecha cuando:** Una persona crea su cuenta desde la página de ingreso, verifica el correo y puede recuperar la contraseña, sin ayuda del equipo.

**En celular:** Formulario en una columna; el campo de correo abre el teclado de correo; «Crear cuenta» queda visible sobre el teclado.

**Ojo:** Toca autenticación: necesita aprobación humana antes de fusionar (regla 5 de la constitución).

#### A2 · Prueba de 5 días

**Tarea** · Plataforma · Módulo M2 · Depende de A1

**Qué se construye**

- Toda cuenta nueva nace «en prueba» con 5 días (hoy la demo es de 3).
- Contador «Te quedan N días» en el encabezado de todas las pantallas.
- Avisos el día 4 y el día 5, dentro de la app y al celular.
- Al llegar a cero la cuenta pasa a «vencida» y dispara el bloqueo (A4).

**Se da por hecha cuando:** Toda cuenta nueva arranca con 5 días y muestra cuánto le queda.

**En celular:** El contador es una pastilla en el encabezado del celular y lleva al pago con un toque.

#### A6 · Control de cuentas y pagos

**Tarea** · Administrador · Módulo M15 · Depende de A3

**Qué se construye**

- En «Empresas», estado de cada cuenta: en prueba, activa, vencida o bloqueada.
- Días que le quedan y fecha de renovación.
- Historial de pagos de Bold por cuenta.
- Botones para extender la prueba, activar y suspender, pidiendo el motivo.
- Precio y límites de cada plan editables desde aquí; el tope diario de IA se edita en «IA de la plataforma».

**Se da por hecha cuando:** El equipo ve de cada cuenta el estado, los días que le quedan y sus pagos, y puede extender la prueba, activar y suspender.

**En celular:** Cada empresa es una tarjeta con su estado y sus tres botones; ninguna tabla ancha.

#### U2 · Precalificación con frases reales

**Arreglo** · Plataforma · Módulo M7 · Sin dependencias

**Qué se construye**

- La ficha muestra solo frases que dijo el cliente.
- El texto interno («[Contexto del CRM]…») nunca se muestra.
- Si no hay frase real, el dato sale sin cita.

**Se da por hecha cuando:** La ficha del contacto muestra solo frases del cliente, nunca el texto interno del sistema.

**En celular:** Las citas se leen completas en la ficha del celular, sin cortarse.

#### B0 · Aprobación de Redzy en Meta

**Tarea** · Trámite · Módulo M5 · Sin dependencias

**Qué se construye**

- Reunir lo que pide Meta para aprobar la app.
- Grabar el video de demostración del flujo de conexión.
- Enviar la solicitud.
- Responder las observaciones hasta quedar aprobados.

**Se da por hecha cuando:** La solicitud se envió con el video y lo demás que pida Meta, y Redzy quedó aprobado para ofrecer la conexión guiada.

**En celular:** No aplica: es un trámite. El video conviene grabarlo mostrando también el celular.

**Ojo:** Va de primera: la respuesta depende de Meta y B1 no se puede publicar sin ella.

#### B1 · Conexión guiada de WhatsApp

**Tarea** · Plataforma · Módulo M5 · Depende de B0

**Qué se construye**

- Botón «Conectar WhatsApp» que abre el asistente oficial de Meta.
- El cliente inicia sesión, elige o crea su cuenta de WhatsApp y su número.
- Redzy guarda la conexión sin que el cliente vea identificadores ni tokens.
- Tutorial y WhatsApp de asistencia a la vista durante todo el proceso.
- Al terminar: estado «Conectado» con el número y el nombre.

**Se da por hecha cuando:** El cliente conecta su número con el asistente de Meta sin pegar ningún dato.

**En celular:** Si Meta lo permite, todo el flujo en celular; si no, aviso claro de que ese paso va en computador y opción de enviarse el enlace.

**Ojo:** Toca tokens y verificación de webhooks: necesita aprobación humana antes de fusionar (reglas 5, 9 y 10).

#### U3 · Formulario técnico de canal a «Avanzado»

**Arreglo** · Plataforma · Módulo M5 · Depende de B1

**Qué se construye**

- El formulario que pide ID y token deja de ser el camino principal.
- Queda como opción «Avanzado», detrás de la conexión guiada.

**Se da por hecha cuando:** El formulario técnico queda como opción avanzada.

**En celular:** «Avanzado» es una sección plegable al final de la pantalla.

### Edwin · Tanda 2: El diferencial

#### A8 · Ingresar con Google

**Tarea** · Plataforma · Módulo M1 · Depende de A1

**Qué se construye**

- El botón «Continuar con Google» de la página de ingreso, que hoy no hace nada, queda conectado.
- Sirve para crear la cuenta y para entrar después.
- Si ese correo ya tiene cuenta en Redzy, entra a esa cuenta; no crea otra.
- La cuenta creada con Google queda verificada sin correo de confirmación.
- Quien entró con Google puede ponerse una contraseña después, si quiere.

**Se da por hecha cuando:** Una persona crea su cuenta o entra con su cuenta de Google en dos toques, sin escribir contraseña.

**En celular:** En celular abre el selector de cuentas de Google del teléfono y vuelve a Redzy ya dentro.

**Ojo:** Toca autenticación: necesita aprobación humana antes de fusionar (regla 5 de la constitución).

#### A9 · Ingresar con Facebook

**Tarea** · Plataforma · Módulo M1 · Depende de A1, B0

**Qué se construye**

- El botón «Continuar con Facebook» de la página de ingreso, que hoy no hace nada, queda conectado.
- Sirve para crear la cuenta y para entrar después.
- Si ese correo ya tiene cuenta en Redzy, entra a esa cuenta; no crea otra.
- Si Facebook no entrega un correo, Redzy lo pide antes de crear la cuenta.
- Usa la misma aplicación de Meta que la conexión de WhatsApp, para que el cliente dé permiso una sola vez.

**Se da por hecha cuando:** Una persona crea su cuenta o entra con su cuenta de Facebook, sin escribir contraseña.

**En celular:** En celular abre la app de Facebook o su página de permiso y vuelve a Redzy ya dentro.

**Ojo:** Toca autenticación y depende de que Meta apruebe la aplicación (B0): necesita aprobación humana antes de fusionar.

#### D1 · Asistente Redzy, versión 1

**Tarea** · Plataforma · Módulo M9 · Depende de D5

**Qué se construye**

- Botón de Redzy, la mascota, fijo en toda la app.
- Panel donde se escribe o se dicta la tarea en una frase.
- Redzy la convierte en acciones que la plataforma ya tiene: etiquetar, mover de etapa, programar un mensaje o un seguimiento, dejar una difusión en borrador, armar un flujo, resumir el día, sugerir plantilla.
- Vista previa: a cuántos afecta y un ejemplo del resultado.
- Botones «Sí, hazlo» y «Cancelar».
- Actúa con los permisos de quien se lo pide; lo que esa persona no puede hacer, Redzy tampoco.

**Se da por hecha cuando:** Desde cualquier pantalla se le pide a Redzy una tarea por texto o por voz; muestra lo que hará y la ejecuta tras el «sí», usando solo funciones que ya existen.

**En celular:** Redzy tiene su puesto en la barra inferior y Resumen se abre desde «Más»; su panel sube desde abajo a pantalla completa y acepta dictado por voz.

#### D2 · Registro y deshacer

**Tarea** · Plataforma · Módulo M9 · Depende de D1

**Qué se construye**

- Cada acción de Redzy se guarda con fecha, qué hizo, a cuántos afectó y quién la aprobó.
- Lista «Lo que hizo Redzy» dentro de su panel.
- Botón «Deshacer» en etiquetas, etapas, programaciones y borradores.
- Lo que no se puede deshacer (un mensaje ya enviado) lo avisa antes de ejecutar.

**Se da por hecha cuando:** Cada acción de Redzy queda anotada con quién la aprobó y las reversibles tienen botón de deshacer.

**En celular:** «Deshacer» aparece como aviso inferior unos segundos tras cada acción y queda también en la lista.

## Juan Pablo

**Frente:** Cobro, bloqueo, límites, IA de cada cuenta y de la plataforma, informes y capacitación

**Módulos que toca:** M2 Prueba, suscripción y pago · M3 Cuenta bloqueada · M10 IA de la cuenta · M11 Informes · M13 Ayuda y soporte · M15 Administrador

### Juan Pablo · Tanda 1: Poder cobrar

#### A3 · Cobro con Bold

**Tarea** · Plataforma · Módulo M2 · Depende de A1, A2

**Qué se construye**

- Pantalla «Suscripción» con el precio real: 80.000 pesos al mes.
- Botón «Pagar» que abre el pago de Bold.
- El pago se confirma solo, verificando la firma del aviso de Bold.
- Cobro recurrente mensual.
- Comprobante visible en la app y recibo por correo.
- Si un cobro falla: aviso al cliente y reintento.

**Se da por hecha cuando:** El pago de 80.000 pesos se confirma solo, activa la cuenta por un mes y se renueva con el cobro recurrente de Bold.

**En celular:** Todo el pago se completa en el celular; al volver de Bold la app muestra «Pago recibido».

**Ojo:** Toca pagos y verificación de avisos externos: necesita aprobación humana antes de fusionar (reglas 5 y 9).

#### A4 · Bloqueo automático

**Tarea** · Plataforma · Módulo M3 · Depende de A3

**Qué se construye**

- Al vencer sin pago la cuenta pasa a «bloqueada» sin intervención del equipo.
- Pantalla única con Redzy: pagar, desconectar el WhatsApp o escribir a asistencia.
- La IA, los flujos y las difusiones se detienen.
- Al pagar se reactiva sola y todo queda como estaba.

**Se da por hecha cuando:** Al vencer sin pago la cuenta solo deja pagar y desconectar el WhatsApp; la IA y los envíos se detienen; al pagar vuelve todo.

**En celular:** La pantalla de bloqueo cabe en una vista sin desplazarse, con «Pagar» como botón principal.

#### D5 · IA de arranque

**✔ Terminada** · **Tarea** · Plataforma · Módulo M10 · Sin dependencias

**Qué se construye**

- Toda cuenta nueva responde con IA real usando las llaves de la plataforma.
- Tope diario por cuenta según el plan.
- Al agotarse: el chat pasa a la persona con un aviso y se ofrece conectar la IA propia.
- La IA de prueba queda solo para cuentas internas del equipo.

**Se da por hecha cuando:** Una cuenta recién creada responde con IA real sin configurar nada; al agotar el tope el chat pasa a la persona con un aviso.

**En celular:** El aviso de IA agotada aparece en la bandeja del celular con el botón «Conectar mi IA».

#### U1 · Sin IA de prueba en cuentas de clientes

**✔ Terminada** · **Arreglo** · Plataforma · Módulo M10 · Depende de D5

**Qué se construye**

- Ninguna cuenta de cliente responde con la IA de prueba.
- Si no hay IA disponible, la app lo dice con claridad en vez de responder mal.

**Se da por hecha cuando:** Ninguna cuenta de cliente responde con la IA de prueba; queda solo para el equipo interno.

**En celular:** El aviso se lee completo en celular.

### Juan Pablo · Tanda 2: El diferencial

#### D6 · Llaves de IA de la plataforma

**✔ Terminada** · **Tarea** · Administrador · Módulo M15 · Depende de D5

**Qué se construye**

- Pantalla «IA de la plataforma» en el administrador.
- Poner, probar y cambiar la llave de cada proveedor sin tocar el servidor.
- Llave principal y llave de respaldo por proveedor.
- El tope diario de IA incluida de cada plan se ve y se edita aquí.
- Lista de cuentas: usa IA incluida o propia, y su consumo del día.

**Se da por hecha cuando:** El equipo pone, prueba y cambia las llaves de la IA de arranque desde el panel y ve qué cuentas usan cada vía.

**En celular:** Probar y cambiar una llave se puede hacer desde el celular; las llaves nunca se muestran completas.

**Ojo:** Toca llaves cifradas: necesita aprobación humana antes de fusionar (reglas 5 y 10).

#### A5 · Límites del plan

**Tarea** · Plataforma · Módulo M2 · Depende de A3, A6

**Qué se construye**

- Topes por plan: números, personas y contactos activos, además del tope diario de IA, que ya se aplica.
- Barras de uso en «Suscripción».
- Aviso al llegar al 80 %.
- Al llegar al tope: mensaje claro de qué se alcanzó y cómo seguir.

**Se da por hecha cuando:** El sistema impide pasar de los topes del plan y avisa al llegar al 80 %.

**En celular:** Barras de uso apiladas, legibles a 375 px.

#### D3 · Conecta tu IA

**✔ Terminada** · **Tarea** · Plataforma · Módulo M10 · Depende de D5

**Qué se construye**

- Guía de tres pasos con Redzy: elegir proveedor, sacar la llave (con enlace y capturas) y pegarla.
- Botón «Probar» que confirma que la llave responde.
- Hasta tres llaves en cadena: si una se agota responde la siguiente.
- El cliente ve y acepta que las IA gratuitas (Gemini y OpenRouter) pueden usar sus conversaciones, con llave propia o con la IA incluida.
- Vista simple: «IA incluida» o «Mi propia IA».

**Se da por hecha cuando:** Un cliente no técnico pega hasta tres llaves gratuitas siguiendo la guía, las prueba con un botón y ve su consumo sin términos técnicos.

**En celular:** Un paso por pantalla; la llave se pega desde el portapapeles con un toque.

#### U6 · Pantalla de IA en lenguaje simple

**Arreglo** · Plataforma · Módulo M10 · Depende de D3

**Qué se construye**

- La pantalla dice «IA incluida» o «Mi propia IA».
- El consumo se muestra en porcentaje del plan, no en dólares ni en tokens.
- Lo técnico (proveedores, modelos) queda en «Avanzado».

**Se da por hecha cuando:** La pantalla de IA habla en lenguaje simple y lo técnico queda en «Avanzado».

**En celular:** «Avanzado» se abre como sección plegable, no como otra pantalla.

#### C5 · Capacitación y tutorial de conexión

**Tarea** · Plataforma · Módulo M13 · Depende de B1, A7

**Qué se construye**

- Sección «Aprende» dentro de Ayuda, con videos cortos por tema.
- Tutorial paso a paso dentro de la pantalla «Conectar WhatsApp».
- Los videos se cargan desde el administrador (A7), sin programar.
- Cada video se puede marcar como visto.

**Se da por hecha cuando:** Hay una sección de videos de capacitación por tema, y la pantalla de conectar WhatsApp muestra su tutorial sin salir de ella.

**En celular:** Los videos ocupan todo el ancho y se reproducen sin salir de la app.

### Juan Pablo · Tanda 3: Completar el plan

#### D4 · Preguntas sin respuesta

**Tarea** · Plataforma · Módulo M10 · Sin dependencias

**Qué se construye**

- Cuando la IA no sabe responder, guarda la pregunta.
- Lista «Preguntas sin respuesta».
- Al escribir la respuesta se crea una lección por aprobar.

**Se da por hecha cuando:** Lo que la IA no supo responder aparece como lección por aprobar.

**En celular:** Se responde desde el celular, también con dictado.

#### G1 · Informes básicos

**Tarea** · Plataforma · Módulo M11 · Depende de D2

**Qué se construye**

- Un solo tablero: chats atendidos, ventas, dónde se pierde la venta y quién atiende bien.
- Bloque «Lo que hicieron la IA y Redzy»: chats resueltos sin humano y tareas hechas por Redzy.
- Costos en pesos o en porcentaje del plan.
- Selector de periodo: hoy, 7 días, 30 días.

**Se da por hecha cuando:** Un solo tablero muestra lo básico y relevante, incluido lo que hicieron la IA y Redzy, con costos en pesos o porcentaje.

**En celular:** Tarjetas en una columna y gráficas que caben en el ancho; ninguna tabla ancha.

## Diego

**Frente:** Coexistencia, automatización, integraciones, auditoría y administrador en celular

**Módulos que toca:** M5 Conexión de WhatsApp · M8 Plantillas, difusiones, flujos y secuencias · M12 Auditoría · M14 Ajustes y crecimiento · M15 Administrador

### Diego · Tanda 1: Poder cobrar

#### U4 · Flujos en celular

**Arreglo** · Plataforma · Módulo M8 · Sin dependencias

**Qué se construye**

- En celular el flujo se muestra como lista vertical de pasos.
- Cada paso se abre y se edita en una hoja inferior.
- Si algo solo se puede hacer en computador, lo dice.

**Se da por hecha cuando:** En celular el flujo se ve como lista de pasos, o avisa con claridad que se edita en computador.

**En celular:** Toda la tarea es de celular.

### Diego · Tanda 2: El diferencial

#### G2 · Auditoría de la cuenta

**Tarea** · Plataforma · Módulo M12 · Depende de D2

**Qué se construye**

- Pantalla «Auditoría» en Ajustes, visible para el dueño de la cuenta.
- Lista de quién hizo qué y cuándo: una persona, la IA o Redzy.
- Filtros por persona, fecha y tipo de acción.
- Usa el registro que ya se guarda por dentro y le suma las acciones de la IA y de Redzy.

**Se da por hecha cuando:** El dueño ve quién hizo qué y cuándo, sea una persona, la IA o Redzy, y lo filtra por persona, fecha y tipo de acción.

**En celular:** Lista de tarjetas con los filtros en una hoja inferior; carga más al bajar.

#### G3 · Auditoría del administrador

**Tarea** · Administrador · Módulo M15 · Depende de A6

**Qué se construye**

- Registro de lo que el equipo de Redzy hace sobre cada cuenta: crear, extender prueba, suspender, cambiar llaves, entrar a verla.
- Consulta por cuenta y por persona del equipo.
- Entrar a ver una cuenta pide el motivo y queda anotado.

**Se da por hecha cuando:** Queda registro de lo que el equipo de Redzy hace sobre cada cuenta y se consulta desde el panel.

**En celular:** Consulta en tarjetas, igual que la auditoría de la cuenta.

#### U8 · Administrador en celular

**Arreglo** · Administrador · Módulo M15 · Sin dependencias

**Qué se construye**

- «Empresas», «Consumo IA» e «IA de la plataforma» entran al menú móvil del administrador.
- Cada empresa se ve como tarjeta, no como fila de tabla.

**Se da por hecha cuando:** «Empresas», «Consumo IA» e «IA de la plataforma» aparecen en el menú móvil y cada empresa se ve como tarjeta.

**En celular:** Toda la tarea es de celular.

#### B2 · Coexistencia real

**Tarea** · Plataforma · Módulo M5 · Depende de B1

**Qué se construye**

- Conexión que conserva la app WhatsApp Business del teléfono.
- Los mensajes enviados desde el teléfono aparecen en la bandeja, marcados «desde el teléfono».
- Esos mensajes pausan la IA en ese chat.

**Se da por hecha cuando:** Un mensaje enviado desde la app del teléfono aparece en la bandeja y pausa la IA en ese chat.

**En celular:** La marca «desde el teléfono» se distingue bien en la burbuja del celular.

**Ojo:** Permitido por la regla 12 de la constitución (v1.2.0): solo la coexistencia oficial de Meta.

### Diego · Tanda 3: Completar el plan

#### E1 · Secuencias de seguimiento

**Tarea** · Plataforma · Módulo M8 · Sin dependencias

**Qué se construye**

- Nuevo tipo «Secuencia»: mensajes con esperas por días.
- Un contacto entra a mano, por etiqueta o desde un flujo.
- Se detiene sola si el contacto responde.
- Fuera de la ventana de 24 horas usa plantillas aprobadas.

**Se da por hecha cuando:** Se programa una serie de mensajes con esperas por días y se detiene sola si el contacto responde.

**En celular:** La secuencia es una lista vertical de pasos que se edita en celular.

#### E2 · Preguntas con botones

**Tarea** · Plataforma · Módulo M8 · Sin dependencias

**Qué se construye**

- Paso «Preguntar» en los flujos, con botones de respuesta.
- Espera la respuesta con un tiempo límite.
- Guarda la respuesta en un campo del contacto.
- El flujo sigue por un camino distinto según la respuesta.

**Se da por hecha cuando:** Un flujo pregunta, espera la respuesta y la guarda en el contacto.

**En celular:** El paso se configura en la vista de lista de U4.

### Diego · Tanda 4: Cierre

#### E4 · Botón de WhatsApp para la web

**Tarea** · Plataforma · Módulo M14 · Depende de B1

**Qué se construye**

- Generador del botón con el número de la cuenta y un mensaje inicial.
- Código para copiar y pegar en el sitio.
- Código QR para descargar o imprimir.

**Se da por hecha cuando:** El cliente copia un código para su sitio y descarga un QR.

**En celular:** El código se copia con un toque y el QR se guarda en las fotos.

#### B3 · Comprobar recepción

**Tarea** · Plataforma · Módulo M5 · Depende de B1

**Qué se construye**

- Botón «Probar mi número»: Redzy pide escribir «hola» al número y confirma que llegó.
- Enlace de chat para compartir.
- Código QR del número.

**Se da por hecha cuando:** El cliente confirma con un mensaje de prueba que su número recibe, y obtiene enlace y QR para compartir.

**En celular:** Desde el celular el enlace abre WhatsApp con un toque.

#### E3 · Llaves de API y webhooks

**Tarea** · Plataforma · Módulo M14 · Sin dependencias

**Qué se construye**

- Pantalla en Ajustes para crear una llave (se muestra una sola vez) y revocarla.
- Alta de webhooks eligiendo eventos, con botón de prueba.
- Registro de entregas de cada webhook.

**Se da por hecha cuando:** El cliente crea y revoca llaves y da de alta webhooks desde Ajustes.

**En celular:** La llave se copia con un toque; en celular la pantalla es sobre todo de consulta.

**Ojo:** Toca llaves: necesita aprobación humana antes de fusionar (reglas 5 y 10).

#### U12 · Nombres sin repetir en automatizaciones

**Arreglo** · Plataforma · Módulo M8 · Sin dependencias

**Qué se construye**

- Al crear desde plantilla, la automatización recibe un nombre distinto o lo pide.

**Se da por hecha cuando:** Las automatizaciones creadas desde plantilla no repiten nombre.

**En celular:** El nombre se pide en una hoja inferior.

## Fabián

**Frente:** Bienvenida, tour, asistencia y soporte dedicado, primeros pasos y celular

**Módulos que toca:** M4 Bienvenida, tour y primeros pasos · M6 Bandeja de chats · M7 Contactos, embudo y seguimientos · M9 Redzy, el asistente · M13 Ayuda y soporte · M15 Administrador · M16 Celular

### Fabián · Tanda 1: Poder cobrar

#### C1 · Ventana de bienvenida

**Tarea** · Plataforma · Módulo M4 · Depende de A1

**Qué se construye**

- En el primer ingreso Redzy saluda por el nombre.
- Tres opciones: «Hacer el tour», «Agendar llamada gratis» y «Explorar por mi cuenta».
- Se muestra antes que el aviso de instalar la app.
- Crea la sección «Ayuda», en computador y celular; el botón «Ayuda» de las barras lleva a ella.
- La bienvenida se puede reabrir desde Ayuda.

**Se da por hecha cuando:** En el primer ingreso Redzy da la bienvenida y ofrece el tour, la llamada gratis o explorar; sale antes que el aviso de instalar la app.

**En celular:** Hoja a pantalla completa con Redzy arriba y tres botones grandes, uno debajo del otro.

#### C2 · Primeros pasos

**Tarea** · Plataforma · Módulo M4 · Depende de B1

**Qué se construye**

- Lista en el Resumen: conectar WhatsApp, revisar la IA, invitar al equipo, enviar el primer mensaje y conocer a Redzy.
- Cada paso se marca solo al cumplirse.
- Barra de avance.
- La lista desaparece al completarse.

**Se da por hecha cuando:** La lista del inicio se marca sola al cumplir cada paso y desaparece al completarse.

**En celular:** Un paso por fila con su botón; el avance se ve sin desplazarse.

#### C6 · WhatsApp de asistencia

**✔ Terminada** · **Tarea** · Plataforma · Módulo M13 · Sin dependencias

**Qué se construye**

- Botón «Ayuda» siempre a la vista: en la barra de arriba en computador y tableta, y en la barra de abajo en celular.
- Abre una ventana con el WhatsApp del equipo; el mensaje ya trae el nombre de la cuenta. La sección Ayuda (C1) se abre desde este mismo botón.
- Visible también en el pago y con la cuenta bloqueada; la ventana de conexión tiene su propio enlace de ayuda.
- Texto «Al pagar tendrás un grupo de soporte dedicado».
- La ventana muestra el enlace al grupo cuando la cuenta lo tiene (A7 lo guarda).

**Se da por hecha cuando:** El botón «Ayuda» de las barras da acceso al WhatsApp del equipo de Redzy, también en el pago y con la cuenta bloqueada; la ventana de conexión tiene su propio enlace.

**En celular:** «Ayuda» ocupa un puesto de la barra de abajo y su ventana sube desde abajo. Dentro de un chat la barra no se muestra.

### Fabián · Tanda 2: El diferencial

#### A7 · Soporte dedicado

**Tarea** · Administrador · Módulo M15 · Depende de A3, C6

**Qué se construye**

- Al confirmarse el primer pago aparece el pendiente «Crear grupo de soporte» de esa cuenta.
- Campo para pegar el enlace del grupo y marcarlo como creado.
- El cliente ve ese enlace en su Ayuda.
- Ajuste del número de WhatsApp de asistencia.
- Lista de videos de capacitación: título, tema y enlace.

**Se da por hecha cuando:** Al primer pago el panel avisa que hay que crear el grupo de WhatsApp de esa cuenta y guarda su enlace; desde aquí también se cambian el número de asistencia y los videos.

**En celular:** El pendiente llega como aviso al celular del equipo y se resuelve pegando el enlace.

#### C4 · Tour de bienvenida con Redzy

**Tarea** · Plataforma · Módulo M4 · Depende de C1

**Qué se construye**

- Recorrido de 5 a 7 pasos: Bandeja, Contactos, Embudo, Redzy y Ayuda.
- Redzy señala cada zona con una frase corta.
- «Saltar» siempre visible.
- «Repetir tour» en Ayuda.
- Recuerda si la persona ya lo hizo.

**Se da por hecha cuando:** Redzy recorre las pantallas principales en pocos pasos; el tour es opcional, se puede saltar y repetir desde la ayuda.

**En celular:** Los pasos señalan la barra inferior (el Embudo, dentro de «Más») y caben a 375 px; se avanza con un toque o deslizando.

#### U5 · Aviso de instalar la app

**Arreglo** · Plataforma · Módulo M4 · Depende de C1

**Qué se construye**

- El aviso pasa de ventana que tapa todo a una franja.
- No aparece en el primer ingreso.

**Se da por hecha cuando:** El aviso de instalar se muestra como franja y no en el primer ingreso.

**En celular:** Toda la tarea es de celular.

#### U7 · Un solo nombre para la IA

**Arreglo** · Plataforma · Módulo M6 · Sin dependencias

**Qué se construye**

- Bot, IA, Agente y Redzy pasan a llamarse Redzy en bandeja, menú y pantalla de IA.
- «IA incluida» y «Mi propia IA» solo se usan al elegir el motor.
- Se respeta el nombre que cada cuenta puso a su agente.

**Se da por hecha cuando:** La IA se llama Redzy en todo el producto, salvo cuando la cuenta le puso un nombre propio a su agente.

**En celular:** Los rótulos nuevos caben en las pastillas del celular.

#### U9 · Barra inferior del celular

**Arreglo** · Plataforma · Módulo M9 · Depende de D1

**Qué se construye**

- «Perfil» pasa a llamarse «Más».
- La barra queda: Bandeja, Contactos, Redzy, Ayuda y «Más».
- Resumen se abre desde «Más».

**Se da por hecha cuando:** La barra del celular muestra Bandeja, Contactos, Redzy, Ayuda y «Más», y Resumen se abre desde «Más».

**En celular:** Toda la tarea es de celular.

#### U10 · Inicio de la cuenta vacía

**Arreglo** · Plataforma · Módulo M4 · Depende de C2

**Qué se construye**

- Mientras la cuenta esté incompleta, los primeros pasos van arriba del Resumen.

**Se da por hecha cuando:** El inicio de una cuenta vacía muestra los primeros pasos.

**En celular:** Los primeros pasos ocupan la primera vista del celular.

### Fabián · Tanda 3: Completar el plan

#### F1 · Revisión completa en celular

**Tarea** · Plataforma · Módulo M16 · Sin dependencias

**Qué se construye**

- Recorrer en un celular real y a 375 px: registro, bienvenida, tour, conexión, bandeja, Redzy, pago, bloqueo y ayuda.
- Lista de hallazgos con captura.
- Corregir cortes, montajes y botones tapados.
- Prueba automática del recorrido en tamaño de celular.

**Se da por hecha cuando:** El recorrido del cliente, del registro al pago, se completa en un celular sin pantallas cortadas.

**En celular:** Toda la tarea es de celular.

### Fabián · Tanda 4: Cierre

#### C3 · Aviso de primer contacto

**✔ Terminada** · **Tarea** · Plataforma · Módulo M6 · Sin dependencias

**Qué se construye**

- El chat distingue «aún no te ha escrito» de «ventana cerrada».
- En el primer caso ofrece iniciar con plantilla o con un flujo.

**Se da por hecha cuando:** El chat distingue «aún no te ha escrito» de «ventana cerrada» y permite iniciar con plantilla o flujo.

**En celular:** Los botones «Elegir plantilla» e «Iniciar con un flujo» van a todo el ancho, en el lugar de la caja de escribir.

#### U11 · Etapas en la ficha del celular

**✔ Terminada** · **Arreglo** · Plataforma · Módulo M7 · Sin dependencias

**Qué se construye**

- La ficha muestra la etapa actual y el número de las demás.

**Se da por hecha cuando:** La ficha en celular muestra solo la etapa actual, sin textos montados.

**En celular:** Toda la tarea es de celular.
