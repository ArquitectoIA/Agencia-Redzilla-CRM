---
author: Claude
branch: desarrollo
status: in-progress
---

# Auditoría: eliminar contactos en lote guarda los ids en el detalle

## Intent
Eliminar contactos en lote guardaba todos los ids pegados con comas en `AuditLog.entityId` (hasta 4 254 caracteres para 115 contactos). Un índice normal no admite valores tan largos y eso rompió la migración `20261214110000_auditoria_por_entidad` en el VPS (P3009). La PR #226 ya lo esquivó pasando el índice a `hash`. Esta tarea corrige el origen: `entityId` vuelve a ser un solo id.

## Scope
`identity.service.ts` (`removeMany`) y su prueba en `notas.spec.ts`. Fuera: el índice (lo resolvió la PR #226) y las filas largas que ya existen en el VPS (3 al 2026-12-10; el índice `hash` las admite y se quedan como están).

## Checklist
- [x] `removeMany` guarda los ids en `diff.ids` y deja `entityId` vacío. Evidence: la prueba nueva falla con el código anterior (`AssertionError`) y pasa con el cambio.
- [x] Pruebas y compilado sobre el último `origin/desarrollo` (cc0eec7). Evidence: 193 archivos y 2 331 pruebas en verde (con variables de entorno de prueba); `tsc --noEmit -p tsconfig.build.json` sin errores.
- [ ] Tras el despliegue, una eliminación en lote nueva deja `entityId` vacío y los ids en `diff.ids`. Evidence pendiente: consulta en el VPS.

## Evidence
- Con el índice btree, `CREATE INDEX` falla: `index row size 4304 exceeds btree version 4 maximum 2704`.
- Filas largas en el VPS: 3 `person.deleted` (115, 62 y 115 ids), todas del 2026-12-10, escritas por el código anterior.
- Se descartaron dos migraciones propias (pasar los ids viejos a `diff` y crear un btree `(accountId, entity, entityId)`) porque la PR #226 dejó el esquema con `@@index([entityId], type: Hash)` y el btree habría quedado fuera del esquema.

## Next
Subir a `desarrollo` y comprobar en el VPS tras el despliegue.
