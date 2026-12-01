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

## 2026-12-01 — Spec whatsapp-entrega-a aclarada
- Almacenamiento de archivos: Cloudinary (decisión de la persona responsable), entrega privada obligatoria; si el plan no lo permite, se detiene y se pregunta.
- Enviar botones y listas entra en la Entrega A (asesores y agente de IA).
- Ritmo: autopiloto, con pregunta de rama antes de escribir código.
- La firma de webhook falla cerrado en producción; única excepción: desarrollo/pruebas sin secreto (A5).

## 2026-12-01 — Plan whatsapp-entrega-a
- Descarga de archivos de Meta en cola propia (no dentro del guardado del mensaje): el mensaje del cliente nunca se pierde si falla Cloudinary.
- Archivos salientes: se suben a Meta por contenido, sin URL pública, para respetar la privacidad.
- Lectura de archivos: la interfaz pide un enlace firmado de vida corta (el token vive solo en memoria y una etiqueta de imagen no puede enviarlo).
- Identificadores retirados (cambio de número o usuario): siguen reconociendo a la persona, no se usan para enviar.
- Riesgo principal: formato de avisos user_changed_* no verificado; se verifica con la documentación oficial antes de escribir el parser.

## 2026-12-01 — Constitución v1.1.0
- Pruebas de la interfaz con Playwright (decisión de la persona responsable); nueva tarea T020. Resuelve el hallazgo crítico 1 del análisis.
- Primera PR (firma del webhook) en rama nueva desde desarrollo.

## 2026-12-01 — Firma de webhook: opt-in explícito (T002, ronda 2)
- El revisor de seguridad halló que NODE_ENV vale development por defecto: un despliegue que lo omitiera aceptaría webhooks sin firma. Ahora hace falta ALLOW_UNSIGNED_WEBHOOKS=true explícito (solo fuera de producción) y un secreto en blanco cuenta como vacío.
- Cambia el texto de A5 respecto a la spec original ('desarrollo sin secreto acepta'). La persona responsable debe confirmarlo (entrada review-after Q5).
