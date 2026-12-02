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
- [ ] Página escrita y visible sin sesión
- [ ] `pnpm lint` y `pnpm build` del frontend
- [ ] Revisión según `rsc risk`
- [ ] Rama subida; PR hacia `desarrollo`
- [ ] Texto revisado por la persona responsable (es un borrador, no asesoría legal)

## Evidence

## Next
Probar en el navegador.
