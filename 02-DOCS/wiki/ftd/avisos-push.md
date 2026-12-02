---
author: RedzyIAjuanpablo
branch: docs/avisos-push
status: in-progress
---

# Avisos push de la PWA (MB-4)

## Intent
Que el asesor reciba una notificación del sistema, aunque Redzy esté cerrado, cuando le asignan una conversación o se le vence una respuesta. Spec: [avisos-push](../sdd/specs/avisos-push.md).

## Scope
Módulo `backend/src/modules/notifications`, `frontend/src/features/push`, `frontend/public/sw.js`, el menú de usuario compartido (`user-menu.tsx`) y el reenvío de las claves VAPID en el despliegue. Fuera: cola sin conexión (MB-5), escalamiento al gerente (REP-6) y medir CU-08.

## Checklist
- [x] Backend: suscripciones, envío y avisos por evento — PR #12. Evidence: 50 pruebas unitarias del módulo y su configuración (5 archivos) y 8 e2e.
- [x] Columna «Avisos» en Ajustes → Equipo, quién tiene avisos activados — PR #29. Evidence: 3 pruebas unitarias y 2 e2e nuevas; visto en el navegador como dueño.
- [x] Frontend: service worker, guía de instalación, invitación y ventana de avisos — PR #14.
- [x] Menú de usuario al alcance de todos los roles y del celular — PR #14.
- [x] Las claves VAPID llegan al contenedor de producción — PR #17. Evidence: `compose-env.spec.ts` (falla sin las líneas) y `docker compose config`.
- [x] Desplegado en el servidor real — Evidence: `/sw.js` 200 con cabeceras sin caché y con CSP, `/api/health` 200, Swagger 404.
- [x] Aviso real en Chrome de escritorio (localhost) — Evidence: llegó «Nueva conversación asignada» y el servidor anotó `lastSuccessAt`.
- [x] Funcionó en un móvil contra el servidor real — según informó quien lo probó, sin anotar plataforma.
- [x] Probado en iPhone (iOS 16.4 o superior, app instalada desde Safari) contra el servidor real — 2026-12-02, según informó quien lo probó: el aviso llegó.
- [x] El toque sobre el aviso abre la conversación en escritorio, Android e iPhone — 2026-12-02, según informó quien lo probó.
- [ ] Pruebas de Playwright del frontend — bloqueado por T020.
- [ ] Ratificar las decisiones de diseño por la persona responsable.

## Cómo probar un aviso real

**En tu computador (sin HTTPS, Chrome o Edge de escritorio):**
1. Generar claves en `backend/`: `node --input-type=module -e "import * as w from 'web-push'; const k = w.generateVAPIDKeys(); console.log(k.publicKey, k.privateKey)"` y ponerlas en `backend/.env` como `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT=mailto:...` (las tres juntas).
2. Levantar `docker compose up -d`, el backend y el frontend.
3. Entrar como `asesor1@redzilla.co` (contraseña de la semilla local), menú de usuario, **Avisos en este dispositivo**, **Activar avisos**, **Permitir**.
4. Cambiar de pestaña. Desde otra sesión de gerente (`gerente@redzilla.co`), abrir una conversación y en **Asignar** elegir a Camilo. Debe aparecer la notificación del sistema.

**En un teléfono (necesita HTTPS, o sea el servidor real):**
- Android: abrir el sitio en Chrome, entrar, menú **Perfil**, **Avisos en este dispositivo**, activar.
- iPhone (iOS 16.4 o superior): en Safari, **Compartir**, **Agregar a inicio**, abrir la app **desde el icono nuevo**, y activar cuando la ofrezca.
- Bloquear el teléfono y, desde otra sesión de gerente, reasignar una conversación a ese asesor.

**Si falla:**
| Qué se ve | Qué significa |
|---|---|
| «Servidor sin configurar» | Las claves no llegaron al backend: revisar que las tres variables estén en el entorno y reiniciar |
| «Bloqueado» | El navegador tiene el permiso denegado; se arregla en los ajustes del sitio |
| «iPhone sin instalar» | La app se abrió desde Safari y no desde el icono de inicio |
| Todo en verde y no aparece nada | «No molestar» o notificaciones del navegador apagadas en el sistema |
| `Aviso push no entregado` en el registro del backend | El servicio push rechazó el envío; el registro trae el identificador del dispositivo y el estado |

## Activar en producción
1. Generar un par de claves **nuevo** (no reutilizar las de desarrollo).
2. En **Environment** de Dokploy, definir `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (con la dirección del sitio, `https://...`, no un correo personal).
3. **Redeploy**. Se comprueba entrando como asesor: el menú de avisos no debe decir «servidor sin configurar».

La privada es un secreto: no va a git ni a chats. No cambiar las claves cuando ya haya dispositivos suscritos.

## Evidence
- Medido el 2026-12-02 sobre `desarrollo` en `ce23ce0` (con los PR #12, #14 y #17 unidos):
  - Backend: `pnpm test` 368 pasan (35 archivos), `pnpm test:e2e` 100 pasan (7 archivos), `pnpm lint` y `pnpm build` limpios.
  - Frontend: `pnpm lint` 0 errores (2 avisos antiguos de `<img>`), `tsc` y `pnpm build` limpios.
- Medido el 2026-12-02 en la rama del PR #29 (sobre `desarrollo` en `7f40f05`, con la columna «Avisos»): backend `pnpm test` 438 pasan (39 archivos), `pnpm test:e2e` 113 pasan (8 archivos), `pnpm lint` y `pnpm build` limpios; frontend `pnpm lint` 0 errores y `tsc` limpio.
- Servidor real, tras el despliegue: `/sw.js` 200, `/api/health` 200, `/api/docs` 404, `/api/push/public-key` sin sesión 401.
- La prueba `web-push.client.node.spec.ts` falla con el import por defecto y pasa con `import * as webpush`.
- Probado a mano por quien lo implementó, sin captura ni registro automático (2026-12-02): el aviso llegó en iPhone y el toque abrió la conversación en escritorio, Android e iPhone.
- No ejecutado: Playwright; recibir el aviso con el teléfono bloqueado en cada plataforma; rotar las claves con dispositivos ya suscritos.

## Next
1. Evitar el aviso doble con la aplicación abierta (aplazado: en iPhone no se puede omitir el aviso).
2. REP-6: que el aviso suba al gerente y luego al administrador si nadie responde (aplazado).
3. MB-5, en una entrega aparte (aplazado).
4. Avisar al dueño de la API pública del error que impide arrancar el backend en desarrollo (ver la spec, «Hallazgos fuera de alcance»).
