---
author: CCRC-98
branch: chore/orden-git
status: in-progress
---

# Orden de git antes de conectar Meta

## Intent
Que la configuración del proyecto esté en `desarrollo`, que la regla de ramas se vea y que git no marque archivos generados.

## Scope
`.gitignore`, `.rsc.json`, `.claude/` (sin permisos automáticos), plantilla `01-TOOLS/_TEMPLATE/`, README, `CLAUDE.md`. Fuera: código de la aplicación, huecos de la conexión con Meta, `main`.

## Checklist
- [ ] Archivos pendientes en la rama, sin secretos
- [ ] `tsconfig.build.tsbuildinfo` fuera de git y sigue fuera tras compilar
- [ ] Regla de ramas visible en README y `CLAUDE.md`
- [ ] Backend: lint, pruebas y compilación
- [ ] Rama subida; PR hacia `desarrollo` (la une la persona)

## Decisiones
- `.claude/settings.json` se sube sin `permissions.allow`: cada persona decide sus permisos (elegido por la persona responsable).
- `origin/HEAD` local se deja en `main`: la guarda de ramas protege esa referencia.

## Evidence
- 2026-12-02, backend en la rama: `pnpm lint` termina bien (avisos menores), `pnpm test` 78 de 78, `pnpm build` termina con 0; tras compilar, `git status` no muestra `tsbuildinfo`.
- `.claude/settings.json` y `.rsc.json` se leen como JSON; `rsc-bootstrap.mjs` pasa `node --check`.
- Búsqueda de patrones de llaves, tokens y rutas personales en las líneas añadidas: sin coincidencias.
- `rsc spec gate` sobre `orden-git.md`: PASS. `rsc risk`: nivel 2 (3 revisores y aprobación humana).
- No ejecutado: pruebas con base de datos y controles del frontend (el cambio no toca código de la aplicación); clon nuevo en otro computador.

## Next
Revisión de 3 lentes, subir la rama y abrir la PR hacia `desarrollo`.
