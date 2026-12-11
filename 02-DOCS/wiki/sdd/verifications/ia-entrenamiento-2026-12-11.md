---
type: verification
title: Verificación — IA que aprende de las correcciones
timestamp: 2026-12-11T22:50:00Z
slug: ia-entrenamiento
---

# Verificación de ia-entrenamiento (2026-12-11)

Veredicto: **cumple lo probado; falta la aprobación humana de la fusión (nivel 2) y probarlo con un modelo real.**

| Control | Resultado |
| --- | --- |
| Backend vitest completo (entorno cargado) | 202 archivos, 2436 pruebas ✅ |
| Pruebas de punta a punta del backend (esquema + entrenamiento, base y eventos reales) | 7 + 15 ✅ (dos corridas) |
| tsc backend / frontend | frontend ✅; backend solo errores previos de `pg` y `clock.spec` (no tocados) |
| oxlint backend | solo avisos previos ajenos |
| eslint frontend (archivos tocados) | 0 errores ✅ |
| `next build` | ✅ |
| Navegador: pruebas nuevas + `borrador`, 5 tamaños | 70/70 ✅ |
| Navegador: `compositor.spec` | falla por datos de demostración envejecidos (ya fallaba antes, ajeno) |
| `rsc spec gate` | PASS |
| Panel de 3 refutadores (nivel 2) | hallazgos importantes corregidos, ver [revisión](../reviews/ia-entrenamiento.md) |

**No probado:** funcionamiento con un modelo de IA real (todo con el simulado); la migración solo se aplicó a la base de pruebas.

**Reversión:** la migración solo añade (columna con valor por defecto, tabla nueva y dos tipos); revertir es no desplegar, o apagar el modo entrenamiento (queda apagado por defecto).
