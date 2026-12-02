# PRD · Proyecto Pingüino (Redzy)

**CRM omnicanal de marca blanca con tracking y atribución de ventas**

| | |
|---|---|
| Versión | 1.0 · 1 de diciembre de 2026 |
| Fuente | `assets/Proyecto_Pinguino_CRM_omnicanal_final.pdf` (Daniel, 30 de noviembre de 2026, 85 páginas) |
| Nombre | «Proyecto Pingüino» es el nombre del proyecto; el producto se publica como **Redzy** |
| Documentos hermanos | [requisitos-resumen.md](requisitos-resumen.md) · [arquitectura.md](arquitectura.md) · [roadmap.md](roadmap.md) |

> **Cómo leer este documento.** Todo lo que dice sale del PDF, salvo dos cosas marcadas de forma expresa: la columna «Estado» (tomada de `requisitos-resumen.md`, no comprobada contra el código al escribir este PRD) y la sección 13, que lista lo que el PDF deja sin definir o donde el proyecto ya se apartó de él.

---

## 1. Resumen

Redzy une todos los canales de mensajería de una empresa en una sola bandeja con CRM y **mide qué anuncio o activo digital trajo cada venta**, incluida una URL orgánica, la ficha de Google o una respuesta de ChatGPT.

Es de **marca blanca**: cada agencia o empresa la usa con su propio logo y colores, y cada cliente final tiene un espacio aislado con varias webs, números de WhatsApp, tiendas online, llaves Bre-B y cuentas de Wompi.

Reúne en un producto lo que hoy está repartido en varios:

| Módulo | Qué hace |
|---|---|
| Canales | WhatsApp (varios números por cuenta), Instagram, Messenger, chat web y formularios; después TikTok, email, SMS y voz |
| Bandeja y CRM | Conversaciones con barra lateral de resumen y etiquetas automáticas, siguiente acción, embudo, seguimientos, citas y difusiones |
| Agente de IA | Uno por cuenta: responde, enruta, etiqueta, precalifica, califica y pasa a un asesor |
| Identidad | Une todos los identificadores de una persona bajo un `person_id` |
| Atribución | Une anuncio o activo, visita, clic y conversación; asigna método y nivel de confianza. Incluye todo lo que hoy hace Trackly |
| Pagos | Rota llaves Bre-B y cuentas de Wompi con tope mensual y confirma el pago sin intervención humana |
| E-commerce | Conecta una o varias tiendas por Google Tag Manager: pedidos, carritos abandonados y catálogo |
| Emisor de conversiones | El único que reporta leads y ventas a Meta, Google y TikTok |
| Marca blanca y apps | Logo, colores, roles y cuentas por cliente; PWA instalable en Android e iOS |

**La regla de diseño que manda sobre todo:** un `person_id` propio que no dependa del teléfono.

## 2. Problema

Las empresas que venden por chat con anuncios no pueden saber qué anuncio les trajo cada venta, porque el contacto llega por un canal, paga por otro y casi nunca hay un identificador común.

Datos del piloto (un cliente que vende por WhatsApp e Instagram con anuncios de Meta, contactos del 1 al 25 de noviembre de 2026):

- 5.497 contactos y 116 ventas ganadas (2,1 %).
- 1.395 contactos (25 %) llegaron **sin teléfono**, como IDs de Instagram o Messenger; solo 1 tenía email.
- De las 116 ventas, 72 se unieron con el sistema de pagos del cliente, y las 72 tenían teléfono. De las 44 restantes, 34 no tenían teléfono.
- El 22 % de los contactos quedó sin evidencia suficiente de origen; solo 26 pasaron por la web con un código de clic.
- Evidencia de atribución: exacta o alta en 64 ventas, media en 15 y baja en 36.
- 590 oportunidades estaban en «Proceso de cierre» por 528 M COP y solo 3 en «Pago recibido»: reportar ventas por etapa inflaría lo que ve Meta.

**Conclusión del PDF:** sin un ID común, cada canal nuevo agrega contactos que no se pueden unir a una venta. Ninguna herramienta del mercado une la identidad entre canales y la entrega a un motor de atribución propio; ese es el hueco que llena el producto.

## 3. Objetivos y métricas

### 3.1 Objetivo de la fase 1

Una sola cosa: **que toda venta pagada llegue a la atribución con su `person_id`, en cualquier cliente.**

| Indicador | Piloto (1–25 nov 2026) | Meta al cerrar la fase 1 |
|---|---|---|
| Ventas ganadas vinculadas al sistema de pagos del cliente | 72 de 116 (62 %) | 95 % o más |
| Ventas con atribución exacta o alta | 64 de 116 (55 %) | 80 % o más |
| Contactos sin evidencia de origen | 1.185 de 5.497 (22 %) | Menos de 10 % |
| Contactos sin teléfono ni identidad unida | 1.395 de 5.497 (25 %) | Menos de 15 % |
| Ventas ganadas sin servicio definido | 30 de 116 (26 %) | 0 |
| Compras duplicadas enviadas a Meta | No se medía | 0 |

**Compuerta:** si la fase 1 no logra el 95 %, no se suman canales ni clientes, porque solo agregarían contactos que no se pueden atribuir. El PDF habla de dos compuertas y las presenta como propuestas (ver 13.1).

### 3.2 Experiencia (modelo HEART)

Las metas numéricas se fijan al cerrar el piloto.

| Dimensión | Métrica |
|---|---|
| Felicidad | Encuesta corta mensual a asesores y gerentes dentro de la app |
| Compromiso | Días activos por asesor y conversaciones atendidas por día |
| Adopción | Cuentas con WhatsApp, una web y su agente conectados en la primera semana |
| Retención | Cuentas activas al tercer mes |
| Éxito en la tarea | Tiempo de primera respuesta, tiempo para cobrar y porcentaje de ventas con `person_id` |

## 4. Fuera de alcance

- **Cómo se cobra el producto** (planes, precios, facturación a agencias): fuera del alcance por ahora.
- **Coexistencia de WhatsApp** con la app WhatsApp Business: no. Todos los números van solo por la API.
- **WhatsApp no oficial** (Baileys, WhatsApp Web): nunca en producción.
- **Extensión de Chrome de Trackly** para WhatsApp Web: se retira.
- **App nativa en tiendas:** solo si hace falta, en fase 3. El producto es una PWA.
- **Reemplazar la tienda online o el ERP:** el producto se conecta a ellos, no los sustituye.
- **Leer el correo del cliente:** la plataforma no pide acceso al buzón; solo recibe avisos reenviados.
- **Acompañamiento** (diagnóstico, implementación y revisión mensual): es un servicio de la agencia, no del software.
- **Dominio propio por agencia:** la app se sirve desde el dominio de la plataforma.

## 5. Usuarios y roles

Tres niveles: quien opera la plataforma, las agencias que la revenden con su nombre, y las cuentas de los clientes finales con sus equipos.

| Rol | Qué necesita | Qué ve |
|---|---|---|
| Operador | Administrar todas las empresas y el consumo de IA | Panel central |
| Agencia | Dar de alta clientes y comparar cuentas | Sus cuentas, uso, ventas atribuidas y cuentas en riesgo |
| Gerente | Saber si llega a la meta, dónde se pierde la venta y cómo trabaja el equipo | Todo su equipo, informes, agente y ajustes |
| Asesor | Responder y vender sin leer todo el chat | Solo lo suyo: bandeja, oportunidades y seguimientos; sin resultados ni ajustes |
| Cliente final | Que le respondan rápido y pagar fácil | No usa la plataforma; conversa por su canal |

Nunca se comparte un número, un dataset ni una persona entre cuentas.

## 6. Principios de producto (no negociables)

1. **`person_id` como llave.** El teléfono es un identificador más, nunca la llave. El BSUID se guarda desde el primer webhook.
2. **Un solo emisor de conversiones.** Meta no deduplica los eventos de mensajería: solo el emisor reenvía, siempre con un `event_id` estable.
3. **La compra se reporta con el pago, no con la etapa «Ganado».**
4. **Solo lo exacto se une solo.** Uniones de identidad y vínculos de venta automáticos únicamente con coincidencia exacta; lo demás lo confirma una persona.
5. **La IA sugiere y la persona decide** lo que no se puede devolver: uniones, pagos dudosos y descuentos.
6. **El flujo no se detiene 24/7.** El agente atiende siempre; si el asesor no responde a tiempo, la conversación pasa a otro.
7. **El pantallazo nunca confirma un pago.** «Pagado» significa confirmado por el banco o por Wompi.
8. **Sin evidencia no se inventa el origen.** Se marca «sin resolver».
9. **Solo la Cloud API oficial de WhatsApp.**
10. **Solo licencias que permiten revender** (MIT y Apache en el núcleo).
11. **La plataforma carga con la complejidad.** El asesor nunca elige el origen de una venta.

## 7. Requisitos funcionales

Leyenda de estado: ✅ hecho · 🟡 parcial · ⏳ pendiente · — sin dato.

El estado sale de `requisitos-resumen.md` y `roadmap.md`, que describen módulos enteros. Al bajarlo a cada requisito hay lectura propia, sobre todo en los 🟡; ninguno se comprobó contra el código. Sirve de orientación, no de inventario.

### 7.1 Canales

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| CAN-1 | WhatsApp por Cloud API, con la plataforma como Tech Provider de Meta; varios números por cuenta, todos en el mismo portafolio de negocio | 1 | ✅ |
| CAN-2 | Ventana de 24 h visible; fuera de ella solo plantilla | 1 | ✅ |
| CAN-3 | Alta de WhatsApp, Instagram y Messenger en un solo flujo (Embedded Signup v4); el cliente opera el mismo día | 1 | ⏳ |
| CAN-4 | Instagram DM (IGSID) y Messenger (PSID), con el `referral` del anuncio | 1 | 🟡 |
| CAN-5 | Chat web propio: widget en cada web y landing; el contacto nace con su `visit_id` | 1 | ✅ |
| CAN-6 | Formularios y Lead Ads de Meta, Google y TikTok por webhook | 1 | — |
| CAN-7 | Ficha de Google: UTM fijo por ficha y número rastreable para llamadas | 1 | — |
| CAN-8 | Toda conversación guarda la web o el número por el que entró; si alguien que ya existe escribe a otro número, no se crea otra persona y la barra avisa | 1 | — |
| CAN-9 | Llamadas de WhatsApp desde la ficha o atendidas por un agente de voz | 2 | ⏳ |
| CAN-10 | TikTok DM, email, SMS y llamada telefónica | 3 | ⏳ |
| CAN-11 | RCS y Apple Messages: vigilar. Telegram, LINE, Viber y WeChat: según el mercado | — | — |

### 7.2 Identidad

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| IDN-1 | Un `person_id` por persona, único dentro de cada cuenta | 1 | ✅ |
| IDN-2 | Guardar por persona: teléfono E.164, BSUID, BSUID padre, IGSID, PSID, ID de TikTok, email y `visit_id` | 1 | ✅ |
| IDN-3 | Los códigos de clic y el código `WA_` se guardan **en la oportunidad**, no solo en el contacto | 1 | ⏳ |
| IDN-4 | Unión automática solo si es exacta: mismo teléfono, BSUID, IGSID o PSID, o código de clic en el primer mensaje | 1 | ✅ |
| IDN-5 | Unión declarada: la persona escribe su teléfono o email y el agente lo extrae | 1 | — |
| IDN-6 | Unión por puente: «seguir por WhatsApp» con un código de un solo uso que vence pronto | 1 | ⏳ |
| IDN-7 | Unión sugerida (nombre y tiempo): solo se propone al asesor | 1 | ✅ |
| IDN-8 | Cambio de número o de nombre de usuario (`user_changed_number`, `user_changed_user_id`) sin crear otra persona | 2 (ver 13.2) | 🟡 |
| IDN-9 | Responder y enviar plantillas al BSUID cuando no hay teléfono; para autenticación, pedir el teléfono en el chat | 1 | — |
| IDN-10 | Conservar IGSID y PSID aunque la persona pase a WhatsApp | 1 | — |

### 7.3 Atribución y emisor de conversiones

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| ATR-1 | Píxel por web (el tracker de Trackly): visitante, visita y sesión; sesión de 30 minutos; toques guardados 90 días; primer toque, último y último no directo | 1 | ⏳ |
| ATR-2 | Capturar UTM validados y nueve códigos de clic (`gclid`, `gbraid`, `wbraid`, `fbclid`, `msclkid`, `ttclid`, `li_fat_id`, `twclid`, `sccid`), más `ctwa_clid`, IGSID y PSID por webhook | 1 | ⏳ |
| ATR-3 | Código `WA_` (más doce caracteres) en el texto prellenado, que une la visita con la conversación | 1 | ⏳ |
| ATR-4 | Clasificar cada visita (pago, orgánica, social, email, referida, directa) con confianza alta, media o baja y una nota que explica el porqué | 1 | ⏳ |
| ATR-5 | Modelo: el crédito va al último toque de marketing no directo verificable; sin toque web, al `ctwa_clid`; sin evidencia, «sin resolver» | 1 | ⏳ |
| ATR-6 | Fuentes orgánicas: Google orgánico, ficha de Google, ChatGPT, Gemini y Perplexity, con reglas de fuente | 1 | ⏳ |
| ATR-7 | Línea de tiempo de la persona y conciliación de ventas sin coincidencia, con cola de revisión | 1 | ⏳ |
| ATR-8 | Emisor único: Meta CAPI para mensajería, importación offline de Google Ads (antes de 90 días del clic) y TikTok Events API (dentro de 62 días) | 1 | ⏳ |
| ATR-9 | Registro de lo enviado, visible para cada cliente; un dataset de Meta, una cuenta de Google Ads y un píxel de TikTok por cuenta, con tokens cifrados | 1 | ⏳ |
| ATR-10 | Ver el anuncio de Meta que trajo a la persona (miniatura, texto, campaña, fecha del clic); la imagen se copia al recibirla | 1 | ⏳ |
| ATR-11 | Gasto por anuncio (Insights de Meta) para calcular costo por lead, costo por venta y ROAS con ventas reales | 1 | ⏳ |
| ATR-12 | Anuncio y palabra clave de Google a partir del `gclid`, con consulta nocturna; Performance Max solo como campaña y grupo de recursos | 2 | ⏳ |
| ATR-13 | Enlaces cortos rastreables por asesor, campaña o afiliado | 3 | ⏳ |

### 7.4 Bandeja, CRM y pantallas

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| CRM-1 | Bandeja de tres columnas: lista de chats, conversación y barra lateral. Notas internas, adjuntos, audios, respuestas rápidas con «/», vistas con contador y filtros por canal, número, etapa, responsable y etiqueta | 1 | ✅ |
| CRM-2 | Barra lateral que no se llena a mano: resumen, etiquetas automáticas, origen y confianza, oportunidad, siguiente acción, identidad, pagos y pedidos, interruptor del agente, notas y línea de tiempo | 1 | ✅ parcial (sin origen ni pagos) |
| CRM-3 | Etiquetas automáticas de un catálogo cerrado por cuenta; cada una guarda quién la puso y con qué confianza | 1 | ✅ |
| CRM-4 | Siguiente acción arriba de cada chat: qué, quién y para cuándo; sugerida por la IA con su motivo; aviso si falta | 1 | ✅ |
| CRM-5 | Inicio del gerente (ventas contra la meta, «Requiere su atención») y «Mi día» del asesor | 1 | ✅ |
| CRM-6 | Contactos: búsqueda, filtros, creación manual e importación desde archivo | 1 | — |
| CRM-7 | Embudo Kanban con arrastre, días en la etapa, estancadas resaltadas (7 días por defecto) y valor esperado; vista de lista | 1 | ✅ |
| CRM-8 | Ganado pide el valor; perdido pide el motivo de una lista. Se renombran pero no se borran | 1 | — |
| CRM-9 | Seguimientos: tareas con fecha por cliente, vencidos, hoy y próximos | 1 | ✅ |
| CRM-10 | Plantillas con variables enviadas a aprobación de Meta; lista de bajas; «baja» o «stop» sacan a la persona de las promociones | 1 | 🟡 |
| CRM-11 | Hoja de vida del cliente: resumen de la relación escrito por la IA, precalificación, identificadores, origen, compras y pagos, oportunidades, conversaciones, notas, consentimientos y línea de tiempo | 1 | — |
| CRM-12 | Proceso guiado por etapa (datos obligatorios antes de avanzar), guiones por servicio, metas por asesor y equipo | 1 | — |
| CRM-13 | Automatizaciones «cuando pase esto, haz esto» | 1 | ✅ |
| CRM-14 | Ficha a medida: campos personalizados y orden de bloques, sin código | 1 | — |
| CRM-15 | Revisión de datos y fusión de fichas duplicadas con todo su historial | 1 | — |
| CRM-16 | Auditoría: quién cambió qué y cuándo, con permisos por rol y por campo | 1 | — |
| CRM-17 | Ajustes de la cuenta: estado de canales, modelos de IA, marca, meta del mes, medios de cobro, nombre de la venta, respuestas rápidas, equipo por invitación | 1 | 🟡 |
| CRM-18 | Citas y agenda: calendario, horarios por día, bloqueo, y el agente agenda solo dentro de esos horarios | 2 | ⏳ |
| CRM-19 | Pronóstico, secuencias de seguimiento, aprobaciones, inteligencia de conversación, llamadas grabadas, agenda por enlace, mejor momento para escribir, territorios, cotizaciones en PDF y entorno de pruebas | 2 | ⏳ |

### 7.5 Agente de IA

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| IA-1 | Un agente por cuenta, con instrucciones, tono, base de conocimiento, catálogo de etiquetas y criterios propios | 1 | ✅ |
| IA-2 | Responde, enruta (por servicio, ciudad, idioma, número y turno), etiqueta, precalifica, califica y pasa a humano | 1 | ✅ |
| IA-3 | Atajo a humano en cualquier paso: si la persona lo pide, se queja o el agente no está seguro. Deja una nota interna con el resumen | 1 | ✅ |
| IA-4 | Precalificación: pregunta solo los criterios que faltan, uno a la vez y sin formularios; descarta con respeto; guarda cada respuesta con su frase de origen | 1 | ✅ |
| IA-5 | Varios puntajes por cuenta (por ejemplo ajuste al perfil e intención), con el motivo de cada punto | 1 | — |
| IA-6 | Al cumplir los criterios de lead calificado, mueve la etapa y emite `QualifiedLead`. Qué es un lead calificado lo define cada cliente | 1 | 🟡 |
| IA-7 | Siempre dos modelos, principal y de respaldo, de proveedores distintos; el respaldo entra solo cuando el principal falla | 1 | ✅ |
| IA-8 | Registro de consumo por llamada: cuenta, conversación, tarea, modelo, tokens y precio vigente. Tope mensual de gasto por cuenta | 1 | ✅ |
| IA-9 | Interruptor general y por conversación; espera para agrupar mensajes seguidos; se pausa solo cuando responde un asesor | 1 | — |
| IA-10 | Se limita al negocio de cada cuenta y nunca da precios ni llaves que no estén en su base | 1 | — |
| IA-11 | Historial de versiones del agente para volver a una anterior | 1 | — |
| IA-12 | Laboratorio: clientes simulados conversan con el agente y un evaluador puntúa antes de publicar cambios | 2 | ⏳ |

### 7.6 Reparto, tiempos de respuesta y comisiones

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| REP-1 | Tiempo máximo de respuesta humana por cuenta; sugerido 5 minutos para leads nuevos y 15 para conversaciones en curso, en horario de atención | 1 | ✅ |
| REP-2 | Si el asesor no responde a tiempo, la conversación y la oportunidad pasan a otro asesor conectado del mismo equipo, por turno, carga y puntaje de atención | 1 | ✅ |
| REP-3 | Desconectarse no libera las conversaciones; el tiempo sigue corriendo | 1 | ✅ |
| REP-4 | Ausencia programada: pasan a un asesor de cobertura sin penalizar | 1 | — |
| REP-5 | Sin asesores conectados: el agente atiende y la conversación queda «Sin asignar» con prioridad. Fuera de horario no corre el tiempo | 1 | — |
| REP-6 | Si nadie responde, el aviso sube al gerente y luego al administrador | 1 | — |
| REP-7 | Puntaje de atención de 0 a 100 por asesor, que ordena el reparto y avisa al gerente bajo un umbral | 1 | ✅ |
| REP-8 | Registro de reasignaciones que nadie puede editar (hora, tiempo vencido y estado del asesor) | 1 | ✅ |
| REP-9 | Ventas compartidas: reparto por porcentaje entre quienes atendieron (partes iguales por defecto, ajustable por el gerente, suma 100 %); vale para comisiones y metas | 1 | — |
| REP-10 | Tras una reasignación por no responder, el 100 % es de quien cierra | 1 | — |
| REP-11 | Encuesta de satisfacción al cerrar y SLA por cliente | 2 | ⏳ |

### 7.7 Pagos con Bre-B y Wompi

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| PAG-1 | Varios medios de cobro por cuenta (llaves Bre-B y cuentas de Wompi), cada uno con tope mensual en COP, orden y estado; secretos cifrados | 1 | ⏳ |
| PAG-2 | Tope con margen por debajo del límite real; no se aparta cupo al entregar un cobro | 1 | ⏳ |
| PAG-3 | Cupo disponible = tope menos todo lo recibido en el mes, tenga o no cobro en el CRM | 1 | ⏳ |
| PAG-4 | Rotación: entre los medios activos con cupo suficiente, el siguiente al último usado. Si ninguno tiene cupo, se avisa al gerente y no se entrega medio | 1 | ⏳ |
| PAG-5 | Medio agotado hasta el primer día del mes siguiente, 00:00 hora de Bogotá | 1 | ⏳ |
| PAG-6 | Bre-B: confirmación por correo del banco reenviado automáticamente a un buzón dedicado por cuenta; solo cuenta con firma DKIM válida del banco | 1 | ⏳ |
| PAG-7 | Bre-B: extraer monto, fecha, llave, nombre enmascarado y número de operación, con plantilla por banco e IA de respaldo; alerta si un aviso no se puede leer | 1 | ⏳ |
| PAG-8 | Bre-B: emparejar por llave y monto. Un candidato confirma; varios van a revisión; ninguno va a «Pagos sin cobro» | 1 | ⏳ |
| PAG-9 | Dos cobros iguales en Bre-B: primero otra llave; como último recurso, un monto único de 1 a 99 pesos | 1 | ⏳ |
| PAG-10 | Wompi: enlace de un solo uso con monto exacto y vencimiento; confirmar solo con evento `transaction.updated` en estado APPROVED y checksum válido (`X-Event-Checksum`); cada transacción se procesa una sola vez | 1 | ⏳ |
| PAG-11 | «Pagos sin cobro»: no son venta ni se reportan a anuncios; sí cuentan para el tope y quedan listados hasta el cierre del mes | 1 | ⏳ |
| PAG-12 | Lista de cobros abiertos por medio; anular en un clic | 1 | ⏳ |
| PAG-13 | Permitir pagos parciales del mismo cobro (por los límites propios de cada banco) | 1 | ⏳ |
| PAG-14 | Meta de experiencia: cobrar por Bre-B o Wompi en tres toques | 1 | ⏳ |

### 7.8 Difusiones por WhatsApp

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| DIF-1 | Segmentos guardados por etiqueta, etapa, responsable, origen, anuncio, tienda, número, fecha del último mensaje, compras y puntaje | 1 | ⏳ |
| DIF-2 | Exclusiones automáticas: bajas, sin autorización, con conversación abierta con un asesor, o con otra difusión reciente | 1 | ⏳ |
| DIF-3 | Horario legal en Colombia (Ley 2300 de 2023): lunes a viernes de 7:00 a. m. a 7:00 p. m., sábados de 8:00 a. m. a 3:00 p. m., sin domingos ni festivos. La plataforma bloquea lo demás | 1 | ⏳ |
| DIF-4 | Tanda de prueba, envío por tandas según el cupo del portafolio y la capacidad del equipo, y pausa automática si suben los bloqueos | 1 | ⏳ |
| DIF-5 | Costo estimado antes de enviar y real después; prueba A/B | 1 | ⏳ |
| DIF-6 | Cada respuesta entra a la bandeja y la atiende el agente con el contexto de la difusión; la venta queda atribuida a esa difusión dentro de la ventana que fija la cuenta | 1 | ⏳ |
| DIF-7 | Respetar los límites de Meta: no reintentar de inmediato los envíos que fallan con el código 131049 | 1 | ⏳ |
| DIF-8 | Enviar el marketing por la API de mensajes de marketing de Meta y lo demás por la Cloud API | 1 | ⏳ |

### 7.9 E-commerce

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| ECO-1 | Conectar una o varias tiendas por GTM, en cualquier plataforma, leyendo los eventos del `dataLayer` | 2 | ⏳ |
| ECO-2 | `purchase` crea el pedido, une al comprador y envía `Purchase` una sola vez, deduplicado con `payment.received` | 2 | ⏳ |
| ECO-3 | Carrito abandonado con recordatorio por WhatsApp, solo si hay número y consentimiento | 2 | ⏳ |
| ECO-4 | Catálogo de la tienda dentro de WhatsApp; cada tienda ligada a su propio número | 2 | ⏳ |
| ECO-5 | Webhook de pedido pagado de Shopify y Tiendanube como respaldo | 2 | ⏳ |
| ECO-6 | Estado del pedido (confirmado, enviado, entregado) por webhook de la tienda | 3 | ⏳ |

### 7.10 Informes

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| INF-1 | Inicio, embudo, equipo y agente de IA | 1 | ✅ (MVP) |
| INF-2 | Origen y anuncios con costo por lead, costo por venta y ROAS | 1 con Meta, 2 con Google | ⏳ |
| INF-3 | Atribución y confianza, fuentes orgánicas, temas y objeciones, higiene de datos, pagos y difusiones | 1 | ⏳ |
| INF-4 | Tiendas, citas, pronóstico e informe de agencia | 2 | ⏳ |
| INF-5 | Cada cifra trae el periodo anterior y, al tocarla, abre las conversaciones que la forman | 1 | — |
| INF-6 | Filtros iguales en todos los informes; definición escrita de cada métrica | 1 | — |
| INF-7 | Exportación a CSV, Excel y PDF con la marca | 1 y 2 | — |
| INF-8 | Informes programados, alertas de anomalías y constructor a medida | 2 | ⏳ |

### 7.11 Marca blanca, apps y API

| ID | Requisito | Fase | Estado |
|---|---|---|---|
| MB-1 | Logo, colores, remitente de correo y textos por cuenta; el tema cambia color y logo, no la estructura | 1 | ✅ (color y logo) |
| MB-2 | Roles: operador, agencia, gerente y asesor | 1 | 🟡 (ver 13.2) |
| MB-3 | Panel de agencia: cuentas, marcas, webs, números, tiendas y medios de cobro | 2 | 🟡 |
| MB-4 | PWA instalable con la marca; avisos push (iOS 16.4 o superior) y guía de instalación en el primer ingreso | 1 | ✅ (desplegado y probado en escritorio, Android e iPhone) |
| MB-5 | PWA: cola sin conexión, borradores guardados solos y reintento de envíos fallidos | 1 | — |
| API-1 | API pública: personas, oportunidades, conversaciones (solo lectura), etiquetas, productos, cotizaciones, pedidos, cobros y pagos, difusiones e informes | 1 | 🟡 |
| API-2 | Webhooks firmados de cada evento del contrato, con reintentos | 1 | ✅ |
| API-3 | Llaves por cuenta con permisos por recurso, OAuth para terceros, registro de cada llamada, idempotencia, límites de uso, versión en la dirección y documentación OpenAPI | 1 | ⏳ |
| API-4 | Integración a medida con el ERP (Siigo o Alegra como candidatos): cliente, productos y precios, factura electrónica opcional, cartera y devoluciones | 2 | ⏳ |

## 8. Contrato de eventos

Cada evento lleva `event_id`, `tenant_id`, `occurred_at`, `person_id`, la foto de identificadores y la foto de atribución. Viajan por webhook firmado con reintentos y se pueden volver a pedir por API.

| Evento | Cuándo | Conversión que reenvía el emisor |
|---|---|---|
| `contact.created` | Primer mensaje en cualquier canal o número | `LeadSubmitted` (Meta) |
| `identity.linked` | Se agrega un identificador | Ninguna |
| `identity.merged` | Dos personas resultan ser la misma | Ninguna |
| `lead.tagged` · `lead.scored` | Etiqueta o puntaje | Ninguna |
| `opportunity.stage_changed` | Cambio de etapa | `QualifiedLead` al llegar a la etapa que el cliente defina |
| `conversation.handoff` | El agente pasa a un humano | Ninguna |
| `appointment.scheduled` | Se agenda cita | Solo interna |
| `payment.requested` | Se entrega un cobro | Ninguna |
| `payment.received` | Pago confirmado | `Purchase` (Meta) y offline (Google, TikTok) |
| `order.created` | La tienda crea un pedido | Ninguna |
| `order.paid` | La tienda marca el pedido pagado | `Purchase`, deduplicado con `payment.received` |
| `checkout.abandoned` | Carrito sin terminar | Ninguna; dispara el recordatorio |
| `opportunity.lost` | Cierre perdido | Solo interna |

## 9. Casos de uso priorizados

| ID | Caso de uso | Resultado medible | Fase |
|---|---|---|---|
| CU-01 | Lead desde anuncio Click-to-WhatsApp: la IA responde, califica y pasa al asesor | `ctwa_clid` guardado en el 100 % de los chats de anuncio | 1 |
| CU-02 | Lead de Instagram o Messenger pasa a WhatsApp con código puente | Contactos sin identidad unida por debajo del 25 % del piloto | 1 |
| CU-03 | Lead desde la web o Google Ads con `visit_id` y `gclid` | Contactos sin evidencia de origen por debajo del 22 % del piloto | 1 |
| CU-04 | Registro del pago y envío único de la conversión | Toda venta pagada con `person_id`; cero compras duplicadas | 1 |
| CU-05 | Conciliación de ventas sin coincidencia | Menos de 5 % de ventas sin vincular | 1 |
| CU-06 | Alta de un cliente en un solo flujo | Cliente operando el mismo día | 1 |
| CU-07 | Panel de agencia | Cuentas activas por agencia | 2 |
| CU-08 | PWA del asesor | Tiempo de primera respuesta fuera de oficina | 1 |
| CU-09 | Respuesta a un comentario que abre un DM con el anuncio de origen | Leads que nacen de comentarios | 2 |
| CU-10 | Agenda de cita por la IA y recordatorio, con SMS de respaldo | Citas agendadas y asistencia | 2 |
| CU-11 | Reactivación fuera de la ventana de 24 h con plantilla o difusión por etapa | Respuesta y costo por reactivación | 1 |
| CU-12 | Lead de formulario con primer contacto por plantilla | Tiempo al primer contacto | 2 |
| CU-13 | Llamada de WhatsApp desde la ficha o atendida por un agente de voz | Llamadas conectadas por oportunidad | 2 |
| CU-14 | Cambio de número o de nombre de usuario sin duplicar persona | Cero duplicados por cambio de BSUID | 2 |
| CU-15 | Encuesta de satisfacción al cerrar y SLA por cliente | CSAT y conversaciones fuera de SLA | 2 |
| CU-16 | Tablero y reporte por cuenta, con su marca | Ventas con atribución exacta o alta | 2 |
| CU-17 | Puntuación de leads con datos de la conversación | Tasa de cierre por tramo de puntaje | 1 |
| CU-18 | Enlaces rastreables por asesor, campaña o afiliado | Ventas por enlace | 3 |
| CU-19 | DM de TikTok y anuncios de mensajería de TikTok | `ttclid` y compra en TikTok Events API | 3 |
| CU-20 | Agente de IA que responde, etiqueta, enruta, precalifica, califica y pasa a humano | Conversaciones entregadas con resumen; tasa de cierre de las entregadas | 1 |
| CU-21 | Cobro por Bre-B o Wompi con varios medios, tope con margen y rotación | Cero cobros en medios agotados | 1 |
| CU-22 | Confirmación del pago: correo del banco o evento firmado | Pagos confirmados sin intervención humana | 1 |
| CU-23 | Varias webs y números por cuenta en una sola bandeja | Cada conversación con su web o número de origen | 1 |
| CU-24 | Atribución de URL orgánicas, ficha de Google y ChatGPT | Ventas con fuente orgánica identificada | 1 |
| CU-25 | Conexión de tiendas por GTM | Pedidos unidos a una persona | 2 |
| CU-26 | Recordatorio de carrito abandonado por WhatsApp | Carritos recuperados | 2 |
| CU-27 | Catálogo de la tienda dentro de WhatsApp, con carrito | Pedidos que nacen en el chat | 2 |
| CU-28 | Resumen y etiquetas automáticas en la barra lateral | Conversaciones con resumen al día; etiquetas que el asesor corrige | 1 |
| CU-29 | Reasignación cuando el asesor no responde a tiempo | Conversaciones sin respuesta humana pasado el tiempo de la cuenta | 1 |
| CU-30 | Laboratorio de clientes simulados | Puntaje del agente por versión | 2 |
| CU-31 | Siguiente acción en cada conversación, sugerida por la IA | Conversaciones sin siguiente acción | 1 |
| CU-32 | Ver el anuncio de Meta en la barra lateral y la hoja de vida | Chats de anuncio con su miniatura | 1 |
| CU-33 | Ver el anuncio y la palabra clave de Google a partir del `gclid` | Ventas de Google con su anuncio | 2 |
| CU-34 | Informe de ventas por anuncio con costo por venta y ROAS | Ventas con costo por venta medido | 1 |
| CU-35 | Hoja de vida del cliente con resumen de toda la relación | Fichas con resumen al día | 1 |
| CU-36 | Precalificación con los criterios y puntajes de cada cuenta | Leads precalificados sin intervención humana | 1 |
| CU-37 | Modelo de IA de respaldo que entra solo si falla el principal | Cero conversaciones sin respuesta por fallas del modelo | 1 |
| CU-38 | Informes programados y alertas de anomalías | Gerentes que abren el resumen semanal | 2 |
| CU-39 | Secuencias de seguimiento que se ramifican según la respuesta | Respuesta a los seguimientos | 2 |
| CU-40 | Difusión segmentada con respuestas atendidas por el agente y ventas atribuidas | Ventas y retorno por difusión | 1 |
| CU-41 | API pública y webhooks para conectar el ERP | Cuentas con ERP conectado | 1 |
| CU-42 | Factura electrónica emitida por el ERP al confirmarse el pago, solo donde aplica | Facturas emitidas sin digitar | 2 |
| CU-43 | Puntaje de atención del asesor y registro de reasignaciones | Respuestas dentro del tiempo máximo | 1 |

Seis flujos de la fase 1 tienen diagrama de secuencia en el PDF: D1 (CU-01), D2 (CU-02), D3 (CU-03), D4 (CU-04), D5 (CU-05) y D6 (CU-21 y CU-22).

## 10. Requisitos no funcionales

| Área | Requisito |
|---|---|
| Aislamiento | Datos separados por cuenta; `person_id` por cuenta; nunca se comparte número, dataset ni persona |
| Seguridad | Doble factor, política de contraseñas, límite de intentos, secretos y tokens cifrados, aviso de cada inicio de sesión; webhooks firmados |
| Datos personales | Autorización de tratamiento al primer contacto con su fecha, borrado por solicitud, bajas procesadas en el acto y cifrado de los avisos bancarios |
| Rendimiento | Toda acción responde en menos de 400 ms; lo lento ocurre en segundo plano con su estado visible |
| Accesibilidad | WCAG 2.2 AA, navegación con teclado, lectores de pantalla, áreas táctiles de al menos 44 px, estados con color más ícono |
| Dispositivos | Funciona en celulares Android de gama baja y con mala señal |
| Diseño | Un solo color de acento y una acción principal por pantalla; una sola librería de componentes para web y PWA; cuadrícula de 8 px; todo se puede deshacer; estados vacíos que enseñan |
| Localización | Palabras del negocio en Colombia (cobro, llave Bre-B, asesor), pesos con puntos de miles, teléfonos como 300 123 4567; acepta cualquier formato y guarda en uno solo |
| Confiabilidad | Idempotencia en cada escritura, eventos repetidos procesados una sola vez, `event_id` estable |
| Costos de Meta | El agente agrupa sus respuestas, porque cada mensaje de servicio se cobra desde el 1 de octubre de 2026 |
| Licencias | Solo MIT y Apache en el núcleo; AGPL fuera del núcleo; SUL, FSL, ELv2 y de uso limitado quedan fuera |
| Ética | Los refuerzos de hábito se aplican solo al equipo, con su consentimiento, y premian calidad, nunca volumen. No se usan para presionar a clientes finales |

El PDF detalla 90 principios de UX/UI con su aplicación concreta (páginas 48 a 57); son la lista de revisión del diseño.

## 11. Dependencias externas

| Dependencia | Para qué | Condición que importa |
|---|---|---|
| Meta: Tech Provider y Embedded Signup v4 | Alta de WhatsApp, Instagram y Messenger | Hasta 200 clientes nuevos por semana móvil; altas por oleadas |
| Meta: CAPI, Insights (`ads_read`) y API de mensajes de marketing | Conversiones, gasto y difusiones | Solo acepta una lista corta de eventos |
| Google Ads API | Importación offline y anuncio del clic | Empezar con nivel Explorer (2.880 operaciones al día); pedir Basic con la marca verificada antes de abrir a más clientes |
| TikTok Events API | Conversiones offline | Dentro de 62 días |
| Bancos (avisos Bre-B por correo) | Confirmar pagos | Cada banco puede cambiar el formato de su correo |
| Wompi | Enlaces de pago y eventos firmados | Reintenta hasta tres veces en 24 horas |
| Proveedores de IA | Agente | Dos proveedores distintos por cuenta |
| Google Tag Manager | Tiendas | Bloqueadores y el entorno aislado de Shopify pueden frenar eventos |
| ERP | Facturación y catálogo | Todavía sin definir |

## 12. Riesgos

| Riesgo | Mitigación |
|---|---|
| Licencias que prohíben revender | Revisar la licencia de cada repositorio antes de usarlo |
| WhatsApp no oficial expone el número a bloqueos | Solo Cloud API |
| Avisos de pago falsos | Solo cuenta el correo con DKIM válido del banco |
| Eventos de Wompi falsos o repetidos | Validar el checksum y procesar cada transacción una sola vez |
| Formatos de aviso que cambian | Plantilla por banco, IA de respaldo y alerta |
| Tope superado por pagos simultáneos | Tope por debajo del límite real, con margen |
| Límites propios de cada banco | Permitir pagos parciales del mismo cobro |
| Un catálogo por número de WhatsApp | Ligar cada tienda a su propio número |
| Avisos de la PWA en iOS solo si se instala | Guía de instalación en el primer ingreso |
| Ventana gratuita de anuncios incierta (72 h o 7 días según la fuente) | Confirmar en la facturación de Meta antes de fijar los tiempos del agente |
| Doble conteo de compras | Un solo emisor y control por `event_id` |
| Teléfono ausente en WhatsApp | Llave `person_id`; guardar el BSUID desde el primer día |
| Política de Meta contra chatbots de propósito general | Agente limitado al negocio de cada cuenta |
| Catálogo de servicios sucio (47 % de los contactos del piloto sin servicio) | Lista cerrada de servicios, obligatoria al avanzar de etapa |
| Se pierde el historial al pasar un número a la API | Respaldar los chats antes de migrar y cargar a mano los clientes activos |
| La etiqueta de la tienda no carga | Webhook de pedido pagado y unión por email o teléfono |
| Costo de IA mal medido | Registro por llamada y tabla de precios con fecha |
| El respaldo de IA responde distinto | Mismas instrucciones y herramientas; el laboratorio evalúa a los dos |

## 13. Puntos abiertos

El PDF afirma que «todas las decisiones están tomadas y no quedan preguntas abiertas». Al convertirlo en PRD aparecen estos puntos.

### 13.1 Lo que el PDF no define

1. **Fechas.** «Las fechas se fijan con el equipo». No hay calendario.
2. **Las dos compuertas.** Están en una imagen del PDF que no se pudo leer; del texto solo sale la del 95 %. Falta confirmar la segunda.
3. **Los diagramas D1 a D6 y los dos bocetos de pantalla** (bandeja y hoja de vida) son imágenes. Este PRD recoge lo que el texto dice de ellos, no sus pasos.
4. **Modelo de cobro del producto.** Fuera de alcance por decisión; hará falta antes de vender a agencias.
5. **ERP.** Sin elegir.
6. **Umbrales que fija cada cuenta** sin valor por defecto: umbral del puntaje de atención, margen del tope, ventana de atribución de difusiones («por ejemplo siete días») y qué es «otra difusión hace poco».
7. **Metas HEART.** Se fijan al cerrar el piloto.
8. **El tiempo de 15 minutos** para conversaciones en curso es una propuesta para ajustar con los datos del piloto.

### 13.2 Donde el proyecto o el propio PDF no cuadran

1. **Base técnica.** El PDF decide un fork de Chatwoot para bandeja y canales. El proyecto decidió el 1 de diciembre de 2026 seguir con lo ya construido (NestJS y Next.js), sin fork. Consecuencia: los conectores de canal que Chatwoot ya trae hay que construirlos, y la PWA también.
2. **Instagram y Messenger.** El PDF los pone en la fase 1; el `README.md` los presenta como «más adelante». El `roadmap.md` sí los tiene en la fase 1.
3. **Roles.** El PDF nombra operador, agencia, gerente y asesor. El producto actual tiene operador, propietario, gerente, asesor y observador; el nivel «agencia» no aparece.
4. **CU-14 (cambio de número).** La tabla lo deja en la fase 2, pero las reglas de identidad lo exigen desde el inicio y ya está en la primera entrega de WhatsApp.
5. **Formularios.** El canal está en la fase 1, pero el CU-12 (lead de formulario con primer contacto por plantilla) está en la fase 2.
6. **Una venta sin clasificar.** La evidencia de atribución suma 64 + 15 + 36 = 115 ventas, no 116.
7. **Panel de agencia.** La marca blanca y los roles son de la fase 1, pero el panel (CU-07) y el informe de agencia son de la fase 2. Conviene confirmar qué necesita una agencia para vender en la fase 1.

## 14. Hoja de ruta

Tres fases. El orden no depende de las fechas.

| Fase | Qué entra | Criterio de salida |
|---|---|---|
| **1** | WhatsApp, Instagram, Messenger, chat web y formularios; identidad; atribución con Meta; emisor único; agente de IA; bandeja, embudo y hoja de vida; reparto y puntaje de atención; pagos Bre-B y Wompi; difusiones; informes base; marca blanca; PWA con push; API pública | 95 % o más de las ventas ganadas vinculadas al pago con su `person_id` |
| **2** | Tiendas por GTM, carritos y catálogo; citas; laboratorio; llamadas de WhatsApp; secuencias; pronóstico; aprobaciones; anuncios de Google por `gclid`; ERP y factura electrónica; panel e informe de agencia; alertas e informes programados | Por definir |
| **3** | TikTok DM, email, SMS, llamada telefónica, enlaces rastreables, estado del pedido y app nativa si hace falta | Por definir |

El estado de avance vive en [roadmap.md](roadmap.md).
