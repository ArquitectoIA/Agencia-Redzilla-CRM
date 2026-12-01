# Módulo `attribution` (preparado, fase 1 siguiente)

Une anuncio o activo digital, visita, clic y conversación, y asigna **método** y **nivel de confianza**. Es el **único emisor** de conversiones hacia Meta, Google y TikTok (Meta no deduplica los eventos de mensajería).

## Contrato de entrada

Escucha los eventos de dominio de `events/domain-events.ts`:
- `contact.created`, con el `referral` del anuncio y el `ctwa_clid`;
- `identity.linked` e `identity.merged`;
- `opportunity.stage_changed`, que emite `QualifiedLead` al llegar a la etapa `isQualified`;
- `payment.received` (del módulo `payments`), que emite `Purchase` con `event_id` estable.

## Por construir

- Píxel por web (tracker de Trackly): visitante, visita y sesión de 30 minutos, primer y último toque, y los códigos de clic `gclid`, `gbraid`, `wbraid`, `fbclid`, `msclkid`, `ttclid`, `li_fat_id`, `twclid` y `sccid`, más el código `WA_` en el texto prellenado.
- Clasificación: pago, orgánica, social, email, referida o directa, con confianza alta, media o baja y su motivo.
- Cola de conciliación de ventas sin coincidencia (D5). Solo la coincidencia exacta vincula sin revisión.
- Emisores: Meta CAPI (`action_source=business_messaging`), importación offline de Google Ads y TikTok Events API, con su registro de envíos por cuenta.
