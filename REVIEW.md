# REVIEW.md — cómo se juzga este repositorio

Lo lee primero quien revisa un cambio. Se enmienda junto con `02-DOCS/wiki/sdd/constitution.md`.

## Cómo se ve un fallo aquí

- Una consulta o escritura sin filtro `accountId` (fuga entre empresas).
- Un webhook aceptado sin verificar su firma, o que se acepta si falta el secreto.
- El teléfono usado como llave de una persona en vez de `person_id`; o un BSUID/IGSID/PSID descartado.
- Un webhook que se procesa dos veces (sin idempotencia).
- Un token, llave o secreto en un registro, en git o sin cifrar.
- Un módulo que lee o escribe tablas de otro en vez de usar su servicio.
- Una migración que no se puede revertir o que pierde datos.
- Comportamiento nuevo sin prueba que lo cubra.

## Rutas que se saltan

`backend/src/generated/`, `backend/dist/`, `node_modules/`, `*.tsbuildinfo`, `pnpm-lock.yaml`.

## Tope de detalles menores

Máximo 3 nits por revisión; el resto se descarta.

## Rutas siempre humanas (nunca se mezclan sin una persona)

- `backend/src/modules/auth/`
- `backend/src/infrastructure/crypto/`
- `backend/prisma/` (migraciones y esquema)
- `backend/src/modules/webhooks/` (verificación de firmas)
- `backend/src/modules/payments/` cuando exista
- `.claude/`, `.rsc/`, `.rsc.json`

Esta lista informa. Para que se aplique de forma forzosa hay que añadirla a la configuración de riesgo de `rsc`; está pendiente de decidir.

## Formato del resumen

Empieza con un conteo: «3 hallazgos: 1 bloqueante, 2 menores».
