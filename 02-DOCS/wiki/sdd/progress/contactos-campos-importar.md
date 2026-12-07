# Progreso — contactos-campos-importar (entrega 7)

Rama `feat/contactos-campos-importar` (apilada sobre `feat/difusiones-v2-cierre`). Plan: `../plans/contactos-campos-importar.md`.

## T1 — campos personalizados en el servidor · HECHA (2026-12-07)

- Commits: 8abc9a1, 7e21845, 9f65ae1, 246e7fa (arreglos de revisión).
- Evidencia (repetida por quien orquesta): unidad `src/modules/contact-fields` 96/96; e2e `contact-fields.e2e-spec.ts` 27/27 dos veces; migración `20261207180000_campos_de_contacto` solo aditiva; `tsc` 36 errores, los mismos de la base (specs de `broadcasts`).
- Revisión de 3 lentes: seguridad aprueba; corrección aprueba con 2 arreglos; pruebas rechaza → ronda 1 de arreglos aplicada y verificada.
- Sin prueba propia (no se pueden provocar a voluntad): 409 por índice único en `create` con renombrado simultáneo; 404 por borrado entre comprobación y escritura.
- **Abierto, decisión de la persona responsable:** regla de separadores de `coerceNumber` (propuesta: formato colombiano, punto = miles, coma = decimales).
- Para T3/T5: `ContactFieldValue.accountId` no tiene FK; quien escriba valores debe derivarlo del campo y comprobar que la persona es de la misma empresa (prueba e2e con `personId` ajeno). DATE no acepta series numéricas de Excel: confirmar en T5 qué entrega el lector xlsx.
- Para T6: guardar la variable como `{kind:'CUSTOM', fieldId, fallback}` y añadir prueba de contrato (crear la difusión por la ruta real y luego intentar borrar el campo).

## T2 — quién ve qué contacto · HECHA (2026-12-07)

- Commits: ac0daa8, d99118d, 6880821 (arreglos de revisión).
- Evidencia: unidad completa 2 145/2 145; e2e COMPLETO 710/710 en 33 archivos; `contacts-scope.e2e-spec.ts` 257 casos; `tsc` 36 (base).
- Revisión de 3 lentes: las tres rechazaron por el mismo fallo (crear con teléfono ajeno escribía en el contacto ajeno antes del 409) → ronda 1 de arreglos; re-revisión de seguridad APRUEBA.
- Decisiones tomadas en la tarea: crear con teléfono de un contacto no visible → 409 «Este contacto ya está registrado y asignado a otra persona» sin escribir nada; no se asigna un contacto a un observador ni a un miembro inactivo; la ficha no muestra sugerencias contra contactos no visibles; la API pública sigue viendo todo (`{all:true}`).
- **Abierto, decisión de la persona responsable:** un asesor que acepta una sugerencia de fusión entre un contacto público y uno suyo cambia de hecho el responsable (propuesta: solo fusiona si ambos tienen el mismo responsable).
- Riesgos aceptados/anotados: ventana de milisegundos entre la búsqueda previa y `resolvePerson`; `P2002` sin tratar con dos altas simultáneas del mismo identificador (ya existía); tomar un chat de un contacto público lo asigna al asesor (`routing.service.ts`, entrega posterior de Bandeja); el frontend mostrará el 409 como aviso genérico hasta T9.

## T3 — valores de campos por contacto · HECHA (2026-12-07)

- Commits: 9024985, 3332c88, e19375c (arreglos de revisión).
- Contrato: `PUT /api/contacts/:id/fields {values}` → lista de valores; lista de contactos con `fields` (mapa), ficha con `fieldValues` (arreglo). Valor inválido en entrada MANUAL → 400 `FIELD_VALUE_INVALID` con los campos culpables, todo o nada (al importar: vacío + aviso). `null`/vacío borra.
- Evidencia: unidad 2 198/2 198; e2e `contact-field-values` 39/39; suite e2e completa 755/755 (corrida del desarrollador) y 754/755 (mi corrida: falló `inbox-search.e2e-spec.ts` «sigue encontrando por nombre…», intermitente ya conocida, ajena; sola pasa 3/3).
- Revisión (1 lente combinada, sobre el commit fijo): APRUEBA; mejoras aplicadas: un contacto absorbido no se escribe (404), la fusión bloquea ambas filas, números JS con exponente.
- Sin cambiar, anotado: la ficha interna de un contacto absorbido sigue respondiendo 200 (la API pública da 404; el frontend no usa `mergedIntoId`) — revisar en T8; la auditoría va fuera de la transacción, como en todo el repo.

## T3b — decisiones de revisión · HECHA (2026-12-07)

- Commits: 3e5992a (C34, números con formato colombiano), f6bdb4e (C35, fusión por sugerencia solo con el mismo responsable para asesores).
- Evidencia: unidad 2 195/2 195; e2e `contacts-scope` 263/263, `contact-fields` 27/27, `contact-field-values` 34/34.
- Detalle decidido en la tarea: un único punto seguido de tres cifras solo es miles si el primer grupo es 1–3 cifras sin empezar en 0 (`1234.567` y `0.500` son decimales).
- Sin prueba de carrera real para la recomprobación dentro de la transacción de fusión (la cubre el bloqueo de filas).

## T4 — importador en Contactos · HECHA (2026-12-07), pendiente de revisión

- Commits: 2b850c4 (mudanza y motivos), d5d0fc3 (e2e y textos), más uno de limpieza de variables.
- Rutas: `POST /api/contacts/imports/read`, `POST /api/contacts/imports/:id/confirm`, `DELETE /api/contacts/imports/:id` (propietario, administrador, gerente y asesor sin exigir permiso de difusiones; observador 403). Las rutas viejas `/api/broadcasts/imports/*` siguen (controlador `imports-legacy.controller.ts`, con motivo viejo NOT_LOADED y dueño = quien sube) hasta T6.
- Decisiones: un teléfono de una cadena de fusiones sin resolver sale ASSIGNED_TO_OTHER; los contactos nuevos de un jefe quedan públicos (selector en T5); el alcance de una carga es el de QUIEN LA SUBIÓ aunque la confirme un jefe; si quien subió ya es observador, 422 IMPORT_UPLOADER_GONE; cada fila rechazada trae `message` con el texto exacto.
- Evidencia: unidad 2 201/2 201; e2e nuevo 20/20 dos veces; broadcasts-import* 53/53; e2e completo 775/775 en 35 archivos (una corrida previa falló 2 archivos —contacts-scope y public-api C15— sin pasar sola; ambos pasan solos y en la repetición completa); tsc 36 (base).

## Otros

- 9a66825 (y 4062af1 en `feat/difusiones-v2-cierre`): la prueba M22 del motor congelaba una fecha fija (2026-12-07T04:00Z) que al pasar hacía agotar el tiempo; ahora calcula el próximo domingo.

## Intermitentes conocidas (ajenas a esta entrega)

- `inbox-search.e2e-spec.ts` y `inbox-personal-state.e2e-spec.ts`: fallan a veces en la suite completa (usan datos de demostración que otros archivos mueven en paralelo); solas pasan. Investigar en el cierre (T11).

## Siguiente

T4 (importador a Contactos) → T5, T6, T6b → T7 bocetos (aprobación) → T8–T10 → T11.
