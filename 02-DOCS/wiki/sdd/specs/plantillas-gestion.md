---
type: spec
title: Spec — Plantillas de Meta, parte 2 (crear, editar y borrar)
description: QUÉ y POR QUÉ de gestionar desde Redzy las plantillas de WhatsApp, incluidas las que llevan imagen, video o documento.
tags: [sdd, spec, whatsapp, plantillas]
timestamp: 2026-12-04T15:00:00Z
topic: sdd
slug: plantillas-gestion
status: clarified
branch: feat/plantillas-gestion
---

# Spec — Plantillas de Meta, parte 2 (crear, editar y borrar)

> Slug: `plantillas-gestion` · Status: clarified (aprobada por la persona responsable el 2026-12-04, en autopiloto) · Created: 2026-12-04
> Inherits: [constitution](../constitution.md) · Continúa: [plantillas-meta](plantillas-meta.md) (parte 1, en `desarrollo` y probada con Meta) · Requisito: CRM-10 y CAN-2 de `docs/PRD.md`

## Problem & why
Hoy Redzy solo trae y envía plantillas. Para crear una, corregirla o quitarla hay que entrar al administrador de Meta, que es difícil, está en otra cuenta y la mayoría del equipo no tiene acceso. Además las plantillas con imagen, video o documento se listan pero no se pueden enviar.

## Cost of not building it
Cada plantilla nueva depende de quien tenga acceso a Meta. Las campañas con imagen (la mayoría de las promociones) no se pueden mandar desde Redzy.

## The cheapest alternative
Seguir creando en Meta y pulsar «Actualizar plantillas». Sirve para texto, pero no resuelve el acceso del equipo ni el envío con imagen, video o documento.

## Goals
- Crear, editar y borrar plantillas de WhatsApp desde Redzy, sin entrar a Meta.
- Enviar plantillas con encabezado de imagen, video o documento.
- Que el propietario o administrador decida, persona por persona, quién puede gestionarlas.

## Non-goals / out of scope
- Aviso automático cuando Meta aprueba o rechaza: el estado se ve al pulsar «Actualizar plantillas» (decisión del 2026-12-04).
- Plantillas de autenticación, catálogo, carrusel, ofertas, código para copiar, formularios (Flows) y encabezado de ubicación.
- Botón con enlace variable (el enlace es fijo).
- Crear con huecos con nombre: las creadas en Redzy usan huecos numerados. Las ya existentes con nombre se siguen enviando.
- Una misma plantilla en varios idiomas a la vez: cada idioma se crea por separado.
- Elegir otra imagen en cada envío: se envía siempre el archivo guardado con la plantilla.
- Lista de bajas («baja» / «stop») y envíos masivos.
- Cambios en la API pública `/v1`.

## Users & context
Propietario y administrador: siempre pueden gestionar plantillas y dan o quitan el permiso. Asesor con permiso: gestiona plantillas. Asesor sin permiso: solo envía las aprobadas, como hoy. Observador: no gestiona ni envía.

## What the user can do
- **Dar el permiso** (propietario o administrador): en Ajustes → Equipo, activar o desactivar «Puede gestionar plantillas» en cada asesor.
- **Crear** (quien tiene permiso): en Ajustes → Plantillas, «Nueva plantilla». Elige la cuenta de WhatsApp si hay más de una, nombre, idioma y categoría (Utilidad o Promoción). Escribe el cuerpo, con huecos que agrega con un botón y un ejemplo por hueco. Opcionales: encabezado (texto, imagen, video o documento), pie y botones (respuesta rápida, enlace fijo, llamada). Ve una vista previa mientras escribe y la envía a revisión de Meta.
- **Editar**: cambiar el contenido de una plantilla aprobada, rechazada o pausada y volver a enviarla a revisión.
- **Borrar**: quitar una plantilla de Meta, con confirmación.
- **Actualizar**: quien tiene permiso también puede pulsar «Actualizar plantillas» para ver si Meta ya respondió.
- **Subir el archivo** de una plantilla con imagen, video o documento que se creó fuera de Redzy, para poder enviarla.
- **Enviar** (cualquiera que pueda escribir): las plantillas aprobadas con imagen, video o documento aparecen en el selector de la conversación como las demás.

## What result they get
- La plantilla nueva aparece en la lista con estado «En revisión». Al actualizar pasa a «Aprobada» o «Rechazada»; si Meta da el motivo del rechazo, se muestra en español.
- Una plantilla editada vuelve a revisión y muestra su estado nuevo al actualizar.
- Una plantilla borrada desaparece de la lista y del selector. Los mensajes ya enviados conservan su texto.
- En la conversación, la vista previa muestra la imagen, o el nombre del video o documento. El cliente recibe la plantilla con el archivo. El chat guarda el texto y el archivo enviado.
- Cada creación, edición, borrado y cambio de permiso queda en el registro de auditoría con quién y cuándo.
- Referencia aprobable: la persona responsable aprueba esta descripción; la comprobación final es crear desde Redzy una plantilla con imagen y botón, verla aprobada, enviarla y recibirla en su celular.

## What it must respect
- Cada empresa gestiona solo sus plantillas y sus archivos (constitución 7).
- El permiso se comprueba en el servidor en cada acción, no solo en la pantalla.
- El token nunca aparece en pantalla, respuestas ni registros (constitución 10).
- Reglas de Meta, avisadas antes de enviar: nombre en minúsculas, números y guion bajo; encabezado de texto hasta 60 caracteres y un solo hueco; cuerpo hasta 1024; pie hasta 60 y sin huecos; texto de botón hasta 25; hasta 10 botones, con máximo 2 de enlace y 1 de llamada, y las respuestas rápidas juntas; un ejemplo por cada hueco.
- Archivos: imagen JPG o PNG hasta 5 MB, video MP4 hasta 16 MB, documento PDF hasta 16 MB. Se comprueba el tipo real del archivo, no solo su nombre.
- Editar: Meta permite una edición por día y diez en 30 días para una plantilla aprobada, y no deja cambiar nombre ni idioma. Una plantilla en revisión no se puede editar.
- Borrar: no se puede deshacer, y Meta impide reutilizar el nombre de una plantilla aprobada durante 30 días. Se avisa antes de confirmar.
- Meta permite crear hasta 100 plantillas por hora y 250 en total para negocios sin verificar. Si se alcanza el límite, se muestra el mensaje de Meta.
- Los canales simulados y sus plantillas de ejemplo siguen igual; no se crean plantillas en ellos.
- Automatizaciones y recordatorios que envían plantillas siguen funcionando, también con las que llevan archivo.
- Textos en español, usable en celular y con contraste correcto (constitución 3 y 13).
- La base de datos cambia (permiso por persona, identificador de Meta de cada plantilla y archivo guardado): la migración necesita aprobación humana (constitución 5).

## How it proves it
- Pruebas automáticas del servidor con un Meta falso: crear, editar, borrar, subir archivo, enviar con archivo, permisos, aislamiento entre empresas por cada ruta nueva y errores de Meta.
- Pruebas de navegador con Playwright, en escritorio y a 360 px: dar el permiso, crear una plantilla con botones, crear una con imagen, editar, borrar y enviar una con imagen.
- Prueba real con el número de prueba de Meta: crear desde Redzy una plantilla con hueco, imagen y botón; verla «En revisión» y luego «Aprobada»; enviarla y recibirla en el celular con la imagen; editarla; borrarla.
- La evidencia queda en `02-DOCS/wiki/sdd/progress/plantillas-gestion.md`.

## Behaviour
- **Permiso.** Nuevo por persona, apagado por defecto. Propietario y administrador lo tienen siempre y no se les puede quitar. Al observador no se le puede dar. Quitar el permiso tiene efecto inmediato.
- **Nombre.** Mientras se escribe, Redzy lo convierte a la forma que Meta acepta (minúsculas, sin tildes, espacios como guion bajo). Si ya existe con ese idioma en esa cuenta, se avisa.
- **Idiomas.** Lista corta: español (general, Colombia, México, Argentina, España), inglés (general, EE. UU.) y portugués de Brasil.
- **Huecos.** El botón «Agregar dato» inserta el siguiente número (`{{1}}`, `{{2}}`…). Deben ir en orden y sin saltos. Cada uno pide un ejemplo, que Meta exige para revisar.
- **Archivo del encabezado.** Se sube al crear. Redzy lo entrega a Meta como muestra y guarda una copia para enviarla después. Al editar se puede conservar o cambiar.
- **Envío con archivo.** Redzy entrega a WhatsApp la copia guardada y envía la plantilla con ella. El asesor no sube nada.
- **Plantilla con archivo creada fuera de Redzy.** Tras actualizar aparece como «falta el archivo» y no se ofrece para enviar hasta que alguien con permiso lo sube.
- **Estados.** «En revisión», «Aprobada», «Rechazada», «Pausada», «Desactivada». Solo las aprobadas se envían.
- **Editar.** Se abre el mismo formulario con el contenido actual; nombre e idioma bloqueados; la categoría bloqueada si está aprobada. Si Meta rechaza la edición por límite, se muestra el motivo y nada cambia.
- **Borrar.** Borra solo esa plantilla en ese idioma. Pide escribir o confirmar el nombre. Si una automatización o un recordatorio pendiente la usa, se avisa cuántos son antes de confirmar; después de borrar, esos envíos no salen y dejan el motivo en su historial, como hoy.
- **Errores de Meta.** Nada se guarda como creado o editado si Meta lo rechaza; se muestra el mensaje de Meta en la pantalla, sin el token.
- **Fallo a medias.** Si Meta acepta pero Redzy no alcanza a guardar, «Actualizar plantillas» la recupera; si llevaba archivo, queda como «falta el archivo».

## Acceptance criteria
- B1. Given un asesor sin permiso, When intenta crear, editar, borrar, subir un archivo o actualizar, Then el servidor lo rechaza y la pantalla no muestra esas acciones.
- B2. Given un administrador, When activa «Puede gestionar plantillas» en un asesor, Then ese asesor puede crear, editar, borrar y actualizar; al desactivarlo deja de poder.
- B3. Given un asesor u observador, When intenta cambiar el permiso de alguien, Then se rechaza. Given un observador, Then no se le puede dar el permiso.
- B4. Given dos empresas, When una crea, edita, borra, sube o envía, Then nunca ve ni toca plantillas ni archivos de la otra.
- B5. Given un formulario válido solo con texto, When se envía a revisión, Then Meta recibe nombre, idioma, categoría, cuerpo y ejemplos, y la plantilla aparece «En revisión».
- B6. Given encabezado de texto con un hueco, pie y botones de respuesta rápida, enlace y llamada, When se crea, Then Meta recibe cada parte en su forma y la vista previa coincidía.
- B7. Given un formulario que rompe una regla de Meta (largo, huecos sin orden, ejemplo faltante, más botones de los permitidos, respuestas rápidas separadas, nombre inválido), When se intenta enviar, Then se explica cuál y no se llama a Meta; el servidor aplica las mismas reglas.
- B8. Given una imagen, un video o un PDF dentro de los límites, When se crea la plantilla, Then Meta recibe el archivo como muestra y Redzy guarda la copia.
- B9. Given un archivo de tipo no permitido, que excede el tamaño o cuyo contenido no corresponde a su extensión, When se sube, Then se rechaza con el motivo.
- B10. Given que Meta rechaza la creación (nombre repetido, límite, sin permiso), Then no queda nada guardado como creado y se muestra el motivo.
- B11. Given una plantilla aprobada con imagen y copia guardada, When un asesor la elige en una conversación, Then ve la imagen en la vista previa, la envía sin subir nada, Meta la recibe con el archivo y el chat muestra texto y archivo.
- B12. Given lo mismo con video o documento, Then se envía y el chat muestra el nombre del archivo.
- B13. Given una plantilla con archivo traída de Meta sin copia en Redzy, Then aparece como «falta el archivo» y no se ofrece para enviar; When alguien con permiso sube el archivo, Then se puede enviar.
- B14. Given una plantilla aprobada, rechazada o pausada, When se edita y Meta acepta, Then queda con el contenido nuevo y su estado se ve al actualizar; nombre e idioma no se pueden cambiar.
- B15. Given una plantilla en revisión, Then no ofrece editar y el servidor lo rechaza.
- B16. Given que Meta rechaza la edición (límite de ediciones u otro), Then la plantilla conserva su contenido y se muestra el motivo.
- B17. Given una plantilla, When se confirma borrarla, Then Meta recibe el borrado de esa plantilla en ese idioma, desaparece de la lista y del selector, su copia de archivo se elimina y los mensajes enviados conservan su texto.
- B18. Given una plantilla usada por automatizaciones o recordatorios pendientes, When se va a borrar, Then el aviso dice cuántos la usan.
- B19. Given que Meta falla al borrar, Then la plantilla sigue en la lista y se muestra el motivo.
- B20. Given una plantilla rechazada con motivo, When se actualiza, Then la lista muestra el motivo en español.
- B21. Given una empresa con dos cuentas de WhatsApp, When se crea, Then se elige la cuenta y la plantilla solo se ofrece en los números de esa cuenta.
- B22. Given una empresa solo con canales simulados, Then «Nueva plantilla» explica que hace falta un número real.
- B23. Given una creación, edición, borrado o cambio de permiso, Then queda en auditoría con persona, acción y plantilla, sin token ni contenido del archivo.
- B24. Given una pantalla de 360 px, When se crea una plantilla con botones y se confirma un borrado, Then no hay desplazamiento horizontal y los botones se pueden pulsar.
- B25. Given una automatización o un recordatorio con una plantilla aprobada con archivo guardado y sin huecos (o uno solo y contacto con nombre), When se ejecuta, Then se envía con el archivo.
- B26. Given cualquier error de Meta en estas acciones, Then ni la respuesta ni los registros contienen el token.

### Ajuste del 2026-12-04: el archivo se elige en cada envío

Pedido por la persona responsable tras ver la primera versión. Meta solo exige un archivo de muestra para revisar la plantilla; en cada envío acepta uno distinto sin nueva aprobación. Por eso el archivo deja de ser obligatorio y fijo:

- Una plantilla con imagen, video o documento puede tener un **archivo fijo** (opcional). Con archivo fijo se envía siempre ese; sin él, Redzy pide el archivo en cada envío.
- Con archivo fijo, quien envía puede usar otro **solo para ese envío**; el fijo no cambia.
- El archivo fijo se pone, se cambia y se quita en Ajustes, sin pasar por Meta. Al crear o editar se elige si la muestra queda fija.
- Las automatizaciones y los recordatorios solo envían plantillas con archivo fijo: no hay nadie para elegirlo.
- En Ajustes, al tocar una plantilla se abre su vista previa.

Esto reemplaza la decisión anterior «el archivo se elige una vez al crear y se envía siempre». B13 queda así: una plantilla traída de Meta sin archivo fijo **sí** se ofrece, y pide el archivo al enviarla.

- B27. Given una plantilla aprobada con archivo y sin archivo fijo, When un asesor la elige, Then no puede enviarla sin elegir un archivo del tipo correcto; al elegirlo, Meta lo recibe con la plantilla, el chat lo muestra y no queda guardado como fijo.
- B28. Given una plantilla con archivo fijo, When el asesor elige otro para ese envío, Then se envía el elegido y el fijo sigue igual.
- B29. Given una plantilla con archivo y con permiso de gestión, When se pone un archivo fijo en Ajustes, Then desde entonces se envía ese sin preguntar.
- B30. Given una plantilla con archivo fijo, When se quita en Ajustes, Then vuelve a pedirse en cada envío; sin permiso o desde otra empresa se rechaza.
- B31. Given el formulario de crear o editar con encabezado de archivo, Then se elige entre «elegir el archivo en cada envío» (por defecto) y «enviar siempre este archivo»; en el primer caso Meta recibe la muestra y Redzy no guarda copia.
- B32. Given la lista de plantillas en Ajustes, When se toca una, Then se abre su vista previa con encabezado, texto, pie, botones y archivo (o el aviso de que se elige al enviar).
- B33. Given una automatización o un recordatorio con una plantilla sin archivo fijo, Then no se envía ni se puede programar, y se dice por qué.

## Points to clarify
- **suposición tomada** — El archivo se elige una vez, al crear, y se envía siempre el mismo. *Base:* es lo más simple para el asesor y permite automatizaciones. *Riesgo:* para mandar otra imagen hay que editar la plantilla o crear otra.
- **suposición tomada** — La copia del archivo se guarda en la base de datos de Redzy, con los topes de 5 y 16 MB. *Base:* Redzy aún no tiene almacenamiento de archivos (el de adjuntos sigue pendiente) y el enlace de muestra que da Meta no es duradero. *Riesgo:* muchas plantillas con video hacen crecer la base; cuando exista el almacenamiento de adjuntos conviene mudarlas.
- **suposición tomada** — El token del usuario del sistema sirve para subir la muestra a Meta. *Base:* es el mecanismo habitual; la documentación solo dice «token de usuario». *Riesgo:* si Meta lo rechaza, las plantillas con archivo quedarían bloqueadas hasta resolver el tipo de token; las de texto no se afectan. Se comprueba en la prueba real, al inicio.
- **suposición tomada** — Quien tiene el permiso también puede pulsar «Actualizar plantillas». *Base:* si no, no vería el resultado de lo que creó. *Riesgo:* ninguno relevante.
- **suposición tomada** — Borrar quita solo ese idioma. *Base:* Meta permite las dos formas y esta es la menos destructiva. *Riesgo:* para quitar todos los idiomas hay que borrarlos uno a uno.
- **suposición tomada** — Solo huecos numerados al crear y solo enlaces fijos. *Base:* igual que lo admitido para enviar en la parte 1. *Riesgo:* quien necesite enlaces con dato variable debe seguir usando Meta, y esas no se envían desde Redzy.
- **suposición tomada** — La documentación de Meta se contradice sobre editar una plantilla pausada y cambiar la categoría. *Base:* se permite editar aprobadas, rechazadas y pausadas, y se bloquea la categoría en aprobadas. *Riesgo:* si Meta rechaza, se muestra su mensaje.

## Fuentes
Documentación de Meta leída el 2026-12-04: gestión de plantillas, componentes, plantillas con archivo, referencia de la API de plantillas, carga reanudable y evolución del modelo de cuentas (`developers.facebook.com/documentation/business-messaging/whatsapp/…` y `developers.facebook.com/docs/graph-api/guides/upload`). No se leyeron las páginas de tamaños de archivo ni de revisión; los topes de 5 y 16 MB son los generales de WhatsApp y se confirman en la prueba real.

## Revisions
- 2026-12-04 — Primera versión. Respuestas de la persona responsable: permiso persona por persona; también con imagen, video o archivo; estado solo con el botón.
