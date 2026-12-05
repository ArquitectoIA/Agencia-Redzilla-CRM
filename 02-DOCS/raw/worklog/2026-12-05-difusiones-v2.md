# 2026-12-05 — Difusiones v2: entregas 1 a 3

## Qué hicimos
- Entrega 1 (PR 127 y 128, unidas): limpieza de la versión 1 y migración de la versión 2.
- Entrega 2 (PR 130, unida): envío de una difusión a una persona — chat silencioso, idempotencia, código de error de Meta, aviso interno de estado.
- Entrega 3 (rama `feat/difusiones-v2-filtros`): audiencia por filtros, creación sin borradores, motor de envío, reloj, contadores e informe en vivo, chats silenciosos fuera de informes y API pública, bloqueo del cambio de cargo y tope de destinatarios.

## Por qué
- La persona responsable dejó la versión 1 («nos estamos enredando») y pidió un masivo sencillo, sin horarios ni cupos puestos por Redzy.
- A mitad de la entrega 3 decidió: sin borradores; quien crea es quien envía; no se cambia el cargo de quien tiene difusiones activas; el asesor alcanza solo sus contactos; una difusión en curso termina aunque se desactive a su creador; tope = límite de Meta con máximo 10 000, o 5 000.

## Archivos tocados
- `backend/src/modules/broadcasts/*`, `backend/src/modules/inbox/*`, `backend/src/modules/channels/*`, `backend/src/modules/users/*`, `backend/src/modules/auth/auth.service.ts`, `backend/src/modules/analytics/*`, `backend/src/config/env.ts`, `backend/prisma/*`, `backend/test/broadcasts-*.e2e-spec.ts`.
- `02-DOCS/wiki/sdd/specs/difusiones.md`, `plans/difusiones.md`, `progress/difusiones.md`.

## Resultado
- 1 762 pruebas de unidad y 356 de 359 e2e en verde (3 fallos ajenos conocidos).
- Cada tarea con revisión independiente; cierre con tres lentes y una revisión más del tramo final, que encontró y permitió corregir un bloqueo.
- Nada desplegado.

## Lo que aprendimos
- `UPDATE … WHERE id IN (SELECT … LIMIT n FOR UPDATE SKIP LOCKED)` puede tomar más filas de las pedidas; hace falta `WITH … AS MATERIALIZED`.
- Un tope «por falta de avance» debe definir avance con cuidado: ni el reclamo ni el propio cierre por rendición cuentan.
- `prisma migrate dev` pide reiniciar la base si una migración se corrigió después de aplicarse; usar `prisma migrate deploy` y nunca aceptar el reinicio.
- Las pruebas e2e que comparten la cuenta de demo y la cola de Redis fallan de forma intermitente; cada archivo necesita su cola y sus cuentas.
- Revisar el tramo añadido después de la revisión de cierre vale la pena: ahí estaba el único bloqueo.

## Siguiente
- PR de la entrega 3, base `desarrollo`. Después: entrega 4 (pantallas), 5 (archivo de Excel) y 6 (cierre).
- Tarea aparte: seguridad de `acceptInvitation`.
- Aplicar las migraciones en el servidor de desarrollo cuando la persona responsable lo pida.
