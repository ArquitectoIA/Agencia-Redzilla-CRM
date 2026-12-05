---
author: RedzyMaster
branch: test/refrescar-datos-demo
status: in-progress
---

# Refrescar los datos de demo cuando envejecen (`pnpm db:refrescar-demo`)

## Intent
Los datos de demo guardan «el cliente escribió hace N minutos» al momento de sembrar. Pasadas 24 h, los chats de WhatsApp pierden su ventana y las pruebas que escriben en ellos fallan (no hay caja de texto) aunque el código esté bien. Hoy la única salida es borrar y volver a sembrar toda la base. Se quiere un comando que lo arregle sin borrar nada.

## Scope
- Comando nuevo `pnpm db:refrescar-demo` en `backend/`: mueve hacia adelante la hora del último mensaje recibido (`lastInboundAt`) de las conversaciones **que creó la siembra** en las cuentas de demo (`redzilla-demo` y `clinica-sonrisa`; las creadas después, por uso o pruebas, ni cuentan ni se mueven), todas por igual y junto con la hora en que alguien las archivó (así un chat archivado no reaparece), de modo que las edades relativas se conservan (los chats que ya estaban cerrados siguen cerrados; el más reciente queda a 3 minutos, como al sembrar).
- No borra ni crea datos, no corre en producción ni contra una base que no sea de esta máquina (salvo `REFRESCAR_DEMO_REMOTO=1`), no hace nada si los datos ya están frescos o no hay datos de demo. Es idempotente.
- Función pura con prueba (`src/common/refrescar-demo.ts`) y script en `prisma/refrescar-demo.ts`.
- README del frontend: cuándo usarlo.
- Límite conocido: solo mueve la hora que decide la ventana de 24 h; `lastMessageAt`, `awaitingSince`, `slaDueAt` y la hora de los mensajes quedan como estaban (la pantalla sigue mostrando «Ayer» y el plazo de respuesta sigue vencido).
- Fuera: correrlo automáticamente antes de cada prueba, mover otras horas (mensajes, SLA, recordatorios), cambios en la app.

## Checklist
- [x] Prueba de la función pura que falla con el esqueleto y pasa con la lógica (`refrescar-demo.spec.ts`, 6 pruebas)
- [x] Script `prisma/refrescar-demo.ts` + `db:refrescar-demo` en package.json
- [x] Verificado contra `redzy_e2e`: envejecer a propósito, correr el comando, y las pruebas que fallaban por la ventana pasan
- [x] README del frontend
- [x] Controles: vitest de lo tocado, tsc, oxlint
- [x] Revisión independiente: 3 hallazgos medios y 3 bajos; corregidos: un mensaje reciente anulaba el refresco (ahora solo cuentan los chats de la siembra), los archivados reaparecían (se mueve también su hora), base remota (se rechaza), clave en el log (ya no se muestra); límite anotado arriba. Sin prueba automática del SQL (se verificó a mano contra `redzy_e2e`).
- [ ] PR con base `desarrollo`

## Evidence
- `vitest run src/common/refrescar-demo.spec.ts`: 6 pasan (antes con el esqueleto fallaba el caso de mover 2 días). `tsc` y `oxlint` limpios.
- Contra `redzy_e2e`: base envejecida 3 días → `envio-sin-duplicados` fallaba; tras `db:refrescar-demo` (movió 6 chats 72,1 h) pasan 19 pruebas (`envio-sin-duplicados`, `plantillas`, `borrador`).
- Tras la revisión: envejecida 2 días → mueve 5 chats (deja fuera el creado después de sembrar); repetir no mueve nada; base remota y producción se rechazan.
- Riesgo: `rsc risk` → nivel 1 (un revisor).

## Next
PR abierto con base `desarrollo`; la persona lo fusiona y avisa. Después: actualizar `desarrollo` y borrar la rama.
