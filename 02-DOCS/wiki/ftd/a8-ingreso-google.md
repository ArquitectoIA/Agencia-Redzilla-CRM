---
author: RedzyMaster
branch: feat/a8-ingreso-google
status: in-progress
---

# A8 · Ingresar con Google

## Intención
Que una persona cree su cuenta o entre con su cuenta de Google en dos toques, sin escribir contraseña. En celular se abre el selector de cuentas de Google y se vuelve a Redzy ya dentro.

## Alcance
- Dentro: botón «Continuar con Google» (ingreso y registro), ruta de ida y de vuelta con `state`, `nonce` y PKCE, unión por correo verificado, paso corto «¿Cómo se llama tu negocio?» al crear la cuenta, contraseña opcional (`User.passwordHash`), pantalla «Seguridad» para ponerse una contraseña después, política de privacidad.
- Fuera: ingreso con Facebook (A9), ingreso con Apple, cambiar el correo de la cuenta.

## Decisiones (persona responsable, 2026-12-17)
- Cuenta nueva con Google: un paso corto pide el nombre del negocio, ya rellenado con el nombre de la persona. El nombre se puede cambiar después en Ajustes → «Nombre de la cuenta» (ya existe).
- Contraseña después: se reutiliza el enlace por correo de «Crear contraseña nueva», para que una sesión robada no pueda fijar una contraseña.
- Migración `20270103090000_a8_ingreso_google`: `User.passwordHash` opcional + tablas `AuthIdentity` y `PendingGoogleSignup`. Necesita aprobación humana (constitución, regla 5).

## Reglas de seguridad
- Solo se une por correo si Google lo da por verificado (`email_verified`), sin distinguir mayúsculas.
- Un registro pendiente sin verificar con ese correo se descarta: gana quien demostró el correo con Google.
- El regreso solo vuelve a rutas de Redzilla fijas, nunca a una dirección que llegue en la petición.
- Fuera de producción el servidor de Google se puede cambiar por uno de pruebas (`GOOGLE_AUTH_BASE_URL`, `GOOGLE_TOKEN_URL`); en producción se ignora.

## Checklist
- [ ] El servidor rechaza `state` o `nonce` malos y no deja volver a destinos externos — prueba e2e del servidor.
- [ ] Correo ya existente (otras mayúsculas) entra a esa cuenta y no crea otra — prueba e2e.
- [ ] Correo sin verificar por Google no entra ni se une — prueba e2e.
- [ ] Cuenta nueva: pide el nombre, queda verificada sin correo, dueña de su cuenta — prueba e2e.
- [ ] Una cuenta no entra a la de otra — prueba e2e de aislamiento.
- [ ] Quien entró con Google se pone una contraseña con el enlace de correo — prueba e2e.
- [ ] La pantalla funciona a 375 px y a 1366 px — Playwright.
- [ ] Controles de la constitución limpios (lint, test, build en ambos).

## Evidence
(pendiente)

## Next
Escribir las pruebas del servidor y luego el módulo.
