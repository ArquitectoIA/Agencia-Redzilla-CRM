# Roadmap

La fase 1 del PDF se mide por una sola cosa: **que toda venta pagada llegue a la atribución con su `person_id`**.

## ✅ Hecho: MVP núcleo

Arquitectura base, auth, multi-empresa y roles, bandeja, identidad, embudo, seguimientos, agente de IA con respaldo y costos, reparto con SLA, automatizaciones, inicio, informes y panel central.

## Siguiente: completar la fase 1

1. **Atribución** (`modules/attribution`): portar el tracker de Trackly como píxel por web, con `visit_id`, los nueve códigos de clic y el código `WA_`. Incluye clasificación con confianza, línea de tiempo por persona y cola de conciliación (D3, D5).
2. **Emisor único de conversiones**: Meta CAPI para mensajería, importación offline de Google y TikTok Events API, con `event_id` estable para no duplicar (D4).
3. **Pagos** (`modules/payments`):
   - llaves Bre-B con tope, margen y rotación;
   - confirmación por correo reenviado con DKIM válido;
   - Wompi con enlace de pago y evento firmado (`X-Event-Checksum`);
   - «Pagos sin cobro» (D6).
4. **Difusiones** (`modules/broadcasts`):
   - segmentos y exclusiones;
   - horario legal en Colombia (Ley 2300);
   - tanda de prueba, costo estimado y real, y A/B.
5. **Instagram y Messenger** (Embedded Signup v4) y **código puente** IG/Messenger → WhatsApp (D2).
6. **API pública**: llaves por cuenta con permisos, idempotencia y OpenAPI publicada.
7. **PWA**: notificaciones push (iOS 16.4+) y guía de instalación. ✅ Hecho, desplegado y probado en escritorio, Android e iPhone (PR #12, #14 y #17). Sigue pendiente MB-5 (cola sin conexión, borradores y reintentos) y REP-6 (que el aviso suba al gerente). Spec: [avisos-push](../02-DOCS/wiki/sdd/specs/avisos-push.md).

## Fase 2

Citas y agenda; laboratorio (clientes simulados que evalúan al agente); tiendas por GTM y carritos abandonados; llamadas de WhatsApp (LiveKit o SIP); secuencias de seguimiento; pronóstico; aprobaciones; ERP (Siigo o Alegra); Google Ads (anuncio y palabra clave por `gclid`).

## Fase 3

TikTok DM, email, SMS, enlaces rastreables por asesor o afiliado y app nativa si hace falta.

## Deuda técnica conocida

- `tsx` no emite metadatos de decoradores: el seed usa funciones puras (`bootstrapAccountDefaults`). La API se ejecuta con el CLI de Nest.
- El chat web público consulta respuestas por sondeo; el canal Socket.IO para visitantes está pendiente.
- Los informes leen varias tablas en una sola consulta (read-model). Si crece el volumen, conviene moverlos a vistas materializadas.
- `pipeline` lee el nombre de la persona al crear la oportunidad automática. Conviene pasarlo en el evento `conversation.created`.
