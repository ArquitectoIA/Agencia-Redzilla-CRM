---
author: CCRC-98
branch: chore/despliegue-vps
status: in-progress
---

# Despliegue en VPS de Hostinger

## Intent
Desplegar Redzilla en el VPS de Hostinger (187.124.237.74, Ubuntu 24.04) como servicio Docker Compose dentro de **Dokploy** (Traefik gestiona dominio y HTTPS en `redzy.agenciaredzilla.cloud`). El VPS ya aloja otros proyectos en Dokploy: no se toca nada existente.

## Scope
Dockerfiles, `docker-compose.prod.yml` (etiquetas de Traefik, red `dokploy-network`), plantilla de entorno, README, y `trust proxy` en producción. Fuera: Cloudinary, rama WhatsApp en curso. Supuesto sin verificar: el resolvedor de certificados de Traefik se llama `letsencrypt`.

## Checklist
- [x] Artefactos de despliegue escritos — Evidence: archivos en `deploy/`, `docker-compose.prod.yml`, Dockerfiles.
- [x] `docker compose config` valida — Evidence: COMPOSE_OK.
- [x] Imagen del backend compila en local — Evidence: `docker build backend` OK (incluye `nest build` con el cambio de `main.ts`).
- [ ] Imagen del frontend compila — NO EJECUTADO en local: `pnpm install` da segfault dentro de `docker build` (pasa con `docker run`). Lo valida el primer build en Dokploy.
- [ ] PR mergeado a `desarrollo` (regla del proyecto: `main` no se toca)
- [ ] Acceso SSH y auditoría del VPS
- [ ] Despliegue y `/api/health` 200 por HTTPS
- [ ] Webhook de Meta verificado

## Evidence
(se completa al comprobar cada punto)

## Next
Esperar las compilaciones locales, abrir el PR y pedir al usuario DNS, clave SSH y secretos de Meta.
