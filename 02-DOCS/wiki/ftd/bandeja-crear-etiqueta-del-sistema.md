---
author: RedzyMaster
branch: feat/bandeja-crear-etiqueta-del-sistema
status: done
merged: 2026-12-10
pr: #221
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
Fusionado en desarrollo el 2026-12-10 (1f4f212).
