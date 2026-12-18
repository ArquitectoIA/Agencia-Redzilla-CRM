# 2026-12-18 · A9 Ingresar con Facebook

**Qué:** el botón «Continuar con Facebook» del ingreso y del registro queda conectado. Quien ya entró antes con Facebook entra directo. La primera vez se pide el correo (ya escrito si Facebook lo dio) y el nombre del negocio, y se manda un código de 6 números a ese correo: con el código se crea la cuenta (verificada, sin contraseña) o se entra a la que ya tenga ese correo.
**Por qué:** Facebook no dice si su correo está verificado. Sin el código, alguien podría crear una cuenta con el correo de otra persona, o unirse a su cuenta.
**Archivos:** `backend/src/modules/facebook-auth/`, migración `20270104090000_a9_ingreso_facebook`, `frontend/src/features/auth/`, `frontend/e2e/ingreso-facebook.spec.ts`, spec `02-DOCS/wiki/sdd/specs/a9-ingreso-facebook.md`.
**Pendiente:** activar «Inicio de sesión con Facebook» en la app de Meta y registrar la dirección de retorno (ver `deploy/README.md`); la pantalla de permiso de Facebook y abrir su app en el teléfono no se prueban en automático. Autenticación + migración: aprobación humana antes de fusionar.
