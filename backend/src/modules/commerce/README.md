# Módulo `commerce` (preparado, fase 2)

Tiendas conectadas por **Google Tag Manager**, en cualquier plataforma.

- La etiqueta de Redzy lee `view_item`, `add_to_cart`, `begin_checkout` y `purchase` del `dataLayer`.
- Une el comprador por `visit_id`, email o teléfono.
- Respaldo: el webhook de pedido pagado de Shopify y Tiendanube.
- **Eventos:** `order.created`, `order.paid` y `checkout.abandoned`. `Purchase` se deduplica por `transaction_id` con `payment.received`.
- El catálogo de WhatsApp va ligado a un número por tienda.
