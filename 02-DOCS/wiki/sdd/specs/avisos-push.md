---
type: spec
title: Spec — Avisos push de la PWA (MB-4)
description: QUÉ y POR QUÉ de avisar al asesor en su celular o computador cuando le asignan una conversación o se le vence una respuesta, aunque Redzy esté cerrado, con guía de instalación en el primer ingreso.
tags: [sdd, spec, pwa, notificaciones, mb-4]
timestamp: 2026-12-02T19:01:24Z
topic: sdd
slug: avisos-push
status: implemented
branch: docs/avisos-push
---

# Spec — Avisos push de la PWA (MB-4)

> Slug: `avisos-push` · Status: implementada (PR #12, #14 y #17) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md)
> **Escrita después de implementar.** Los criterios describen el comportamiento que se verificó, no un plan previo. Se hizo así por orden de llegada del trabajo, no porque el flujo lo pida; la próxima funcionalidad debe empezar por la spec.

## Problem & why
Hoy el asesor solo se entera de una conversación nueva o de una respuesta vencida por un mensaje dentro de la aplicación (Socket.IO), y solo si la tiene abierta. Con la aplicación cerrada o el teléfono bloqueado no se entera, y el tiempo de primera respuesta (5 minutos por defecto antes de que la conversación pase a otro asesor) corre igual. El PRD pide avisos push en la PWA, con iOS 16.4 o superior, y una guía de instalación en el primer ingreso (MB-4).

## Cost of not building it
Los asesores pierden conversaciones por no verlas a tiempo, la reasignación por respuesta vencida castiga su puntaje de atención sin que hayan podido enterarse, y la PWA no se distingue de una página web. MB-4 sigue en 🟡 y bloquea el requisito CU-08 (PWA del asesor, tiempo de primera respuesta fuera de oficina).

## The cheapest alternative
Enviar un correo al asesor al asignarle la conversación. No exige instalar nada, pero llega tarde, el asesor no lo mira mientras atiende y no cumple MB-4.

## Goals
- Un asesor activa los avisos en su dispositivo con un toque y recibe una notificación del sistema cuando le asignan una conversación o se le vence una respuesta, con Redzy cerrado.
- Al tocar la notificación se abre esa conversación.
- Cualquier rol llega a activar o apagar los avisos, en escritorio y en celular.
- La guía de instalación aparece en el primer ingreso, con los pasos de cada plataforma.
- Sin claves VAPID el sistema funciona igual, con los avisos apagados.

## Non-goals / out of scope
- Un aviso por cada mensaje nuevo de una conversación ya asignada (se decidió no hacerlo, para no saturar).
- Escalamiento al gerente y al administrador cuando nadie responde (REP-6).
- Elegir qué tipos de aviso recibir.
- Cola sin conexión, borradores y reintento de envíos (MB-5).
- Medir el tiempo de primera respuesta fuera de oficina (CU-08).
- Aplicaciones nativas.

## Decisiones de diseño
- **Solo dos eventos:** `conversation.assigned` (a quien recibe la conversación) y `sla.breached` (a quien no respondió).
- **Texto genérico.** El aviso sale en la pantalla bloqueada: no lleva el nombre del contacto ni el mensaje.
- **Módulo propio `notifications`** que reacciona a eventos de dominio, sin tocar tablas de otros módulos. Modelo `PushSubscription` en su propio archivo de esquema.
- **Claves del dispositivo cifradas** con `CryptoService` (AES-256-GCM). La dirección del dispositivo (`endpoint`) va en claro porque hace falta para consultar y borrar.
- **`endpoint` único en todo el sistema:** si otra persona activa los avisos en el mismo navegador, el dispositivo pasa a ser suyo.
- **Claves VAPID por entorno,** como variables. Van las tres o ninguna; sin ellas los avisos quedan apagados y el backend arranca igual. Las de producción son distintas de las de desarrollo.
- **`VAPID_SUBJECT` con la dirección del sitio,** no un correo personal, porque viaja a Google y Apple en cada aviso.
- **Al cerrar sesión** el servidor deja de avisar a ese dispositivo, pero la suscripción del navegador se conserva; al volver a entrar se vuelve a vincular.
- **Los avisos se activan desde el menú de usuario,** no desde Ajustes: Ajustes solo lo ven dueño y administrador, y los avisos los necesitan sobre todo los asesores. En el celular, que no tenía menú de usuario, se añadió un sexto botón «Perfil».
- **La invitación a activar los avisos** se ofrece una sola vez a cualquier navegador compatible. En iPhone, fuera de la app instalada, no se ofrece: iOS no lo permite.
- **El service worker solo recibe avisos:** no guarda nada en caché ni intercepta peticiones.
- **`web-push` 4 es solo ESM:** se importa con `import * as webpush`. La importación por defecto funcionaba en Vitest y fallaba en Node real.
- **La migración** se llama `20261202160000_push_subscriptions` para ordenarse después de `api_keys`.

## Acceptance criteria

**Suscripción de dispositivos**
- **C1.** Una persona con sesión registra su dispositivo en la cuenta activa (`POST /api/push/subscriptions`); registrar el mismo dispositivo dos veces no crea una segunda fila.
- **C2.** Si otra persona registra el mismo navegador, el dispositivo cambia de dueño y de cuenta.
- **C3.** Solo el dueño, en su cuenta, quita un dispositivo (`DELETE`). Otro usuario u otra cuenta recibe 204 sin efecto; quitar uno que no existe tampoco falla.
- **C4.** Las claves del dispositivo (`p256dh` y `auth`) se guardan cifradas, nunca en claro.
- **C5.** Solo se aceptan direcciones `https` y cuerpos completos; lo demás da 400.
- **C6.** Sin sesión, 401. Con sesión pero sin pertenecer a la cuenta del encabezado, 403.

**Envío**
- **C7.** Se avisa a todos los dispositivos de la persona destinataria en esa cuenta, y a ninguno de otra persona ni de otra cuenta.
- **C8.** Si el servicio push responde 404 o 410, el dispositivo se borra. Cualquier otro error conserva el dispositivo y no interrumpe el flujo que originó el aviso.
- **C9.** Un dispositivo que falla no impide avisar a los demás.
- **C10.** Sin claves VAPID los avisos están apagados: no se consulta ni se envía nada, y `GET /api/push/public-key` responde `enabled: false`.
- **C11.** Las tres variables VAPID van juntas o ninguna, y `VAPID_SUBJECT` empieza por `mailto:` o `https://`; si no, el backend no arranca.
- **C12.** El registro de errores no incluye la dirección del dispositivo, solo su identificador.

**Cuándo se avisa**
- **C13.** Al asignar una conversación a una persona se le avisa y el aviso abre `/bandeja/<id>`. Si queda sin asignar, no se avisa a nadie.
- **C14.** Al vencerse una respuesta se avisa a quien no respondió. Si la conversación no tenía dueño, no se avisa a nadie.
- **C15.** El aviso no contiene el nombre del contacto ni el texto del mensaje.

**Interfaz**
- **C16.** El service worker siempre muestra una notificación al recibir un aviso. Al tocarla abre la ruta indicada solo si es una ruta propia (empieza por `/` y no por `//`); si no, abre `/inicio`. Se sirve sin caché y con política de seguridad propia.
- **C17.** En el primer ingreso se muestra una vez la guía de instalación (pasos de iPhone, botón «Instalar» en Chrome y Edge, pasos manuales en otros navegadores). Después se ofrece una vez activar los avisos, solo si el navegador los admite y están apagados.
- **C18.** «Avisos en este dispositivo» está en el menú de usuario, al alcance de todos los roles, en escritorio y en el celular (botón «Perfil»).
- **C19.** El permiso del navegador se pide solo tras un clic de la persona.
- **C20.** Cada estado se explica con un mensaje claro: activado, apagado, bloqueado, iPhone sin instalar, servidor sin configurar y navegador sin soporte.
- **C21.** Al iniciar sesión el dispositivo se vincula con la persona y la cuenta activas. Al cerrar sesión el servidor deja de avisarle.

**Equipo**
- **C24.** En Ajustes, pestaña Equipo, cada miembro muestra si tiene avisos activados («Avisos activados · N dispositivo(s)» o «Sin avisos»). El dato viene de `GET /push/members`, que solo permiten dueño, administrador y gerente, cuenta solo la cuenta activa y devuelve únicamente `userId`, número de dispositivos y fecha del último aviso entregado: nunca la dirección ni las claves. Si el servidor no tiene claves VAPID, la etiqueta no se muestra.

**Despliegue**
- **C22.** El compose de producción reenvía las tres variables VAPID al backend (vacías por defecto) y el ejemplo de entorno las documenta.
- **C23.** Las claves de producción no son las de desarrollo y no se suben a git.

## Datos
- Tabla `PushSubscription`: `accountId`, `userId`, `endpoint` (único), `keysEncrypted`, `userAgent` (recortado a 512), `createdAt`, `lastSuccessAt`. Borrado en cascada con la cuenta y con la persona.
- Variables: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (secreto), `VAPID_SUBJECT`.
- Navegador: `localStorage` guarda solo si ya se mostró cada ventana de bienvenida.

## Riesgos y preguntas abiertas
- **iPhone.** Las reglas de iOS son distintas (app instalada, 16.4 o superior). Probado a mano el 2026-12-02: el aviso llegó. Sigue siendo la plataforma más delicada: iOS cancela los avisos de una app que recibe un push y no muestra nada, por eso el service worker siempre muestra la notificación.
- **Cambiar las claves VAPID** deja sin avisos a los dispositivos ya suscritos hasta que se vuelvan a activar. El comportamiento exacto tras rotarlas no se probó.
- **El frontend no tiene pruebas automáticas** (C16 a C21): Playwright no está montado (T020).
- **Aviso doble** con la aplicación abierta: salen el mensaje interno y la notificación del sistema.
- **El servidor no consulta si la persona sigue activa en la cuenta** al avisar; depende de que el evento solo nombre a quien corresponde.
- **Las direcciones de dispositivo están en claro en la base:** quien filtrara la base y además la clave privada podría enviar avisos falsos; sin la privada, no.
- **Pendiente de ratificar por la persona responsable:** las decisiones de diseño de arriba las tomó quien implementó, durante el trabajo.

## Pruebas y evidencia
Trazabilidad de cada criterio a su prueba automática. Total del módulo y su configuración: 53 pruebas en 5 archivos (`push.service.spec`, `push.listener.spec`, `web-push.client.node.spec`, `compose-env.spec` y `env.spec`) y 10 pruebas e2e (`push-subscriptions.e2e-spec`).

| Criterio | Prueba |
|---|---|
| C1, C2, C3 | `push.service.spec` («suscribirse dos veces no duplica», «cambia de dueño», «quitar borra solo el propio», «que no existe no falla»); e2e «suscribe… sin duplicar al repetir» y «no puede quitar el dispositivo ajeno» (otro usuario y otra cuenta) |
| C4 | `push.service.spec` («claves cifradas»); e2e «claves cifradas» sobre la base real |
| C5 | e2e «rechaza endpoints que no son https y cuerpos incompletos» |
| C6 | e2e «sin sesión se rechaza» y «otra cuenta → 403» |
| C7, C8, C9 | `push.service.spec`, bloque «envío» (7 casos: todos los dispositivos, otro usuario o cuenta, 404 y 410, error 500, un dispositivo que falla) |
| C10 | `push.service.spec` («con los avisos apagados…», `publicKey`); `env.spec` («sin ninguna variable arranca») |
| C11 | `env.spec`, bloque «claves VAPID» (8 casos) |
| C13, C14, C15 | `push.listener.spec` (5 casos) |
| C24 (servidor) | `push.service.spec`, bloque «estado de avisos del equipo» (3 casos: conteo por usuario de la cuenta activa, sin direcciones ni claves, servidor apagado); e2e «el gerente ve quién tiene avisos activados… el asesor no puede» y «solo cuenta la cuenta activa» |
| C22 | `compose-env.spec` (6 casos); comprobado con `docker compose config` con y sin las variables |
| Importación bajo Node real | `web-push.client.node.spec`; se comprobó que **falla con el import anterior** y pasa con el actual |

**Verificado a mano, sin prueba automática:**
- **C16:** cabeceras de `/sw.js` en el servidor real (sin caché y con CSP); un aviso real llegó a Chrome de escritorio (localhost) con el texto esperado y el servidor registró el envío.
- **C17 a C21:** en el navegador, como asesor, en escritorio y en formato celular (menú, ventana de avisos, botón «Perfil», guía que aparece una sola vez). En un móvil contra el servidor real funcionó, y el 2026-12-02 quien lo probó informó que el aviso llegó también en iPhone (app instalada desde Safari) y que el toque abre la conversación en escritorio, Android e iPhone. Son pruebas a mano, sin registro automático.
- **C24 (pantalla):** en el navegador, como dueño, con el backend local: la etiqueta verde en quien tenía un dispositivo y «Sin avisos» en el resto. Solo la ven dueño y administrador, porque Ajustes está oculto para los demás roles, aunque el servidor también permite el dato al gerente.
- **C12, C23:** revisión de código y de `.gitignore`.

**No demostrado:** recibir el aviso con el teléfono bloqueado en cada plataforma; el comportamiento tras rotar las claves; pruebas automáticas de navegador (Playwright, T020).

## Hallazgos fuera de alcance
- **El backend no arranca en desarrollo.** `api-keys.controller.ts` (API pública, PR #11) declara `expiresAt: z.coerce.date()`, y Swagger no sabe describir ese tipo: con `NODE_ENV` distinto de `production` el arranque falla con «Date cannot be represented in JSON Schema». Las pruebas no lo detectan porque no generan la documentación; producción no lo sufre porque allí Swagger está apagado. Sigue así en `desarrollo` al escribir esto. Dueño: quien lo introdujo.
- **El celular no tenía menú de usuario:** no se podía cerrar sesión ni cambiar el estado. Se resolvió en el PR #14.
