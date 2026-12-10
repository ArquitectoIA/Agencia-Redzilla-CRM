---
type: plan
title: Plan — Etiquetas del sistema en la Bandeja
description: Cómo se construye el grupo de etiquetas del sistema (marca en la etiqueta, creación en cada cuenta, sección propia en la columna de filtros, edición sin borrado).
tags: [sdd, plan]
timestamp: 2026-12-10T12:30:00Z
topic: sdd
slug: bandeja-etiquetas-del-sistema
status: approved-autopilot
branch: feat/bandeja-etiquetas-del-sistema
---

# Plan — Etiquetas del sistema en la Bandeja

Spec: `02-DOCS/wiki/sdd/specs/bandeja-etiquetas-del-sistema.md`.

## 0. Restricciones globales (valen para todas las tareas)
- Las cinco etiquetas de fábrica, con clave estable, nombre y color exactos: `QUIERE_COMPRAR` «Quiere comprar» `#16a34a` · `PIDE_PRECIO` «Pide precio» `#f59e0b` · `TIENE_DUDA` «Tiene una duda» `#3b82f6` · `RECLAMO` «Reclamo o queja» `#dc2626` · `URGENTE` «Urgente» `#ea580c`.
- El nombre de una etiqueta es único por cuenta (`@@unique([accountId, name])`, ya existe).
- Mensajes y textos al usuario, en español.
- El filtro por etiquetas sigue usando `tagId` con ids separadas por coma, máximo 20. No se toca.
- Cambios de esquema: solo migración nueva, sin editar migraciones anteriores.

## 1. Contexto y restricciones
- La etiqueta ya tiene `name`, `color`, `category` y se apunta por id desde `PersonTag` (spec «Debe respetar»). Renombrar o recolorar vale para todos los contactos sin migrar nada.
- El agente de IA lee `tags.catalog()` y pone etiquetas por nombre (`tagPersonByNames`). Si las del sistema están en el catálogo, la IA ya podría ponerlas (suposición tomada en la spec). **No se cambia** su instrucción.
- Cuenta nueva: `bootstrapAccountDefaults` crea las etiquetas por defecto. Cuentas existentes: hace falta una carga en la migración.

## 2. Arquitectura
Decisión que más pesa: **una etiqueta del sistema es una etiqueta normal con una clave interna (`systemKey`)**, no una tabla aparte. Se defiende con la spec («Debe respetar»: filtro varias a la vez, `PersonTag`, catálogo de la IA): reutiliza todo y evita dos catálogos que se pisen. Alternativa descartada: tabla `SystemTag` aparte, que obligaría a duplicar el filtro, `PersonTag` y el catálogo de la IA.

Componentes:
- **Datos** (interno): `Tag.systemKey` (nulo = normal), único por cuenta; migración que adopta o crea las cinco en cada cuenta existente.
- **Servicio de etiquetas** (interno): impide borrar las del sistema; permite nombre y color; ofrece «restaurar nombre de fábrica»; ignora cambios de categoría en las del sistema.
- **Alta de cuenta** (interno): crea las cinco junto a las etiquetas por defecto.
- **Frontend, columna de filtros** (interno): sección «Etiquetas del sistema» en `ColumnaDeFiltros` y en el desplegable; elegir varias con casillas.
- **Frontend, ponerlas en un chat** (interno): sección «Del sistema» en el diálogo de etiquetas del chat.
- **Frontend, administrar** (interno): sección «Del sistema» con nombre, color y «Restaurar»; sin borrar.

## 3. Interfaces y contratos
- `Tag` (respuesta de `GET /tags` y de crear/editar) añade `systemKey: string | null`.
- `DELETE /tags/:id` sobre una del sistema → `409 {message: "Las etiquetas del sistema no se pueden borrar"}`.
- `PATCH /tags/:id` sobre una del sistema: acepta `name` y `color`; ignora `category`; nombre repetido → `409` (ya existe).
- `POST /tags/:id/restaurar` (roles OWNER, ADMIN, MANAGER) → etiqueta con su nombre de fábrica; `409` si ese nombre lo usa otra etiqueta; `400` si no es del sistema.
- `POST /tags` (crear) no acepta `systemKey`: nadie crea del sistema desde fuera.
- Constante compartida `SYSTEM_TAGS: {key, name, color}[]` en backend; el frontend recibe nombre y clave por la API (la clave no se duplica a mano).

## 4. Modelo de datos y flujo
- `Tag.systemKey String?` + `@@unique([accountId, systemKey])`.
- Migración, en orden: (1) agregar la columna; (2) **adoptar**: donde la cuenta ya tenga una etiqueta con el nombre de fábrica, ponerle la clave (conserva su color y sus contactos); (3) **crear** las que falten por cuenta, con su color y `category = 'sistema'`.
- Alta de cuenta: `createMany` de las cinco con su clave.
- Flujo de filtro: marcar en la columna → `tagId=<ids>` en la dirección → servidor filtra con `in` (sin cambios).
- Restaurar: busca la clave en `SYSTEM_TAGS`, comprueba que el nombre de fábrica esté libre en la cuenta y lo escribe.

## 5. Estrategia de pruebas
| Criterio de la spec | Nivel | Qué afirma | Qué se simula |
| --- | --- | --- | --- |
| Existen las cinco en cuenta nueva y existente | Servidor (unidad) + migración revisada contra la base de pruebas | Alta de cuenta crea cinco; la migración adopta por nombre y crea las faltantes | Prisma simulado en la unidad; base real de pruebas para la migración |
| No se pueden borrar | Servidor (unidad) | 409 con mensaje | Prisma |
| Renombrar respeta nombre único | Servidor (unidad) | 409 si lo usa otra | Prisma |
| Restaurar | Servidor (unidad) | vuelve el nombre; 409 si está ocupado; 400 si no es del sistema | Prisma |
| Sección visible y distinta; marcar varias; mezclar con normales | Pantalla (1366, 1024, 360) | sección con título y distintivo; dirección con ids; resultados correctos | API real sobre base de pruebas |
| Desplegable «Etiquetas» solo muestra normales | Pantalla | no aparecen las del sistema | API real |
| Ponerla/quitarla a mano en un chat | Pantalla | queda guardado y el filtro lo respeta | API real |
| Editar nombre/color/restaurar | Pantalla | cambia en la columna y en los chats | API real |
Antes de escribir el código de cada pieza, su prueba se ve fallar.

## 6. Secuencia y dependencias
Datos y servidor primero (T001–T004), luego frontend de columna (T005–T006), chat y administrar (T007–T008), pruebas de pantalla y cierre (T009–T010). Cada tramo se puede verificar solo.

## 7. Riesgos y decisiones abiertas (de mayor a menor)
1. **Migración sobre cuentas con datos** (nivel 2). Disparador: una cuenta ya tiene «Urgente» u otro nombre de fábrica. Efecto: choque de nombre único. Mitigación: adoptar por nombre antes de crear; probar la migración contra una copia con esos casos.
2. **La IA empieza a usarlas antes de tiempo** (por leer el catálogo). Mitigación: queda anotado como suposición; si se quiere frenar, se excluyen del catálogo con una línea.
3. **Pruebas viejas que cuentan etiquetas** (contactos, automatizaciones, difusiones, biblioteca de etiquetas). Mitigación: buscar las que listan o cuentan etiquetas y ajustarlas; el desplegable «Etiquetas» ya las excluye por diseño.
4. **Ancho de la columna** con la sección nueva a 1366×768: puede pedir desplazamiento. Mitigación: la columna ya se desplaza; revisar con captura.
Decisión abierta: ninguna que bloquee.

## Tareas
<!-- generadas por tasks el 2026-12-10; los ids no se renumeran -->

| ID | [P] | Tarea | Prueba de hecho | Depende | Criterio | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| T001 |  | Columna `systemKey` + migración que adopta y crea las cinco por cuenta | migración aplicada a la base de pruebas con un caso «ya existe Urgente»: 5 del sistema por cuenta, ninguna duplicada | — | AC1 | 2 |
| T002 |  | Alta de cuenta crea las cinco (`SYSTEM_TAGS`) | prueba de servidor en rojo y luego verde: cuenta nueva con 5 del sistema | T001 | AC1 | 2 |
| T003 | [P] | Servicio: no borrar, editar nombre/color, `restaurar` | pruebas de servidor: 409 al borrar, 409 al duplicar nombre, restaurar ok/409/400 | T001 | AC4, AC5, AC6 | 1 |
| T004 |  | Controlador: `POST /tags/:id/restaurar` y `systemKey` en la respuesta | `tsc` y prueba de servidor del endpoint | T003 | AC5 | 1 |
| T005 |  | Frontend: tipo `Tag.systemKey` y separar catálogo normal / del sistema | `tsc`; el desplegable «Etiquetas» no lista las del sistema (prueba de pantalla) | T004 | AC8 | 1 |
| T006 |  | Sección «Etiquetas del sistema» en la columna y el desplegable, con varias a la vez | prueba de pantalla: sección visible, marcar dos, dirección con dos ids, resultados | T005 | AC1, AC2, AC3 | 1 |
| T007 | [P] | Sección «Del sistema» en el diálogo de etiquetas del chat | prueba de pantalla: ponerla/quitarla a mano y el filtro la respeta | T005 | AC7 | 1 |
| T008 | [P] | Sección «Del sistema» en Administrar etiquetas (nombre, color, restaurar, sin borrar) | prueba de pantalla: cambio visible en columna y chats; restaurar | T005 | AC5, AC4 | 1 |
| T009 |  | Prueba de pantalla completa `etiquetas-del-sistema.spec.ts` y ajuste de pruebas viejas | spec nueva verde en 1366, 1024 y 360; specs que cuentan etiquetas ajustadas y verdes | T006, T007, T008 | todos | 1 |
| T010 |  | Cierre: `tsc`, `eslint`, servidor y pantalla verdes, captura revisada, documento de la funcionalidad | salidas observadas; captura aprobada por la persona | T009 | todos | — |

**T001 — Interfaces**
- Produces: `Tag.systemKey: string | null`; índice único `(accountId, systemKey)`.

**T003 — Interfaces**
- Consumes: `Tag.systemKey` (T001), `SYSTEM_TAGS` (T002).
- Produces: `remove(id)` lanza `ConflictException('Las etiquetas del sistema no se pueden borrar')` si `systemKey != null`; `restore(id)` → `Tag` con el nombre de fábrica.

**T004 — Interfaces**
- Produces: `POST /tags/:id/restaurar` → `200 Tag` | `400` | `409`; `GET /tags` incluye `systemKey`.

## Pronóstico de revisión
| Dimensión | Pronóstico | Por qué |
| --- | --- | --- |
| Líneas cambiadas | 600–900 | migración, servicio, controlador, tres componentes y pruebas |
| Áreas | servidor (etiquetas, cuentas, migración), frontend (filtros, chat, administrar), pruebas | |
| Riesgo | nivel 2 (migración); T001 y T002 | requiere panel de tres revisores y aprobación humana |
| Entrega sugerida | una PR con base `desarrollo`, aprobación humana | el cambio de base de datos manda |
