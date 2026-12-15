# A1 · Registro público — 2026-12-14

Rama `feat/a1-registro-publico` (worktree `.worktrees/a1`). Spec: `wiki/sdd/specs/a1-registro-publico.md`. Decisiones: `wiki/sdd/decisions.md`.

## Qué se hizo
- Crear cuenta desde el ingreso, verificación por correo y recuperación de contraseña.
- `MailService` (SMTP de Google Workspace; fuera de producción y sin credenciales escribe a `backend/data/mail`).
- Migración `20261229090000_registro_publico`: solo agrega `PendingSignup` y `PasswordReset`.

## Lo que encontró la revisión
- Con el registro abierto, invitar un correo existente y aceptar la invitación daba la sesión de esa persona. Ahora pide su contraseña.
- La comparación insensible a mayúsculas usaba `ILIKE` y `_` es comodín: se vuelve a comparar en código.
- El tope de correos se saltaba con peticiones simultáneas: candado de base por dirección.
- La cuenta podía quedar sin sus valores por defecto: ahora todo va en una transacción.
- Quien invitaba tenía el enlace y podía crear un usuario con un correo ajeno: en cuentas registradas solas la invitación va por correo al invitado.

## Entorno propio
API 4302, web 3302, base `redzy_e2e_a1`, Redis /5 (el /2 ya tenía llaves de otra ventana). En Windows: `PW_CHANNEL=msedge` y `MSYS_NO_PATHCONV=1` para rutas que empiezan con `/`.

## Quedó pendiente
- Webhooks de automatizaciones hacia direcciones internas.
- Sin tope global de correos, de cuentas nuevas ni del gasto de IA de cuentas nuevas.
- Contraseña de aplicación de Google en las variables del servidor.
