# SDD decisions (append-only)

## 2026-12-01 — Base técnica: seguir con NestJS + Next.js, sin fork de Chatwoot
- Opciones: migrar a un fork de Chatwoot (lo que recomienda el PDF) o completar lo ya construido.
- Decisión de la persona responsable: seguir con lo construido y crear lo que haga falta.
- Motivo: el MVP núcleo ya funciona; rehacer la bandeja no aporta.

## 2026-12-01 — Constitución v1.0.0 ratificada
- Nivel de pruebas: pruebas en todo lo nuevo.
- Ramas: `desarrollo` integra, `main` es producción.
- Las PR van a `desarrollo`; rsc no tiene ajuste para elegir la rama destino, se aplica por regla 5.

## 2026-12-01 — Primera funcionalidad: canal WhatsApp, Entrega A
- Alcance: firma de webhook obligatoria, user_changed_number / user_changed_user_id, adjuntos entrantes y salientes, otros tipos de mensaje.
- Entrega B (alta guiada, multi-número, plantillas, salud del número) queda para después.
