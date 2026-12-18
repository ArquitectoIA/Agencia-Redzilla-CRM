# 2026-12-17 · A8 Ingresar con Google

**Qué:** el botón «Continuar con Google» del ingreso y del registro queda conectado. Crea la cuenta (pide solo el nombre del negocio, sin contraseña ni correo de confirmación) y entra después. Si el correo ya tiene cuenta en Redzy, entra a esa. «Perfil» ahora es una pantalla real donde se ve el estado de Google y se puede crear contraseña.
**Por qué:** en celular, inventar una contraseña frena el registro.
**Archivos:** `backend/src/modules/google-auth/`, migración `20270103100000_a8_ingreso_google`, `frontend/src/features/auth/`, `frontend/src/features/perfil/`, spec `02-DOCS/wiki/sdd/specs/a8-ingreso-google.md`.
**Resultado:** Vitest (22 unidad + 27 e2e) y Playwright (9 pruebas × 375 y 1366 px) pasan. Revisión de seguridad independiente: un fallo real corregido (quien entra solo con Google no podía aceptar una invitación y se acercaba al bloqueo); con prueba.
**Pendiente:** la persona responsable crea el cliente OAuth en Google Cloud y pasa `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` por canal privado; el selector de cuentas del teléfono es de Google y no se prueba en automático. Autenticación + migración: aprobación humana antes de fusionar.
