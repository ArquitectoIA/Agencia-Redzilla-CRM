---
type: spec
title: Spec — Despliegue de Redzilla en Dokploy (VPS Hostinger)
description: QUÉ y POR QUÉ de poner Redzilla en línea en el VPS de Hostinger como servicio de Dokploy, con HTTPS en redzy.agenciaredzilla.cloud, sin afectar a los demás proyectos del servidor.
tags: [sdd, spec, despliegue]
timestamp: 2026-12-02T01:40:00Z
topic: sdd
slug: despliegue-dokploy
status: draft
branch: chore/despliegue-vps
---

# Spec — Despliegue de Redzilla en Dokploy

> Slug: `despliegue-dokploy` · Status: draft (pendiente de aprobación) · Created: 2026-12-02
> Inherits: [constitution v1.1.0](../constitution.md)

## Problem & why
Redzilla solo corre en la máquina de desarrollo. Meta (WhatsApp Cloud API) exige una dirección HTTPS pública para enviar los avisos, así que hoy no se puede probar el canal con mensajes reales ni enseñar el producto. El VPS de Hostinger (187.124.237.74) ya existe y aloja otros proyectos gestionados con Dokploy; Redzilla debe convivir con ellos.

## Cost of not building it
El webhook de WhatsApp no se puede configurar en Meta, así que ninguna prueba con mensajes reales es posible, y no hay una versión que ver fuera del equipo del desarrollador. Cada semana sin entorno es una semana más de funcionalidad de WhatsApp sin validar contra el servicio real.

## The cheapest alternative
Un túnel temporal (por ejemplo cloudflared o ngrok) desde el equipo de desarrollo: sirve para recibir el webhook, pero depende de que el equipo esté encendido, la dirección cambia, no es presentable a clientes y no ejercita el despliegue real (migraciones, HTTPS, secretos). Cubre la prueba puntual del webhook, no el objetivo de tener un entorno estable.

## Goals
- Redzilla (web y API) accesible en `https://redzy.agenciaredzilla.cloud` con certificado válido.
- La persona responsable puede crear, actualizar y reiniciar el servicio desde el panel de Dokploy, sin acceso por SSH.
- Los secretos viven solo en Dokploy, nunca en git.
- Este despliegue sale de la rama `desarrollo`; `main` no se toca (la persona responsable lo ordenó así el 2026-12-01).
- Datos de demostración (semilla) cargados una vez, para tener usuarios con los que entrar.

## Non-goals / out of scope
- Tocar, reconfigurar o reiniciar cualquier otro proyecto, red, volumen o la configuración de Traefik/Dokploy.
- Conectar con Meta/WhatsApp en esta primera puesta en marcha (se hace después, con los secretos reales).
- Despliegue continuo automático, entorno de pruebas aparte o alta disponibilidad.
- Copias de seguridad automáticas (se documenta cómo hacerlas; se programan después).
- Cloudinary y el almacenamiento de archivos de WhatsApp (entrega aparte).
- Que yo fusione o suba nada a `main`: la persona responsable fusiona los PR en GitHub.

## Users & context
La persona responsable del proyecto, que despliega desde el panel de Dokploy y configura el webhook en Meta; después, clientes y equipos que usan la web. Contexto: VPS compartido con otros servicios, con Traefik ya ocupando los puertos 80 y 443.

## What the user can do
- La persona responsable crea el servicio Compose en Dokploy apuntando al repositorio y a la rama indicada, pega las variables de entorno y lo despliega.
- Cualquier persona con cuenta abre la dirección pública y entra a la aplicación.
- Entrar con los usuarios de la semilla (por ejemplo `operador@redzy.app`) y cambiar su contraseña tras el primer acceso.

## What result they get
`https://redzy.agenciaredzilla.cloud/api/health` responde 200 con `{"status":"ok"}`; la dirección raíz muestra la pantalla de inicio de sesión de Redzilla; el candado HTTPS es válido. Referencia: la respuesta esperada del punto de salud (aprobada por la persona al aprobar esta spec).

## What it must respect
- Constitución 5: el cambio sale de `desarrollo` y vuelve a `desarrollo` por PR; `main` no se toca: Dokploy despliega `desarrollo`.
- Constitución 9 y 10: en producción el sistema no arranca sin `META_APP_SECRET`, los webhooks sin firma se rechazan, y ningún secreto entra en git ni en registros.
- Constitución 6: ningún commit ni PR lleva firma de IA.
- Los demás proyectos del VPS siguen funcionando igual: no se publican puertos nuevos en el servidor, no se usan nombres de contenedor fijos y las redes y volúmenes de Redzilla llevan su propio nombre.
- Las herramientas de desarrollo (`/api/dev/*`) y los webhooks sin firma están apagados.
- La contraseña pública de la semilla (`Redzy2026!`) no se usa nunca en producción: la semilla exige `SEED_PASSWORD` privada (mínimo 12 caracteres).
- Los servicios que se unen a la red compartida de Dokploy llevan prefijo propio (`redzilla-backend`, `redzilla-web`), y la base de datos y la caché también (`redzilla-db`, `redzilla-cache`), para no chocar con alias de otros proyectos.

## How it proves it
- `docker compose -f docker-compose.prod.yml config` valida con las variables de producción.
- La imagen del backend compila (`nest build`); la del frontend compila en el primer despliegue de Dokploy (no se pudo en el Docker local).
- Tras desplegar: `curl https://redzy.agenciaredzilla.cloud/api/health` devuelve 200; el navegador muestra el candado válido y la pantalla de inicio de sesión.
- Con valores de relleno para el secreto de Meta, un webhook sin firma válida se rechaza (la API no acepta nada sin firmar).
- Entrar con el usuario operador de la semilla funciona.
- `docker compose config` sin `META_APP_SECRET`, y con la variable vacía, **falla** nombrando la variable (control negativo); con todas las variables, pasa (control positivo).
- El compose fija `ALLOW_UNSIGNED_WEBHOOKS=false`, `ENABLE_DEV_TOOLS=false` y `NODE_ENV=production`, y no publica ningún puerto del host (comprobado sobre la salida de `docker compose config`).
- Una prueba automática (`trust-proxy.spec.ts`) comprueba que en producción la IP del cliente sale de `X-Forwarded-For` con un solo salto, y que fuera de producción no.
- Escaneo de secretos sobre los archivos del cambio: `git grep -nIE` con patrones de llaves privadas y tokens, sin coincidencias.
- «Los demás proyectos siguen igual»: antes y después del despliegue se anota en el panel de Dokploy el estado de cada proyecto existente (en marcha, sin reinicios) y se comparan.
- La evidencia (salidas de los comandos) queda anotada en `02-DOCS/wiki/ftd/despliegue-vps.md`.

**Lo que esta spec no demuestra (declarado):** la imagen del frontend no compiló en el Docker local; la semilla no se ha ejecutado dentro de la imagen de producción; las etiquetas de Traefik solo se validaron en sintaxis (prioridad, puerto, red y resolvedor `letsencrypt` solo se prueban con el despliegue real); el frontend no tiene comprobación de salud propia.

## Behaviour
- Principal: el despliegue levanta Postgres, Redis, backend y frontend; el backend aplica las migraciones pendientes y arranca; Traefik enruta `/api` y `/socket.io` al backend y el resto a la web.
- Borde: si falta una variable obligatoria, el despliegue falla con un mensaje que nombra la variable, sin arrancar a medias.
- Error: si el certificado no se emite, la web sigue inaccesible por HTTPS pero los otros proyectos no se ven afectados.

## Acceptance criteria
- Given las variables de producción definidas, When se valida el compose, Then no hay errores.
- Given un despliegue terminado, When se pide `/api/health` por HTTPS, Then responde 200 con `{"status":"ok"}`.
- Given un despliegue terminado, When se abre la dirección raíz en el navegador, Then aparece el inicio de sesión con certificado válido.
- Given `META_APP_SECRET` sin definir, When se intenta desplegar, Then el despliegue falla indicando esa variable.
- Given valores de relleno para el secreto de Meta, When llega un webhook sin firma válida, Then se rechaza.
- Given la semilla cargada, When se inicia sesión con el usuario operador, Then se accede a la aplicación.
- Given el despliegue hecho, When se revisan los demás proyectos de Dokploy, Then siguen en marcha sin cambios.
- Given el repositorio, When se busca en los archivos subidos, Then no hay ningún secreto real.

## Points to clarify
- **suposición tomada** — El primer acceso usa los usuarios de la semilla y el alta de usuarios reales se resuelve después. *Base:* decisión de la persona (2026-12-02). *Riesgo:* no hay alta pública; sin la semilla no habría ningún usuario.
- **suposición tomada** — El resolvedor de certificados de Traefik se llama `letsencrypt` y existe la red `dokploy-network`. *Base:* valores por defecto de Dokploy. *Riesgo:* si difieren, el certificado no se emite y hay que cambiar las etiquetas del compose.
- **suposición tomada** — Dokploy despliega `desarrollo` una vez fusionado el PR de despliegue. *Base:* orden expresa de la persona (2026-12-01). *Riesgo:* `desarrollo` recibe cambios en curso; un redeploy publica lo que haya en la rama.
- **riesgo aceptado** — `trust proxy = 1` supone que solo Traefik llega al backend, pero este también está en `dokploy-network`: otro contenedor de esa red podría falsear `X-Forwarded-For` y saltarse el límite de velocidad del login. Se acepta mientras el VPS solo aloje proyectos propios. Requiere además que el registro DNS esté en «solo DNS» (sin proxy de Cloudflare); comprobado el 2026-12-01: resuelve directo a 187.124.237.74.
- **suposición tomada** — Los secretos de Meta llevan valores de relleno por ahora; la API arranca pero rechaza todo webhook. *Riesgo:* hay que sustituirlos antes de conectar con Meta.
- **suposición tomada** — Todos los usuarios de la semilla comparten una contraseña privada (`SEED_PASSWORD`) definida en Dokploy. *Base:* decisión de la persona (2026-12-02), porque la app no tiene todavía cambio de contraseña. *Riesgo:* una sola contraseña para todas las cuentas de demostración; hay que sustituirlas por usuarios reales antes de usar datos reales.
- **decisión diferida** — Cambio de contraseña y gestión de usuarios dentro de la app.
- **área no formulable** — El frontend no compiló en el Docker local (error de `pnpm` solo dentro de `docker build`); puede haber un problema de entorno o de la versión de `pnpm`.
- **decisión diferida** — Copias de seguridad programadas de la base de datos.
- **resuelto** — Swagger (`/api/docs`) ya no se sirve con `NODE_ENV=production` (revisión de seguridad, 2026-12-01).
- **excepción deliberada** — La documentación de la API pública (solo `/v1`: `/api/v1/docs` y `/api/v1/openapi.json`) sí se publica en producción, por decisión de la persona responsable (2026-12-02), spec `api-publica-openapi`. No expone rutas internas y se apaga con `PUBLIC_API_DOCS=false`.
- **decisión diferida** — Almacenamiento de archivos de WhatsApp (Cloudinary).

## Revisions
- 2026-12-02 — Primera versión.
- 2026-12-02 — Revisión con 3 lentes (corrección, seguridad, pruebas): la semilla pasa a exigir `SEED_PASSWORD` privada en producción (la contraseña pública no sirve en un dominio abierto y no existe cambio de contraseña), se añade `PATH` de `node_modules/.bin` para `tsx`, los servicios de red compartida llevan prefijo propio, y `trust proxy` se extrae a una función con prueba.
- 2026-12-02 — La persona decide: cargar la semilla, dejar Meta para después y hacer los pasos del panel de Dokploy en el navegador integrado. (Esta entrada decía también «desplegar `main`»; la sustituye la del 2026-12-01 de abajo: se despliega `desarrollo`.)
- 2026-12-01 — La persona ordena en el chat desplegar `desarrollo` y no tocar `main`; esto sustituye la decisión anterior de desplegar `main`. Segunda revisión con 3 lentes: Postgres y Redis pasan a `redzilla-db` y `redzilla-cache` (los nombres genéricos podían resolver a servicios de otros proyectos en la red compartida), Swagger se apaga en producción y la guardia de `SEED_PASSWORD` se extrae a una función con prueba.
- **No demostrado (declarado):** que `main.ts` llame a `applyTrustProxy` y a la condición de Swagger no tiene prueba automática; se comprueba al desplegar (`/api/docs` debe dar 404).
