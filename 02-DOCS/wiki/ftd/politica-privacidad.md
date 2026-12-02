---
author: CCRC-98
branch: feat/politica-privacidad
status: in-progress
---

# Política de privacidad pública

## Intent
Meta exige una página pública de política de privacidad para publicar la aplicación «Redzy CRM»; sin publicarla no entrega mensajes reales al webhook.

## Scope
Una página estática en `frontend/src/app/privacidad/page.tsx`, accesible sin sesión en `/privacidad`. Fuera: términos de servicio, borrado automático de datos.

## Datos entregados por la persona responsable
Razón social, NIT, dirección y correo público de privacidad. Falta confirmar la ciudad (la página dice solo «Colombia»).

## Checklist
- [x] Página escrita y visible sin sesión
- [x] `pnpm lint` y `pnpm build` del frontend
- [x] Revisión según `rsc risk --base origin/desarrollo` (nivel 1)
- [ ] Rama subida; PR hacia `desarrollo`
- [ ] Texto revisado por la persona responsable (es un borrador, no asesoría legal)

## Evidence
- `/privacidad` vista en navegador sin sesión (producción local), ancho de escritorio y 375 px, antes de las correcciones de texto.
- Revisión (nivel 1: un revisor, lente seguridad/privacidad): 0 bloqueantes; corregidos en el texto: acceso del personal de la plataforma y de la agencia, IA activa según configuración (viene encendida por defecto), datos de anuncios, integraciones de la empresa, cookie y borradores.

## Controles (verify por tarea, sobre 18be051 + estos archivos)
- Pruebas: **no ejecutadas**; el frontend no tiene suite (T020). Backend sin cambios.
- Compilación y tipos: `pnpm build`, `tsc --noEmit` y `pnpm lint` (0 errores, 2 avisos previos) en verde tras las correcciones; el HTML generado de `/privacidad` contiene los textos corregidos y el ancla `eliminacion`.
- Seguridad: revisor de lente seguridad; `pnpm audit --prod` reporta 1 alta previa (`ws` vía `socket.io-client`, GHSA-37g9-w4hg-h9qr). Este cambio no toca dependencias.
- Trazabilidad: la página responde al Intent; no añade comportamiento fuera de él.

## Hallazgos pendientes
- No hay herramienta para borrar a una persona y sus mensajes: una solicitud de eliminación hoy se atiende a mano en la base de datos, incluidas copias en eventos y trabajos fallidos de la cola.

## Next
Rama subida y PR hacia `desarrollo`; desplegar y poner la dirección en Meta.
