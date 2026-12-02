---
author: CCRC-98
branch: fix/whatsapp-waba
status: in-progress
---

# El identificador de la cuenta de WhatsApp (WABA) no se pierde

## Intent
La pantalla de canales no pedía el WABA, y al cambiar el token de un canal se borraba el WABA guardado.

## Scope
`channels.service` y `channels.controller` (backend), formulario «Conectar un canal» (frontend). Fuera: pantalla para editar el token o el WABA de un canal ya creado (hoy solo por la API), suscripción de la app a la WABA en Meta.

## Checklist
- [x] Prueba que falla por el error — 3 de 7 fallaron por aserción antes del arreglo
- [x] Cambiar el token conserva el WABA y cambiar el WABA conserva el token
- [x] El formulario pide el WABA y lo envía
- [ ] Revisión (nivel 1: un revisor)
- [ ] Rama subida; PR hacia `desarrollo`

## Evidence
- Backend: `pnpm test` 85 de 85, `pnpm lint` y `pnpm build` terminan con 0.
- Frontend: `pnpm lint` 0 errores (2 avisos previos), `pnpm build` termina con 0.
- No ejecutado: pruebas con base de datos (Docker apagado) y la pantalla en navegador.

## Next
Revisión, subir la rama y abrir la PR.
