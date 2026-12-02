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

## Copia de seguridad de la base de datos
Desde el VPS: `docker exec <contenedor-redzilla-db> pg_dump -U redzy redzy | gzip > redzy-AAAA-MM-DD.sql.gz` (el contenedor es el del servicio `redzilla-db`; el nombre exacto se ve en Dokploy o con `docker ps`; no uses el de otro proyecto). Programarlo y guardar copias fuera del VPS.

## Notas
- `NEXT_PUBLIC_SOCKET_URL` y `API_URL` se incrustan al compilar la web: si cambia el dominio hay que reconstruir.
- Swagger (`/api/docs`) no se sirve en producción: debe responder 404. Es una de las comprobaciones tras desplegar.
- El backend confía en un proxy delante (`trust proxy`) en producción, para que el límite de velocidad cuente por IP real.
