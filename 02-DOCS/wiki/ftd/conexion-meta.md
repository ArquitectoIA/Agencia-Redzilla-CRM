---
author: CCRC-98
branch: desarrollo
status: done
---

# Conexión con Meta (WhatsApp) en modo de pruebas

## Intent
Tener chats reales en Redzy sin cuenta verificada propia de la app: escribir desde un celular al número de prueba, verlo en la Bandeja, responder desde Redzy y que llegue.

## Scope
Configuración en Meta, Dokploy y Redzy (fases 1 a 3 del plan aprobado). El único código fue previo: el campo WABA (PR 10) y la página de privacidad (PR 18). Fuera: plantillas reales, número propio, producción.

## Checklist
- [x] Servidor desplegado con la clave secreta de la app y el token de verificación
- [x] App «Redzy CRM» creada (App ID 1157286480496687) y publicada
- [x] Webhook verificado y suscrito al campo `messages`
- [x] Canal «WhatsApp Meta Pruebas» conectado en la empresa Redzilla Demo
- [x] Mensaje entrante real visible en la Bandeja
- [x] Respuesta enviada desde Redzy y marcada como leída

## Datos (no secretos)
- Número de prueba: +1 555 152 4842. Phone number ID: 1405754995962741.
- Cuenta de WhatsApp (WABA): 1145969935083691.
- Cuenta de mensajes de prueba: 2333366284060313. Meta separó la cuenta en dos: las plantillas viven en esta, y es el ID que pide Redzy (corrige la nota anterior «no es el WABA»; falta confirmarlo al actualizar plantillas).
- Webhook: `https://redzy.agenciaredzilla.cloud/api/webhooks/whatsapp`.
- Usuario del sistema: `redzy-crm-pruebas` (Employee), con tres activos: la app «Redzy CRM», «Test WhatsApp Account» y «Test Messaging Account».

Ningún secreto está en git: clave secreta y token de verificación viven en Dokploy; el token de acceso, cifrado en Redzy.

## Evidence (2026-12-02)
- Servidor: salud 200, verificación con token falso 403, aviso sin firma 401.
- 14:19, entrante «Hola» desde el celular registrado: aparece en la Bandeja.
- 14:19, la respuesta automática de la IA de demostración (`mock-small`) falló: `(#10) Viewer cannot access the provided Paid Message Account 2333366284060313`.
- Causa: al usuario del sistema le faltaba el activo «Test Messaging Account». Tras asignarlo, 14:24: «Prueba» enviada desde Redzy con estado «Leído» (doble chulo azul). No hizo falta generar otro token.
- No comprobado: envío de plantillas, adjuntos, y una nueva respuesta automática de la IA después del permiso.

## Hallazgos pendientes
- Guardar un canal no comprueba nada contra Meta: el permiso que faltaba solo se vio al enviar.
- No hay pantalla para cambiar el token o el WABA de un canal ya creado (solo por la API).
- Las plantillas de Redzy no existen en Meta: pasadas 24 h sin mensaje del cliente, no se le puede escribir.
- La app no se suscribió explícitamente a la WABA (`subscribed_apps`); necesario revisarlo para números reales.

## Next
Fase 4 del plan, cada punto en su rama desde `desarrollo`: plantillas reales de Meta, cambio de token en pantalla, comprobación de conexión al guardar el canal y resto de la Entrega A. Fase 5: número propio, método de pago y producción.

## Related
- [[plantillas-meta]]: plantillas reales de Meta, parte 1 (rama `feat/plantillas-meta`). Estado y evidencia en `../sdd/progress/plantillas-meta.md`. Falta la prueba con el número de Meta.
