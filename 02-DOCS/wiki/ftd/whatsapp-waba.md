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
- [x] Revisión (nivel 1: un revisor) — 0 bloqueantes; atendidos los hallazgos de pruebas y registro
- [ ] Rama subida; PR hacia `desarrollo`

## Evidence
- Backend, tras la revisión: `pnpm test` 87 de 87, `pnpm lint` y `pnpm build` terminan con 0.
- Control negativo: quitando `wabaId` de la validación de actualización, la prueba nueva falla.
- Frontend: `pnpm lint` 0 errores (2 avisos previos), `pnpm build` termina con 0.
- No ejecutado: pruebas con base de datos (Docker apagado), la pantalla en navegador y `pnpm test:e2e` del frontend (no existe, T020): el envío del WABA desde el formulario no tiene prueba automática.

## Hallazgos no corregidos
- Con «Simulado» activado, un WABA escrito antes se descarta: un canal simulado no llama a Meta y tampoco guarda token.
- Dos cambios simultáneos de token y WABA en el mismo canal podrían pisarse: solo administradores y solo por la API; se acepta.

## Next
Subir la rama y abrir la PR hacia `desarrollo`.
