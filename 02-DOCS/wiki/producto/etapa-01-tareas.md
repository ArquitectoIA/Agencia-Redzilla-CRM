# Tareas · Etapa 01 · Plan Básico de Redzy

Actualizado el 13 de diciembre de 2026.

La etapa 01 son 27 tareas y 12 arreglos repartidos entre Edwin, Juan Pablo, Diego y Fabián. Cada tarea es un PR hacia `desarrollo` y se da por hecha solo cuando cumple su criterio, probada también en celular. Qué se construye y por qué está en el [PRD · Etapa 01 · Plan Básico de Redzy](etapa-01-prd.md).

## Orden y dependencias

La etapa sale en cuatro tandas; la primera deja a Redzy cobrando solo y con IA real.

| Tanda | Qué deja funcionando | Tareas |
| --- | --- | --- |
| 1. Poder cobrar | Registro, prueba, pago, bloqueo, conexión guiada, bienvenida e IA real | B0, A1, A2, A3, A4, A6, B1, C1, C2, D5, U1, U2, U3, U4 |
| 2. El diferencial | Asistente Redzy, auditoría, IA propia del cliente, límites y coexistencia | D1, D2, D3, D6, G2, G3, A5, B2, U5, U6, U7, U8, U9, U10 |
| 3. Completar el plan | Secuencias, preguntas con botones, lecciones, informes y revisión móvil | E1, E2, D4, G1, F1 |
| 4. Cierre | Lo que puede esperar sin frenar la venta | B3, C3, E3, E4, U11, U12 |

- B0 se envía primero: la respuesta depende de Meta y B1 no se puede publicar sin ella.
- A3 necesita A1 y A2; A4 y A6 necesitan A3.
- C2 necesita B1 para marcar «conecta tu WhatsApp».
- D2 va junto con D1.
- D5 queda lista antes de abrir el registro.

| Persona | Frente | Tareas | Arreglos | Total |
| --- | --- | --- | --- | --- |
| Edwin | Cuentas, administrador, asistente Redzy y auditoría | 8 | 2 | 10 |
| Juan Pablo | Cobro, bloqueo, límites, IA de cada cuenta e informes | 7 | 2 | 9 |
| Diego | WhatsApp, automatización e integraciones | 7 | 3 | 10 |
| Fabián | Bienvenida, primeros pasos y celular | 5 | 5 | 10 |

## Edwin: cuentas, administrador, asistente Redzy y auditoría

| Tarea | Qué es | Se da por hecha cuando | Dónde | Tanda |
| --- | --- | --- | --- | --- |
| A1 | Registro público | Una persona crea su cuenta desde la página de ingreso, verifica el correo y puede recuperar la contraseña, sin ayuda del equipo | Plataforma | 1 |
| A2 | Prueba de 5 días | Toda cuenta nueva arranca con 5 días y muestra cuánto le queda | Plataforma | 1 |
| A6 | Control de cuentas y pagos | El equipo ve de cada cuenta el estado (en prueba, activa, bloqueada), los días que le quedan y sus pagos de Bold, y puede extender la prueba, activar y suspender | Administrador | 1 |
| U2 | Precalificación con frases reales | La ficha del contacto muestra solo frases del cliente, nunca el texto interno del sistema | Plataforma | 1 |
| D1 | Asistente Redzy, versión 1 | Desde cualquier pantalla se le pide a la mascota Redzy una tarea en una frase, por texto o por voz; muestra lo que hará y la ejecuta tras el «sí», usando solo funciones que ya existen | Plataforma | 2 |
| D2 | Registro y deshacer | Cada acción de Redzy queda anotada con quién la aprobó y las reversibles tienen botón de deshacer | Plataforma | 2 |
| G2 | Auditoría de la cuenta | El dueño ve una lista de quién hizo qué y cuándo, sea una persona, la IA o Redzy, y la filtra por persona, fecha y tipo de acción | Plataforma | 2 |
| D6 | Llaves de IA de la plataforma | El equipo pone, prueba y cambia las llaves de la IA de arranque desde el panel, sin tocar el servidor, y ve qué cuentas usan la IA de arranque o la propia | Administrador | 2 |
| G3 | Auditoría del administrador | Queda registro de lo que el equipo de Redzy hace sobre cada cuenta (crear, extender prueba, suspender, cambiar llaves, entrar a verla) y se consulta desde el panel | Administrador | 2 |
| U8 | Administrador en celular | «Empresas» y «Consumo IA» aparecen en el menú móvil y cada empresa se ve como tarjeta | Administrador | 2 |

## Juan Pablo: cobro, bloqueo, límites, IA de cada cuenta e informes

| Tarea | Qué es | Se da por hecha cuando | Dónde | Tanda |
| --- | --- | --- | --- | --- |
| A3 | Cobro con Bold | El pago de 80.000 pesos se confirma solo, activa la cuenta por un mes y se renueva con el cobro recurrente de Bold | Plataforma | 1 |
| A4 | Bloqueo automático | Al vencer sin pago, la cuenta solo deja pagar y desconectar el WhatsApp; la IA y los envíos se detienen; al pagar vuelve todo | Plataforma | 1 |
| D5 | IA de arranque | Una cuenta recién creada responde con IA real sin configurar nada; al agotar el tope el chat pasa a la persona con un aviso | Plataforma | 1 |
| U1 | Sin IA de prueba en cuentas de clientes | Ninguna cuenta de cliente responde con la IA de prueba; queda solo para el equipo interno | Plataforma | 1 |
| A5 | Límites del plan | El sistema impide pasar de los topes de números, personas, contactos e IA, y avisa al llegar al 80 % | Plataforma | 2 |
| D3 | Conecta tu IA | Un cliente no técnico pega hasta tres llaves gratuitas siguiendo la guía, las prueba con un botón y ve su consumo sin términos técnicos | Plataforma | 2 |
| U6 | Pantalla de IA en lenguaje simple | La pantalla dice «IA incluida» o «Mi propia IA» y muestra el consumo en porcentaje del plan; lo técnico queda en «avanzado» | Plataforma | 2 |
| D4 | Preguntas sin respuesta | Lo que la IA no supo responder aparece como lección por aprobar | Plataforma | 3 |
| G1 | Informes básicos | Un solo tablero muestra chats atendidos, ventas, dónde se pierde la venta, quién atiende bien y lo que hicieron la IA y Redzy; los costos salen en pesos o en porcentaje del plan, y se lee bien en celular | Plataforma | 3 |

## Diego: WhatsApp, automatización e integraciones

| Tarea | Qué es | Se da por hecha cuando | Dónde | Tanda |
| --- | --- | --- | --- | --- |
| B0 | Aprobación de Redzy en Meta | La solicitud se envió con el video de demostración y lo demás que pida Meta, y Redzy quedó aprobado para ofrecer la conexión guiada | Trámite | 1, lo primero |
| B1 | Conexión guiada de WhatsApp | El cliente conecta su número con el asistente de Meta sin pegar ningún dato | Plataforma | 1 |
| U3 | Formulario técnico de canal a «avanzado» | El formulario que pide ID y token queda como opción avanzada, detrás de la conexión guiada | Plataforma | 1 |
| U4 | Flujos en celular | En celular el flujo se ve como lista de pasos, o avisa con claridad que se edita en computador | Plataforma | 1 |
| B2 | Coexistencia real | Un mensaje enviado desde la app del teléfono aparece en la bandeja y pausa la IA en ese chat. Exige cambiar antes la regla 12 de la constitución, que hoy dice «sin coexistencia» | Plataforma | 2 |
| E1 | Secuencias de seguimiento | Se programa una serie de mensajes con esperas por días y se detiene sola si el contacto responde | Plataforma | 3 |
| E2 | Preguntas con botones | Un flujo pregunta, espera la respuesta y la guarda en el contacto | Plataforma | 3 |
| B3 | Comprobar recepción | El cliente confirma con un mensaje de prueba que su número recibe, y obtiene enlace y código QR para compartir | Plataforma | 4 |
| E3 | Llaves de API y webhooks | El cliente crea y revoca llaves y da de alta webhooks desde Ajustes | Plataforma | 4 |
| U12 | Nombres sin repetir en automatizaciones | Al crear desde plantilla, la automatización recibe un nombre distinto o lo pide | Plataforma | 4 |

## Fabián: bienvenida, primeros pasos y celular

| Tarea | Qué es | Se da por hecha cuando | Dónde | Tanda |
| --- | --- | --- | --- | --- |
| C1 | Ventana de bienvenida | En el primer ingreso ofrece agendar la llamada gratis o explorar; sale antes que el aviso de instalar la app | Plataforma | 1 |
| C2 | Primeros pasos | La lista del inicio se marca sola al cumplir cada paso y desaparece al completarse | Plataforma | 1 |
| U5 | Aviso de instalar la app | Se muestra como franja y no en el primer ingreso | Plataforma | 2 |
| U7 | Un solo nombre para la IA | La IA se llama Redzy en la bandeja, el menú y la pantalla de IA | Plataforma | 2 |
| U9 | Barra inferior del celular | «Perfil» pasa a llamarse «Más» y Redzy tiene un sitio fijo en la barra | Plataforma | 2 |
| U10 | Inicio de la cuenta vacía | Mientras la cuenta esté incompleta, los primeros pasos van arriba del resumen | Plataforma | 2 |
| F1 | Revisión móvil completa | El recorrido del cliente, del registro al pago, se completa en un celular sin pantallas cortadas | Plataforma | 3 |
| C3 | Aviso de primer contacto | El chat distingue «aún no te ha escrito» de «ventana cerrada» y permite iniciar con plantilla o flujo | Plataforma | 4 |
| E4 | Botón de WhatsApp para la web | El cliente copia un código para su sitio y descarga un QR | Plataforma | 4 |
| U11 | Etapas en la ficha del celular | La ficha muestra solo la etapa actual y el número de las demás, sin textos montados | Plataforma | 4 |
