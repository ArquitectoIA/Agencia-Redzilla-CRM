---
author: RedzyMaster
branch: test/refrescar-datos-demo
status: in-progress
---

# Refrescar los datos de demo cuando envejecen (`pnpm db:refrescar-demo`)

## Intent
Los datos de demo guardan «el cliente escribió hace N minutos» al momento de sembrar. Pasadas 24 h, los chats de WhatsApp pierden su ventana y las pruebas que escriben en ellos fallan (no hay caja de texto) aunque el código esté bien. Hoy la única salida es borrar y volver a sembrar toda la base. Se quiere un comando que lo arregle sin borrar nada.

## Scope
- Comando nuevo `pnpm db:refrescar-demo` en `backend/`: mueve hacia adelante la hora del último mensaje recibido (`lastInboundAt`) de las conversaciones de las cuentas de demo (`redzilla-demo` y `clinica-sonrisa`), todas por igual, de modo que las edades relativas se conservan (los chats que ya estaban cerrados siguen cerrados; el más reciente queda a 3 minutos, como al sembrar).
- No borra ni crea datos, no corre en producción, no hace nada si los datos ya están frescos o no hay datos de demo. Es idempotente.
- Función pura con prueba (`src/common/refrescar-demo.ts`) y script en `prisma/refrescar-demo.ts`.
- README del frontend: cuándo usarlo.
- Fuera: correrlo automáticamente antes de cada prueba, mover otras horas (mensajes, SLA, recordatorios), cambios en la app.

## Checklist
- [ ] Prueba de la función pura que falla con el esqueleto y pasa con la lógica
- [ ] Script `prisma/refrescar-demo.ts` + `db:refrescar-demo` en package.json
- [ ] Verificado contra `redzy_e2e`: envejecer a propósito, correr el comando, y las pruebas que fallaban por la ventana pasan
- [ ] README del frontend
- [ ] Controles: vitest de lo tocado, tsc, oxlint
- [ ] Revisión y PR con base `desarrollo`

## Evidence

## Next
Prueba de la función pura.
