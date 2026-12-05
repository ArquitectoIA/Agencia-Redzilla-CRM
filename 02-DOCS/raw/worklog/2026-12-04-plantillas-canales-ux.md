# 2026-12-04 — Plantillas y canales más fáciles de usar (entregas 1 y 2)

## Qué
- Entrega 1 (PR #103, base `desarrollo`): selector de plantillas de la Bandeja con buscador, filtro, nombres legibles, «Falta: …», aviso de 24 h explicado.
- Entrega 2 (PR #105, base `desarrollo`, apilada sobre #103): Ajustes → Canales con pestaña en la dirección, ventana «Conectar un canal», estados de carga/vacío/error, «Con error», confirmación al desactivar, renombrar cualquier canal, «Datos técnicos» plegado.

## Por qué
Las pantallas funcionaban pero costaban de usar: nombres técnicos, textos en inglés, sin avisos. Decidido con la persona responsable: rediseño ordenado, Plantillas dentro de Canales, una rama por entrega.

## Archivos
`frontend/src/features/inbox/{lib/plantillas.ts,components/selector-plantillas.tsx,vista-plantilla.tsx,composer.tsx}`, `frontend/src/features/settings/components/{settings-page,conectar-canal,editar-canal}.tsx`, `frontend/src/components/ui/{primitives,overlays}.tsx`, `frontend/e2e/{plantillas-selector-ux,canales-ux,canales}.spec.ts`.

## Resultado
Pruebas de las dos entregas en verde, lint y build bien, panel de tres lentes sin bloqueos. Batería completa de Playwright sin correr: los datos de demostración locales están envejecidos (lo arregla `pnpm db:reset`, que borra la base local: decisión de la persona responsable).

## Sigue
Entrega 3: Ajustes → Plantillas (C30–C35), rama `feat/ux-plantillas-ajustes`. Spec, plan y avance: `02-DOCS/wiki/sdd/{specs,plans,progress}/plantillas-canales-ux.md`.
