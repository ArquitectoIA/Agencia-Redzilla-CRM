# Módulo `public-api` (preparado)

Hoy ya existen el **outbox de eventos** (`DomainEvent`) y los **webhooks salientes firmados** (`events/webhooks-out.processor.ts`, cabecera `x-redzy-signature: sha256=…`).

Por construir:
- llaves por cuenta con permisos por recurso;
- OAuth para aplicaciones de terceros;
- llave de idempotencia en cada escritura;
- límites por cuenta;
- versión en la ruta (`/v1`);
- OpenAPI pública con entorno de pruebas.

La integración con el ERP (Siigo o Alegra) se construye sobre esta API.
