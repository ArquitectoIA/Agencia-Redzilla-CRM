---
type: spec
title: Spec — Canal WhatsApp, Entrega A (seguridad, identidad, archivos y mensajes ricos)
description: QUÉ y POR QUÉ de la Entrega A del canal WhatsApp — webhook firmado, cambios de número, archivos y mensajes interactivos.
tags: [sdd, spec, whatsapp]
timestamp: 2026-12-01T22:30:00Z
topic: sdd
slug: whatsapp-entrega-a
status: clarified
branch: feat/whatsapp-identidad-datos
---

# Spec — Canal WhatsApp, Entrega A

> Slug: `whatsapp-entrega-a` · Status: clarified (aprobada en autopiloto, no punto por punto) · Created: 2026-12-01
> Inherits: [constitution v1.0.0](../constitution.md)
> Requisitos de origen: `assets/Proyecto_Pinguino_CRM_omnicanal_final.pdf` (CU-14, reglas de identidad p.19-20, canal WhatsApp p.3-6).

## Problem & why

La bandeja de WhatsApp ya recibe y envía texto y plantillas, pero tiene cuatro huecos que afectan a quien atiende y al negocio:

1. El sistema acepta mensajes entrantes sin comprobar que vienen de Meta si falta el secreto de firma. Cualquiera podría inyectar mensajes falsos en una cuenta.
2. Si un cliente cambia de número de teléfono o de nombre de usuario de WhatsApp, aparece como una persona nueva. Se duplica la persona y se parte su historial y su atribución.
3. Cuando el cliente manda una foto, un audio, un video o un documento, el asesor solo ve «[imagen]». Tampoco puede enviar archivos al cliente.
4. Ubicaciones, reacciones, botones y listas no se entienden: se pierden o se muestran vacíos. Y ni asesores ni el agente de IA pueden mandar botones o listas.

## Cost of not building it

- Mensajes falsos podrían crear contactos, conversaciones y hasta oportunidades en cualquier cuenta; es un riesgo de seguridad abierto hoy mismo.
- Cada cambio de número crea una persona duplicada. En el piloto del PDF el 25 % de los contactos ya llegaba sin teléfono; sin esta pieza esa cifra empeora y la meta de «contactos sin identidad unida < 15 %» no se alcanza.
- Los comprobantes de pago, fotos de producto y audios de los clientes se pierden: Meta los borra de sus servidores y el sistema nunca los guardó. El asesor no puede resolver lo que no ve.

## The cheapest alternative

Arreglar solo la firma del webhook (cambio muy pequeño) y dejar el resto para después, pidiendo a los clientes que escriban solo texto. No alcanza: los clientes de WhatsApp mandan fotos y audios por costumbre, y las duplicaciones de persona ensucian la atribución, que es el centro de la fase 1. La firma sí se hace primero y por separado dentro de esta entrega.

## Goals

- En producción solo entran a la bandeja los mensajes que Meta firmó; los demás se rechazan sin dejar rastro en la cuenta. La única excepción acotada es el desarrollo local sin secreto configurado y con una activación explícita (ver A5), y no puede darse en producción.
- Una persona sigue siendo una sola aunque cambie de número o de nombre de usuario.
- El asesor y el agente ven los archivos que manda el cliente y pueden enviar archivos al cliente.
- Ubicaciones, reacciones, botones y listas recibidos se entienden y se muestran.
- Asesores y agente de IA pueden enviar botones y listas dentro de la ventana de 24 h.

## Non-goals / out of scope

- Alta guiada de números (Embedded Signup v4), varios números en un portafolio, sincronización y creación de plantillas, y salud del número: es la Entrega B.
- Transcribir audios, describir imágenes con IA o extraer texto de documentos.
- Llamadas de WhatsApp (fase 2), Instagram y Messenger (otra entrega).
- Descargar, editar o borrar archivos en bloque; búsqueda de archivos; una galería por cliente.
- Enviar mensajes de tipo producto, catálogo, flujos de WhatsApp o pago dentro del chat.
- Respaldo o migración de los mensajes ya guardados: los antiguos quedan como están.
- Reacciones enviadas por el asesor o la IA (solo se reciben).

## Users & context

- **Asesor** y **gerente**: atienden conversaciones en la bandeja, a menudo en móvil y con mala señal.
- **Agente de IA**: responde por cuenta; puede ofrecer opciones con botones o listas.
- **Cliente final**: escribe desde WhatsApp; manda fotos, audios, ubicación y toca botones.
- **Operador de la plataforma**: responsable de que ninguna cuenta reciba mensajes falsos.

## What the user can do

- Propietario, administrador, gerente y asesor pueden ver los archivos recibidos y enviar archivos (imagen, audio, video, documento) y mensajes con botones o listas a un cliente cuya ventana de 24 h está abierta. La ventana se calcula como hoy: 24 h desde el último mensaje del cliente.
- El agente de IA puede enviar botones y listas en sus respuestas, con las mismas reglas.
- El observador solo puede ver; no envía nada.
- Un asesor solo ve las conversaciones y los archivos que ya podía ver: los suyos o los que su rol permite.
- Tipos de archivo permitidos para enviar y recibir (los que WhatsApp admite): imagen JPEG y PNG; audio AAC, MP4, MPEG, AMR y OGG; video MP4 y 3GP; documento PDF, Word, Excel, PowerPoint y texto plano. Cualquier otro tipo se rechaza al enviar y, al recibir, se muestra como «tipo no soportado».

## What result they get

Como no hay maqueta aprobada, hay dos referencias (la segunda se confirma con la persona responsable al terminar, como entrada `review-after` de la cola de decisiones):

- **Comprobable por máquina:** un aviso de prueba de Meta por cada tipo de mensaje (imagen, audio, video, documento, ubicación, reacción, botón, lista, cambio de número, cambio de usuario) deja en la conversación un mensaje con el tipo, el texto y los datos que dicen los criterios de aceptación; un aviso con firma mala o ausente produce el rechazo y ningún mensaje.
- **Comprobable por una persona (captura):** la burbuja de cada tipo se ve así: imagen y video con vista previa; audio con reproductor; documento con nombre y tamaño; ubicación con dirección o coordenadas y enlace al mapa; reacción como emoji sobre el mensaje original; botones y listas con el texto y las opciones, y la opción elegida marcada. La persona responsable confirma las capturas del simulador.

## What it must respect

- Constitución v1.0.0: reglas 2 (pruebas), 7 (aislamiento por cuenta), 8 (`person_id` es la llave), 9 (firma obligatoria, falla cerrado), 10 (secretos cifrados), 11 (un webhook se procesa una sola vez), 12 (solo API oficial de WhatsApp).
- Decisión 2026-12-01: se mantiene la base NestJS + Next.js (sin Chatwoot).
- Decisión de la persona responsable: los archivos se guardan en **Cloudinary**. La plataforma no guarda credenciales de Cloudinary en el código ni en git.
- Los archivos de un cliente son privados: solo los ven miembros autorizados de la cuenta con sesión iniciada. Si el plan de Cloudinary contratado no permite esa privacidad, el trabajo de archivos se detiene y se pregunta a la persona responsable (es un bloqueo, no una opción por defecto).
- La vista «sin responder», el SLA y la cola de sugerencias de unión de identidad ya existen; esta entrega los usa y no los rediseña.
- La ventana de 24 h: fuera de ella solo se envían plantillas; esto no cambia.
- Lo que ya funciona sigue igual: texto, plantillas, estados de entrega, simulador, reparto, SLA, agente de IA y automatizaciones.
- Un asesor no ve conversaciones ni archivos ajenos; otra cuenta nunca ve archivos de esta.
- Reglas de WhatsApp de Meta: máximo 3 botones de respuesta (título de hasta 20 caracteres) y 10 opciones en una lista; solo dentro de la ventana de 24 h; límites por tipo de archivo (imagen 5 MB, audio y video 16 MB, documento 100 MB).

## How it proves it

- Una prueba automática por cada criterio de aceptación, nombrada con su número (A1, A2…), que se ejecuta con `pnpm test` y queda en el registro de cada ejecución.
- Pruebas de rechazo y aceptación de firma que **fallan con firma mala y pasan con firma buena** (regla 9).
- Un e2e de aislamiento: otra cuenta no puede ver ni descargar un archivo de esta.
- Un archivo de verificación fechado en `02-DOCS/wiki/sdd/verifications/` con la salida de `lint`, `test` y `build`, y una captura de la bandeja con cada tipo de mensaje usando el simulador.

## Behaviour

- **Main path — firma:** Meta envía un aviso con firma válida → el mensaje entra. Sin firma o con firma falsa → se rechaza con error de autorización, no se encola nada y se deja un registro de seguridad sin datos del mensaje.
- **Main path — cambio de número:** Meta avisa que un usuario cambió su número → el número nuevo se añade a la misma persona, el viejo queda como histórico, y la conversación muestra una nota «El cliente cambió de número».
- **Main path — cambio de usuario:** Meta avisa que cambió el identificador de usuario → se añade el nuevo a la misma persona; el viejo sigue valiendo para reconocerla.
- **Main path — archivo entrante:** llega una imagen, audio, video o documento → se guarda una copia propia y el asesor la ve en la conversación, sin recargar. La regla 14 (menos de 400 ms) aplica a la interfaz al abrir la conversación, no a la descarga del archivo desde Meta.
- **Main path — archivo saliente:** el asesor adjunta un archivo válido → se envía y se ve con su estado (enviado, entregado, leído).
- **Main path — otros tipos:** una ubicación, reacción, respuesta a botón o a lista se muestra como se describe arriba y alimenta al agente de IA como texto.
- **Main path — enviar interactivos:** el asesor o la IA compone botones o una lista con texto → el cliente los ve en WhatsApp; si toca uno, llega como respuesta con la opción elegida.
- **Edge cases:** Meta reenvía el mismo aviso → no se duplica nada. El número nuevo ya pertenece a otra persona de la cuenta → se crea una sugerencia de unión y nunca se unen solas. Archivo más grande que el límite → se avisa al asesor y no se envía. Meta pide archivo y falla la descarga → el mensaje queda visible con aviso «archivo no disponible» y se reintenta; si caduca el enlace, el aviso es definitivo. Reacción sin emoji → quita el emoji. Fuera de la ventana de 24 h → no se pueden enviar archivos ni interactivos; se sugiere una plantilla.
- **Error paths:** si Cloudinary no responde, el mensaje del cliente igual aparece (con aviso) y el envío del asesor falla con un mensaje claro. Ninguna respuesta de error revela secretos, tokens ni enlaces internos.

## Acceptance criteria

Firma
- **A1.** Given un webhook con firma válida, When llega, Then sus mensajes entran a la bandeja.
- **A2.** Given un webhook con firma errónea, When llega, Then responde no autorizado y no entra ningún mensaje.
- **A3.** Given un webhook sin cabecera de firma, When llega y hay secreto configurado, Then responde no autorizado.
- **A4.** Given el sistema en producción sin secreto de firma configurado (o con uno de solo espacios), When arranca, Then se niega a arrancar con un mensaje claro.
- **A5.** Given el entorno de desarrollo o de pruebas, sin secreto de firma y con la activación explícita `ALLOW_UNSIGNED_WEBHOOKS`, When llega un webhook, Then se acepta y queda un aviso en el registro. Sin esa activación se rechaza, aunque el entorno no esté declarado. Esta es la única excepción a la regla 9 y no existe en producción: allí, además, activar `ALLOW_UNSIGNED_WEBHOOKS` impide arrancar.
- **A30.** Given un webhook rechazado por firma, When se rechaza, Then queda un registro de seguridad sin el contenido del mensaje y no se encola ningún trabajo.

Identidad
- **A6.** Given una persona con teléfono X, When Meta avisa que cambió a Y, Then sigue siendo la misma persona con Y como número actual y X como histórico.
- **A7.** Given una persona con identificador de usuario U1, When Meta avisa que cambió a U2, Then sigue siendo la misma persona y los mensajes con U2 llegan a su conversación.
- **A8.** Given que Y ya pertenece a otra persona, When Meta avisa el cambio, Then no se unen solas y aparece una sugerencia de unión.
- **A9.** Given el mismo aviso de cambio dos veces, When se procesa, Then el resultado es el mismo que con una vez.

Archivos entrantes
- **A10.** Given una imagen, audio, video o documento entrante, When se procesa, Then el asesor ve el archivo (vista previa, reproductor o nombre y tamaño) en la conversación.
- **A11.** Given un archivo entrante con texto de pie, When se procesa, Then el pie se muestra con el archivo.
- **A12.** Given que la descarga del archivo falla, When se procesa, Then el mensaje aparece con aviso «archivo no disponible», se reintenta hasta 3 veces durante 4 minutos, y si sigue fallando el aviso queda como definitivo.
- **A31.** Given que Meta reenvía un mensaje con archivo o un mensaje interactivo ya procesado, When llega de nuevo, Then no se duplica el mensaje ni el archivo.
- **A13.** Given un archivo de la cuenta A, When alguien de la cuenta B intenta verlo, Then se le niega.
- **A14.** Given un asesor sin acceso a la conversación, When intenta ver su archivo, Then se le niega.

Archivos salientes
- **A15.** Given una ventana de 24 h abierta, When el asesor adjunta un archivo de tipo y tamaño permitidos, Then se envía y su estado avanza hasta entregado/leído.
- **A16.** Given un archivo mayor al límite de su tipo, When el asesor lo adjunta, Then se rechaza antes de enviarlo con un mensaje claro.
- **A17.** Given una ventana cerrada, When el asesor intenta enviar archivo, Then se le indica que debe usar una plantilla.
- **A18.** Given el rol observador, When intenta enviar, Then se le niega.

Otros tipos de mensaje
- **A19.** Given una ubicación, When llega, Then se muestra con coordenadas y enlace al mapa (y nombre o dirección si vienen).
- **A20.** Given una reacción con emoji a un mensaje, When llega, Then el emoji aparece sobre ese mensaje y no crea un mensaje nuevo ni marca la conversación como sin responder.
- **A21.** Given una reacción sin emoji (Meta omite el emoji cuando la persona quita su reacción), When llega, Then se quita el emoji previo.
- **A22.** Given que el cliente toca un botón o elige un elemento de una lista, When llega, Then se muestra como su respuesta con el texto elegido y el agente de IA la recibe como texto.
- **A23.** Given un tipo de mensaje no soportado (por ejemplo un sticker o contacto), When llega, Then se muestra «[tipo no soportado]» y no se pierde ni rompe la conversación.

Enviar botones y listas
- **A24.** Given una ventana abierta, When el asesor envía 1 a 3 botones con título de hasta 20 caracteres, Then el cliente los ve en WhatsApp.
- **A25.** Given una ventana abierta, When envía una lista de hasta 10 opciones, Then el cliente la ve en WhatsApp.
- **A26.** Given más de 3 botones, más de 10 opciones o un título demasiado largo, When intenta enviar, Then se rechaza antes de enviarlo con el motivo.
- **A27.** Given una respuesta del agente de IA que incluye botones o una lista, When se valida, Then si cumple las reglas de A24 a A26 se envía como botones o lista, y si no las cumple se envía como texto normal con las opciones escritas.
- **A32.** Given cada endpoint nuevo de esta entrega (ver archivo, enviar archivo, enviar botones o lista), When lo usa alguien de otra cuenta, Then se le niega.
- **A28.** Given una ventana cerrada, When se intenta enviar botones o lista, Then se rechaza y se sugiere una plantilla.

No regresión
- **A29.** Given cualquier mensaje de texto, plantilla o estado como los de hoy, When se procesa, Then se comporta igual que antes.

## Points to clarify

- **suposición tomada** — los archivos de clientes son privados (ver «What it must respect»); cómo se logra con Cloudinary lo decide el plan. *Base:* son datos personales y comprobantes (regla 7). *Riesgo:* si el plan contratado no lo permite, el trabajo de archivos se detiene hasta decidirlo (entrada `blocking`).
- **suposición tomada** — los tipos de archivo se limitan a la lista de WhatsApp (ver «What the user can do»); eso es también la defensa mínima contra archivos peligrosos en esta entrega. *Base:* es lo que Meta acepta. *Riesgo:* clientes que manden formatos raros verán «tipo no soportado».
- **suposición tomada** — la unión sugerida de A8 usa la cola de sugerencias de identidad que ya existe, sin pantallas nuevas. *Base:* la barra lateral ya muestra «uniones sugeridas». *Riesgo:* ninguno.
- **suposición tomada** — un archivo mayor que lo que permita el plan de Cloudinary no se puede guardar y se trata como «archivo no disponible», sin bloquear el mensaje. *Base:* los planes gratuitos suelen tener límites menores que los de WhatsApp. *Riesgo:* documentos grandes de clientes no se podrían ver.
- **suposición tomada** — las credenciales de Cloudinary las pone la persona responsable en la configuración local (`.env`, fuera de git); no se piden por chat. *Base:* regla 10. *Riesgo:* sin credenciales, solo se puede probar con almacenamiento simulado.
- **suposición tomada** — un cambio de número o usuario avisado por Meta se une solo cuando el número nuevo no pertenece a otra persona. *Base:* regla de unión exacta del PDF (p.20); lo irreversible lo decide una persona. *Riesgo:* ninguno si coincide con CU-14.
- **suposición tomada** — una reacción se muestra como emoji sobre el mensaje original y no cuenta como respuesta pendiente. *Base:* es lo que hace WhatsApp. *Riesgo:* cambia A20 si se prefiere otra cosa.
- **suposición tomada** — el simulador de desarrollo sigue funcionando sin firma, porque no pasa por el webhook real. *Base:* está en `webhooks/dev-simulator`. *Riesgo:* ninguno.
- **suposición tomada** — el agente de IA decide cuándo usar botones y listas dentro del mismo turno de respuesta que ya genera, sin una pantalla de configuración nueva. *Base:* mantiene el alcance acotado. *Riesgo:* quizá cada cuenta querrá apagarlo.
- **decisión diferida** — conservación y borrado por solicitud de los archivos de un cliente (política de datos del PDF); reacciones enviadas por el asesor o la IA; límite de tamaño total por cuenta; transcripción de audios. Lo único que se exige ahora es que el almacenamiento permita borrar un archivo cuando esa política exista.
- **área no formulable** — análisis de virus o contenido peligroso más allá de la lista de tipos permitidos; sospecho que hará falta una política y todavía no sé enunciar la pregunta.
