# 2026-12-06 — Difusiones v2, entrega 5: archivo como audiencia (cierre)

**Qué:** subir un Excel o CSV como audiencia de una difusión y usar sus columnas como datos del mensaje (T15 a T18). Rama `feat/difusiones-v2-archivo`, de 2015f16 a a3fa7dc.

**Por qué:** la spec pide audiencia por filtros o por archivo; las entregas 1 a 4 cubrieron filtros y pantallas.

**Archivos:** `backend/src/modules/broadcasts/{import-reader,imports.service,imports.controller,import-rate,import-queue}.ts`, `backend/src/modules/identity/{phone,identity.service}.ts`, migración `20261206000000_difusiones_indice_filas_carga` (solo un índice), `backend/test/broadcasts-import*.e2e-spec.ts`; `frontend/src/features/broadcasts/{components/carga-archivo.tsx,hooks/use-archivo.ts,lib/archivo.ts}` y los pasos del asistente; `frontend/e2e/{difusiones-archivo.spec.ts,red-de-envios.ts}`.

**Resultado:** controles verdes verificados por el coordinador (unit 2 017/2 017, e2e 418/420 con 2 fallos ajenos conocidos, Playwright 170/170/170/172/172, dos compilaciones). Panel de cierre de tres miradas: las tres aprueban, pruebas en segunda pasada. Detalle y lo no comprobado: `02-DOCS/wiki/sdd/progress/difusiones.md` («Entrega 5 — cierre»).

**Aprendido:** las pruebas con umbral de tiempo absoluto fallan con la máquina ocupada; se cambiaron por crecimiento relativo. No compilar el servidor mientras la vista previa está en marcha (borra `dist`). Los revisores en paralelo cargan la máquina y falsean las corridas de pantalla: correr las pruebas con la máquina libre.

**Siguiente:** PR con base `desarrollo` cuando la persona responsable lo apruebe. Después, entrega 6 (T19: cierre y prueba real con Meta a cinco números).
