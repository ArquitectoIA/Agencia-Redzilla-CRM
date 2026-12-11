---
author: RedzyMaster
branch: feat/bandeja-crear-etiqueta-del-sistema
status: in-progress
---
# Crear etiquetas del sistema nuevas

## Intent
Hoy las etiquetas del sistema son solo las cinco de fábrica: se pueden editar pero no se puede crear una nueva. Falta poder crear más, con nombre y color, para que la IA las vea en su catálogo y el equipo las use igual que las demás.

## Scope
- Dentro: botón «Nueva del sistema» en «Administrar etiquetas»; la etiqueta creada va al grupo «Del sistema»; se puede editar nombre y color; las creadas por la persona sí se pueden borrar (las cinco de fábrica siguen sin poder).
- Fuera: reglas de cuándo la IA las aplica (no se cambian sus instrucciones); migración (no hay); cambiar las cinco de fábrica.

## Checklist
- [x] T1 Servidor: crear etiqueta con `system: true` la deja con clave propia y categoría «sistema». Prueba: tags.service.sistema.spec.
- [x] T2 Servidor: una creada por la persona se puede borrar; una de fábrica sigue dando 409. Prueba: misma spec.
- [x] T3 Pantalla: «Nueva del sistema» crea y aparece en «Del sistema» y en la columna de filtros; se puede borrar; no tiene «Restaurar». Prueba: e2e etiquetas-del-sistema.spec.
- [x] T4 tsc, eslint, pruebas de servidor y de pantalla relacionadas.

## Evidence

## Next
T1: escribir la prueba que falla.

### Evidencia observada
- T1/T2: `vitest run src/modules/tags src/modules/tenancy` → 22 pasan; las 7 nuevas se vieron fallar antes del código (3 en rojo por las razones correctas).
- T3: `etiquetas-del-sistema.spec` 21/21 en 1366, 1024 y 360 px (la prueba nueva se escribió después del código, no se vio roja).
- T4: `tsc` y `eslint` limpios; `administrar-etiquetas`, `etiqueta-color-personalizado`, `listas-etiquetas` y `panel-de-filtros` en 1366 y 360 px: 53 pasan, 13 omitidas.
- `rsc risk`: nivel 1 (sin migración), un revisor.
