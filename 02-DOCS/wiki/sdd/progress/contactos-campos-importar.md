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

## T4 — importador en Contactos · HECHA (2026-12-07)

- Commits: 2b850c4 (mudanza y motivos), d5d0fc3 (e2e y textos), más uno de limpieza de variables.
- Rutas: `POST /api/contacts/imports/read`, `POST /api/contacts/imports/:id/confirm`, `DELETE /api/contacts/imports/:id` (propietario, administrador, gerente y asesor sin exigir permiso de difusiones; observador 403). Las rutas viejas `/api/broadcasts/imports/*` siguen (controlador `imports-legacy.controller.ts`, con motivo viejo NOT_LOADED y dueño = quien sube) hasta T6.
- Decisiones: un teléfono de una cadena de fusiones sin resolver sale ASSIGNED_TO_OTHER; los contactos nuevos de un jefe quedan públicos (selector en T5); el alcance de una carga es el de QUIEN LA SUBIÓ aunque la confirme un jefe; si quien subió ya es observador, 422 IMPORT_UPLOADER_GONE; cada fila rechazada trae `message` con el texto exacto.
- Evidencia: unidad 2 201/2 201; e2e nuevo 20/20 dos veces; broadcasts-import* 53/53; e2e completo 775/775 en 35 archivos (una corrida previa falló 2 archivos —contacts-scope y public-api C15— sin pasar sola; ambos pasan solos y en la repetición completa); tsc 36 (base).

## T5 — confirmar con campos, etiqueta y responsable · HECHA (2026-12-07)

- Contrato: `POST /api/contacts/imports/:id/confirm {phoneColumn, nameColumn?, fields?:[{column,fieldId}|{column,create:{name,type,description?}}], tag?:{id}|{name}, ownerId?}` → `{created, updated, rejectedCount, rejected, truncated, emptied:[{fieldId,name,count}], tag?}`. Decisiones en `decisions.md` (2026-12-07 T5).
- Pruebas nuevas: unidad `plan-import-values`, `import-field-map`; e2e `contacts-import-fields` (C14–C22, C2c, C34, xlsx, atomicidad, 5 000 × 5) y `contacts-import-limits` (429, 413, tipo, vacío, tope, 403 antes de 429); lector: decimal nativo con coma.

- Revisión: seguridad APRUEBA; corrección RECHAZA (el lector pasaba todo número nativo a coma decimal: rompía teléfonos `…​.0` y el texto de `COLUMN` de la ruta vieja) → ronda 1 (66f6159, ce43319, 6baa038, 823886f): el texto del lector vuelve a ser el de 590d3de; columna nueva opcional `ContactImportRow.numeric` (migración aditiva `20261207200000_filas_carga_numericas`) para saber qué celdas eran número; etiqueta por nombre sin comodines y con el esquema de Etiquetas; un asesor SÍ crea etiqueta al importar (spec C20); campo borrado en paralelo → 409 `IMPORT_FIELD_GONE`; dos casos límite de fechas. Re-revisión: APRUEBA CON ARREGLOS → retoques aplicados: entero nativo mayor de 2^53 se lee del texto; solo se culpa al campo si la clave rota es la suya (otra clave → 409 `IMPORT_CHANGED_MEANWHILE`).
- Evidencia (repetida por quien orquesta): unidad 2 240/2 240; e2e completo 814 pasan, 1 archivo (`contact-fields`) no arrancó por «Hook timed out in 10000ms» con la máquina cargada y solo pasa 27/27; `contacts-import-fields` 52/52 tras los retoques; `tsc` 36 (base); migraciones al día (32); sin filas de prueba.
- Límites conocidos: el candado de campos se retiene toda la importación cuando el mapa trae `create`; los contactos ya creados se quedan si la confirmación falla después (diseño de T4); en libros 1904 una hora `00:00` exacta sale `01/01/1904`.
- Reportado, sin tocar (sección Etiquetas): permite «Cartera» y «CARTERA» a la vez; `POST /tags` no rechaza NUL (posible 500).
- Para T11: subir `hookTimeout` de e2e (tercera falsa alarma por arranque lento).

## T6 — difusiones con campos personalizados y solo por filtros · HECHA (2026-12-07)

- Commits: 279125b, 84f2c60.
- Contrato: variable `{kind:'CUSTOM', fieldId, fallback}` (lotes, formato por tipo, 404 si el campo es de otra empresa); audiencia `{filters}` o `{all:true}` con el alcance del creador (también al salir la programada); crear con archivo o `COLUMN` → 400; rutas `/api/broadcasts/imports/*` retiradas. Borrar un campo usado por una programada → 409 `FIELD_IN_USE` (prueba de contrato por la ruta real, siempre con `at`).
- Pruebas: e2e `broadcasts-custom-fields` (14), `contacts-import-lifecycle` (33, portada), `broadcasts-legacy-file` (9, difusiones viejas guardadas). Quitadas con motivo: M15, confirmar dos veces, etiqueta huérfana, xlsx COLUMN, NOT_LOADED, M17, 403 sin permiso, R25 y R6 de la ruta vieja (cubiertas por `contacts-import*` o solo existían en la ruta vieja).
- **Abierto:** difusiones viejas con archivo/COLUMN siguen enviándose (ver decisions.md); `contactScopeWhere` no expresa «solo los míos».

## T6b — no borrar lo que usa una programada (C31, C32) · HECHA (2026-12-07)

- Commits: a026868 (código), 4ee4a1f (e2e `broadcasts-in-use`, 11 casos).
- `DELETE /api/tags/:id` en uso → 409 `IN_USE_BY_BROADCAST` con nombres; enviadas/canceladas no bloquean; aislado por empresa; carrera cerrada con `FOR UPDATE` / `FOR SHARE` y probada en las dos direcciones.
- Rojo demostrado con 5 mutantes (guardia vacía, sin filtro de empresa, sin filtro de estado, sin `FOR UPDATE`, sin `lockReferenced`): todos matados.
- **Revisión de T6/T6b:** seguridad APRUEBA; corrección APRUEBA CON ARREGLOS. Arreglos hechos: (1) cobertura de la variable vieja `COLUMN`: la reserva (celda vacía o sin fila) ya la cubrían `broadcasts-legacy-file` (mutante: quitar la reserva en `variables.service.ts` rompe «R41, R24…») y `variables.spec`; faltaba por la base real «una persona en dos filas recibe un solo mensaje con la primera fila»: añadido en `broadcasts-legacy-file` (mutante `orderBy rowNumber asc`: rojo); (2) el 409 `IN_USE_BY_BROADCAST` ya tiene tope: el mensaje nombra hasta 3 y «y N más», el arreglo `broadcasts` trae como máximo 20 y hay un campo `total` (mutantes sin tope y con total fijo: rojo).
- **Abiertos tras la revisión:**
  - (a) C32 solo tiene consulta y guardia probadas: hoy NO existe ninguna ruta que borre etapas ni canales. Quien añada ese borrado DEBE llamar a `assertNotUsed` y añadir la prueba por la ruta real.
  - (b) El servidor de esta rama ya no ofrece `/api/broadcasts/imports/*` y el frontend actual aún las llama: la PR del servidor NO puede desplegarse sin las pantallas de T10 (van juntas; si no, el asistente de difusiones da 404 en el paso de archivo).
  - (c) Programar con un campo personalizado mientras alguien lo borra en el mismo instante: la programada se cancela sola a su hora con aviso (falla limpio); sin candado por ahora.
  - (d) Un gerente sin permiso de difusiones ve el nombre de la difusión que bloquea el borrado de una etiqueta (misma empresa, solo el nombre).

## Otros

- 9a66825 (y 4062af1 en `feat/difusiones-v2-cierre`): la prueba M22 del motor congelaba una fecha fija (2026-12-07T04:00Z) que al pasar hacía agotar el tiempo; ahora calcula el próximo domingo.

## Intermitentes conocidas (ajenas a esta entrega)

- `inbox-search.e2e-spec.ts` y `inbox-personal-state.e2e-spec.ts`: fallan a veces en la suite completa (usan datos de demostración que otros archivos mueven en paralelo); solas pasan. Investigar en el cierre (T11).

## Siguiente

T7 bocetos (aprobación) → T8–T10 → T11.

## Cierre de T6 y T6b — verificación de quien orquesta (2026-12-07)

- HEAD 284de3e. Unidad 2 265/2 265; `tsc` 36 (base); e2e completo 847/850: fallaron `saved-places` (2 casos, el gerente recibe 403) y `templates` A2/A15 (el asesor recibe 200); los dos archivos solos pasan 14/14. Sin filas de prueba.
- Causa probable de esas intermitentes (ajena a esta entrega, para T11): comparten los usuarios de demostración (`gerente@`, `asesor1@`) con pruebas que les cambian el rol un momento (`notification-preferences.e2e-spec.ts:143` baja un miembro a ADVISOR y lo restaura). Arreglo propuesto en T11: que esas pruebas usen cuentas propias, y subir `hookTimeout`.
- T7: bocetos en `../mockups/contactos-campos-importar.html`, PENDIENTES de aprobación de la persona responsable (siete preguntas planteadas; incluye cómo se muestra un número: `185.000` frente a `185000`).

## T7 — bocetos · APROBADOS por la persona responsable (2026-12-07, «Sí, aprobados»)

Referencia de pantallas: `../mockups/contactos-campos-importar.html`. Aprobado con las siete recomendaciones:
1. «Campos» va en el grupo «Más» del menú, debajo de Difusiones; en el celular, desde «Perfil».
2. «Importar» es un botón junto a «Nuevo contacto» que abre una página propia de cuatro pasos.
3. En la ficha se ven los campos con dato; los vacíos quedan plegados; se edita el bloque entero con «Editar» y «Guardar».
4. Sí/No con tres opciones («Sin dato / Sí / No»), no un interruptor.
5. Los valores que quedaron vacíos al importar: caja amarilla en el resumen, una línea por campo con la cantidad.
6. Nuevo contacto: «Público» marcado por defecto para quien gestiona; los campos se añaden con «＋ Añadir un dato».
7. Un número se MUESTRA con puntos de miles y coma decimal (`185.000`, `1.234,5`) en la ficha, en la lista y en el mensaje de la difusión; se sigue GUARDANDO normalizado.

## T8 — pantalla «Campos» y campos en la ficha · HECHA (2026-12-07)

- Commits: 89bef74 (servidor: un número sale con punto de miles y coma decimal en el mensaje), 6f90125 (pantalla y ficha), más el de pruebas.
- Construido: `frontend/src/features/contact-fields/` (lista, crear, editar, eliminar, bloque de la ficha, formato de número), ruta `/campos`, entrada «Campos» en «Más» debajo de Difusiones y en «Perfil» en el celular (`navigation.ts` con `enPerfil`), bloque en `contact-profile-page.tsx` y estado «No encontramos este contacto» (C11).
- Número (decisión 7): `formatNumberCo` en `backend/src/modules/contact-fields/format-field-value.ts` y `formatearNumero` en el frontend: operan sobre el texto (sin `Number`); lo que no tiene la forma guardada se muestra tal cual. Al editar, la caja arranca con el formato colombiano y se manda lo escrito (el servidor ya lo entiende, C34).
- Pruebas: las de pantalla van con la API SIMULADA en el navegador (`e2e/campos-simulacion.ts`, config `playwright.campos.config.ts`, `pnpm test:e2e:campos`), porque al construir no había API ni Redis levantados. Las pruebas con servidor real de las demás pantallas no se corrieron.
- Decisiones: la lista de Campos del observador sin campos no ofrece crear; un valor de sí/no se manda como verdadero/falso; solo se envían los campos que cambiaron; el bloque se actualiza con la respuesta del guardado sin esperar otra consulta.
- Sin hacer (no es de T8): lista de contactos con columnas de campos; Importar, Nuevo contacto y Difusiones (T9, T10).
