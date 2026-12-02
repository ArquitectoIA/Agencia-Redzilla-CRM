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
- [x] Archivos pendientes en la rama, sin secretos
- [x] `tsconfig.build.tsbuildinfo` fuera de git y sigue fuera tras compilar
- [x] Regla de ramas visible en README («Flujo de ramas») y `CLAUDE.md`
- [x] Backend: lint, pruebas y compilación
- [ ] Rama subida; PR hacia `desarrollo` (la une la persona)

## Decisiones
- `.claude/settings.json` se sube sin `permissions.allow`: cada persona decide sus permisos (elegido por la persona responsable).
- `origin/HEAD` local se deja en `main`: la guarda de ramas protege esa referencia.

## Evidence
- 2026-12-02, backend en la rama: `pnpm lint` termina bien (avisos menores), `pnpm test` 78 de 78, `pnpm build` termina con 0; tras compilar, `git status` no muestra `tsbuildinfo`.
- `.claude/settings.json` y `.rsc.json` se leen como JSON; `rsc-bootstrap.mjs` pasa `node --check`.
- Búsqueda de patrones de llaves, tokens y rutas personales en las líneas añadidas: sin coincidencias.
- `rsc spec gate` sobre `orden-git.md`: PASS. `rsc risk`: nivel 2 (3 revisores y aprobación humana).
- Frontend en la rama: `pnpm lint` termina con 0 errores y 2 avisos; `pnpm build` termina con 0. `pnpm test:e2e` no existe todavía (T020).
- La búsqueda de secretos usó `git diff --cached -U0` filtrando asignaciones de `api_key/secret/token/password`, prefijos `sk-` y `EAA`, bloques `-----BEGIN`, correos de Gmail y rutas `C:\Users`.
- Revisión de 3 lentes sobre `3bf2845`: 1 bloqueante (`gitPermissions` en `.rsc.json` devolvía los permisos al reconstruir), corregido en `923e340`. Comprobado: en un clon de esa versión, `rsc sync` 4.2.2 deja `settings.json` solo con las preguntas `ask`, sin `allow` y sin diferencias de contenido.
- Exclusiones comprobadas con `git check-ignore --no-index`: `.env.production` y `settings.local.json` quedan fuera; las plantillas `.example` se siguen subiendo; ningún archivo ya seguido queda excluido.
- Pendiente de la persona: aprobar la PR (nivel 2) y proteger `main` en GitHub (en un clon nuevo la guarda local no la vigila).
- No ejecutado: pruebas con base de datos; clon nuevo en otro computador.

## Next
Subir la rama y abrir la PR hacia `desarrollo`.
