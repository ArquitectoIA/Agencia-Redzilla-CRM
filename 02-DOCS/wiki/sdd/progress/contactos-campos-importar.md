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

## Otros

- 9a66825 (y 4062af1 en `feat/difusiones-v2-cierre`): la prueba M22 del motor congelaba una fecha fija (2026-12-07T04:00Z) que al pasar hacía agotar el tiempo; ahora calcula el próximo domingo.

## Siguiente

T3 (valores por contacto) → T4, T5, T6, T6b → T7 bocetos (aprobación) → T8–T10 → T11.
