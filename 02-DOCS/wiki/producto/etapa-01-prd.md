# PRD · Etapa 01 · Plan Básico de Redzy

Actualizado el 13 de diciembre de 2026.

La etapa 01 convierte a Redzy en un producto que se vende solo: el cliente se registra, prueba 5 días, conecta su WhatsApp, recibe IA que trabaja desde el primer minuto y paga 80.000 pesos al mes con Bold; si no paga, la cuenta se bloquea sola.

## Cómo queda el plan Básico

El Básico de Redzy cuesta 80.000 pesos al mes, se prueba gratis 5 días y se cobra solo cada mes con Bold. Incluye un número de WhatsApp y a Redzy trabajando desde el primer día: la IA atiende y ejecuta tareas, y la persona aprueba.

| Qué incluye | Cómo queda | Estado |
| --- | --- | --- |
| Registro y prueba | El cliente crea su cuenta solo y tiene 5 días gratis con contador visible | Se construye |
| Pago | 80.000 pesos al mes con cobro recurrente de Bold, desde el celular | Se construye |
| Cuenta vencida | Se bloquea sola: solo deja pagar o desconectar el WhatsApp; al pagar vuelve todo | Se construye |
| WhatsApp | 1 número, conectado con el asistente de Meta y conservando la app del teléfono | Se construye |
| Bienvenida | Ventana con llamada gratis o explorar, y lista de primeros pasos que se marca sola | Se construye |
| Bandeja de chats | Reparto a asesores, etiquetas, filtros, notas, respuestas rápidas, adjuntos y mensajes programados | Ya existe |
| Embudo y seguimientos | Varios embudos, etapas, oportunidades y compromisos con fecha | Ya existe |
| Plantillas y difusiones | Crear, sincronizar con Meta, enviar o programar, con resultado por destinatario | Ya existe |
| Flujos | Editor visual; se suman secuencias por días y preguntas con botones | Existe y se amplía |
| La IA atiende | Responde, etiqueta, resume y aprende; arranca en modo entrenamiento | Ya existe |
| Redzy, el asistente | La mascota de Redzy hace por el cliente las tareas manuales que la plataforma ya permite: se le pide en una frase, muestra lo que hará y la ejecuta tras el «sí» | Se construye |
| IA de la cuenta | IA de arranque incluida con tope diario, y opción de conectar la llave propia gratis | Existe y se simplifica |
| Informes | Un tablero con lo básico y relevante: chats atendidos, ventas, dónde se pierde la venta, quién atiende bien y lo que hicieron la IA y Redzy | Existe y se simplifica |
| Auditoría | Registro de quién hizo qué y cuándo, sea una persona, la IA o Redzy, visible para el dueño de la cuenta | Se guarda por dentro; falta la pantalla |
| Equipo | Hasta 3 personas, por confirmar | Existe; falta el límite |
| Contactos | Hasta 5.000 activos al mes, por confirmar; importar y exportar | Existe; falta el límite |
| Celular | App instalable, avisos al teléfono y Redzy al alcance del pulgar | Existe y se pule |
| Para crecer | Llaves de API, webhooks, botón de WhatsApp para la web y código QR | Se construye |

Queda para planes superiores, sin borrar nada de lo ya hecho: Messenger, Instagram, Telegram y chat web completo, varios números, llamadas, roles a medida, SMS, integraciones con tiendas y con Zapier, Make o n8n, citas, catálogo y traducción.

### Recorrido del cliente

1. **Registro.** Crea su cuenta con correo y contraseña y la verifica. Empiezan los 5 días.
2. **Bienvenida.** Una ventana le ofrece agendar una llamada gratis o explorar por su cuenta.
3. **Primeros pasos.** El inicio muestra una lista corta que se marca sola.
4. **Conexión de WhatsApp.** Sigue el asistente de Meta sin pegar datos.
5. **IA lista.** La cuenta ya responde con la IA de arranque; Redzy le ofrece conectar su propia IA en tres pasos.
6. **Primer chat atendido.** Ve a la IA responder, etiquetar y dejar nota; corrige y la IA aprende.
7. **Primera tarea con Redzy.** Le pide algo al asistente, ve la vista previa y aprueba.
8. **Día 4 y día 5.** Un contador y un aviso le recuerdan el pago; paga con Bold.
9. **Si no paga.** La cuenta se bloquea sola hasta que pague.

### Comportamiento ARM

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
| Aprendizaje de la IA | Propone lecciones a partir de las correcciones | Convierte las preguntas sin respuesta en lecciones | Cada lección |

Reglas de Redzy:

- Redzy es la mascota y el asistente: una sola cara, un solo nombre y un lugar fijo en la app.
- Redzy no crea funciones nuevas: ejecuta lo que la plataforma ya permite hacer a mano, con los permisos de quien se lo pide.
- Redzy propone, muestra lo que hará, la persona aprueba, queda en la auditoría y se puede deshacer.
- Nada que envíe mensajes a clientes sale sin un «sí» de la persona.
- La IA que atiende se suelta sola tras 30 respuestas revisadas y 90 % de acierto.
- Si la IA no está disponible, el chat queda para la persona con un aviso; nunca responde una IA de prueba.

## Desarrollos en la plataforma

La plataforma es la app que usa el cliente. Necesita 23 desarrollos y 11 arreglos de experiencia; cada uno entra por PR a `desarrollo` y se da por hecho solo cuando cumple su criterio, probado también en celular.

### Cuenta, prueba y pago

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| A1 | Registro público | Una persona crea su cuenta desde la página de ingreso, verifica el correo y puede recuperar la contraseña, sin ayuda del equipo |
| A2 | Prueba de 5 días | Toda cuenta nueva arranca con 5 días y muestra cuánto le queda |
| A3 | Cobro con Bold | El pago de 80.000 pesos se confirma solo, activa la cuenta por un mes y se renueva con el cobro recurrente de Bold |
| A4 | Bloqueo automático | Al vencer sin pago, la cuenta solo deja pagar y desconectar el WhatsApp; la IA y los envíos se detienen; al pagar vuelve todo |
| A5 | Límites del plan | El sistema impide pasar de los topes de números, personas, contactos e IA, y avisa al llegar al 80 % |

### Conexión de WhatsApp

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| B1 | Conexión guiada | El cliente conecta su número con el asistente de Meta sin pegar ningún dato; el formulario manual queda como opción avanzada |
| B2 | Coexistencia real | Un mensaje enviado desde la app del teléfono aparece en la bandeja y pausa la IA en ese chat. Exige cambiar antes la regla 12 de la constitución, que hoy dice «sin coexistencia» |
| B3 | Comprobar recepción | El cliente confirma con un mensaje de prueba que su número recibe, y obtiene enlace y código QR para compartir |

### Bienvenida

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| C1 | Ventana de bienvenida | En el primer ingreso ofrece agendar la llamada gratis o explorar; sale antes que el aviso de instalar la app |
| C2 | Primeros pasos | La lista del inicio se marca sola al cumplir cada paso y desaparece al completarse |
| C3 | Aviso de primer contacto | El chat distingue «aún no te ha escrito» de «ventana cerrada» y permite iniciar con plantilla o flujo |

### Redzy e IA

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| D1 | Asistente Redzy, versión 1 | Desde cualquier pantalla se le pide a la mascota Redzy una tarea en una frase, por texto o por voz; muestra lo que hará y la ejecuta tras el «sí», usando solo funciones que ya existen |
| D2 | Registro y deshacer | Cada acción de Redzy queda anotada con quién la aprobó y las reversibles tienen botón de deshacer |
| D3 | Conecta tu IA | Un cliente no técnico pega hasta tres llaves gratuitas siguiendo la guía, las prueba con un botón y ve su consumo sin términos técnicos |
| D4 | Preguntas sin respuesta | Lo que la IA no supo responder aparece como lección por aprobar |
| D5 | IA de arranque | Una cuenta recién creada responde con IA real sin configurar nada; al agotar el tope el chat pasa a la persona con un aviso |

Tareas que hace el asistente en la versión 1: crear y aplicar etiquetas a un grupo de chats, mover contactos de etapa, programar un mensaje o un seguimiento, dejar una difusión en borrador, armar un flujo a partir de una descripción, resumir el día y sugerir la plantilla cuando la ventana de 24 horas está cerrada. No hace nada que la persona no pueda hacer a mano en la plataforma.

### Automatización y crecimiento

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| E1 | Secuencias de seguimiento | Se programa una serie de mensajes con esperas por días y se detiene sola si el contacto responde |
| E2 | Preguntas con botones | Un flujo pregunta, espera la respuesta y la guarda en el contacto |
| E3 | Llaves de API y webhooks | El cliente crea y revoca llaves y da de alta webhooks desde Ajustes |
| E4 | Botón de WhatsApp para la web | El cliente copia un código para su sitio y descarga un QR |

### Informes y auditoría

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| G1 | Informes básicos | Un solo tablero muestra chats atendidos, ventas, dónde se pierde la venta, quién atiende bien y lo que hicieron la IA y Redzy; los costos salen en pesos o en porcentaje del plan, y se lee bien en celular |
| G2 | Auditoría de la cuenta | El dueño ve una lista de quién hizo qué y cuándo, sea una persona, la IA o Redzy, y la filtra por persona, fecha y tipo de acción |

### Celular

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| F1 | Revisión móvil completa | El recorrido del cliente, del registro al pago, se completa en un celular sin pantallas cortadas |

### Arreglos de experiencia

| N.º | Arreglo | Va con |
| --- | --- | --- |
| U1 | Ninguna cuenta de cliente responde con la IA de prueba | D5 |
| U2 | La precalificación muestra solo frases reales del cliente | Tanda 1 |
| U3 | El formulario técnico de canal pasa a «avanzado» | B1 |
| U4 | Los flujos se ven como lista de pasos en celular | Tanda 1 |
| U5 | El aviso de instalar la app es una franja y no sale en el primer ingreso | C1 |
| U6 | La pantalla de IA habla en lenguaje simple y en porcentaje del plan | D3 |
| U7 | La IA se llama Redzy en todo el producto | Tanda 2 |
| U9 | «Perfil» pasa a llamarse «Más» y Redzy tiene sitio fijo en la barra | D1 |
| U10 | El inicio de una cuenta vacía muestra los primeros pasos | C2 |
| U11 | La ficha en celular muestra solo la etapa actual | Tanda 4 |
| U12 | Las automatizaciones creadas desde plantilla no repiten nombre | Tanda 4 |

## Desarrollos en el administrador

El administrador es el panel del equipo de Redzy para crear y controlar todas las cuentas. Hoy ya tiene «Empresas» (crear cuentas, plan, renovación, suspender) y «Consumo IA»; le faltan 3 desarrollos, 1 arreglo y 1 trámite con Meta.

| Tarea | Desarrollo | Se da por hecho cuando |
| --- | --- | --- |
| A6 | Control de cuentas y pagos | El equipo ve de cada cuenta el estado (en prueba, activa, bloqueada), los días que le quedan y sus pagos de Bold, y puede extender la prueba, activar y suspender |
| D6 | Llaves de IA de la plataforma | El equipo pone, prueba y cambia las llaves de la IA de arranque desde el panel, sin tocar el servidor, y ve qué cuentas usan la IA de arranque o la propia |
| G3 | Auditoría del administrador | Queda registro de lo que el equipo de Redzy hace sobre cada cuenta (crear, extender prueba, suspender, cambiar llaves, entrar a verla) y se consulta desde el panel |
| U8 | Administrador en celular | «Empresas» y «Consumo IA» aparecen en el menú móvil y cada empresa se ve como tarjeta |
| B0 | Aprobación de Redzy en Meta (trámite) | La solicitud se envió con el video de demostración y lo demás que pida Meta, y Redzy quedó aprobado para ofrecer la conexión guiada |

Desde el administrador también se fijan el precio y los límites de cada plan, que la plataforma aplica con A3 y A5. El equipo no entra a los chats de una cuenta sin que quede registro.

## Quién lo construye

El reparto por persona, el orden y las dependencias están en el documento [Tareas · Etapa 01 · Plan Básico de Redzy](etapa-01-tareas.md).

## Decisiones pendientes

Estas decisiones cambian lo que se construye y las toma la persona responsable del producto. Ya está decidido que la cuenta arranca con la IA de arranque de Redzy más la opción de llave propia, y que el cobro mensual usa el recurrente de Bold.

- [ ] Límites finales del Básico: personas, contactos activos y tope diario de IA de arranque.
- [ ] Si más adelante la IA incluida pasa a llave de pago dentro de los 80.000 o se vende aparte.
- [ ] Si el asistente Redzy consume del mismo tope de IA que la atención de chats.
- [ ] Si la prueba pide datos de pago al inicio o solo al terminar.
- [ ] Si además del pago mensual hay pago anual con descuento.
- [ ] Qué pasa con los mensajes que llegan a una cuenta bloqueada y cuánto tiempo se guardan sus datos.
- [ ] Quién atiende la llamada gratis de bienvenida y con qué agenda.
- [ ] Quién graba el video para Meta.
- [ ] Fecha objetivo de la etapa 01, y si Camilo entra en el reparto.
- [ ] Si se cambia la regla 12 de la constitución del proyecto para permitir la coexistencia con la app del teléfono (tarea B2); hoy la regla dice «sin coexistencia».
