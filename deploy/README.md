# Despliegue en Dokploy (VPS Hostinger)

El VPS ya ejecuta Dokploy con Traefik en los puertos 80/443. Redzilla se despliega como una aplicación **Compose** más; no publica puertos en el host ni toca otros proyectos.

Servicios: `redzilla-db` (Postgres), `redzilla-cache` (Redis), `redzilla-backend` (NestJS) y `redzilla-web` (Next.js). Todos llevan prefijo propio porque los dos últimos se unen a la red compartida `dokploy-network`, donde el nombre del servicio es un alias DNS visible para los demás proyectos. Traefik enruta `https://<dominio>/api` y `/socket.io` al backend y el resto a la web, con certificado Let's Encrypt.

## Requisitos
- Registro DNS `A` del dominio (`redzy.agenciaredzilla.cloud`) apuntando a la IP del VPS.
- Que el resolvedor de certificados de Traefik se llame `letsencrypt` (valor por defecto de Dokploy) y que exista la red externa `dokploy-network`.

## Primer despliegue (panel de Dokploy)
1. Proyecto nuevo → **Create Service → Compose**, tipo *Docker Compose*.
2. Origen: GitHub `ArquitectoIA/Agencia-Redzilla-CRM`, rama `desarrollo`, ruta del compose `./docker-compose.prod.yml`.
3. Pestaña **Environment**: pegar las variables de `deploy/.env.production.example` con valores reales (secretos con `openssl rand`). Mientras no se conecte Meta, `META_APP_SECRET` y `WHATSAPP_VERIFY_TOKEN` llevan valores de relleno (aleatorios): la API arranca y rechaza todo webhook sin firma válida.
4. **Deploy**. El backend aplica `prisma migrate deploy` al arrancar.
5. Comprobar `https://<dominio>/api/health` (200).
6. **Semilla de demostración** (una sola vez; si ya hay datos no hace nada): definir antes `SEED_PASSWORD` (privada, mínimo 12 caracteres) en Environment. Luego, en el contenedor `redzilla-backend`, desde la terminal de Dokploy: `prisma db seed`. Crea `operador@redzy.app` (administrador de plataforma) y otros usuarios, todos con la contraseña de `SEED_PASSWORD`. En producción la semilla se niega a correr sin ella: la contraseña pública `Redzy2026!` del repositorio nunca se usa. La app aún no tiene pantalla ni endpoint para cambiar contraseñas.

## Actualizar
Redeploy desde Dokploy (o activar el auto-deploy por webhook de GitHub).

## Webhook de WhatsApp (Meta)
URL: `https://<dominio>/api/webhooks/whatsapp`, con `WHATSAPP_VERIFY_TOKEN` como token de verificación. Con `NODE_ENV=production` la API exige `META_APP_SECRET` y rechaza webhooks sin firma.

## Conexión guiada de WhatsApp (B1)
El cliente toca «Conectar WhatsApp» (Ajustes → Canales) y sigue el asistente oficial de Meta; no pega ningún dato.
- **Variables (Environment, solo la API):** `META_APP_ID` (App ID de la app de Meta), `META_EMBEDDED_CONFIG_ID` (id de la configuración del asistente, «Embedded Signup») y el `META_APP_SECRET` de siempre. Las dos primeras no son secretas. La web las pide a la API al abrir la hoja, así que **no hay que recompilar la web** al cambiarlas: basta **Redeploy** de la API. Sin ellas la hoja avisa «todavía no está lista» y el botón queda apagado (la conexión se hace con el equipo).
- **En Meta (una sola vez):** la app necesita los permisos `whatsapp_business_management` y `whatsapp_business_messaging`, una configuración del asistente (con coexistencia habilitada para que sirvan los números que ya usan la app del teléfono) y el webhook de arriba apuntando a este servidor. Por cada cliente, el servidor suscribe la app a su cuenta de WhatsApp y registra su número: sin esos dos pasos se vería «Conectado» sin recibir mensajes.
- **Asistencia a la vista:** `NEXT_PUBLIC_SOPORTE_WHATSAPP` ya se incrusta al compilar la web (arriba). Confirmar que esté puesto en Environment: si no, el botón «Escribir al WhatsApp de asistencia» abre WhatsApp sin número.
- **El cliente paga a Meta con su propio medio de pago** (lo pide el asistente de Meta); Redzy no factura mensajes.

### Coexistencia: campos del webhook (B2)
Además de `messages`, la app de Meta debe estar suscrita a `smb_message_echoes` (lo que se escribe desde el teléfono), `history` (el historial, una sola vez) y `smb_app_state_sync`. La app WhatsApp Business del teléfono debe ser 2.24.17 o más nueva. El servidor pide el historial al terminar la conexión en coexistencia.

## Webhook de Bold (cobro de la suscripción)
URL que se registra en el panel de Bold: `https://<dominio>/api/webhooks/bold`.

**Qué es `BOLD_SECRET_KEY`.** Es la llave secreta que Bold da a la cuenta para firmar cada aviso de pago. Cuando un cliente paga, Bold avisa a Redzy por esa dirección pública; como cualquiera podría escribirla y mandar un aviso falso, Redzy comprueba la firma con esta llave y rechaza lo que no cuadre. Solo un aviso con firma válida activa una cuenta.

- **En producción es obligatoria.** Sin ella la API no arranca (regla 9 de la constitución: sin forma de verificar el origen, no se aceptan avisos).
- **Dónde se pone:** en las variables de entorno de Dokploy, igual que `META_APP_SECRET`. El compose de producción la reenvía al contenedor y falla si falta.
- **De dónde sale:** del panel de Bold de la cuenta del negocio (sección de llaves de integración), junto con la llave de identidad.
- **Mientras no exista la cuenta de Bold:** poner un valor aleatorio de relleno (`openssl rand -hex 24`). La API arranca y rechaza todo aviso, que es lo seguro. Al tener la cuenta, se cambia por la real.
- **Es un secreto:** no se sube a git, no aparece en registros ni se comparte por chat.

**Qué es `BOLD_IDENTITY_KEY`.** Es la llave de identidad que usa Redzy para pedirle a Bold el link de pago al tocar «Pagar». No es la secreta. Sin ella, «Pagar» responde que el pago en línea aún no está disponible.

**Modo de pruebas (`BOLD_SANDBOX=true`).** Solo para desarrollo local con llaves de prueba, donde Bold firma con secreto vacío. Nunca vale en producción: el sistema no arranca si está activo.

## Antes de activar el bloqueo automático (A4)
Al desplegar, el bloqueo por fecha corre solo: toda cuenta con `planVenceEl` igual o anterior a hoy queda bloqueada de golpe, y las cuentas sin fecha no se bloquean nunca. Revísalas antes con estas consultas (solo leen; no cambian nada):

```sql
-- Cuentas que quedarían bloqueadas al desplegar (cada una verá la pantalla de bloqueo).
SELECT id, name, plan, "planVenceEl" FROM "Account" WHERE "planVenceEl" <= now() ORDER BY "planVenceEl";
-- Cuentas sin fecha: nunca se bloquean. ¿Alguna de pago debería tener fecha?
SELECT id, name, plan, "internalTeam" FROM "Account" WHERE "planVenceEl" IS NULL ORDER BY name;
```

Para no bloquear a un cliente que sí pagó, corrige su fecha desde el panel de plataforma antes de desplegar. Para bloquear a mano a un cliente sin fecha, ponle una fecha pasada.

## Avisos push de la PWA
Para que los asesores reciban avisos en el celular (conversación asignada, respuesta vencida):
1. Generar el par de claves: `npx web-push generate-vapid-keys`.
2. En **Environment** de Dokploy definir `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (`mailto:` o `https://`). Van las tres o ninguna: con una a medias el backend se niega a arrancar. La privada es un secreto.
3. **Redeploy**. Se comprueba entrando como asesor, menú de usuario, «Avisos en este dispositivo»: no debe decir «servidor sin configurar».

Los avisos exigen HTTPS (lo da Traefik) y, en iPhone, la app instalada en la pantalla de inicio (iOS 16.4 o superior). No cambies las claves cuando ya haya dispositivos suscritos: esos dispositivos dejan de recibir avisos hasta que se vuelvan a activar.

## Ingreso con Google

1. En Google Cloud, crear un «ID de cliente de OAuth» de tipo «Aplicación web». En «URI de redirección autorizados» poner `https://<DOMAIN>/api/auth/google/callback`.
2. En **Environment** de Dokploy definir `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (el secreto es una llave: no se sube a git). Sin los dos, «Continuar con Google» avisa que no está disponible.
3. **Redeploy** y probar con una cuenta de Google. Crear la cuenta con Google no depende del correo saliente: el correo ya lo verificó Google.

## Correo saliente (registro y recuperación de contraseña)

1. En la cuenta de Google Workspace que va a enviar: activar la verificación en dos pasos y crear una **contraseña de aplicación**.
2. En **Environment** de Dokploy definir `SMTP_USER` (el correo), `SMTP_PASSWORD` (la contraseña de aplicación) y, si se quiere, `MAIL_FROM`. Sin las dos primeras, «Crear cuenta» y «¿Olvidaste tu contraseña?» responden que todavía no están disponibles.
3. Volver a desplegar y crear una cuenta de prueba.

## Copia de seguridad de la base de datos
Desde el VPS: `docker exec <contenedor-redzilla-db> pg_dump -U redzy redzy | gzip > redzy-AAAA-MM-DD.sql.gz` (el contenedor es el del servicio `redzilla-db`; el nombre exacto se ve en Dokploy o con `docker ps`; no uses el de otro proyecto). Programarlo y guardar copias fuera del VPS.

## Notas
- `NEXT_PUBLIC_SOPORTE_WHATSAPP` (número de asistencia, con indicativo) se define en **Environment** y también se incrusta al compilar: tras cambiarlo, **Redeploy**.
- `NEXT_PUBLIC_LLAMADA_URL` (calendario de Google Meet de la llamada gratis, con https) también se incrusta al compilar: tras cambiarlo, **Redeploy**.
- `NEXT_PUBLIC_SOCKET_URL` y `API_URL` se incrustan al compilar la web: si cambia el dominio hay que reconstruir.
- Swagger de la API interna (`/api/docs`) no se sirve en producción: debe responder 404. Es una de las comprobaciones tras desplegar.
- La documentación de la **API pública** (solo las rutas `/v1`) sí se publica en producción, a propósito, para los integradores: la página en `/api/v1/docs` y el contrato en `/api/v1/openapi.json`, sin autenticación. Tras desplegar, ambas deben responder 200 y `/api/docs` seguir en 404. Para apagarla, `PUBLIC_API_DOCS=false` en Dokploy.
- El backend confía en un proxy delante (`trust proxy`) en producción, para que el límite de velocidad cuente por IP real.

## Ingreso con Facebook

Usa **una aplicación de Meta propia**, de tipo **Consumidor**, aparte de la de WhatsApp. La de WhatsApp es de tipo Negocios y usa «Inicio de sesión con Facebook para empresas»: ante este inicio de sesión sencillo, Meta responde «Parece que esta aplicación no está disponible. Necesita al menos un permiso admitido».

Variables nuevas, opcionales, en las variables de entorno de Dokploy: `FACEBOOK_LOGIN_APP_ID` (el identificador de la app; no es secreto) y `FACEBOOK_LOGIN_APP_SECRET` (la clave secreta; sí lo es). Van las dos juntas: con una sola, el ingreso queda sin configurar y no se mezcla con la aplicación de WhatsApp. Si no se ponen ninguna, el ingreso intenta con `META_APP_ID` y `META_APP_SECRET`.

1. En developers.facebook.com, **Crear app**, caso de uso **Autenticar y solicitar datos de usuarios con el inicio de sesión con Facebook**. Los permisos `public_profile` y `email` quedan en «Listo para la prueba».
2. En **Inicio de sesión con Facebook → Configuración**: activar «Inicio de sesión del cliente de OAuth» y «Inicio de sesión de OAuth web», y en «URI de redireccionamiento de OAuth válidos» poner `https://<DOMAIN>/api/auth/facebook/callback`.
3. En Configuración básica: URL de la política de privacidad `https://<DOMAIN>/privacidad`, URL de instrucciones para eliminar datos `https://<DOMAIN>/privacidad#eliminacion`, dominio de la app `<DOMAIN>`, una categoría y el ícono (1024 × 1024).
4. Copiar el identificador y la clave secreta de esa aplicación a `FACEBOOK_LOGIN_APP_ID` y `FACEBOOK_LOGIN_APP_SECRET`. **Redeploy** y probar con una cuenta de Facebook. El código de 6 números sale por correo: necesita el correo saliente (SMTP) configurado.
5. Con la aplicación en modo «Desarrollo» solo entran quienes tengan rol en ella (Roles de la app). `email` empieza con acceso estándar: para que cualquier persona entre con su correo hace falta pedir el acceso avanzado y pasar la aplicación a «Activo».
6. Dar permiso a Facebook y conectar WhatsApp siguen siendo dos permisos distintos, de dos aplicaciones distintas: no se pueden unir.
