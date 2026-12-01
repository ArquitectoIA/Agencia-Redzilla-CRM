# Módulo `payments` (preparado)

Cobros por **Bre-B** y **Wompi**, con varios medios por cuenta, tope mensual con margen y rotación (CU-21 y CU-22, diagrama D6).

- **Reglas:**
  - Solo son elegibles los medios activos con cupo mayor o igual al monto.
  - El cupo es el tope menos todo lo recibido en el mes.
  - No se aparta cupo al entregar un cobro.
  - Un medio que llega al tope queda agotado hasta el día 1 a las 00:00, hora de Bogotá.
- **Bre-B:** el correo del banco se reenvía automáticamente a un buzón dedicado. Solo cuenta un correo con DKIM válido. Se extrae el monto, la llave y el número de operación, y se empareja con el cobro abierto. Como último recurso se usa un monto único de 1 a 99 pesos.
- **Wompi:** enlace de un solo uso creado por API. El evento `transaction.updated` se valida con SHA256 y `X-Event-Checksum`. Solo `APPROVED` confirma, y es idempotente por transacción.
- **Emite** `payment.requested` y `payment.received`. La venta se reporta a los anuncios con el pago, no con la etapa.
- **Un pantallazo nunca confirma un pago.**
