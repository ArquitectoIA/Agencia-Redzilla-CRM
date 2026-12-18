---
author: RedzyMaster
branch: fix/ingreso-facebook-app-propia
status: in-progress
---
# Ingreso con Facebook con aplicación propia de Meta

## Intent

El ingreso con Facebook (A9, PR 316) usa `META_APP_ID` y `META_APP_SECRET`, que son los de la aplicación de Meta de WhatsApp. Esa aplicación es de tipo Negocios y usa «Inicio de sesión con Facebook para empresas»: ante el enlace clásico (`scope=public_profile,email`) Meta responde «Parece que esta aplicación no está disponible. Necesita al menos un permiso admitido». En esa pantalla de configuración `email` no se puede guardar solo y `public_profile` no se ofrece.

La salida es una aplicación de Meta aparte, de tipo Consumidor, solo para entrar al CRM. El cliente de Facebook debe poder leer su identificador y su secreto propios, sin tocar los de WhatsApp.

## Scope

- Dentro: dos variables nuevas y opcionales, `FACEBOOK_LOGIN_APP_ID` y `FACEBOOK_LOGIN_APP_SECRET`. Si hay alguna de las dos, el ingreso usa solo las propias (con una sola, queda sin configurar: nunca se mezcla un identificador con el secreto de otra aplicación). Si no hay ninguna, sigue con `META_APP_ID` y `META_APP_SECRET` (nada cambia para quien ya lo tiene configurado).
- Dentro: pasar las variables al contenedor de producción y la sección «Ingreso con Facebook» de `deploy/README.md`.
- Fuera: diseño del ingreso, flujo del código por correo, WhatsApp, `META_APP_ID` en plantillas y asistente de alta de canales (siguen con la aplicación de WhatsApp).
- Fuera, a propósito: las líneas de ejemplo en `backend/.env.example` y `deploy/.env.production.example`. `rsc risk` cuenta esos archivos como «secretos» y sube el cambio a nivel 2 (exige spec); el README y el compose ya documentan las variables. Si se quieren en los ejemplos, va en un cambio aparte.

## Checklist

- [x] Las pruebas nuevas fallan por el motivo correcto antes del cambio — 2 fallos: «expected '123456' to be '999'» (usaba el identificador de WhatsApp) y «expected true to be false» (con un solo valor propio seguía configurado).
- [x] El cliente usa las variables propias y cae a las de Meta si faltan — `facebook-oauth.client.spec.ts` en verde.
- [x] Las variables se validan en `env.ts` (opcionales, recortadas, sin regex para que un valor mal pegado no tumbe el arranque) — 3 pruebas nuevas en `env.spec.ts`, en verde.
- [x] Las variables llegan al contenedor de producción — `docker-compose.prod.yml` con `${VAR:-}` (opcionales, vacías por defecto).
- [x] `deploy/README.md` explica la aplicación aparte y sus pasos — sección «Ingreso con Facebook» reescrita.
- [x] Pruebas unitarias del backend — 293 archivos, 3368 pruebas en verde (antes de añadir las 3 de `env.spec.ts`); después, `src/config` y `src/modules/facebook-auth`: 4 archivos, 77 pruebas en verde.
- [ ] Prueba real con Facebook — **no ejecutada**: necesita las credenciales de la app nueva en el servidor y un redeploy.
- [ ] Prueba e2e (Playwright) del ingreso — **no ejecutada**: el cambio no toca pantallas, y el e2e de backend (`facebook-ingreso.e2e-spec.ts`) reemplaza el cliente por uno falso.

## Evidence

- Rojo antes del cambio: `facebook-oauth.client.spec.ts`, 2 fallos de 6.
- Verde después: `src/config` + `src/modules/facebook-auth`, 77 de 77. Batería unitaria completa del backend: 3368 de 3368.
- `oxlint --type-aware`: no se pudo ejecutar en este entorno («Failed to find type-aware linter executable»). **No ejecutado.**
- `tsc --noEmit`: 73 errores, todos en 28 archivos de prueba ajenos (`clock.spec.ts`, `registro.e2e-spec.ts` y otros); ninguno en `facebook-auth`, `env.ts` ni `env.spec.ts`. No se comparó contra `desarrollo`.
- `rsc risk`: nivel 1 (un revisor, sin aprobación humana). Con los `.env.example` salía nivel 2.
- Revisor independiente (refuter-security): sin fugas del secreto (va solo en el cuerpo del POST; `appsecret_proof` es un HMAC); sin consumidores olvidados (`channels.service.ts` y `whatsapp-template-api.ts` siguen con `META_*`, correcto). Hallazgo: el regex numérico del identificador propio podía tumbar el arranque de la API por una variable opcional mal pegada → corregido (se acepta cualquier texto recortado) y probado.

## Next

Abrir el PR hacia `desarrollo`. Después de fusionar: poner `FACEBOOK_LOGIN_APP_ID` (`2318750079049031`) y `FACEBOOK_LOGIN_APP_SECRET` en Dokploy, redeploy y probar el ingreso con una cuenta que tenga rol en la app «Redzilla Acceso».
